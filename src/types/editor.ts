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
  thumbnails?: string[]; // filmstrip thumbnails for timeline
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
  tint?: number; // -100 to 100 (green/magenta)
  highlights?: number; // -100 to 100
  shadows?: number; // -100 to 100
  fade?: number; // 0 to 100 (matte cinema lift)
  hue: number; // -180 to 180
  blur: number; // 0 to 30
  vignette: number; // 0 to 100
  sharpen: number; // 0 to 100
  grain?: number; // 0 to 100 (film grain)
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

export type VoiceEffectPreset =
  | 'none'
  | 'deep'
  | 'chipmunk'
  | 'robot'
  | 'megaphone'
  | 'echo'
  | 'demon'
  | 'helium'
  | 'radio'
  | 'podcast';

export interface AudioSettings {
  volume: number; // 0 to 3 (300% boost)
  muted: boolean;
  fadeIn: number; // seconds
  fadeOut: number; // seconds
  noiseReduction: boolean;
  pitch: number; // legacy multiplier (default 1)
  pitchSemitones?: number; // -12 to +12 semitones
  preservesPitch?: boolean; // default true (keep natural pitch when speed changes)
  voiceEffect?: VoiceEffectPreset;
  eqBass?: number; // -12 to +12 dB
  eqMid?: number; // -12 to +12 dB
  eqTreble?: number; // -12 to +12 dB
  pan?: number; // -1 (left) to +1 (right)
  autoNormalize?: boolean; // broadcast loudness normalization
}

export type TextEntranceAnimation =
  | 'none'
  | 'fade'
  | 'pop'
  | 'elasticPop'
  | 'slideUp'
  | 'slideDown'
  | 'slideLeft'
  | 'slideRight'
  | 'flyInLeft'
  | 'flyInRight'
  | 'wipeRight'
  | 'wipeLeft'
  | 'zoomIn'
  | 'blurIn'
  | 'spinIn'
  | 'typewriter'
  | 'karaoke'
  | 'bounce'
  | 'glitch'
  | 'cinematic';

export type TextExitAnimation =
  | 'none'
  | 'fade'
  | 'wipeRight'
  | 'wipeLeft'
  | 'wipeUp'
  | 'flyOutUp'
  | 'flyOutRight'
  | 'flyOutLeft'
  | 'slideDown'
  | 'dropOut'
  | 'zoomOut'
  | 'zoomBurstOut'
  | 'blurOut'
  | 'spinOut'
  | 'glitchOut'
  | 'typewriterErase';

export type TextLoopAnimation =
  | 'none'
  | 'pulse'
  | 'float'
  | 'shake'
  | 'wave'
  | 'flicker'
  | 'rainbow';

export type TextEffectPresetId =
  | 'none'
  | 'neon_cyan'
  | 'neon_pink'
  | 'gold_3d'
  | 'fire_glow'
  | 'cinema_yellow'
  | 'cinema_white'
  | 'comic_pop'
  | 'retro_shadow'
  | 'cyber_gradient'
  | 'glass_box'
  | 'outline_double';

export interface TextSettings {
  content: string;
  fontFamily: string;
  fontFilePath?: string; // Optional custom .ttf/.otf file path for FFmpeg drawtext parity
  fontSize: number;
  fontWeight: 'normal' | 'bold' | '900';
  italic?: boolean;
  uppercase?: boolean;
  color: string;
  gradientColors?: [string, string] | null;
  strokeColor: string;
  strokeWidth: number;
  shadowColor: string;
  shadowBlur: number;
  shadowOffsetX?: number;
  shadowOffsetY?: number;
  glowColor?: string;
  glowIntensity?: number;
  backgroundColor: string;
  backgroundOpacity: number;
  boxRadius?: number;
  boxPadding?: number;
  align: 'left' | 'center' | 'right';
  letterSpacing: number;
  animation: TextEntranceAnimation;
  exitAnimation?: TextExitAnimation;
  loopAnimation?: TextLoopAnimation;
  transitionDuration?: number; // seconds (0.15..1.5)
  karaokeHighlightColor?: string;
  stylePresetId?: string;
  effectPreset?: TextEffectPresetId;
}

export interface CropSettings {
  top: number; // 0 to 45 (%)
  bottom: number; // 0 to 45 (%)
  left: number; // 0 to 45 (%)
  right: number; // 0 to 45 (%)
}

export interface LutSettings {
  name: string;
  filePath: string; // disk path to .cube file
  intensity: number; // 0 to 100 (%)
}

export interface CustomFontItem {
  id: string;
  name: string;
  family: string;
  filePath: string;
  url: string;
}

export type StartupBehavior = 'ask' | 'auto_resume' | 'new';

export interface TransitionSettings {
  id: string;
  name: string;
  duration: number; // seconds
  mode?: 'edge' | 'seam'; // 'seam' = true A->B transition bridging two adjacent clips
}

export interface EffectItem {
  id: string;
  name: string;
  intensity: number; // 0 to 100
}

export interface KeyframeItem {
  id: string;
  time: number; // local time in clip (seconds)
  x: number;
  y: number;
  scale: number;
  rotation: number;
  opacity: number;
}

export type MaskShape = 'none' | 'circle' | 'rect' | 'letterbox' | 'splitH' | 'splitV';

export interface MaskSettings {
  shape: MaskShape;
  scale: number; // 20..100 (%)
  roundness: number; // 0..100 (%)
  invert: boolean;
}

export interface TimelineMarker {
  id: string;
  time: number;
  label: string;
  color: string;
}

export type CanvasBackgroundMode = 'black' | 'blur' | 'color' | 'gradient';

export interface TimelineClip {
  id: string;
  trackId: string;
  assetId?: string;
  sourceFilePath?: string; // persisted disk path fallback if media bin entry is deleted or re-imported
  type: ClipType;
  name: string;
  startTime: number; // position on timeline in seconds
  duration: number; // length on timeline in seconds
  sourceStart: number; // trim offset in source media in seconds
  sourceDuration: number; // total source length
  speed: number; // 0.25 to 8.0
  reversed: boolean;
  frozen: boolean;
  disabled?: boolean;
  groupId?: string | null;
  colorTag?: string;

  transform: TransformSettings;
  crop?: CropSettings;
  keyframes?: KeyframeItem[];
  mask?: MaskSettings;
  adjustments: ColorAdjustments;
  lut?: LutSettings | null;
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
  groqApiKey?: string;
  deepgramApiKey?: string;
  openaiApiKey?: string;
  ollamaUrl: string;
  ollamaModel: string;
}

export interface ExportSettings {
  outputPath: string;
  platformPresetId?: string;
  format: 'mp4' | 'mov';
  resolution: '1080p' | '2k' | '4k';
  customWidth?: number;
  customHeight?: number;
  fps: 24 | 30 | 60;
  quality: 'high' | 'ultra' | 'master';
  codec: 'libx264' | 'libx265';
  audioBitrate: '256k' | '320k';
  includeAudio: boolean;
  useHardwareAccel?: boolean;
}

export interface ExportPlatformPreset {
  id: string;
  name: string;
  subtitle: string;
  badge: string;
  accentColor: string;
  aspectRatioId: string;
  width: number;
  height: number;
  resolution: ExportSettings['resolution'];
  fps: ExportSettings['fps'];
  format: ExportSettings['format'];
  codec: ExportSettings['codec'];
  quality: ExportSettings['quality'];
  audioBitrate: ExportSettings['audioBitrate'];
  estMbps: number;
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
