import { ExportSettings, StartupBehavior } from './editor';

export interface ProbedMedia {
  filePath: string;
  name: string;
  type: 'video' | 'audio' | 'image';
  url: string;
  duration: number;
  width?: number;
  height?: number;
  fps?: number;
  size: number;
  hasAudio?: boolean;
  waveform?: number[];
  thumbnailUrl?: string;
}

export interface SilenceInterval {
  start: number;
  end: number;
  duration: number;
}

export interface ExportProgressEvent {
  percent: number;
  timeText: string;
  status: string;
}

export interface SpeechProgressEvent {
  stage: 'extracting' | 'downloading' | 'transcribing' | 'done';
  percent: number;
  message: string;
}

export interface TranscribedSegment {
  start: number;
  end: number;
  text: string;
}

export interface AutoSessionMeta {
  projectName: string;
  savedAt: string;
  clipCount: number;
  assetCount: number;
  projectFilePath?: string | null;
}

export interface CutForgeAPI {
  openMediaDialog: () => Promise<string[]>;
  saveProjectDialog: (defaultName: string) => Promise<string | null>;
  openProjectDialog: () => Promise<string | null>;
  saveExportDialog: (defaultName: string, format: string) => Promise<string | null>;
  getPathForFile?: (file: File) => string;
  probeMedia: (filePath: string) => Promise<ProbedMedia>;
  extractFilmstrip: (filePath: string, duration: number, count?: number) => Promise<string[]>;
  createPreviewProxy: (filePath: string, hasAudio?: boolean) => Promise<string>;
  materializeSfx: (sfxId: string) => Promise<ProbedMedia>;
  detectSilence: (filePath: string, noiseDb: number, minDuration: number) => Promise<SilenceInterval[]>;
  generateTTS: (text: string, voice: string, rate: number) => Promise<ProbedMedia>;
  listVoices: () => Promise<string[]>;
  getSpeechStatus: () => Promise<{
    whisperAvailable: boolean;
    baseModelDownloaded: boolean;
    smallModelDownloaded: boolean;
    modelsDir: string;
  }>;
  transcribeClip: (req: {
    filePath: string;
    sourceStart: number;
    clipDuration: number;
    clipStartTime: number;
    speed: number;
    language?: string;
    model?: 'base' | 'small';
    provider?: 'whisper' | 'gemini';
    geminiApiKey?: string;
    geminiModel?: string;
  }) => Promise<{ segments: TranscribedSegment[]; engine: string; audioPeakDb?: number; diagnostic?: string }>;
  onSpeechProgress: (cb: (event: SpeechProgressEvent) => void) => () => void;
  saveProjectFile: (filePath: string, content: string) => Promise<boolean>;
  readProjectFile: (filePath: string) => Promise<string>;
  saveAutoSession: (
    content: string,
    meta: Omit<AutoSessionMeta, 'savedAt'>
  ) => Promise<AutoSessionMeta>;
  loadLastSession: () => Promise<{ meta: AutoSessionMeta; content: string } | null>;
  clearLastSession: () => Promise<boolean>;
  getPreferences: () => Promise<{ startupBehavior: StartupBehavior }>;
  setPreferences: (partial: { startupBehavior?: StartupBehavior }) => Promise<{ startupBehavior: StartupBehavior }>;
  onRequestClose: (cb: () => void) => () => void;
  confirmClose: () => Promise<void>;
  exportVideo: (payload: {
    project: unknown;
    settings: ExportSettings;
  }) => Promise<{ success: boolean; outputPath?: string; error?: string }>;
  cancelExport: () => Promise<void>;
  onExportProgress: (cb: (event: ExportProgressEvent) => void) => () => void;
  getAppInfo: () => Promise<{ version: string; ffmpegPath: string; ffmpegAvailable: boolean; isPortable: boolean }>;
  openPathInExplorer: (filePath: string) => Promise<void>;
  windowControl: (action: 'minimize' | 'maximize' | 'close') => Promise<void>;
}

declare global {
  interface Window {
    cutforge?: CutForgeAPI;
  }
}
