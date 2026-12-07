export type MediaType = 'video' | 'audio' | 'image';
export type TrackType = 'video' | 'audio' | 'text' | 'effect';
export type ClipType = 'video' | 'audio' | 'image' | 'text' | 'sticker' | 'caption';

export interface AspectRatioPreset {
  id: string;
  label: string;
  width: number;
  height: number;
  ratioText: string;
}

export interface MediaAsset {
  id: string;
  name: string;
  type: MediaType;
  filePath: string;
  url: string; // media:// or blob: URL for preview
  duration: number; // seconds
  width?: number;
  height?: number;
  fps?: number;
  size: number;
  thumbnailUrl?: string;
  waveform?: number[]; // normalized 0..1 amplitude peaks
  hasAudio?: boolean;
}

export interface TransformSettings {
  x: number; // -100 to 100 (% of canvas)
  y: number; // -100 to 100 (% of canvas)
  scale: number; // 0.1 to 5.0
  rotation: number; // -360 to 360 deg
  opacity: number; // 0 to 1
  flipH: boolean;
  flipV: boolean;
  blendMode: GlobalCompositeOperation;
}

export interface ColorAdjustments {
  brightness: number; // -100 to 100
  contrast: number; // -100 to 100
  saturation: number; // -100 to 100
  exposure: number; // -100 to 100
  temperature: number; // -100 to 100 (warmth)
  hue: number; // -180 to 180
  blur: number; // 0 to 30
  vignette: number; // 0 to 100
  sharpen: number; // 0 to 100
}

export interface ChromaKeySettings {
  enabled: boolean;
  color: string; // hex e.g. #00ff00
  similarity: number; // 0 to 100
  smoothness: number; // 0 to 100
}

export interface AIBackgroundSettings {
  enabled: boolean;
  mode: 'remove' | 'blur' | 'color';
  blurAmount: number;
  bgColor: string;
  threshold: number; // 0 to 100
}

export interface AudioSettings {
  volume: number; // 0 to 2 (200%)
  muted: boolean;
  fadeIn: number; // seconds
  fadeOut: number; // seconds
  noiseReduction: boolean;
  pitch: number; // 0.5 to 2.0
}

export interface TextSettings {
  content: string;
  fontFamily: string;
  fontSize: number;
  fontWeight: 'normal' | 'bold' | '900';
  color: string;
  strokeColor: string;
  strokeWidth: number;
  shadowColor: string;
  shadowBlur: number;
  backgroundColor: string;
  backgroundOpacity: number;
  align: 'left' | 'center' | 'right';
  letterSpacing: number;
  animation: 'none' | 'fade' | 'pop' | 'slideUp' | 'typewriter' | 'karaoke' | 'bounce';
  karaokeHighlightColor?: string;
  stylePresetId?: string;
}

export interface TransitionSettings {
  id: string;
  name: string;
  duration: number; // seconds
}

export interface EffectItem {
  id: string;
  name: string;
  intensity: number; // 0 to 100
}

export interface TimelineClip {
  id: string;
  trackId: string;
  assetId?: string;
  type: ClipType;
  name: string;
  startTime: number; // position on timeline in seconds
  duration: number; // length on timeline in seconds
  sourceStart: number; // trim offset in source media in seconds
  sourceDuration: number; // total source length
  speed: number; // 0.25 to 8.0
  reversed: boolean;
  frozen: boolean;
  colorTag?: string;

  transform: TransformSettings;
  adjustments: ColorAdjustments;
  filterId: string | null;
  filterIntensity: number; // 0 to 100
  effects: EffectItem[];
  transitionIn: TransitionSettings | null;
  transitionOut: TransitionSettings | null;
  chromaKey: ChromaKeySettings;
  aiBackground: AIBackgroundSettings;
  audio: AudioSettings;
  text?: TextSettings;
}

export interface TimelineTrack {
  id: string;
  name: string;
  type: TrackType;
  muted: boolean;
  hidden: boolean;
  locked: boolean;
  height: number;
}

export interface AISettings {
  provider: 'gemini' | 'ollama';
  geminiApiKey: string;
  geminiModel: string;
  ollamaUrl: string;
  ollamaModel: string;
}

export interface ExportSettings {
  outputPath: string;
  format: 'mp4' | 'webm' | 'mov' | 'gif';
  resolution: '480p' | '720p' | '1080p' | '2k' | '4k';
  fps: 24 | 30 | 60;
  quality: 'low' | 'medium' | 'high' | 'ultra';
  codec: 'libx264' | 'libx265' | 'libvpx-vp9';
  includeAudio: boolean;
}

export interface EditorProject {
  id: string;
  name: string;
  aspectRatio: AspectRatioPreset;
  fps: number;
  backgroundColor: string;
  mediaAssets: MediaAsset[];
  tracks: TimelineTrack[];
  clips: TimelineClip[];
}

export type LeftTab =
  | 'media'
  | 'audio'
  | 'text'
  | 'stickers'
  | 'effects'
  | 'transitions'
  | 'filters'
  | 'ai';

export type InspectorTab = 'video' | 'audio' | 'text' | 'adjust' | 'speed';
