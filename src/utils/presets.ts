import { AspectRatioPreset, ColorAdjustments, ExportPlatformPreset, TextSettings, TransformSettings } from '../types/editor';

export const ASPECT_RATIOS: AspectRatioPreset[] = [
  { id: '16:9', label: '16:9 YouTube / Yatay', width: 1920, height: 1080, ratioText: '16:9' },
  { id: '9:16', label: '9:16 TikTok / Reels / Shorts', width: 1080, height: 1920, ratioText: '9:16' },
  { id: '1:1', label: '1:1 Instagram Kare', width: 1080, height: 1080, ratioText: '1:1' },
  { id: '4:5', label: '4:5 Dikey Gönderi', width: 1080, height: 1350, ratioText: '4:5' },
  { id: '21:9', label: '21:9 Sinematik', width: 2560, height: 1080, ratioText: '21:9' },
];

export const EXPORT_PLATFORM_PRESETS: ExportPlatformPreset[] = [
  {
    id: 'instagram_reels',
    name: 'Instagram Reels',
    subtitle: '1080×1920 • 9:16 Dikey • Sıfır Sıkıştırma Kaybı',
    badge: 'REELS HD',
    accentColor: '#e1306c',
    aspectRatioId: '9:16',
    width: 1080,
    height: 1920,
    resolution: '1080p',
    fps: 60,
    format: 'mp4',
    codec: 'libx264',
    quality: 'ultra',
    audioBitrate: '320k',
    estMbps: 18,
  },
  {
    id: 'tiktok_pro',
    name: 'TikTok Pro HD',
    subtitle: '1080×1920 • 9:16 • 60 FPS BT.709 Keskin',
    badge: 'TIKTOK 60',
    accentColor: '#00f2ea',
    aspectRatioId: '9:16',
    width: 1080,
    height: 1920,
    resolution: '1080p',
    fps: 60,
    format: 'mp4',
    codec: 'libx264',
    quality: 'ultra',
    audioBitrate: '320k',
    estMbps: 18,
  },
  {
    id: 'youtube_shorts',
    name: 'YouTube Shorts',
    subtitle: '1080×1920 • 9:16 • 60 FPS Yüksek Bitrate',
    badge: 'SHORTS',
    accentColor: '#ff0033',
    aspectRatioId: '9:16',
    width: 1080,
    height: 1920,
    resolution: '1080p',
    fps: 60,
    format: 'mp4',
    codec: 'libx264',
    quality: 'ultra',
    audioBitrate: '320k',
    estMbps: 20,
  },
  {
    id: 'youtube_4k',
    name: 'YouTube 4K Ultra HD',
    subtitle: '3840×2160 • 16:9 • 60 FPS Stüdyo Ultra',
    badge: '4K 60FPS',
    accentColor: '#ff2e2e',
    aspectRatioId: '16:9',
    width: 3840,
    height: 2160,
    resolution: '4k',
    fps: 60,
    format: 'mp4',
    codec: 'libx264',
    quality: 'ultra',
    audioBitrate: '320k',
    estMbps: 48,
  },
  {
    id: 'youtube_1080p',
    name: 'YouTube Full HD Pro',
    subtitle: '1920×1080 • 16:9 • 60 FPS H.264 High',
    badge: '1080P PRO',
    accentColor: '#ff5252',
    aspectRatioId: '16:9',
    width: 1920,
    height: 1080,
    resolution: '1080p',
    fps: 60,
    format: 'mp4',
    codec: 'libx264',
    quality: 'high',
    audioBitrate: '320k',
    estMbps: 16,
  },
  {
    id: 'instagram_post',
    name: 'Instagram Gönderi 4:5',
    subtitle: '1080×1350 • 4:5 Akış • Kristal Netlik',
    badge: '4:5 FEED',
    accentColor: '#c13584',
    aspectRatioId: '4:5',
    width: 1080,
    height: 1350,
    resolution: '1080p',
    fps: 30,
    format: 'mp4',
    codec: 'libx264',
    quality: 'ultra',
    audioBitrate: '320k',
    estMbps: 14,
  },
  {
    id: 'cinema_4k_master',
    name: '4K Master Arşiv (MOV)',
    subtitle: '3840×2160 • H.265 HEVC • Kayıpsıza Yakın',
    badge: 'MASTER',
    accentColor: '#a855f7',
    aspectRatioId: '16:9',
    width: 3840,
    height: 2160,
    resolution: '4k',
    fps: 60,
    format: 'mov',
    codec: 'libx265',
    quality: 'master',
    audioBitrate: '320k',
    estMbps: 55,
  },
];

export const DEFAULT_TRANSFORM: TransformSettings = {
  x: 0,
  y: 0,
  scale: 1,
  rotation: 0,
  opacity: 1,
  flipH: false,
  flipV: false,
  blendMode: 'source-over',
};

export const DEFAULT_ADJUSTMENTS: ColorAdjustments = {
  brightness: 0,
  contrast: 0,
  saturation: 0,
  exposure: 0,
  temperature: 0,
  hue: 0,
  blur: 0,
  vignette: 0,
  sharpen: 0,
};

export const DEFAULT_MASK = {
  shape: 'none' as const,
  scale: 80,
  roundness: 18,
  invert: false,
};

export const FONT_OPTIONS: { id: string; label: string }[] = [
  { id: 'Inter, Segoe UI, sans-serif', label: 'Inter (Modern Sans)' },
  { id: 'Impact, Arial Black, sans-serif', label: 'Impact (Fragman / Viral)' },
  { id: 'Georgia, Times New Roman, serif', label: 'Georgia (Sinematik Serif)' },
  { id: 'Trebuchet MS, Segoe UI, sans-serif', label: 'Trebuchet (Temiz Ekran)' },
  { id: 'Courier New, monospace', label: 'Courier (Daktilo / Kod)' },
  { id: 'Arial Black, sans-serif', label: 'Arial Black (Kalın Başlık)' },
];

export const CANVAS_GRADIENTS: { id: string; label: string; css: string; colors: [string, string] }[] = [
  { id: 'midnight', label: 'Gece Mavisi', css: 'linear-gradient(135deg, #0f172a, #1e1b4b)', colors: ['#0f172a', '#1e1b4b'] },
  { id: 'cyber', label: 'Siber Neon', css: 'linear-gradient(135deg, #083344, #3b0764)', colors: ['#083344', '#3b0764'] },
  { id: 'sunset', label: 'Gün Batımı', css: 'linear-gradient(135deg, #7c2d12, #831843)', colors: ['#7c2d12', '#831843'] },
  { id: 'emerald', label: 'Zümrüt', css: 'linear-gradient(135deg, #064e3b, #0f172a)', colors: ['#064e3b', '#0f172a'] },
  { id: 'crimson', label: 'Sinema Kırmızı', css: 'linear-gradient(135deg, #450a0a, #09090b)', colors: ['#450a0a', '#09090b'] },
];

export interface MotionKeyframePreset {
  id: string;
  name: string;
  description: string;
  start: { x: number; y: number; scale: number; rotation: number; opacity: number };
  end: { x: number; y: number; scale: number; rotation: number; opacity: number };
}

export const MOTION_KEYFRAME_PRESETS: MotionKeyframePreset[] = [
  {
    id: 'ken_burns_in',
    name: 'Yavaş Yakınlaş (Ken Burns)',
    description: '100% → 118% yumuşak sinematik yakınlaşma',
    start: { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 },
    end: { x: 0, y: 0, scale: 1.18, rotation: 0, opacity: 1 },
  },
  {
    id: 'ken_burns_out',
    name: 'Yavaş Uzaklaş',
    description: '120% → 100% geri çekilme',
    start: { x: 0, y: 0, scale: 1.2, rotation: 0, opacity: 1 },
    end: { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 },
  },
  {
    id: 'pan_left_right',
    name: 'Soldan Sağa Pan',
    description: 'Sinematik kamera kaydırma',
    start: { x: -6, y: 0, scale: 1.14, rotation: 0, opacity: 1 },
    end: { x: 6, y: 0, scale: 1.14, rotation: 0, opacity: 1 },
  },
  {
    id: 'pan_right_left',
    name: 'Sağdan Sola Pan',
    description: 'Ters yönlü kamera kaydırma',
    start: { x: 6, y: 0, scale: 1.14, rotation: 0, opacity: 1 },
    end: { x: -6, y: 0, scale: 1.14, rotation: 0, opacity: 1 },
  },
  {
    id: 'dramatic_reveal',
    name: 'Sinematik Açılış',
    description: 'Opaklık 0 → 100% + hafif zoom',
    start: { x: 0, y: 3, scale: 1.12, rotation: 0, opacity: 0 },
    end: { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 },
  },
  {
    id: 'dynamic_tilt',
    name: 'Dinamik Eğim & Zoom',
    description: 'Aksiyon / fragman kamera eğimi',
    start: { x: 0, y: 0, scale: 1.05, rotation: -3, opacity: 1 },
    end: { x: 0, y: 0, scale: 1.22, rotation: 3, opacity: 1 },
  },
];

export const DEFAULT_TEXT: TextSettings = {
  content: 'Metin Ekle',
  fontFamily: 'Inter, Segoe UI, sans-serif',
  fontSize: 64,
  fontWeight: 'bold',
  color: '#ffffff',
  strokeColor: '#000000',
  strokeWidth: 4,
  shadowColor: 'rgba(0,0,0,0.65)',
  shadowBlur: 12,
  backgroundColor: '#000000',
  backgroundOpacity: 0,
  align: 'center',
  letterSpacing: 0,
  animation: 'fade',
  exitAnimation: 'fade',
  transitionDuration: 0.4,
  karaokeHighlightColor: '#00e5ff',
};

export interface FilterPreset {
  id: string;
  name: string;
  category: string;
  cssFilter: string;
  ffmpegFilter: string;
  previewGradient: string;
}

export const FILTER_PRESETS: FilterPreset[] = [
  {
    id: 'none',
    name: 'Orijinal',
    category: 'Temel',
    cssFilter: 'none',
    ffmpegFilter: '',
    previewGradient: 'linear-gradient(135deg, #2a2d35, #1b1d22)',
  },
  {
    id: 'cinematic',
    name: 'Sinematik Teal & Orange',
    category: 'Sinema',
    cssFilter: 'contrast(1.18) saturate(1.22) sepia(0.12) hue-rotate(-6deg)',
    ffmpegFilter: 'eq=contrast=1.18:saturation=1.22,colorbalance=rs=0.06:bs=-0.06',
    previewGradient: 'linear-gradient(135deg, #0f4c5c, #e36414)',
  },
  {
    id: 'vivid',
    name: 'Canlı Pro',
    category: 'Renk',
    cssFilter: 'saturate(1.45) contrast(1.12) brightness(1.04)',
    ffmpegFilter: 'eq=saturation=1.45:contrast=1.12:brightness=0.04',
    previewGradient: 'linear-gradient(135deg, #ff007f, #00e5ff)',
  },
  {
    id: 'noir',
    name: 'Siyah Beyaz Noir',
    category: 'Mono',
    cssFilter: 'grayscale(1) contrast(1.35) brightness(0.95)',
    ffmpegFilter: 'hue=s=0,eq=contrast=1.35:brightness=-0.05',
    previewGradient: 'linear-gradient(135deg, #111111, #777777)',
  },
  {
    id: 'vintage',
    name: 'Retro Film 1998',
    category: 'Retro',
    cssFilter: 'sepia(0.38) contrast(1.08) brightness(0.96) saturate(0.88)',
    ffmpegFilter: 'colorchannelmixer=.393:.769:.189:0:.349:.686:.168:0:.272:.534:.131,eq=contrast=1.08',
    previewGradient: 'linear-gradient(135deg, #7f5539, #ddb892)',
  },
  {
    id: 'cyberpunk',
    name: 'Cyberpunk Neon',
    category: 'Stil',
    cssFilter: 'contrast(1.25) saturate(1.55) hue-rotate(15deg)',
    ffmpegFilter: 'eq=contrast=1.25:saturation=1.55,hue=h=15',
    previewGradient: 'linear-gradient(135deg, #7209b7, #00f5d4)',
  },
  {
    id: 'warm_sunset',
    name: 'Altın Saat',
    category: 'Doğa',
    cssFilter: 'sepia(0.22) saturate(1.3) brightness(1.05) hue-rotate(-10deg)',
    ffmpegFilter: 'eq=saturation=1.3:brightness=0.05,colorbalance=rs=0.12:gs=0.04:bs=-0.1',
    previewGradient: 'linear-gradient(135deg, #f77f00, #fcbf49)',
  },
  {
    id: 'cold_arctic',
    name: 'Soğuk Nordik',
    category: 'Sinema',
    cssFilter: 'saturate(0.85) contrast(1.15) hue-rotate(175deg) saturate(0.4) hue-rotate(-175deg)',
    ffmpegFilter: 'eq=saturation=0.85:contrast=1.15,colorbalance=rs=-0.08:bs=0.12',
    previewGradient: 'linear-gradient(135deg, #1d3557, #a8dadc)',
  },
  {
    id: 'matte_fade',
    name: 'Mat Pastel',
    category: 'Estetik',
    cssFilter: 'contrast(0.88) brightness(1.08) saturate(0.9)',
    ffmpegFilter: 'eq=contrast=0.88:brightness=0.08:saturation=0.9',
    previewGradient: 'linear-gradient(135deg, #8d99ae, #edf2f4)',
  },
  {
    id: 'hdr_punch',
    name: 'HDR Keskin',
    category: 'Pro',
    cssFilter: 'contrast(1.3) saturate(1.32) brightness(1.02)',
    ffmpegFilter: 'eq=contrast=1.3:saturation=1.32:brightness=0.02,unsharp=5:5:1.0:5:5:0.0',
    previewGradient: 'linear-gradient(135deg, #00b4d8, #03045e)',
  },
];

export interface EffectPreset {
  id: string;
  name: string;
  category: string;
  badge?: string;
  previewColor: string;
}

export const EFFECT_PRESETS: EffectPreset[] = [
  { id: 'glitch', name: 'RGB Glitch', category: 'Trend', badge: 'PRO', previewColor: '#ff006e' },
  { id: 'vhs', name: 'VHS Kaset', category: 'Retro', previewColor: '#8338ec' },
  { id: 'shake', name: 'Kamera Sarsıntısı', category: 'Aksiyon', badge: 'PRO', previewColor: '#fb5607' },
  { id: 'zoom_pulse', name: 'Ritim Zoom', category: 'Müzik', previewColor: '#00bbf9' },
  { id: 'flash', name: 'Flaş Patlaması', category: 'Geçiş', previewColor: '#fee440' },
  { id: 'bloom', name: 'Rüya Parıltısı', category: 'Sinema', badge: 'PRO', previewColor: '#f15bb5' },
  { id: 'chromatic', name: 'Kromatik Sapma', category: 'Trend', previewColor: '#00f5d4' },
  { id: 'film_grain', name: 'Film Greni', category: 'Sinema', previewColor: '#6c757d' },
  { id: 'vignette_dark', name: 'Sinematik Vinyet', category: 'Sinema', previewColor: '#212529' },
  { id: 'pixelate', name: '8-Bit Mozaik', category: 'Eğlence', previewColor: '#3a86ff' },
];

export interface TransitionPreset {
  id: string;
  name: string;
  category: string;
  defaultDuration: number;
  icon: string;
}

export const TRANSITION_PRESETS: TransitionPreset[] = [
  { id: 'fade', name: 'Fade In / Fade Out', category: 'Temel', defaultDuration: 0.7, icon: '◐' },
  { id: 'dip_black', name: 'Siyaha Kararma', category: 'Sinema', defaultDuration: 0.8, icon: '●' },
  { id: 'flash_white', name: 'Beyaz Flaş', category: 'Trend', defaultDuration: 0.45, icon: '✦' },
  { id: 'dissolve', name: 'Yumuşak Erime', category: 'Temel', defaultDuration: 0.75, icon: '◈' },
  { id: 'blur', name: 'Bulanık Geçiş', category: 'Sinema', defaultDuration: 0.65, icon: '◎' },
  { id: 'slide_left', name: 'Sola Kaydır', category: 'Hareket', defaultDuration: 0.5, icon: '←' },
  { id: 'slide_right', name: 'Sağa Kaydır', category: 'Hareket', defaultDuration: 0.5, icon: '→' },
  { id: 'slide_up', name: 'Yukarı Kaydır', category: 'Hareket', defaultDuration: 0.5, icon: '↑' },
  { id: 'slide_down', name: 'Aşağı Kaydır', category: 'Hareket', defaultDuration: 0.5, icon: '↓' },
  { id: 'zoom_in', name: 'Yakınlaş (Zoom In)', category: 'Dinamik', defaultDuration: 0.55, icon: '⊕' },
  { id: 'zoom_out', name: 'Uzaklaş (Zoom Out)', category: 'Dinamik', defaultDuration: 0.55, icon: '⊖' },
  { id: 'wipe_left', name: 'Süpürme (Sol)', category: 'Klasik', defaultDuration: 0.6, icon: '◧' },
  { id: 'wipe_right', name: 'Süpürme (Sağ)', category: 'Klasik', defaultDuration: 0.6, icon: '◨' },
  { id: 'spin', name: 'Dönerek Geçiş', category: 'Dinamik', defaultDuration: 0.55, icon: '↻' },
];

export interface TextStylePreset {
  id: string;
  name: string;
  badge?: string;
  settings: Partial<TextSettings>;
}

export const TEXT_STYLE_PRESETS: TextStylePreset[] = [
  {
    id: 'capcut_viral',
    name: 'Viral Reels Karaoke',
    badge: 'POPÜLER',
    settings: {
      content: 'VİRAL ALTYAZI',
      fontFamily: 'Impact, Arial Black, sans-serif',
      fontSize: 74,
      fontWeight: '900',
      color: '#ffffff',
      strokeColor: '#000000',
      strokeWidth: 8,
      shadowColor: 'rgba(0,0,0,0.85)',
      shadowBlur: 14,
      animation: 'karaoke',
      exitAnimation: 'fade',
      karaokeHighlightColor: '#ffe600',
    },
  },
  {
    id: 'trailer_title',
    name: 'Sinema Fragman Başlığı',
    badge: 'SİNEMA',
    settings: {
      content: 'YAKINDA SİNEMALARDA',
      fontFamily: 'Georgia, Times New Roman, serif',
      fontSize: 66,
      fontWeight: 'bold',
      color: '#f8fafc',
      strokeWidth: 0,
      shadowColor: 'rgba(0,0,0,0.9)',
      shadowBlur: 22,
      letterSpacing: 10,
      animation: 'cinematic',
      exitAnimation: 'fade',
      transitionDuration: 0.9,
    },
  },
  {
    id: 'lower_third',
    name: 'Alt Bant (Lower Third)',
    badge: 'CLIPCHAMP',
    settings: {
      content: 'AD SOYAD • YÖNETMEN',
      fontFamily: 'Inter, Segoe UI, sans-serif',
      fontSize: 40,
      fontWeight: 'bold',
      color: '#ffffff',
      strokeWidth: 0,
      backgroundColor: '#0ea5e9',
      backgroundOpacity: 0.9,
      align: 'left',
      animation: 'slideLeft',
      exitAnimation: 'slideDown',
    },
  },
  {
    id: 'neon_cyan',
    name: 'Neon Siber',
    badge: 'PRO',
    settings: {
      content: 'NEON BAŞLIK',
      fontFamily: 'Impact, Arial Black, sans-serif',
      fontSize: 70,
      fontWeight: '900',
      color: '#00f5d4',
      strokeColor: '#0a192f',
      strokeWidth: 4,
      shadowColor: '#00f5d4',
      shadowBlur: 24,
      animation: 'pop',
      exitAnimation: 'zoomOut',
    },
  },
  {
    id: 'glitch_title',
    name: 'Aksiyon Glitch Başlık',
    badge: 'PRO',
    settings: {
      content: 'DİKKAT!',
      fontFamily: 'Arial Black, sans-serif',
      fontSize: 78,
      fontWeight: '900',
      color: '#ffffff',
      strokeColor: '#ff0055',
      strokeWidth: 5,
      shadowColor: '#00f5d4',
      shadowBlur: 18,
      animation: 'glitch',
      exitAnimation: 'fade',
    },
  },
  {
    id: 'box_caption',
    name: 'Kutu Altyazı',
    settings: {
      content: 'Temiz Altyazı Stili',
      fontSize: 48,
      fontWeight: 'bold',
      color: '#ffffff',
      strokeWidth: 0,
      backgroundColor: '#000000',
      backgroundOpacity: 0.76,
      animation: 'fade',
      exitAnimation: 'fade',
    },
  },
  {
    id: 'yellow_cinema',
    name: 'Sinema Sarısı',
    settings: {
      content: 'Sinematik Altyazı',
      fontSize: 54,
      fontWeight: 'bold',
      color: '#ffd166',
      strokeColor: '#000000',
      strokeWidth: 5,
      shadowColor: 'rgba(0,0,0,0.9)',
      shadowBlur: 8,
      animation: 'fade',
      exitAnimation: 'fade',
    },
  },
  {
    id: 'red_alert',
    name: 'Son Dakika Bandı',
    badge: 'PRO',
    settings: {
      content: 'SON DAKİKA!',
      fontFamily: 'Arial Black, sans-serif',
      fontSize: 68,
      fontWeight: '900',
      color: '#ffffff',
      strokeColor: '#e63946',
      strokeWidth: 6,
      backgroundColor: '#e63946',
      backgroundOpacity: 0.92,
      animation: 'bounce',
      exitAnimation: 'fade',
    },
  },
  {
    id: 'typewriter_doc',
    name: 'Belgesel Daktilo',
    settings: {
      content: 'İSTANBUL — 2026',
      fontFamily: 'Courier New, monospace',
      fontSize: 50,
      fontWeight: 'bold',
      color: '#e2e8f0',
      strokeWidth: 0,
      backgroundColor: '#09090b',
      backgroundOpacity: 0.65,
      animation: 'typewriter',
      exitAnimation: 'fade',
    },
  },
  {
    id: 'minimal_white',
    name: 'Minimalist',
    settings: {
      content: 'Minimal Başlık',
      fontSize: 58,
      fontWeight: 'normal',
      color: '#f8f9fa',
      strokeWidth: 0,
      shadowColor: 'rgba(0,0,0,0.45)',
      shadowBlur: 16,
      letterSpacing: 6,
      animation: 'slideUp',
      exitAnimation: 'fade',
    },
  },
];

export const STICKER_PRESETS = [
  { id: 'fire', emoji: '🔥', name: 'Ateş' },
  { id: 'star', emoji: '✨', name: 'Parıltı' },
  { id: 'heart', emoji: '❤️', name: 'Kalp' },
  { id: 'bell', emoji: '🔔', name: 'Abone Ol' },
  { id: 'thumbs', emoji: '👍', name: 'Beğen' },
  { id: 'rocket', emoji: '🚀', name: 'Roket' },
  { id: 'boom', emoji: '💥', name: 'Patlama' },
  { id: 'crown', emoji: '👑', name: 'Kral' },
  { id: 'lightning', emoji: '⚡', name: 'Şimşek' },
  { id: 'arrow', emoji: '👇', name: 'Aşağı Ok' },
  { id: 'laugh', emoji: '😂', name: 'Gülme' },
  { id: '100', emoji: '💯', name: 'Yüzde Yüz' },
  { id: 'camera', emoji: '🎬', name: 'Klaket' },
  { id: 'music', emoji: '🎵', name: 'Müzik' },
  { id: 'mic', emoji: '🎙️', name: 'Mikrofon' },
  { id: 'check', emoji: '✅', name: 'Onay' },
];
