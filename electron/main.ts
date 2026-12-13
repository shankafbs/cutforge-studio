import { app, BrowserWindow, dialog, ipcMain, net, protocol, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import {
  cancelActiveExport,
  checkFfmpegAvailable,
  createPreviewProxy,
  detectHardwareEncoders,
  detectSilence,
  exportProjectWithFfmpeg,
  extractVideoFilmstrip,
  generateWindowsTTS,
  getBuiltInSfxPreview,
  listWindowsVoices,
  materializeBuiltInSfx,
  probeMediaFile,
} from './ffmpegService';
import { buildLocalMediaUrl, startLocalMediaServer, stopLocalMediaServer } from './mediaServer';
import { cancelSpeechTranscription, getSpeechEngineStatus, transcribeMediaClip, transcribeTimelineClips } from './speechService';
import {
  clearLastSession,
  getAppPreferences,
  loadLastSession,
  saveAppPreferences,
  saveAutoSession,
} from './sessionService';

// Keep portable userData right beside the portable exe when running in portable mode
if (process.env.PORTABLE_EXECUTABLE_DIR) {
  const portableDataDir = path.join(process.env.PORTABLE_EXECUTABLE_DIR, 'CutForgeData');
  fs.mkdirSync(portableDataDir, { recursive: true });
  app.setPath('userData', portableDataDir);
}

// Never let Chromium autoplay policy block timeline video/audio playback
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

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
let allowWindowClose = false;

function registerLegacyMediaProtocol() {
  // Forward any legacy cutforge-media:// URLs (e.g. from older saved .cforge projects)
  // straight to our native HTTP/1.1 Range streaming server.
  protocol.handle('cutforge-media', (request) => {
    const urlObj = new URL(request.url);
    const filePath = urlObj.searchParams.get('path');
    if (!filePath || !fs.existsSync(filePath)) {
      return new Response('Not Found', { status: 404 });
    }
    const targetUrl = buildLocalMediaUrl(filePath);
    const headers = new Headers();
    const range = request.headers.get('range');
    if (range) headers.set('range', range);
    return net.fetch(targetUrl, {
      method: request.method,
      headers,
    });
  });
}

function createWindow() {
  allowWindowClose = false;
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

  // Ask renderer before closing so user can save their project / auto-save session
  mainWindow.on('close', (e) => {
    if (!allowWindowClose && mainWindow && !mainWindow.isDestroyed()) {
      e.preventDefault();
      mainWindow.webContents.send('app:request-close');
    }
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

  ipcMain.handle('dialog:openSubtitle', async () => {
    const res = await dialog.showOpenDialog({
      title: 'Altyazı Dosyası İçe Aktar (.SRT / .VTT)',
      properties: ['openFile'],
      filters: [{ name: 'Altyazı Dosyaları', extensions: ['srt', 'vtt'] }],
    });
    if (res.canceled || !res.filePaths[0]) return null;
    const fp = res.filePaths[0];
    return {
      filePath: fp,
      name: path.basename(fp),
      content: fs.readFileSync(fp, 'utf-8'),
    };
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
  ipcMain.handle('media:createPreviewProxy', (_e, filePath: string, hasAudio = true) =>
    createPreviewProxy(filePath, hasAudio)
  );
  ipcMain.handle('sfx:materialize', (_e, sfxId: string) => materializeBuiltInSfx(sfxId));
  ipcMain.handle('sfx:preview', (_e, sfxId: string) => getBuiltInSfxPreview(sfxId));
  ipcMain.handle('ai:detectSilence', (_e, filePath: string, noiseDb: number, minDuration: number) =>
    detectSilence(filePath, noiseDb, minDuration)
  );
  ipcMain.handle('ai:generateTTS', (_e, text: string, voice: string, rate: number) =>
    generateWindowsTTS(text, voice, rate)
  );
  ipcMain.handle('ai:listVoices', () => listWindowsVoices());
  ipcMain.handle('ai:speechStatus', () => getSpeechEngineStatus());
  ipcMain.handle('ai:transcribe', async (_e, req: any) => {
    return transcribeMediaClip(req, (ev) => {
      mainWindow?.webContents.send('speech:progress', ev);
    });
  });
  ipcMain.handle('ai:transcribeTimeline', async (_e, req: any) => {
    return transcribeTimelineClips(req, (ev) => {
      mainWindow?.webContents.send('speech:progress', ev);
    });
  });
  ipcMain.handle('ai:cancelTranscribe', () => cancelSpeechTranscription());

  ipcMain.handle('project:save', (_e, filePath: string, content: string) => {
    fs.writeFileSync(filePath, content, 'utf-8');
    return true;
  });

  ipcMain.handle('project:read', (_e, filePath: string) => {
    const raw = fs.readFileSync(filePath, 'utf-8');
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed?.mediaAssets)) {
        for (const asset of parsed.mediaAssets) {
          if (asset && typeof asset.filePath === 'string' && fs.existsSync(asset.filePath)) {
            asset.url = buildLocalMediaUrl(asset.filePath);
          }
        }
        return JSON.stringify(parsed);
      }
    } catch {
      // fall back to raw content
    }
    return raw;
  });

  ipcMain.handle('session:saveAuto', (_e, content: string, meta: any) => saveAutoSession(content, meta));
  ipcMain.handle('session:loadLast', () => loadLastSession());
  ipcMain.handle('session:clearLast', () => clearLastSession());
  ipcMain.handle('prefs:get', () => getAppPreferences());
  ipcMain.handle('prefs:set', (_e, partial: any) => saveAppPreferences(partial));

  ipcMain.handle('app:confirmClose', () => {
    cancelActiveExport();
    cancelSpeechTranscription();
    allowWindowClose = true;
    mainWindow?.close();
  });

  ipcMain.handle('export:hwInfo', () => detectHardwareEncoders());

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
    } else if (action === 'close') {
      mainWindow.close();
    }
  });
}

app.whenReady().then(async () => {
  await startLocalMediaServer();
  registerLegacyMediaProtocol();
  registerIpcHandlers();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('before-quit', () => {
  allowWindowClose = true;
  stopLocalMediaServer();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
