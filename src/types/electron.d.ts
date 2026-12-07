import { ExportSettings } from './editor';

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
  saveProjectFile: (filePath: string, content: string) => Promise<boolean>;
  readProjectFile: (filePath: string) => Promise<string>;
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
