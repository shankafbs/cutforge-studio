import { contextBridge, ipcRenderer, webUtils } from 'electron';

contextBridge.exposeInMainWorld('cutforge', {
  openMediaDialog: () => ipcRenderer.invoke('dialog:openMedia'),
  openSubtitleDialog: () => ipcRenderer.invoke('dialog:openSubtitle'),
  openFontDialog: () => ipcRenderer.invoke('dialog:openFont'),
  listCustomFonts: () => ipcRenderer.invoke('fonts:list'),
  openLutDialog: () => ipcRenderer.invoke('dialog:openLut'),
  readLutFile: (filePath: string) => ipcRenderer.invoke('lut:read', filePath),
  materializeBuiltInLut: (presetId: string) => ipcRenderer.invoke('lut:materializeBuiltIn', presetId),
  saveProjectDialog: (defaultName: string) => ipcRenderer.invoke('dialog:saveProject', defaultName),
  openProjectDialog: () => ipcRenderer.invoke('dialog:openProject'),
  saveExportDialog: (defaultName: string, format: string) =>
    ipcRenderer.invoke('dialog:saveExport', defaultName, format),

  getPathForFile: (file: File) => webUtils.getPathForFile(file),

  probeMedia: (filePath: string) => ipcRenderer.invoke('media:probe', filePath),
  analyzeClipColor: (req: unknown) => ipcRenderer.invoke('media:analyzeColor', req),
  extractFilmstrip: (filePath: string, duration: number, count = 8) =>
    ipcRenderer.invoke('media:filmstrip', filePath, duration, count),
  createPreviewProxy: (filePath: string, hasAudio = true) =>
    ipcRenderer.invoke('media:createPreviewProxy', filePath, hasAudio),
  materializeSfx: (sfxId: string) => ipcRenderer.invoke('sfx:materialize', sfxId),
  previewSfx: (sfxId: string) => ipcRenderer.invoke('sfx:preview', sfxId),
  detectSilence: (filePath: string, noiseDb: number, minDuration: number) =>
    ipcRenderer.invoke('ai:detectSilence', filePath, noiseDb, minDuration),
  generateTTS: (text: string, voice: string, rate: number) =>
    ipcRenderer.invoke('ai:generateTTS', text, voice, rate),
  listVoices: () => ipcRenderer.invoke('ai:listVoices'),
  getSpeechStatus: () => ipcRenderer.invoke('ai:speechStatus'),
  transcribeClip: (req: unknown) => ipcRenderer.invoke('ai:transcribe', req),
  transcribeTimeline: (req: unknown) => ipcRenderer.invoke('ai:transcribeTimeline', req),
  cancelTranscribe: () => ipcRenderer.invoke('ai:cancelTranscribe'),
  onSpeechProgress: (cb: (event: any) => void) => {
    const listener = (_: Electron.IpcRendererEvent, data: any) => cb(data);
    ipcRenderer.on('speech:progress', listener);
    return () => ipcRenderer.removeListener('speech:progress', listener);
  },

  saveProjectFile: (filePath: string, content: string) =>
    ipcRenderer.invoke('project:save', filePath, content),
  readProjectFile: (filePath: string) => ipcRenderer.invoke('project:read', filePath),

  saveAutoSession: (content: string, meta: unknown) =>
    ipcRenderer.invoke('session:saveAuto', content, meta),
  loadLastSession: () => ipcRenderer.invoke('session:loadLast'),
  clearLastSession: () => ipcRenderer.invoke('session:clearLast'),
  getPreferences: () => ipcRenderer.invoke('prefs:get'),
  setPreferences: (partial: unknown) => ipcRenderer.invoke('prefs:set', partial),
  onRequestClose: (cb: () => void) => {
    const listener = () => cb();
    ipcRenderer.on('app:request-close', listener);
    return () => ipcRenderer.removeListener('app:request-close', listener);
  },
  confirmClose: () => ipcRenderer.invoke('app:confirmClose'),

  getHardwareEncoders: () => ipcRenderer.invoke('export:hwInfo'),
  exportVideo: (payload: unknown) => ipcRenderer.invoke('export:start', payload),
  cancelExport: () => ipcRenderer.invoke('export:cancel'),
  onExportProgress: (cb: (event: any) => void) => {
    const listener = (_: Electron.IpcRendererEvent, data: any) => cb(data);
    ipcRenderer.on('export:progress', listener);
    return () => ipcRenderer.removeListener('export:progress', listener);
  },

  getAppInfo: () => ipcRenderer.invoke('app:info'),
  openPathInExplorer: (filePath: string) => ipcRenderer.invoke('shell:showItem', filePath),
  saveSnapshot: (req: { dataUrl: string; defaultName?: string; alsoCopyToClipboard?: boolean }) =>
    ipcRenderer.invoke('snapshot:save', req),
  copySnapshot: (req: { dataUrl: string }) => ipcRenderer.invoke('snapshot:copy', req),
  windowControl: (action: 'minimize' | 'maximize' | 'close') =>
    ipcRenderer.invoke('window:control', action),
});
