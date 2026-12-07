import { app, BrowserWindow, dialog, ipcMain, protocol, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import {
  cancelActiveExport,
  checkFfmpegAvailable,
  detectSilence,
  exportProjectWithFfmpeg,
  extractVideoFilmstrip,
  generateWindowsTTS,
  listWindowsVoices,
  materializeBuiltInSfx,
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

function createSafeFileReadableStream(filePath: string, start?: number, end?: number): ReadableStream<Uint8Array> {
  let nodeStream: fs.ReadStream | null = null;
  let closed = false;

  return new ReadableStream<Uint8Array>({
    start(controller) {
      nodeStream = fs.createReadStream(
        filePath,
        start !== undefined && end !== undefined
          ? { start, end, highWaterMark: 256 * 1024 }
          : { highWaterMark: 256 * 1024 }
      );

      nodeStream.on('data', (chunk: Buffer | string) => {
        if (closed) return;
        try {
          const bytes = typeof chunk === 'string' ? Buffer.from(chunk) : chunk;
          controller.enqueue(new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength));
        } catch {
          closed = true;
          nodeStream?.destroy();
        }
      });

      nodeStream.on('end', () => {
        if (closed) return;
        closed = true;
        try {
          controller.close();
        } catch {
          // controller already closed
        }
      });

      nodeStream.on('error', (err) => {
        if (closed) return;
        closed = true;
        try {
          controller.error(err);
        } catch {
          // ignore if already canceled
        }
      });
    },
    cancel() {
      closed = true;
      if (nodeStream) {
        nodeStream.destroy();
        nodeStream = null;
      }
    },
  });
}

// 8 MB cap on open-ended Range requests keeps 4K video scrubbing instantaneous
const OPEN_RANGE_CHUNK_BYTES = 8 * 1024 * 1024;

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
    const isHead = request.method === 'HEAD';

    const baseHeaders: Record<string, string> = {
      'Accept-Ranges': 'bytes',
      'Content-Type': mime,
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Expose-Headers': 'Content-Range, Accept-Ranges, Content-Length',
      'Cache-Control': 'no-cache',
    };

    if (range) {
      const match = range.match(/bytes=(\d*)-(\d*)/);
      const start = match && match[1] ? Math.max(0, parseInt(match[1], 10)) : 0;
      const explicitEnd = match && match[2] ? parseInt(match[2], 10) : NaN;
      const end = Number.isFinite(explicitEnd)
        ? Math.min(total - 1, explicitEnd)
        : Math.min(total - 1, start + OPEN_RANGE_CHUNK_BYTES - 1);

      if (start > end || start >= total) {
        return new Response('Range Not Satisfiable', {
          status: 416,
          headers: { ...baseHeaders, 'Content-Range': `bytes */${total}` },
        });
      }

      const chunkSize = end - start + 1;
      const headers = {
        ...baseHeaders,
        'Content-Range': `bytes ${start}-${end}/${total}`,
        'Content-Length': String(chunkSize),
      };

      if (isHead) {
        return new Response(null, { status: 206, headers });
      }

      const webStream = createSafeFileReadableStream(filePath, start, end);
      return new Response(webStream, { status: 206, headers });
    }

    const headers = {
      ...baseHeaders,
      'Content-Length': String(total),
    };

    if (isHead) {
      return new Response(null, { status: 200, headers });
    }

    const webStream = createSafeFileReadableStream(filePath);
    return new Response(webStream, { status: 200, headers });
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
  ipcMain.handle('media:filmstrip', (_e, filePath: string, duration: number, count = 8) =>
    extractVideoFilmstrip(filePath, duration, count)
  );
  ipcMain.handle('sfx:materialize', (_e, sfxId: string) => materializeBuiltInSfx(sfxId));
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
