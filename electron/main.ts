import { app, BrowserWindow, dialog, ipcMain, protocol, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import {
  cancelActiveExport,
  checkFfmpegAvailable,
  detectSilence,
  exportProjectWithFfmpeg,
  generateWindowsTTS,
  listWindowsVoices,
  probeMediaFile,
} from './ffmpegService';

// Keep portable userData right beside the portable exe when running in portable mode
if (process.env.PORTABLE_EXECUTABLE_DIR) {
  const portableDataDir = path.join(process.env.PORTABLE_EXECUTABLE_DIR, 'CutForgeData');
  fs.mkdirSync(portableDataDir, { recursive: true });
  app.setPath('userData', portableDataDir);
}

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'cutforge-media',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true,
      bypassCSP: true,
    },
  },
]);

let mainWindow: BrowserWindow | null = null;

function getMimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  const map: Record<string, string> = {
    '.mp4': 'video/mp4',
    '.webm': 'video/webm',
    '.mov': 'video/quicktime',
    '.mkv': 'video/x-matroska',
    '.avi': 'video/x-msvideo',
    '.mp3': 'audio/mpeg',
    '.wav': 'audio/wav',
    '.ogg': 'audio/ogg',
    '.m4a': 'audio/mp4',
    '.flac': 'audio/flac',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.gif': 'image/gif',
  };
  return map[ext] || 'application/octet-stream';
}

function registerMediaProtocol() {
  protocol.handle('cutforge-media', (request) => {
    const urlObj = new URL(request.url);
    const filePath = urlObj.searchParams.get('path');
    if (!filePath || !fs.existsSync(filePath)) {
      return new Response('Not Found', { status: 404 });
    }

    const stat = fs.statSync(filePath);
    const total = stat.size;
    const mime = getMimeType(filePath);
    const range = request.headers.get('range');

    if (range) {
      const parts = range.replace(/bytes=/, '').split('-');
      const start = Math.max(0, parseInt(parts[0], 10) || 0);
      const rawEnd = parts[1] ? parseInt(parts[1], 10) : total - 1;
      const end = Math.min(total - 1, Number.isFinite(rawEnd) ? rawEnd : total - 1);
      if (start > end || start >= total) {
        return new Response('Range Not Satisfiable', {
          status: 416,
          headers: { 'Content-Range': `bytes */${total}` },
        });
      }
      const chunkSize = end - start + 1;
      const nodeStream = fs.createReadStream(filePath, { start, end });
      const webStream = Readable.toWeb(nodeStream) as ReadableStream;

      return new Response(webStream, {
        status: 206,
        headers: {
          'Content-Range': `bytes ${start}-${end}/${total}`,
          'Accept-Ranges': 'bytes',
          'Content-Length': String(chunkSize),
          'Content-Type': mime,
        },
      });
    }

    const nodeStream = fs.createReadStream(filePath);
    const webStream = Readable.toWeb(nodeStream) as ReadableStream;
    return new Response(webStream, {
      status: 200,
      headers: {
        'Content-Length': String(total),
        'Content-Type': mime,
        'Accept-Ranges': 'bytes',
      },
    });
  });
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1100,
    minHeight: 700,
    frame: false,
    backgroundColor: '#0d0e11',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
    },
  });

  if (!app.isPackaged && process.env.VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else if (!app.isPackaged && !fs.existsSync(path.join(__dirname, '../dist/index.html'))) {
    mainWindow.loadURL('http://localhost:5173');
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }
}

function registerIpcHandlers() {
  ipcMain.handle('dialog:openMedia', async () => {
    const res = await dialog.showOpenDialog({
      title: 'Medya Dosyalarını Seç',
      properties: ['openFile', 'multiSelections'],
      filters: [
        {
          name: 'Tüm Medya Dosyaları',
          extensions: ['mp4', 'mov', 'mkv', 'webm', 'avi', 'mp3', 'wav', 'm4a', 'ogg', 'flac', 'png', 'jpg', 'jpeg', 'webp', 'gif'],
        },
      ],
    });
    return res.canceled ? [] : res.filePaths;
  });

  ipcMain.handle('dialog:saveProject', async (_e, defaultName: string) => {
    const res = await dialog.showSaveDialog({
      title: 'Projeyi Kaydet',
      defaultPath: `${defaultName || 'proje'}.cforge`,
      filters: [{ name: 'CutForge Projesi', extensions: ['cforge'] }],
    });
    return res.canceled ? null : res.filePath;
  });

  ipcMain.handle('dialog:openProject', async () => {
    const res = await dialog.showOpenDialog({
      title: 'CutForge Projesi Aç',
      properties: ['openFile'],
      filters: [{ name: 'CutForge Projesi', extensions: ['cforge', 'json'] }],
    });
    return res.canceled ? null : res.filePaths[0];
  });

  ipcMain.handle('dialog:saveExport', async (_e, defaultName: string, format: string) => {
    const ext = format || 'mp4';
    const res = await dialog.showSaveDialog({
      title: 'Videoyu Dışa Aktar',
      defaultPath: `${defaultName || 'video'}.${ext}`,
      filters: [{ name: ext.toUpperCase(), extensions: [ext] }],
    });
    return res.canceled ? null : res.filePath;
  });

  ipcMain.handle('media:probe', (_e, filePath: string) => probeMediaFile(filePath));
  ipcMain.handle('ai:detectSilence', (_e, filePath: string, noiseDb: number, minDuration: number) =>
    detectSilence(filePath, noiseDb, minDuration)
  );
  ipcMain.handle('ai:generateTTS', (_e, text: string, voice: string, rate: number) =>
    generateWindowsTTS(text, voice, rate)
  );
  ipcMain.handle('ai:listVoices', () => listWindowsVoices());

  ipcMain.handle('project:save', (_e, filePath: string, content: string) => {
    fs.writeFileSync(filePath, content, 'utf-8');
    return true;
  });

  ipcMain.handle('project:read', (_e, filePath: string) => {
    return fs.readFileSync(filePath, 'utf-8');
  });

  ipcMain.handle('export:start', async (_e, payload: { project: any; settings: any }) => {
    return exportProjectWithFfmpeg(payload.project, payload.settings, (ev) => {
      mainWindow?.webContents.send('export:progress', ev);
    });
  });

  ipcMain.handle('export:cancel', () => {
    cancelActiveExport();
  });

  ipcMain.handle('app:info', async () => {
    const ff = await checkFfmpegAvailable();
    return {
      version: app.getVersion(),
      ffmpegPath: ff.path,
      ffmpegAvailable: ff.available,
      isPortable: Boolean(process.env.PORTABLE_EXECUTABLE_DIR),
    };
  });

  ipcMain.handle('shell:showItem', (_e, filePath: string) => {
    shell.showItemInFolder(filePath);
  });

  ipcMain.handle('window:control', (_e, action: 'minimize' | 'maximize' | 'close') => {
    if (!mainWindow) return;
    if (action === 'minimize') mainWindow.minimize();
    else if (action === 'maximize') {
      if (mainWindow.isMaximized()) mainWindow.unmaximize();
      else mainWindow.maximize();
    } else if (action === 'close') mainWindow.close();
  });
}

app.whenReady().then(() => {
  registerMediaProtocol();
  registerIpcHandlers();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
