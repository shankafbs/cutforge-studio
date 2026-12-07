import { create } from 'zustand';
import {
  AISettings,
  AspectRatioPreset,
  InspectorTab,
  LeftTab,
  MediaAsset,
  TextSettings,
  TimelineClip,
  TimelineTrack,
} from '../types/editor';
import {
  ASPECT_RATIOS,
  DEFAULT_ADJUSTMENTS,
  DEFAULT_TEXT,
  DEFAULT_TRANSFORM,
} from '../utils/presets';
import { clamp, createId } from '../utils/format';

interface HistorySnapshot {
  tracks: TimelineTrack[];
  clips: TimelineClip[];
}

export interface ToastMessage {
  id: string;
  text: string;
  type: 'info' | 'success' | 'error';
}

interface EditorState {
  projectName: string;
  aspectRatio: AspectRatioPreset;
  fps: number;
  backgroundColor: string;

  mediaAssets: MediaAsset[];
  tracks: TimelineTrack[];
  clips: TimelineClip[];

  currentTime: number;
  isPlaying: boolean;
  zoom: number; // pixels per second (20..260)
  snapEnabled: boolean;
  rippleMode: boolean;
  toolMode: 'select' | 'blade';

  selectedClipId: string | null;
  selectedTrackId: string | null;
  leftTab: LeftTab;
  inspectorTab: InspectorTab;
  showExportModal: boolean;
  showSafeZones: boolean;

  historyPast: HistorySnapshot[];
  historyFuture: HistorySnapshot[];

  aiSettings: AISettings;
  toasts: ToastMessage[];

  // Actions
  setProjectName: (name: string) => void;
  setAspectRatio: (preset: AspectRatioPreset) => void;
  setCurrentTime: (time: number) => void;
  setIsPlaying: (playing: boolean) => void;
  togglePlay: () => void;
  setZoom: (zoom: number) => void;
  setSnapEnabled: (enabled: boolean) => void;
  setRippleMode: (enabled: boolean) => void;
  setToolMode: (mode: 'select' | 'blade') => void;
  setSelectedClipId: (id: string | null) => void;
  setLeftTab: (tab: LeftTab) => void;
  setInspectorTab: (tab: InspectorTab) => void;
  setShowExportModal: (show: boolean) => void;
  setShowSafeZones: (show: boolean) => void;

  // Media
  addMediaAssets: (assets: MediaAsset[]) => void;
  removeMediaAsset: (assetId: string) => void;

  // Tracks
  addTrack: (type: TimelineTrack['type']) => string;
  toggleTrackMute: (trackId: string) => void;
  toggleTrackHidden: (trackId: string) => void;
  toggleTrackLock: (trackId: string) => void;

  // Clips
  addAssetToTimeline: (asset: MediaAsset, startTime?: number, trackId?: string) => void;
  addTextClip: (textPartial?: Partial<TextSettings>, startTime?: number, duration?: number, name?: string) => void;
  addStickerClip: (emoji: string, name: string, startTime?: number) => void;
  addCaptionsBatch: (items: { start: number; end: number; text: string }[], style?: Partial<TextSettings>) => void;
  updateClip: (clipId: string, updater: (clip: TimelineClip) => TimelineClip, recordHistory?: boolean) => void;
  moveClip: (clipId: string, newStartTime: number, newTrackId?: string) => void;
  trimClipLeft: (clipId: string, newStartTime: number) => void;
  trimClipRight: (clipId: string, newDuration: number) => void;
  splitClipAtPlayhead: (clipId?: string) => void;
  deleteClip: (clipId?: string, ripple?: boolean) => void;
  duplicateClip: (clipId?: string) => void;
  applySilenceCutToClip: (clipId: string, silentIntervals: { start: number; end: number }[]) => void;

  // History
  pushHistory: () => void;
  undo: () => void;
  redo: () => void;

  // AI & Project
  updateAISettings: (partial: Partial<AISettings>) => void;
  getTotalDuration: () => number;
  serializeProject: () => string;
  loadSerializedProject: (json: string) => void;
  resetProject: () => void;

  // Toast
  notify: (text: string, type?: ToastMessage['type']) => void;
  dismissToast: (id: string) => void;
}

const DEFAULT_TRACKS: TimelineTrack[] = [
  { id: 'track_text_1', name: 'Metin / Altyazı', type: 'text', muted: false, hidden: false, locked: false, height: 46 },
  { id: 'track_video_2', name: 'Katman Video', type: 'video', muted: false, hidden: false, locked: false, height: 58 },
  { id: 'track_video_1', name: 'Ana Video', type: 'video', muted: false, hidden: false, locked: false, height: 64 },
  { id: 'track_audio_1', name: 'Ses / Müzik', type: 'audio', muted: false, hidden: false, locked: false, height: 52 },
];

function loadAISettings(): AISettings {
  try {
    const raw = localStorage.getItem('cutforge_ai_settings');
    if (raw) return JSON.parse(raw);
  } catch {
    // ignore
  }
  return {
    provider: 'gemini',
    geminiApiKey: '',
    geminiModel: 'gemini-2.5-flash',
    ollamaUrl: 'http://localhost:11434',
    ollamaModel: 'llama3.2',
  };
}

function createBaseClip(partial: Partial<TimelineClip> & Pick<TimelineClip, 'id' | 'trackId' | 'type' | 'name' | 'startTime' | 'duration' | 'sourceStart' | 'sourceDuration'>): TimelineClip {
  return {
    speed: 1,
    reversed: false,
    frozen: false,
    transform: { ...DEFAULT_TRANSFORM },
    adjustments: { ...DEFAULT_ADJUSTMENTS },
    filterId: null,
    filterIntensity: 100,
    effects: [],
    transitionIn: null,
    transitionOut: null,
    chromaKey: { enabled: false, color: '#00ff00', similarity: 35, smoothness: 15 },
    aiBackground: { enabled: false, mode: 'remove', blurAmount: 14, bgColor: '#00ff00', threshold: 50 },
    audio: { volume: 1, muted: false, fadeIn: 0, fadeOut: 0, noiseReduction: false, pitch: 1 },
    ...partial,
  };
}

export const useEditorStore = create<EditorState>((set, get) => ({
  projectName: 'Adsız Proje',
  aspectRatio: ASPECT_RATIOS[0],
  fps: 30,
  backgroundColor: '#000000',

  mediaAssets: [],
  tracks: DEFAULT_TRACKS,
  clips: [],

  currentTime: 0,
  isPlaying: false,
  zoom: 70,
  snapEnabled: true,
  rippleMode: false,
  toolMode: 'select',

  selectedClipId: null,
  selectedTrackId: null,
  leftTab: 'media',
  inspectorTab: 'video',
  showExportModal: false,
  showSafeZones: false,

  historyPast: [],
  historyFuture: [],

  aiSettings: loadAISettings(),
  toasts: [],

  setProjectName: (projectName) => set({ projectName }),
  setAspectRatio: (aspectRatio) => set({ aspectRatio }),
  setCurrentTime: (time) => set({ currentTime: Math.max(0, time) }),
  setIsPlaying: (isPlaying) => set({ isPlaying }),
  togglePlay: () => {
    const state = get();
    const total = state.getTotalDuration();
    if (!state.isPlaying && total > 0 && state.currentTime >= total - 0.05) {
      set({ currentTime: 0, isPlaying: true });
    } else {
      set({ isPlaying: !state.isPlaying });
    }
  },
  setZoom: (zoom) => set({ zoom: clamp(zoom, 18, 280) }),
  setSnapEnabled: (snapEnabled) => set({ snapEnabled }),
  setRippleMode: (rippleMode) => set({ rippleMode }),
  setToolMode: (toolMode) => set({ toolMode }),
  setSelectedClipId: (selectedClipId) => {
    const clip = get().clips.find((c) => c.id === selectedClipId);
    let inspectorTab = get().inspectorTab;
    if (clip) {
      if (clip.type === 'text' || clip.type === 'caption') inspectorTab = 'text';
      else if (clip.type === 'audio') inspectorTab = 'audio';
      else inspectorTab = 'video';
    }
    set({ selectedClipId, inspectorTab });
  },
  setLeftTab: (leftTab) => set({ leftTab }),
  setInspectorTab: (inspectorTab) => set({ inspectorTab }),
  setShowExportModal: (showExportModal) => set({ showExportModal }),
  setShowSafeZones: (showSafeZones) => set({ showSafeZones }),

  pushHistory: () => {
    const { tracks, clips, historyPast } = get();
    const snapshot: HistorySnapshot = {
      tracks: structuredClone(tracks),
      clips: structuredClone(clips),
    };
    set({
      historyPast: [...historyPast.slice(-39), snapshot],
      historyFuture: [],
    });
  },

  undo: () => {
    const { historyPast, historyFuture, tracks, clips } = get();
    if (historyPast.length === 0) return;
    const prev = historyPast[historyPast.length - 1];
    set({
      tracks: prev.tracks,
      clips: prev.clips,
      historyPast: historyPast.slice(0, -1),
      historyFuture: [{ tracks: structuredClone(tracks), clips: structuredClone(clips) }, ...historyFuture.slice(0, 39)],
    });
  },

  redo: () => {
    const { historyPast, historyFuture, tracks, clips } = get();
    if (historyFuture.length === 0) return;
    const next = historyFuture[0];
    set({
      tracks: next.tracks,
      clips: next.clips,
      historyPast: [...historyPast, { tracks: structuredClone(tracks), clips: structuredClone(clips) }],
      historyFuture: historyFuture.slice(1),
    });
  },

  addMediaAssets: (assets) =>
    set((state) => ({
      mediaAssets: [...state.mediaAssets, ...assets],
    })),

  removeMediaAsset: (assetId) =>
    set((state) => ({
      mediaAssets: state.mediaAssets.filter((a) => a.id !== assetId),
    })),

  addTrack: (type) => {
    get().pushHistory();
    const id = createId(`track_${type}`);
    const labels: Record<TimelineTrack['type'], string> = {
      video: 'Video Katmanı',
      audio: 'Ses Katmanı',
      text: 'Metin Katmanı',
      effect: 'Efekt Katmanı',
    };
    const count = get().tracks.filter((t) => t.type === type).length + 1;
    const newTrack: TimelineTrack = {
      id,
      name: `${labels[type]} ${count}`,
      type,
      muted: false,
      hidden: false,
      locked: false,
      height: type === 'video' ? 58 : 48,
    };
    set((state) => ({
      tracks: type === 'audio' ? [...state.tracks, newTrack] : [newTrack, ...state.tracks],
    }));
    return id;
  },

  toggleTrackMute: (trackId) =>
    set((state) => ({
      tracks: state.tracks.map((t) => (t.id === trackId ? { ...t, muted: !t.muted } : t)),
    })),

  toggleTrackHidden: (trackId) =>
    set((state) => ({
      tracks: state.tracks.map((t) => (t.id === trackId ? { ...t, hidden: !t.hidden } : t)),
    })),

  toggleTrackLock: (trackId) =>
    set((state) => ({
      tracks: state.tracks.map((t) => (t.id === trackId ? { ...t, locked: !t.locked } : t)),
    })),

  addAssetToTimeline: (asset, startTime, trackId) => {
    const state = get();
    state.pushHistory();
    const targetTrackType: TimelineTrack['type'] = asset.type === 'audio' ? 'audio' : 'video';
    let targetTrack = trackId
      ? state.tracks.find((t) => t.id === trackId)
      : state.tracks.find((t) => t.id === (targetTrackType === 'audio' ? 'track_audio_1' : 'track_video_1')) ||
        state.tracks.find((t) => t.type === targetTrackType);

    if (!targetTrack) {
      const newId = state.addTrack(targetTrackType);
      targetTrack = get().tracks.find((t) => t.id === newId)!;
    }

    const trackClips = get().clips.filter((c) => c.trackId === targetTrack!.id);
    const defaultStart =
      startTime !== undefined
        ? Math.max(0, startTime)
        : trackClips.reduce((max, c) => Math.max(max, c.startTime + c.duration), 0);

    const duration = asset.type === 'image' ? 5 : Math.max(0.5, asset.duration || 5);
    const clip = createBaseClip({
      id: createId('clip'),
      trackId: targetTrack.id,
      assetId: asset.id,
      type: asset.type,
      name: asset.name,
      startTime: defaultStart,
      duration,
      sourceStart: 0,
      sourceDuration: duration,
    });

    set((s) => ({
      clips: [...s.clips, clip],
      selectedClipId: clip.id,
      inspectorTab: asset.type === 'audio' ? 'audio' : 'video',
    }));
  },

  addTextClip: (textPartial, startTime, duration = 4, name) => {
    const state = get();
    state.pushHistory();
    let textTrack = state.tracks.find((t) => t.type === 'text');
    if (!textTrack) {
      const id = state.addTrack('text');
      textTrack = get().tracks.find((t) => t.id === id)!;
    }
    const text: TextSettings = { ...DEFAULT_TEXT, ...textPartial };
    const clip = createBaseClip({
      id: createId('text'),
      trackId: textTrack.id,
      type: 'text',
      name: name || text.content.slice(0, 22) || 'Metin',
      startTime: startTime ?? state.currentTime,
      duration,
      sourceStart: 0,
      sourceDuration: duration,
      text,
    });
    set((s) => ({
      clips: [...s.clips, clip],
      selectedClipId: clip.id,
      inspectorTab: 'text',
    }));
  },

  addStickerClip: (emoji, name, startTime) => {
    const state = get();
    state.pushHistory();
    let textTrack = state.tracks.find((t) => t.type === 'text');
    if (!textTrack) {
      const id = state.addTrack('text');
      textTrack = get().tracks.find((t) => t.id === id)!;
    }
    const clip = createBaseClip({
      id: createId('sticker'),
      trackId: textTrack.id,
      type: 'sticker',
      name: `${emoji} ${name}`,
      startTime: startTime ?? state.currentTime,
      duration: 3.5,
      sourceStart: 0,
      sourceDuration: 3.5,
      text: {
        ...DEFAULT_TEXT,
        content: emoji,
        fontSize: 120,
        strokeWidth: 0,
        shadowBlur: 12,
        animation: 'pop',
      },
    });
    set((s) => ({
      clips: [...s.clips, clip],
      selectedClipId: clip.id,
      inspectorTab: 'video',
    }));
  },

  addCaptionsBatch: (items, style) => {
    if (items.length === 0) return;
    const state = get();
    state.pushHistory();
    let textTrack = state.tracks.find((t) => t.type === 'text');
    if (!textTrack) {
      const id = state.addTrack('text');
      textTrack = get().tracks.find((t) => t.id === id)!;
    }
    const newClips: TimelineClip[] = items.map((item) =>
      createBaseClip({
        id: createId('cap'),
        trackId: textTrack!.id,
        type: 'caption',
        name: item.text.slice(0, 24),
        startTime: Math.max(0, item.start),
        duration: Math.max(0.4, item.end - item.start),
        sourceStart: 0,
        sourceDuration: Math.max(0.4, item.end - item.start),
        transform: { ...DEFAULT_TRANSFORM, y: 34 },
        text: {
          ...DEFAULT_TEXT,
          fontSize: 58,
          fontWeight: '900',
          strokeColor: '#000000',
          strokeWidth: 7,
          animation: 'karaoke',
          karaokeHighlightColor: '#ffe600',
          ...style,
          content: item.text,
        },
      })
    );
    set((s) => ({
      clips: [...s.clips, ...newClips],
      selectedClipId: newClips[0].id,
      inspectorTab: 'text',
    }));
  },

  updateClip: (clipId, updater, recordHistory = false) => {
    if (recordHistory) get().pushHistory();
    set((state) => ({
      clips: state.clips.map((c) => (c.id === clipId ? updater(c) : c)),
    }));
  },

  moveClip: (clipId, newStartTime, newTrackId) => {
    set((state) => ({
      clips: state.clips.map((c) =>
        c.id === clipId
          ? {
              ...c,
              startTime: Math.max(0, newStartTime),
              trackId: newTrackId ?? c.trackId,
            }
          : c
      ),
    }));
  },

  trimClipLeft: (clipId, newStartTime) => {
    set((state) => ({
      clips: state.clips.map((c) => {
        if (c.id !== clipId) return c;
        const minAllowedStart =
          c.type === 'video' || c.type === 'audio'
            ? Math.max(0, c.startTime - c.sourceStart / c.speed)
            : 0;
        const clampedStart = clamp(newStartTime, minAllowedStart, c.startTime + c.duration - 0.15);
        const delta = clampedStart - c.startTime;
        const newSourceStart = Math.max(0, c.sourceStart + delta * c.speed);
        const newDuration = Math.max(0.15, c.duration - delta);
        return {
          ...c,
          startTime: clampedStart,
          sourceStart: newSourceStart,
          duration: newDuration,
        };
      }),
    }));
  },

  trimClipRight: (clipId, newDuration) => {
    set((state) => ({
      clips: state.clips.map((c) => {
        if (c.id !== clipId) return c;
        const maxDur =
          c.type === 'video' || c.type === 'audio'
            ? Math.max(0.15, (c.sourceDuration - c.sourceStart) / c.speed)
            : 300;
        return {
          ...c,
          duration: clamp(newDuration, 0.15, maxDur),
        };
      }),
    }));
  },

  splitClipAtPlayhead: (clipId) => {
    const state = get();
    const targetId = clipId ?? state.selectedClipId;
    const t = state.currentTime;

    const candidates = targetId
      ? state.clips.filter((c) => c.id === targetId && t > c.startTime + 0.08 && t < c.startTime + c.duration - 0.08)
      : state.clips.filter((c) => t > c.startTime + 0.08 && t < c.startTime + c.duration - 0.08);

    if (candidates.length === 0) {
      state.notify('Bölmek için oynatma çubuğunu klibin içine getirin.', 'info');
      return;
    }

    state.pushHistory();
    const newClips = [...state.clips];
    let lastCreatedId: string | null = null;

    for (const clip of candidates) {
      const idx = newClips.findIndex((c) => c.id === clip.id);
      if (idx === -1) continue;
      const splitOffset = t - clip.startTime;
      const leftClip: TimelineClip = {
        ...clip,
        duration: splitOffset,
        transitionOut: null,
      };
      const rightClip: TimelineClip = {
        ...structuredClone(clip),
        id: createId('clip'),
        startTime: t,
        duration: clip.duration - splitOffset,
        sourceStart: clip.sourceStart + splitOffset * clip.speed,
        transitionIn: null,
      };
      newClips.splice(idx, 1, leftClip, rightClip);
      lastCreatedId = rightClip.id;
    }

    set({ clips: newClips, selectedClipId: lastCreatedId ?? state.selectedClipId });
  },

  deleteClip: (clipId, ripple) => {
    const state = get();
    const id = clipId ?? state.selectedClipId;
    if (!id) return;
    const target = state.clips.find((c) => c.id === id);
    if (!target) return;

    state.pushHistory();
    const useRipple = ripple ?? state.rippleMode;
    let remaining = state.clips.filter((c) => c.id !== id);
    if (useRipple) {
      remaining = remaining.map((c) =>
        c.trackId === target.trackId && c.startTime >= target.startTime + target.duration - 0.01
          ? { ...c, startTime: Math.max(0, c.startTime - target.duration) }
          : c
      );
    }
    set({
      clips: remaining,
      selectedClipId: state.selectedClipId === id ? null : state.selectedClipId,
    });
  },

  duplicateClip: (clipId) => {
    const state = get();
    const id = clipId ?? state.selectedClipId;
    if (!id) return;
    const target = state.clips.find((c) => c.id === id);
    if (!target) return;
    state.pushHistory();
    const copy: TimelineClip = {
      ...structuredClone(target),
      id: createId('clip'),
      startTime: target.startTime + target.duration + 0.05,
    };
    set({ clips: [...state.clips, copy], selectedClipId: copy.id });
  },

  applySilenceCutToClip: (clipId, silentIntervals) => {
    const state = get();
    const target = state.clips.find((c) => c.id === clipId);
    if (!target || silentIntervals.length === 0) return;

    // Build speech segments within clip's source window [sourceStart, sourceStart + duration * speed]
    const winStart = target.sourceStart;
    const winEnd = target.sourceStart + target.duration * target.speed;
    const sorted = [...silentIntervals]
      .filter((s) => s.end > winStart && s.start < winEnd)
      .sort((a, b) => a.start - b.start);

    const speechSegments: { start: number; end: number }[] = [];
    let cursor = winStart;
    for (const sil of sorted) {
      const sStart = Math.max(winStart, sil.start);
      const sEnd = Math.min(winEnd, sil.end);
      if (sStart - cursor > 0.15) {
        speechSegments.push({ start: cursor, end: sStart });
      }
      cursor = Math.max(cursor, sEnd);
    }
    if (winEnd - cursor > 0.15) {
      speechSegments.push({ start: cursor, end: winEnd });
    }

    if (speechSegments.length === 0) {
      state.notify('Klipte kesilecek uygun konuşma bölümü bulunamadı.', 'info');
      return;
    }

    state.pushHistory();
    let timelineCursor = target.startTime;
    const generatedClips: TimelineClip[] = speechSegments.map((seg, i) => {
      const dur = (seg.end - seg.start) / target.speed;
      const c: TimelineClip = {
        ...structuredClone(target),
        id: createId('clip'),
        name: `${target.name} #${i + 1}`,
        startTime: timelineCursor,
        duration: dur,
        sourceStart: seg.start,
      };
      timelineCursor += dur;
      return c;
    });

    const removedTotal = Math.max(0, target.duration - (timelineCursor - target.startTime));
    set((s) => ({
      clips: [...s.clips.filter((c) => c.id !== clipId), ...generatedClips],
      selectedClipId: generatedClips[0].id,
    }));
    state.notify(
      `Sessizlikler kesildi! ${generatedClips.length} akıcı parça oluşturuldu (${removedTotal.toFixed(1)}s boşluk temizlendi).`,
      'success'
    );
  },

  updateAISettings: (partial) => {
    const next = { ...get().aiSettings, ...partial };
    try {
      localStorage.setItem('cutforge_ai_settings', JSON.stringify(next));
    } catch {
      // ignore
    }
    set({ aiSettings: next });
  },

  getTotalDuration: () => {
    const { clips } = get();
    if (clips.length === 0) return 0;
    return clips.reduce((max, c) => Math.max(max, c.startTime + c.duration), 0);
  },

  serializeProject: () => {
    const { projectName, aspectRatio, fps, backgroundColor, mediaAssets, tracks, clips } = get();
    return JSON.stringify(
      { version: 1, projectName, aspectRatio, fps, backgroundColor, mediaAssets, tracks, clips },
      null,
      2
    );
  },

  loadSerializedProject: (json) => {
    const data = JSON.parse(json);
    set({
      projectName: data.projectName || 'Yüklenen Proje',
      aspectRatio: data.aspectRatio || ASPECT_RATIOS[0],
      fps: data.fps || 30,
      backgroundColor: data.backgroundColor || '#000000',
      mediaAssets: data.mediaAssets || [],
      tracks: data.tracks || DEFAULT_TRACKS,
      clips: data.clips || [],
      currentTime: 0,
      isPlaying: false,
      selectedClipId: null,
      historyPast: [],
      historyFuture: [],
    });
  },

  resetProject: () => {
    set({
      projectName: 'Yeni Proje',
      aspectRatio: ASPECT_RATIOS[0],
      fps: 30,
      backgroundColor: '#000000',
      mediaAssets: [],
      tracks: DEFAULT_TRACKS,
      clips: [],
      currentTime: 0,
      isPlaying: false,
      selectedClipId: null,
      historyPast: [],
      historyFuture: [],
    });
  },

  notify: (text, type = 'info') => {
    const id = createId('toast');
    set((s) => ({ toasts: [...s.toasts.slice(-3), { id, text, type }] }));
    setTimeout(() => {
      get().dismissToast(id);
    }, 4200);
  },

  dismissToast: (id) =>
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));
