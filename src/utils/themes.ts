export type ThemeId = 'standart' | 'gece' | 'gunduz' | 'premiere' | 'capcut' | 'davinci';

export interface AppTheme {
  id: ThemeId;
  name: string;
  subtitle: string;
  tag: string;
  isLight: boolean;
  /** Miniature preview swatches for the Settings Theme Picker */
  preview: {
    bg: string;
    panel: string;
    elevated: string;
    border: string;
    accent: string;
    secondary: string;
    text: string;
  };
  vars: Record<string, string>;
}

export const THEME_STORAGE_KEY = 'cutforge_theme';

export const APP_THEMES: AppTheme[] = [
  {
    id: 'standart',
    name: 'Standart',
    subtitle: 'CutForge klasik görünüm (varsayılan)',
    tag: 'Varsayılan',
    isLight: false,
    preview: {
      bg: '#0d0e11',
      panel: '#14161a',
      elevated: '#1c1f26',
      border: '#232730',
      accent: '#00d4e5',
      secondary: '#9b5de5',
      text: '#eef0f4',
    },
    vars: {
      '--bg-root': '#0d0e11',
      '--bg-topbar': '#111317',
      '--bg-panel': '#14161a',
      '--bg-panel-elevated': '#1c1f26',
      '--bg-input': '#101216',
      '--bg-hover': '#252932',
      '--bg-stage': '#0b0c0f',
      '--bg-timeline': '#0d0f14',
      '--bg-timeline-header': '#14171f',
      '--border-subtle': '#232730',
      '--border-strong': '#323846',
      '--accent': '#00d4e5',
      '--accent-hover': '#29e4f3',
      '--accent-soft': 'rgba(0, 212, 229, 0.14)',
      '--accent-border': 'rgba(0, 212, 229, 0.35)',
      '--accent-text': '#071318',
      '--accent-grad': 'linear-gradient(135deg, #00d4e5 0%, #00a8e8 100%)',
      '--purple-ai': '#9b5de5',
      '--btn-ai-bg': 'linear-gradient(135deg, rgba(155, 93, 229, 0.25), rgba(0, 212, 229, 0.18))',
      '--btn-ai-border': 'rgba(155, 93, 229, 0.45)',
      '--btn-ai-color': '#f4efff',
      '--badge-bg': 'linear-gradient(90deg, #00d4e5, #9b5de5)',
      '--badge-color': '#081018',
      '--brand-bg': 'linear-gradient(135deg, rgba(0,212,229,0.14), rgba(155,93,229,0.14))',
      '--brand-border': 'rgba(0,212,229,0.28)',
      '--text-primary': '#eef0f4',
      '--text-secondary': '#9aa2b1',
      '--text-muted': '#677080',
      '--scrollbar-thumb': '#2c313d',
      '--scrollbar-hover': '#434b5e',
      '--slider-track': '#2a2f3a',
      '--radius-ctrl': '7px',
      '--radius-card': '8px',
      '--shadow-modal': '0 24px 60px rgba(0, 0, 0, 0.72)',
      '--checker-a': '#1b1e25',
      '--checker-b': '#121419',
      '--toast-info-bg': '#1b202b',
    },
  },
  {
    id: 'premiere',
    name: 'Adobe Premiere',
    subtitle: 'Düz mat koyu gri, mor-mavi vurgu, keskin NLE köşeler',
    tag: 'Pro NLE',
    isLight: false,
    preview: {
      bg: '#161616',
      panel: '#1f1f1f',
      elevated: '#292929',
      border: '#3a3a3a',
      accent: '#9999ff',
      secondary: '#2680eb',
      text: '#ebebeb',
    },
    vars: {
      '--bg-root': '#161616',
      '--bg-topbar': '#1b1b1b',
      '--bg-panel': '#1f1f1f',
      '--bg-panel-elevated': '#292929',
      '--bg-input': '#161616',
      '--bg-hover': '#333333',
      '--bg-stage': '#121212',
      '--bg-timeline': '#1a1a1a',
      '--bg-timeline-header': '#232323',
      '--border-subtle': '#333333',
      '--border-strong': '#4a4a4a',
      '--accent': '#9999ff',
      '--accent-hover': '#b0b0ff',
      '--accent-soft': 'rgba(153, 153, 255, 0.16)',
      '--accent-border': 'rgba(153, 153, 255, 0.45)',
      '--accent-text': '#0e0e24',
      '--accent-grad': 'linear-gradient(180deg, #9999ff 0%, #7d7df0 100%)',
      '--purple-ai': '#2680eb',
      '--btn-ai-bg': '#2c2c38',
      '--btn-ai-border': '#6565c8',
      '--btn-ai-color': '#e6e6ff',
      '--badge-bg': '#9999ff',
      '--badge-color': '#101028',
      '--brand-bg': '#262634',
      '--brand-border': '#52529e',
      '--text-primary': '#ebebeb',
      '--text-secondary': '#b3b3b3',
      '--text-muted': '#7d7d7d',
      '--scrollbar-thumb': '#444444',
      '--scrollbar-hover': '#5e5e5e',
      '--slider-track': '#3c3c3c',
      '--radius-ctrl': '4px',
      '--radius-card': '4px',
      '--shadow-modal': '0 22px 54px rgba(0, 0, 0, 0.8)',
      '--checker-a': '#262626',
      '--checker-b': '#1b1b1b',
      '--toast-info-bg': '#252538',
    },
  },
  {
    id: 'capcut',
    name: 'CapCut Pro',
    subtitle: 'Minimal grafit, canlı turkuaz, modern sade çizgiler',
    tag: 'Modern',
    isLight: false,
    preview: {
      bg: '#0c0c0f',
      panel: '#151519',
      elevated: '#1f1f25',
      border: '#2a2a32',
      accent: '#00f2ea',
      secondary: '#ffffff',
      text: '#f5f5f7',
    },
    vars: {
      '--bg-root': '#0c0c0f',
      '--bg-topbar': '#121216',
      '--bg-panel': '#151519',
      '--bg-panel-elevated': '#1f1f25',
      '--bg-input': '#101014',
      '--bg-hover': '#292932',
      '--bg-stage': '#09090b',
      '--bg-timeline': '#0e0e12',
      '--bg-timeline-header': '#17171c',
      '--border-subtle': '#26262e',
      '--border-strong': '#383844',
      '--accent': '#00f2ea',
      '--accent-hover': '#3afcf5',
      '--accent-soft': 'rgba(0, 242, 234, 0.14)',
      '--accent-border': 'rgba(0, 242, 234, 0.42)',
      '--accent-text': '#061414',
      '--accent-grad': 'linear-gradient(135deg, #00f2ea 0%, #00c4cc 100%)',
      '--purple-ai': '#00c4cc',
      '--btn-ai-bg': '#1f2326',
      '--btn-ai-border': 'rgba(0, 242, 234, 0.42)',
      '--btn-ai-color': '#e8fffd',
      '--badge-bg': '#00f2ea',
      '--badge-color': '#061414',
      '--brand-bg': '#1b1b21',
      '--brand-border': '#34343f',
      '--text-primary': '#f5f5f7',
      '--text-secondary': '#a8a8b3',
      '--text-muted': '#6f6f7b',
      '--scrollbar-thumb': '#32323d',
      '--scrollbar-hover': '#4b4b59',
      '--slider-track': '#2f2f39',
      '--radius-ctrl': '9px',
      '--radius-card': '10px',
      '--shadow-modal': '0 24px 64px rgba(0, 0, 0, 0.78)',
      '--checker-a': '#1d1d22',
      '--checker-b': '#121216',
      '--toast-info-bg': '#1a1d22',
    },
  },
  {
    id: 'davinci',
    name: 'DaVinci Resolve',
    subtitle: 'Sıcak nötr sinema grisi, kehribar-mercan vurgu',
    tag: 'Colorist',
    isLight: false,
    preview: {
      bg: '#141416',
      panel: '#1d1d20',
      elevated: '#27272b',
      border: '#35353b',
      accent: '#f0643b',
      secondary: '#f5a623',
      text: '#ececef',
    },
    vars: {
      '--bg-root': '#141416',
      '--bg-topbar': '#18181b',
      '--bg-panel': '#1d1d20',
      '--bg-panel-elevated': '#27272b',
      '--bg-input': '#141417',
      '--bg-hover': '#313136',
      '--bg-stage': '#101012',
      '--bg-timeline': '#17171a',
      '--bg-timeline-header': '#212125',
      '--border-subtle': '#2f2f35',
      '--border-strong': '#43434c',
      '--accent': '#f0643b',
      '--accent-hover': '#ff7d57',
      '--accent-soft': 'rgba(240, 100, 59, 0.15)',
      '--accent-border': 'rgba(240, 100, 59, 0.45)',
      '--accent-text': '#ffffff',
      '--accent-grad': 'linear-gradient(135deg, #f0643b 0%, #d94e2a 100%)',
      '--purple-ai': '#f5a623',
      '--btn-ai-bg': '#2b2421',
      '--btn-ai-border': 'rgba(240, 100, 59, 0.48)',
      '--btn-ai-color': '#ffece6',
      '--badge-bg': '#f0643b',
      '--badge-color': '#ffffff',
      '--brand-bg': '#252120',
      '--brand-border': '#4e3932',
      '--text-primary': '#ececef',
      '--text-secondary': '#a8a8b0',
      '--text-muted': '#72727a',
      '--scrollbar-thumb': '#3d3d45',
      '--scrollbar-hover': '#565662',
      '--slider-track': '#36363e',
      '--radius-ctrl': '5px',
      '--radius-card': '6px',
      '--shadow-modal': '0 24px 60px rgba(0, 0, 0, 0.78)',
      '--checker-a': '#242428',
      '--checker-b': '#18181b',
      '--toast-info-bg': '#252020',
    },
  },
  {
    id: 'gece',
    name: 'Gece (OLED)',
    subtitle: 'Derin siyah arka plan, yumuşak gece mavisi vurgu',
    tag: 'Gece',
    isLight: false,
    preview: {
      bg: '#030406',
      panel: '#080b10',
      elevated: '#10151f',
      border: '#1b2230',
      accent: '#38bdf8',
      secondary: '#818cf8',
      text: '#e2e8f0',
    },
    vars: {
      '--bg-root': '#030406',
      '--bg-topbar': '#06080c',
      '--bg-panel': '#080b10',
      '--bg-panel-elevated': '#10151f',
      '--bg-input': '#04060a',
      '--bg-hover': '#171f2e',
      '--bg-stage': '#020203',
      '--bg-timeline': '#05070b',
      '--bg-timeline-header': '#0b0f17',
      '--border-subtle': '#19202e',
      '--border-strong': '#273247',
      '--accent': '#38bdf8',
      '--accent-hover': '#7dd3fc',
      '--accent-soft': 'rgba(56, 189, 248, 0.14)',
      '--accent-border': 'rgba(56, 189, 248, 0.42)',
      '--accent-text': '#04121d',
      '--accent-grad': 'linear-gradient(135deg, #38bdf8 0%, #6366f1 100%)',
      '--purple-ai': '#818cf8',
      '--btn-ai-bg': 'rgba(56, 189, 248, 0.1)',
      '--btn-ai-border': 'rgba(129, 140, 248, 0.45)',
      '--btn-ai-color': '#e0f2fe',
      '--badge-bg': 'linear-gradient(90deg, #38bdf8, #818cf8)',
      '--badge-color': '#04101c',
      '--brand-bg': 'rgba(56, 189, 248, 0.08)',
      '--brand-border': 'rgba(56, 189, 248, 0.25)',
      '--text-primary': '#e2e8f0',
      '--text-secondary': '#8e9db5',
      '--text-muted': '#55647c',
      '--scrollbar-thumb': '#1f293b',
      '--scrollbar-hover': '#334155',
      '--slider-track': '#1c2433',
      '--radius-ctrl': '7px',
      '--radius-card': '8px',
      '--shadow-modal': '0 24px 64px rgba(0, 0, 0, 0.9)',
      '--checker-a': '#111620',
      '--checker-b': '#07090e',
      '--toast-info-bg': '#0c1320',
    },
  },
  {
    id: 'gunduz',
    name: 'Gündüz (Aydınlık)',
    subtitle: 'Ferah stüdyo beyazı, yüksek kontrastlı koyu tipografi',
    tag: 'Aydınlık',
    isLight: true,
    preview: {
      bg: '#e5e9f0',
      panel: '#ffffff',
      elevated: '#f3f6fa',
      border: '#cfd8e3',
      accent: '#0284c7',
      secondary: '#4f46e5',
      text: '#0f172a',
    },
    vars: {
      '--bg-root': '#e5e9f0',
      '--bg-topbar': '#f8fafc',
      '--bg-panel': '#ffffff',
      '--bg-panel-elevated': '#f1f5f9',
      '--bg-input': '#ffffff',
      '--bg-hover': '#e2e8f0',
      '--bg-stage': '#dbe1ea',
      '--bg-timeline': '#f1f5f9',
      '--bg-timeline-header': '#e8edf4',
      '--border-subtle': '#d4dce6',
      '--border-strong': '#b6c2d2',
      '--accent': '#0284c7',
      '--accent-hover': '#0369a1',
      '--accent-soft': 'rgba(2, 132, 199, 0.12)',
      '--accent-border': 'rgba(2, 132, 199, 0.42)',
      '--accent-text': '#ffffff',
      '--accent-grad': 'linear-gradient(135deg, #0284c7 0%, #2563eb 100%)',
      '--purple-ai': '#4f46e5',
      '--btn-ai-bg': 'linear-gradient(135deg, rgba(79, 70, 229, 0.12), rgba(2, 132, 199, 0.1))',
      '--btn-ai-border': 'rgba(79, 70, 229, 0.35)',
      '--btn-ai-color': '#312e81',
      '--badge-bg': '#0284c7',
      '--badge-color': '#ffffff',
      '--brand-bg': 'rgba(2, 132, 199, 0.08)',
      '--brand-border': 'rgba(2, 132, 199, 0.28)',
      '--text-primary': '#0f172a',
      '--text-secondary': '#475569',
      '--text-muted': '#64748b',
      '--scrollbar-thumb': '#b8c4d4',
      '--scrollbar-hover': '#94a3b8',
      '--slider-track': '#cbd5e1',
      '--radius-ctrl': '7px',
      '--radius-card': '8px',
      '--shadow-modal': '0 22px 54px rgba(15, 23, 42, 0.18)',
      '--checker-a': '#e2e8f0',
      '--checker-b': '#cbd5e1',
      '--toast-info-bg': '#ffffff',
    },
  },
];

export function isValidThemeId(val: unknown): val is ThemeId {
  return APP_THEMES.some((t) => t.id === val);
}

export function getStoredThemeId(): ThemeId {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (isValidThemeId(saved)) return saved;
  } catch {
    // ignore storage failures
  }
  return 'standart';
}

export function applyAppTheme(themeId: ThemeId, persist = true): AppTheme {
  const theme = APP_THEMES.find((t) => t.id === themeId) || APP_THEMES[0];
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.setAttribute('data-theme', theme.id);
    root.style.colorScheme = theme.isLight ? 'light' : 'dark';
    for (const [k, v] of Object.entries(theme.vars)) {
      root.style.setProperty(k, v);
    }
  }
  if (persist) {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme.id);
    } catch {
      // ignore
    }
  }
  return theme;
}
