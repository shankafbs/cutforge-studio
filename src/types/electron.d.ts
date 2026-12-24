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

export interface HardwareEncoderInfo {
  h264: string | null; // e.g. 'h264_nvenc' | 'h264_qsv' | 'h264_amf'
  hevc: string | null; // e.g. 'hevc_nvenc' | 'hevc_qsv' | 'hevc_amf'
  vendor: 'nvidia' | 'intel' | 'amd' | 'cpu';
  label: string;
}

export interface CutForgeAPI {
  openMediaDialog: () => Promise<string[]>;
  openSubtitleDialog?: () => Promise<{ filePath: string; content: string; name: string } | null>;
  openFontDialog?: () => Promise<{ id: string; name: string; family: string; filePath: string; url: string } | null>;
  listCustomFonts?: () => Promise<Array<{ id: string; name: string; family: string; filePath: string; url: string }>>;
  openLutDialog?: () => Promise<{ name: string; filePath: string; content: string } | null>;
  readLutFile?: (filePath: string) => Promise<{ name: string; filePath: string; content: string } | null>;
  materializeBuiltInLut?: (presetId: string) => Promise<{ name: string; filePath: string; content: string }>;
  saveProjectDialog: (defaultName: string) => Promise<string | null>;
  openProjectDialog: () => Promise<string | null>;
  saveExportDialog: (defaultName: string, format: string) => Promise<string | null>;
  getPathForFile?: (file: File) => string;
  probeMedia: (filePath: string) => Promise<ProbedMedia>;
  analyzeClipColor?: (req: {
    filePath: string;
    sourceStart?: number;
    duration?: number;
    isImage?: boolean;
  }) => Promise<{
    meanR: number;
    meanG: number;
    meanB: number;
    meanLuma: number;
    lumaStd: number;
    p10Luma: number;
    p90Luma: number;
    meanSat: number;
    warmth: number;
    greenTint: number;
    dominantHex: string;
    sampleCount: number;
  }>;
  extractFilmstrip: (filePath: string, duration: number, count?: number) => Promise<string[]>;
  createPreviewProxy: (filePath: string, hasAudio?: boolean) => Promise<string>;
  materializeSfx: (sfxId: string) => Promise<ProbedMedia>;
  previewSfx?: (sfxId: string) => Promise<{ url: string; realAudio: boolean }>;
  detectSilence: (filePath: string, noiseDb: number, minDuration: number) => Promise<SilenceInterval[]>;
  generateTTS: (text: string, voice: string, rate: number) => Promise<ProbedMedia>;
  listVoices: () => Promise<string[]>;
  getSpeechStatus: () => Promise<{
    whisperAvailable: boolean;
    baseModelDownloaded: boolean;
    smallModelDownloaded: boolean;
    turboModelDownloaded?: boolean;
    modelsDir: string;
  }>;
  transcribeClip: (req: {
    filePath: string;
    sourceStart: number;
    clipDuration: number;
    clipStartTime: number;
    speed: number;
    language?: string;
    model?: 'base' | 'small' | 'turbo';
    provider?: 'whisper' | 'gemini' | 'groq' | 'openai' | 'deepgram';
    geminiApiKey?: string;
    geminiModel?: string;
    groqApiKey?: string;
    deepgramApiKey?: string;
    openaiApiKey?: string;
  }) => Promise<{ segments: TranscribedSegment[]; engine: string; audioPeakDb?: number; diagnostic?: string }>;
  transcribeTimeline?: (req: {
    clips: Array<{
      filePath: string;
      name?: string;
      sourceStart: number;
      clipDuration: number;
      clipStartTime: number;
      speed: number;
      volume?: number;
      reversed?: boolean;
    }>;
    language?: string;
    model?: 'base' | 'small' | 'turbo';
    provider?: 'whisper' | 'gemini' | 'groq' | 'openai' | 'deepgram';
    geminiApiKey?: string;
    geminiModel?: string;
    groqApiKey?: string;
    deepgramApiKey?: string;
    openaiApiKey?: string;
  }) => Promise<{ segments: TranscribedSegment[]; engine: string; audioPeakDb?: number; diagnostic?: string }>;
  cancelTranscribe?: () => Promise<boolean>;
  onSpeechProgress: (cb: (event: SpeechProgressEvent) => void) => () => void;
  saveProjectFile: (filePath: string, content: string) => Promise<boolean>;
  readProjectFile: (filePath: string) => Promise<string>;
  saveAutoSession: (
    content: string,
    meta: Omit<AutoSessionMeta, 'savedAt'>
  ) => Promise<AutoSessionMeta>;
  loadLastSession: () => Promise<{ meta: AutoSessionMeta; content: string } | null>;
  clearLastSession: () => Promise<boolean>;
  getPreferences: () => Promise<{
    startupBehavior: StartupBehavior;
    theme?: 'standart' | 'gece' | 'gunduz' | 'premiere' | 'capcut' | 'davinci';
  }>;
  setPreferences: (partial: {
    startupBehavior?: StartupBehavior;
    theme?: 'standart' | 'gece' | 'gunduz' | 'premiere' | 'capcut' | 'davinci';
  }) => Promise<{
    startupBehavior: StartupBehavior;
    theme?: 'standart' | 'gece' | 'gunduz' | 'premiere' | 'capcut' | 'davinci';
  }>;
  onRequestClose: (cb: () => void) => () => void;
  confirmClose: () => Promise<void>;
  getHardwareEncoders?: () => Promise<HardwareEncoderInfo>;
  exportVideo: (payload: {
    project: unknown;
    settings: ExportSettings;
  }) => Promise<{ success: boolean; outputPath?: string; encoderUsed?: string; elapsedSec?: number; error?: string }>;
  cancelExport: () => Promise<void>;
  onExportProgress: (cb: (event: ExportProgressEvent) => void) => () => void;
  getAppInfo: () => Promise<{ version: string; ffmpegPath: string; ffmpegAvailable: boolean; isPortable: boolean }>;
  openPathInExplorer: (filePath: string) => Promise<void>;
  saveSnapshot?: (req: {
    dataUrl: string;
    defaultName?: string;
    alsoCopyToClipboard?: boolean;
  }) => Promise<{ canceled: boolean; filePath?: string; copiedToClipboard?: boolean }>;
  copySnapshot?: (req: { dataUrl: string }) => Promise<{ ok: boolean }>;
  windowControl: (action: 'minimize' | 'maximize' | 'close') => Promise<void>;
}

declare global {
  interface Window {
    cutforge?: CutForgeAPI;
  }
}
