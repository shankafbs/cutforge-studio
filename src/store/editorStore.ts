import { create } from 'zustand';
import {
  AISettings,
  AspectRatioPreset,
  CanvasBackgroundMode,
  ColorAdjustments,
  CustomFontItem,
  InspectorTab,
  KeyframeItem,
  LeftTab,
  MediaAsset,
  TextSettings,
  TimelineClip,
  TimelineMarker,
  TimelineTrack,
  TransitionSettings,
} from '../types/editor';
import {
  ASPECT_RATIOS,
  CANVAS_GRADIENTS,
  DEFAULT_ADJUSTMENTS,
  DEFAULT_MASK,
  DEFAULT_TEXT,
  DEFAULT_TRANSFORM,
  EFFECT_PRESETS,
  MOTION_KEYFRAME_PRESETS,
  SCENE_LOOK_PRESETS,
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

export interface BackgroundExportState {
  status: 'idle' | 'running' | 'done' | 'error' | 'canceled';
  minimized: boolean;
  percent: number;
  statusText: string;
  outputPath: string | null;
  completedMeta: string | null;
  error: string | null;
  fileName: string;
}

export interface BackgroundCaptionState {
  status: 'idle' | 'running' | 'done' | 'error' | 'canceled';
  minimized: boolean;
  percent: number;
  stage: string;
  message: string;
  addedCount: number;
  engineLabel: string | null;
  error: string | null;
}

type CopiedAttributes = Pick<
  TimelineClip,
  'transform' | 'crop' | 'adjustments' | 'lut' | 'filterId' | 'filterIntensity' | 'effects' | 'audio'
>;

interface EditorState {
  projectName: string;
  aspectRatio: AspectRatioPreset;
  fps: number;
  backgroundMode: CanvasBackgroundMode;
  backgroundColor: string;
  backgroundGradient: string;

  mediaAssets: MediaAsset[];
  tracks: TimelineTrack[];
  clips: TimelineClip[];
  markers: TimelineMarker[];
  customFonts: CustomFontItem[];

  currentTime: number;
  isPlaying: boolean;
  zoom: number; // pixels per second (14..280)
  snapEnabled: boolean;
  rippleMode: boolean;
  toolMode: 'select' | 'blade';

  selectedClipId: string | null;
  selectedClipIds: string[];
  selectedTrackId: string | null;
  clipboardClips: TimelineClip[];
  copiedAttributes: CopiedAttributes | null;
  leftTab: LeftTab;
  inspectorTab: InspectorTab;
  showExportModal: boolean;
  showSafeZones: boolean;

  historyPast: HistorySnapshot[];
  historyFuture: HistorySnapshot[];

  aiSettings: AISettings;
  toasts: ToastMessage[];
  captionModalClipId: string | null;
  captionModalMinimized: boolean;
  bgExport: BackgroundExportState;
  bgCaption: BackgroundCaptionState;
  lastProjectFilePath: string | null;

  // Actions
  setProjectName: (name: string) => void;
  setCustomFonts: (fonts: CustomFontItem[]) => void;
  addCustomFont: (font: CustomFontItem) => void;
  setAspectRatio: (preset: AspectRatioPreset) => void;
  setBackgroundMode: (mode: CanvasBackgroundMode) => void;
  setBackgroundColor: (color: string) => void;
  setBackgroundGradient: (gradientId: string) => void;
  setCurrentTime: (time: number) => void;
  setIsPlaying: (playing: boolean) => void;
  togglePlay: () => void;
  setZoom: (zoom: number) => void;
  setSnapEnabled: (enabled: boolean) => void;
  setRippleMode: (enabled: boolean) => void;
  setToolMode: (mode: 'select' | 'blade') => void;
  setSelectedClipId: (id: string | null) => void;
  setSelectedClipIds: (ids: string[]) => void;
  toggleSelectClip: (id: string) => void;
  selectAllClips: () => void;
  setLeftTab: (tab: LeftTab) => void;
  setInspectorTab: (tab: InspectorTab) => void;
  setShowExportModal: (show: boolean) => void;
  setShowSafeZones: (show: boolean) => void;
  setCaptionModalClipId: (clipId: string | null) => void;
  setBgExport: (partial: Partial<BackgroundExportState>) => void;
  resetBgExport: () => void;
  minimizeExportToBackground: () => void;
  restoreExportModal: () => void;
  setBgCaption: (partial: Partial<BackgroundCaptionState>) => void;
  resetBgCaption: () => void;
  minimizeCaptionToBackground: () => void;
  restoreCaptionModal: () => void;
  setLastProjectFilePath: (filePath: string | null) => void;

  // Markers / Bookmarks (OpenCut & CapCut Pro)
  addMarker: (time?: number, label?: string, color?: string) => void;
  removeMarker: (id: string) => void;
  clearMarkers: () => void;

  // Media
  addMediaAssets: (assets: MediaAsset[]) => void;
  updateMediaAssetThumbnails: (assetId: string, thumbnails: string[]) => void;
  updateMediaAssetUrl: (assetId: string, url: string) => void;
  removeMediaAsset: (assetId: string) => void;
  removeMediaAssets: (assetIds: string[]) => void;

  // Tracks
  addTrack: (type: TimelineTrack['type']) => string;
  removeTrack: (trackId: string) => void;
  toggleTrackMute: (trackId: string) => void;
  toggleTrackHidden: (trackId: string) => void;
  toggleTrackLock: (trackId: string) => void;

  // Clips — Basic
  addAssetToTimeline: (asset: MediaAsset, startTime?: number, trackId?: string) => void;
  addAssetsToTimeline: (
    assets: MediaAsset[],
    placement?: 'playhead' | 'start' | 'end',
    trackId?: string
  ) => void;
  addTextClip: (
    textPartial?: Partial<TextSettings>,
    startTime?: number,
    duration?: number,
    name?: string,
    opts?: { yPercent?: number; trackId?: string }
  ) => void;
  addStickerClip: (emoji: string, name: string, startTime?: number) => void;
  addCaptionsBatch: (
    items: { start: number; end: number; text: string }[],
    style?: Partial<TextSettings>,
    opts?: { opacity?: number; yPercent?: number; replaceExisting?: boolean }
  ) => void;
  clearAllCaptions: () => void;
  applyTextStyleToAllCaptions: (sourceClipId: string) => void;
  updateClip: (clipId: string, updater: (clip: TimelineClip) => TimelineClip, recordHistory?: boolean) => void;
  moveClip: (clipId: string, newStartTime: number, newTrackId?: string) => void;
  moveClipToNewAudioTrack: (clipId: string, newStartTime: number, recordHistory?: boolean) => string | null;
  moveClipToNewTextTrack: (clipId: string, newStartTime: number, recordHistory?: boolean) => string | null;
  moveClipsBatch: (
    initialStarts: Record<string, number>,
    deltaTime: number,
    primaryClipId?: string,
    newTrackId?: string,
    initialTrackSnapshot?: Record<string, { startTime: number; trackId: string }>
  ) => void;
  compactTrackGaps: (trackId?: string, recordHistory?: boolean) => void;
  trimClipLeft: (clipId: string, newStartTime: number) => void;
  trimClipRight: (clipId: string, newDuration: number) => void;
  splitClipAtPlayhead: (clipId?: string) => void;
  splitClipAtTime: (time: number, clipId?: string) => void;
  deleteClip: (clipId?: string, ripple?: boolean) => void;
  deleteClips: (clipIds?: string[], ripple?: boolean) => void;
  duplicateClip: (clipId?: string) => void;
  applySilenceCutToClip: (clipId: string, silentIntervals: { start: number; end: number }[]) => void;

  // Clips — CapCut Pro Timeline & Context Menu Operations
  trimStartToPlayhead: (clipId?: string) => void;
  trimEndToPlayhead: (clipId?: string) => void;
  copyClips: (clipIds?: string[]) => void;
  cutClips: (clipIds?: string[]) => void;
  pasteClips: (atTime?: number) => void;
  toggleClipReverse: (clipIds?: string[]) => void;
  toggleClipFlipH: (clipIds?: string[]) => void;
  toggleClipFlipV: (clipIds?: string[]) => void;
  rotateClip90: (clipIds?: string[]) => void;
  fitClipToCanvas: (clipId?: string) => void;
  toggleClipMute: (clipIds?: string[]) => void;
  toggleClipDisabled: (clipIds?: string[]) => void;
  setClipSpeed: (clipId: string, speed: number) => void;
  extractAudioFromClip: (clipId?: string) => void;
  restoreClipAudio: (clipId?: string) => void;
  freezeFrameAtPlayhead: (clipId?: string) => void;
  mergeClips: (clipIds?: string[]) => void;
  ungroupClips: (clipIds?: string[]) => void;
  closeGapOnTrack: (trackId: string, atTime: number) => void;
  copyClipAttributes: (clipId?: string) => void;
  pasteClipAttributes: (clipIds?: string[]) => void;
  replaceClipMedia: (clipId: string, asset: MediaAsset) => void;

  // Keyframes, Effects, Transitions & Captions Export
  addClipEffect: (clipId: string, effectId: string, name: string) => void;
  removeClipEffect: (clipId: string, effectId: string) => void;
  clearClipEffects: (clipId: string) => void;
  clearClipFilter: (clipId: string) => void;
  applyScenePreset: (clipId: string, presetId: string) => void;
  resetSceneLook: (clipId: string) => void;
  applyColorMatchBatch: (
    updates: Array<{ clipId: string; adjustments: Partial<ColorAdjustments> }>,
    summaryMessage?: string
  ) => void;
  addOrUpdateKeyframe: (clipId: string) => void;
  removeKeyframe: (clipId: string, keyframeId: string) => void;
  clearKeyframes: (clipId: string) => void;
  applyMotionPreset: (clipId: string, presetId: string) => void;
  applyTransitionToAllClips: (transition: TransitionSettings | null, side: 'in' | 'out' | 'both') => void;
  applySeamTransition: (leftClipId: string, rightClipId: string, transition: TransitionSettings | null) => void;
  applyTransitionToAllSeams: (transition: TransitionSettings | null, trackId?: string) => void;
  exportCaptionsAsSRT: () => string;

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
  { id: 'track_text_1', name: 'Metin / Altyazı', type: 'text', muted: false, hidden: false, locked: false, height: 44 },
  { id: 'track_video_2', name: 'Üst Video', type: 'video', muted: false, hidden: false, locked: false, height: 66 },
  { id: 'track_video_1', name: 'Ana Video', type: 'video', muted: false, hidden: false, locked: false, height: 74 },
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

function createBaseClip(
  partial: Partial<TimelineClip> &
    Pick<TimelineClip, 'id' | 'trackId' | 'type' | 'name' | 'startTime' | 'duration' | 'sourceStart' | 'sourceDuration'>
): TimelineClip {
  return {
    speed: 1,
    reversed: false,
    frozen: false,
    disabled: false,
    groupId: null,
    transform: { ...DEFAULT_TRANSFORM },
    keyframes: [],
    mask: { ...DEFAULT_MASK },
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

function resolveTargetIds(state: EditorState, clipIds?: string[]): string[] {
  if (clipIds && clipIds.length > 0) return clipIds;
  if (state.selectedClipIds.length > 0) return state.selectedClipIds;
  if (state.selectedClipId) return [state.selectedClipId];
  return [];
}

function expandGroupMemberIds(clips: TimelineClip[], ids: string[]): string[] {
  const idSet = new Set(ids);
  const groupIds = new Set<string>();
  for (const c of clips) {
    if (idSet.has(c.id) && c.groupId) groupIds.add(c.groupId);
  }
  if (groupIds.size > 0) {
    for (const c of clips) {
      if (c.groupId && groupIds.has(c.groupId)) idSet.add(c.id);
    }
  }
  return Array.from(idSet);
}

/**
 * Guarantees zero overlapping clips on a given track (clips always sit side-by-side).
 * Clips in `priorityIds` win ties when placed at the exact same startTime.
 */
function resolveTrackNoOverlap(
  clips: TimelineClip[],
  trackId: string,
  priorityIds?: Set<string>
): TimelineClip[] {
  const lane = clips
    .filter((c) => c.trackId === trackId)
    .sort((a, b) => {
      if (Math.abs(a.startTime - b.startTime) > 0.004) return a.startTime - b.startTime;
      const aPri = priorityIds?.has(a.id) ? 0 : 1;
      const bPri = priorityIds?.has(b.id) ? 0 : 1;
      if (aPri !== bPri) return aPri - bPri;
      return a.id.localeCompare(b.id);
    });

  if (lane.length < 2) return clips;

  const adjusted = new Map<string, number>();
  let cursor = 0;
  let changed = false;

  for (const c of lane) {
    const start = Math.max(cursor, Math.max(0, c.startTime));
    if (Math.abs(start - c.startTime) > 0.0005) {
      adjusted.set(c.id, Number(start.toFixed(4)));
      changed = true;
    }
    cursor = start + c.duration;
  }

  if (!changed) return clips;
  return clips.map((c) => (adjusted.has(c.id) ? { ...c, startTime: adjusted.get(c.id)! } : c));
}

/**
 * Closes all gaps on a given track by packing clips tightly side-by-side.
 * If `anchorAtZero` is true (e.g. main video track), the first clip snaps to 0s;
 * otherwise the first clip keeps its startTime (or 0 if ripple-deleted from start) and all inter-clip gaps close.
 */
function compactTrackClips(
  clips: TimelineClip[],
  trackId: string,
  anchorAtZero = true
): { clips: TimelineClip[]; closedSeconds: number } {
  const lane = clips
    .filter((c) => c.trackId === trackId)
    .sort((a, b) => a.startTime - b.startTime);

  if (lane.length === 0) return { clips, closedSeconds: 0 };

  const adjusted = new Map<string, number>();
  let cursor = anchorAtZero ? 0 : Math.max(0, lane[0].startTime);
  let closedSeconds = 0;

  for (const c of lane) {
    const nextStart = Number(cursor.toFixed(4));
    const diff = c.startTime - nextStart;
    if (Math.abs(diff) > 0.002) {
      if (diff > 0) closedSeconds += diff;
      adjusted.set(c.id, nextStart);
    }
    cursor = nextStart + c.duration;
  }

  if (adjusted.size === 0) return { clips, closedSeconds: 0 };
  return {
    clips: clips.map((c) => (adjusted.has(c.id) ? { ...c, startTime: adjusted.get(c.id)! } : c)),
    closedSeconds,
  };
}

function hasOverlapOnTrack(
  clips: TimelineClip[],
  trackId: string,
  startTime: number,
  duration: number,
  excludeId?: string
): boolean {
  const endTime = startTime + duration;
  return clips.some(
    (c) =>
      c.trackId === trackId &&
      c.id !== excludeId &&
      c.startTime < endTime - 0.02 &&
      c.startTime + c.duration > startTime + 0.02
  );
}

export const useEditorStore = create<EditorState>((set, get) => ({
  projectName: 'Adsız Proje',
  aspectRatio: ASPECT_RATIOS[0],
  fps: 30,
  backgroundMode: 'black',
  backgroundColor: '#000000',
  backgroundGradient: CANVAS_GRADIENTS[0].id,

  mediaAssets: [],
  tracks: DEFAULT_TRACKS,
  clips: [],
  markers: [],
  customFonts: [],

  currentTime: 0,
  isPlaying: false,
  zoom: 70,
  snapEnabled: true,
  rippleMode: false,
  toolMode: 'select',

  selectedClipId: null,
  selectedClipIds: [],
  selectedTrackId: null,
  clipboardClips: [],
  copiedAttributes: null,
  leftTab: 'media',
  inspectorTab: 'video',
  showExportModal: false,
  showSafeZones: false,

  historyPast: [],
  historyFuture: [],

  aiSettings: loadAISettings(),
  toasts: [],
  captionModalClipId: null,
  captionModalMinimized: false,
  bgExport: {
    status: 'idle',
    minimized: false,
    percent: 0,
    statusText: '',
    outputPath: null,
    completedMeta: null,
    error: null,
    fileName: '',
  },
  bgCaption: {
    status: 'idle',
    minimized: false,
    percent: 0,
    stage: '',
    message: '',
    addedCount: 0,
    engineLabel: null,
    error: null,
  },
  lastProjectFilePath: null,

  setProjectName: (projectName) => set({ projectName }),
  setCustomFonts: (customFonts) => set({ customFonts }),
  addCustomFont: (font) =>
    set((s) => ({
      customFonts: [font, ...s.customFonts.filter((f) => f.family !== font.family && f.filePath !== font.filePath)],
    })),
  setCaptionModalClipId: (captionModalClipId) =>
    set((s) => ({
      captionModalClipId,
      captionModalMinimized: false,
      bgCaption:
        captionModalClipId !== null && s.bgCaption.status !== 'running'
          ? { ...s.bgCaption, minimized: false }
          : captionModalClipId === null && s.bgCaption.status !== 'running'
          ? { ...s.bgCaption, minimized: false }
          : s.bgCaption,
    })),
  setBgExport: (partial) => set((s) => ({ bgExport: { ...s.bgExport, ...partial } })),
  resetBgExport: () =>
    set({
      bgExport: {
        status: 'idle',
        minimized: false,
        percent: 0,
        statusText: '',
        outputPath: null,
        completedMeta: null,
        error: null,
        fileName: '',
      },
    }),
  minimizeExportToBackground: () =>
    set((s) => ({
      showExportModal: false,
      bgExport: { ...s.bgExport, minimized: true },
    })),
  restoreExportModal: () =>
    set((s) => ({
      showExportModal: true,
      bgExport: { ...s.bgExport, minimized: false },
    })),
  setBgCaption: (partial) => set((s) => ({ bgCaption: { ...s.bgCaption, ...partial } })),
  resetBgCaption: () =>
    set({
      captionModalMinimized: false,
      bgCaption: {
        status: 'idle',
        minimized: false,
        percent: 0,
        stage: '',
        message: '',
        addedCount: 0,
        engineLabel: null,
        error: null,
      },
    }),
  minimizeCaptionToBackground: () =>
    set((s) => ({
      captionModalMinimized: true,
      bgCaption: { ...s.bgCaption, minimized: true },
    })),
  restoreCaptionModal: () =>
    set((s) => ({
      captionModalClipId: s.captionModalClipId || '__ALL_TIMELINE__',
      captionModalMinimized: false,
      bgCaption: { ...s.bgCaption, minimized: false },
    })),
  setLastProjectFilePath: (lastProjectFilePath) => set({ lastProjectFilePath }),
  setAspectRatio: (aspectRatio) => set({ aspectRatio }),
  setBackgroundMode: (backgroundMode) => set({ backgroundMode }),
  setBackgroundColor: (backgroundColor) => set({ backgroundColor }),
  setBackgroundGradient: (backgroundGradient) => set({ backgroundGradient }),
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
  setZoom: (zoom) => set({ zoom: clamp(zoom, 14, 280) }),
  setSnapEnabled: (snapEnabled) => {
    set({ snapEnabled });
    get().notify(
      snapEnabled ? 'Otomatik Hizalama (Mıknatıs) AÇIK' : 'Otomatik Hizalama KAPALI',
      'info'
    );
  },
  setRippleMode: (rippleMode) => {
    const state = get();
    if (rippleMode) {
      // Immediately close existing gaps on the main video track when enabled!
      const mainTrack =
        state.tracks.find((t) => t.id === 'track_video_1') ||
        state.tracks.find((t) => t.type === 'video');
      if (mainTrack) {
        const { clips: compacted, closedSeconds } = compactTrackClips(state.clips, mainTrack.id, true);
        if (closedSeconds > 0.01) {
          state.pushHistory();
          set({ rippleMode: true, clips: compacted });
          state.notify(
            `Otomatik Boşluk Kapatma AÇIK (${closedSeconds.toFixed(1)} sn boşluk kapatıldı!)`,
            'success'
          );
          return;
        }
      }
      set({ rippleMode: true });
      state.notify('Otomatik Boşluk Kapatma AÇIK — Silme, kırpma ve taşıma sonrası boşluklar otomatik kapanır.', 'success');
    } else {
      set({ rippleMode: false });
      state.notify('Otomatik Boşluk Kapatma KAPALI', 'info');
    }
  },
  setToolMode: (toolMode) => set({ toolMode }),
  setSelectedClipId: (selectedClipId) => {
    const clips = get().clips;
    const clip = clips.find((c) => c.id === selectedClipId);
    let inspectorTab = get().inspectorTab;
    if (clip) {
      if (clip.type === 'text' || clip.type === 'caption') inspectorTab = 'text';
      else if (clip.type === 'audio') inspectorTab = 'audio';
      else inspectorTab = 'video';
    }
    const expanded = selectedClipId ? expandGroupMemberIds(clips, [selectedClipId]) : [];
    set({ selectedClipId, selectedClipIds: expanded, inspectorTab });
  },
  setSelectedClipIds: (ids) => {
    const clips = get().clips;
    const unique = Array.from(new Set(ids)).filter((id) => clips.some((c) => c.id === id));
    const primary = unique[unique.length - 1] ?? null;
    const clip = clips.find((c) => c.id === primary);
    let inspectorTab = get().inspectorTab;
    if (clip) {
      if (clip.type === 'text' || clip.type === 'caption') inspectorTab = 'text';
      else if (clip.type === 'audio') inspectorTab = 'audio';
      else inspectorTab = 'video';
    }
    set({ selectedClipIds: unique, selectedClipId: primary, inspectorTab });
  },
  toggleSelectClip: (id) => {
    const { selectedClipIds } = get();
    const exists = selectedClipIds.includes(id);
    const next = exists ? selectedClipIds.filter((cid) => cid !== id) : [...selectedClipIds, id];
    get().setSelectedClipIds(next);
  },
  selectAllClips: () => {
    const allIds = get().clips.map((c) => c.id);
    get().setSelectedClipIds(allIds);
  },
  setLeftTab: (leftTab) => set({ leftTab }),
  setInspectorTab: (inspectorTab) => set({ inspectorTab }),
  setShowExportModal: (showExportModal) =>
    set((s) => ({
      showExportModal,
      bgExport: showExportModal ? { ...s.bgExport, minimized: false } : s.bgExport,
    })),
  setShowSafeZones: (showSafeZones) => set({ showSafeZones }),

  pushHistory: () => {
    const { tracks, clips, historyPast } = get();
    const snapshot: HistorySnapshot = {
      tracks: structuredClone(tracks),
      clips: structuredClone(clips),
    };
    set({
      historyPast: [...historyPast.slice(-49), snapshot],
      historyFuture: [],
    });
  },

  undo: () => {
    const { historyPast, historyFuture, tracks, clips, selectedClipIds } = get();
    if (historyPast.length === 0) return;

    const currentSig = JSON.stringify({ tracks, clips });
    const remainingPast = [...historyPast];
    let prev: HistorySnapshot | undefined;
    while (remainingPast.length > 0) {
      const candidate = remainingPast.pop()!;
      if (JSON.stringify(candidate) !== currentSig || remainingPast.length === 0) {
        prev = candidate;
        break;
      }
    }
    if (!prev) return;

    const validIds = new Set(prev.clips.map((c) => c.id));
    const nextSelIds = selectedClipIds.filter((id) => validIds.has(id));
    set({
      tracks: prev.tracks,
      clips: prev.clips,
      selectedClipIds: nextSelIds,
      selectedClipId: nextSelIds[0] || null,
      historyPast: remainingPast,
      historyFuture: [{ tracks: structuredClone(tracks), clips: structuredClone(clips) }, ...historyFuture.slice(0, 49)],
    });
  },

  redo: () => {
    const { historyPast, historyFuture, tracks, clips, selectedClipIds } = get();
    if (historyFuture.length === 0) return;
    const next = historyFuture[0];
    const validIds = new Set(next.clips.map((c) => c.id));
    const nextSelIds = selectedClipIds.filter((id) => validIds.has(id));
    set({
      tracks: next.tracks,
      clips: next.clips,
      selectedClipIds: nextSelIds,
      selectedClipId: nextSelIds[0] || null,
      historyPast: [...historyPast, { tracks: structuredClone(tracks), clips: structuredClone(clips) }],
      historyFuture: historyFuture.slice(1),
    });
  },

  addMediaAssets: (assets) =>
    set((state) => ({
      mediaAssets: [...assets, ...state.mediaAssets],
    })),

  updateMediaAssetThumbnails: (assetId, thumbnails) =>
    set((state) => ({
      mediaAssets: state.mediaAssets.map((a) => (a.id === assetId ? { ...a, thumbnails } : a)),
    })),

  updateMediaAssetUrl: (assetId, url) =>
    set((state) => ({
      mediaAssets: state.mediaAssets.map((a) => (a.id === assetId ? { ...a, url } : a)),
    })),

  removeMediaAsset: (assetId) =>
    set((state) => {
      const removed = state.mediaAssets.find((a) => a.id === assetId);
      const nextClips = removed?.filePath
        ? state.clips.map((c) =>
            c.assetId === assetId && !c.sourceFilePath ? { ...c, sourceFilePath: removed.filePath } : c
          )
        : state.clips;
      return {
        mediaAssets: state.mediaAssets.filter((a) => a.id !== assetId),
        clips: nextClips,
      };
    }),

  removeMediaAssets: (assetIds) => {
    const idSet = new Set(assetIds.filter(Boolean));
    if (idSet.size === 0) return;
    set((state) => {
      const removedPaths = new Map<string, string>();
      for (const a of state.mediaAssets) {
        if (idSet.has(a.id) && a.filePath) {
          removedPaths.set(a.id, a.filePath);
        }
      }
      const nextClips =
        removedPaths.size > 0
          ? state.clips.map((c) =>
              c.assetId && removedPaths.has(c.assetId) && !c.sourceFilePath
                ? { ...c, sourceFilePath: removedPaths.get(c.assetId) }
                : c
            )
          : state.clips;
      return {
        mediaAssets: state.mediaAssets.filter((a) => !idSet.has(a.id)),
        clips: nextClips,
      };
    });
  },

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
      height: type === 'video' ? 66 : type === 'audio' ? 52 : 44,
    };
    set((state) => {
      if (type === 'audio') {
        return { tracks: [...state.tracks, newTrack] };
      }
      if (type === 'video') {
        const firstVideoIdx = state.tracks.findIndex((t) => t.type === 'video');
        if (firstVideoIdx >= 0) {
          const next = [...state.tracks];
          next.splice(firstVideoIdx, 0, newTrack);
          return { tracks: next };
        }
      }
      return { tracks: [newTrack, ...state.tracks] };
    });
    return id;
  },

  removeTrack: (trackId) => {
    const state = get();
    const tr = state.tracks.find((t) => t.id === trackId);
    if (!tr) return;
    if (tr.id === 'track_video_1' || tr.id === 'track_audio_1' || tr.id === 'track_text_1') return;
    const sameTypeCount = state.tracks.filter((t) => t.type === tr.type).length;
    if (sameTypeCount <= 1) return;
    if (state.clips.some((c) => c.trackId === trackId)) {
      state.notify('Katmanı silmek için önce içindeki klipleri taşıyın veya silin.', 'info');
      return;
    }
    state.pushHistory();
    set((s) => ({
      tracks: s.tracks.filter((t) => t.id !== trackId),
    }));
    state.notify(`"${tr.name}" kaldırıldı.`, 'info');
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
    // When no explicit drop timestamp is passed (double-click or '+' button), insert at the playhead!
    if (startTime === undefined) {
      get().addAssetsToTimeline([asset], 'playhead', trackId);
      return;
    }

    const state = get();
    state.pushHistory();
    const targetTrackType: TimelineTrack['type'] = asset.type === 'audio' ? 'audio' : 'video';
    const duration = asset.type === 'image' ? 5 : Math.max(0.5, asset.duration || 5);
    const createTrackWithoutHistory = (type: TimelineTrack['type']): TimelineTrack => {
      const id = createId(`track_${type}`);
      const labels: Record<TimelineTrack['type'], string> = {
        video: 'Video Katmanı',
        audio: 'Ses Katmanı',
        text: 'Metin Katmanı',
        effect: 'Efekt Katmanı',
      };
      const curTracks = get().tracks;
      const count = curTracks.filter((t) => t.type === type).length + 1;
      const newTrack: TimelineTrack = {
        id,
        name: `${labels[type]} ${count}`,
        type,
        muted: false,
        hidden: false,
        locked: false,
        height: type === 'video' ? 66 : type === 'audio' ? 52 : 44,
      };
      set((s) => ({
        tracks: type === 'audio' ? [...s.tracks, newTrack] : [newTrack, ...s.tracks],
      }));
      return newTrack;
    };

    let targetTrack: TimelineTrack | undefined;
    let createdNewAudioTrackName: string | null = null;

    if (asset.type === 'audio' && trackId === '__NEW_AUDIO_TRACK__') {
      targetTrack = createTrackWithoutHistory('audio');
      createdNewAudioTrackName = targetTrack.name;
    } else {
      targetTrack = trackId
        ? state.tracks.find((t) => t.id === trackId && !t.locked)
        : state.tracks.find((t) => t.id === (targetTrackType === 'audio' ? 'track_audio_1' : 'track_video_1') && !t.locked) ||
          state.tracks.find((t) => t.type === targetTrackType && !t.locked);

      if (!targetTrack) {
        targetTrack = state.tracks.find((t) => t.type === targetTrackType && !t.locked) || createTrackWithoutHistory(targetTrackType);
      }
    }

    const defaultStart = Math.max(0, startTime);

    // CapCut-style multi-layer audio: if an audio file/SFX is dropped onto an occupied timestamp,
    // automatically find the next free lower audio track or create a new audio track so overlapping sounds stay organized!
    if (
      asset.type === 'audio' &&
      trackId !== '__NEW_AUDIO_TRACK__' &&
      hasOverlapOnTrack(get().clips, targetTrack.id, defaultStart, duration)
    ) {
      const allAudioTracks = get().tracks.filter((t) => t.type === 'audio' && !t.locked);
      const startIdx = Math.max(0, allAudioTracks.findIndex((t) => t.id === targetTrack!.id));
      let freeTrack: TimelineTrack | undefined;
      for (let i = startIdx + 1; i < allAudioTracks.length; i++) {
        if (!hasOverlapOnTrack(get().clips, allAudioTracks[i].id, defaultStart, duration)) {
          freeTrack = allAudioTracks[i];
          break;
        }
      }
      if (!freeTrack) {
        freeTrack = createTrackWithoutHistory('audio');
        createdNewAudioTrackName = freeTrack.name;
      }
      targetTrack = freeTrack;
    }

    const clip = createBaseClip({
      id: createId('clip'),
      trackId: targetTrack.id,
      assetId: asset.id,
      sourceFilePath: asset.filePath,
      type: asset.type,
      name: asset.name,
      startTime: defaultStart,
      duration,
      sourceStart: 0,
      sourceDuration: duration,
    });

    set((s) => {
      let nextClips = resolveTrackNoOverlap([...s.clips, clip], targetTrack!.id, new Set([clip.id]));
      if (s.rippleMode && targetTrack!.id === 'track_video_1') {
        nextClips = compactTrackClips(nextClips, targetTrack!.id, true).clips;
      }
      return {
        clips: nextClips,
        selectedClipId: clip.id,
        selectedClipIds: [clip.id],
        inspectorTab: asset.type === 'audio' ? 'audio' : 'video',
      };
    });

    if (createdNewAudioTrackName) {
      get().notify(`${createdNewAudioTrackName} otomatik oluşturuldu!`, 'success');
    }
  },

  addAssetsToTimeline: (assets, placement = 'playhead', trackId) => {
    if (!assets || assets.length === 0) return;
    const state = get();
    state.pushHistory();

    const createTrackWithoutHistory = (type: TimelineTrack['type']): TimelineTrack => {
      const id = createId(`track_${type}`);
      const labels: Record<TimelineTrack['type'], string> = {
        video: 'Video Katmanı',
        audio: 'Ses Katmanı',
        text: 'Metin Katmanı',
        effect: 'Efekt Katmanı',
      };
      const curTracks = get().tracks;
      const count = curTracks.filter((t) => t.type === type).length + 1;
      const newTrack: TimelineTrack = {
        id,
        name: `${labels[type]} ${count}`,
        type,
        muted: false,
        hidden: false,
        locked: false,
        height: type === 'video' ? 66 : type === 'audio' ? 52 : 44,
      };
      set((s) => ({
        tracks: type === 'audio' ? [...s.tracks, newTrack] : [newTrack, ...s.tracks],
      }));
      return newTrack;
    };

    const resolveTargetTrack = (asset: MediaAsset): TimelineTrack => {
      const targetTrackType: TimelineTrack['type'] = asset.type === 'audio' ? 'audio' : 'video';
      if (asset.type === 'audio' && trackId === '__NEW_AUDIO_TRACK__') {
        return createTrackWithoutHistory('audio');
      }
      const preferred = trackId
        ? get().tracks.find((t) => t.id === trackId && !t.locked)
        : get().tracks.find(
            (t) => t.id === (targetTrackType === 'audio' ? 'track_audio_1' : 'track_video_1') && !t.locked
          ) || get().tracks.find((t) => t.type === targetTrackType && !t.locked);
      return preferred || createTrackWithoutHistory(targetTrackType);
    };

    // Group assets by their target track so we can ripple-insert each batch cleanly
    const byTrack = new Map<string, { track: TimelineTrack; items: MediaAsset[] }>();
    for (const asset of assets) {
      const tr = resolveTargetTrack(asset);
      const entry = byTrack.get(tr.id);
      if (entry) {
        entry.items.push(asset);
      } else {
        byTrack.set(tr.id, { track: tr, items: [asset] });
      }
    }

    let workingClips = [...get().clips];
    const createdIds: string[] = [];
    let lastInsertedType: MediaAsset['type'] = assets[assets.length - 1].type;
    let firstInsertTime = Math.max(0, state.currentTime);
    const createdAudioTrackNames: string[] = [];

    for (const { track, items } of byTrack.values()) {
      const isAudioTrack = track.type === 'audio';
      const totalDur = items.reduce(
        (sum, a) => sum + (a.type === 'image' ? 5 : Math.max(0.5, a.duration || 5)),
        0
      );

      if (isAudioTrack) {
        const trackClips = workingClips.filter((c) => c.trackId === track.id);
        let anchor =
          placement === 'start'
            ? 0
            : placement === 'end'
            ? trackClips.reduce((max, c) => Math.max(max, c.startTime + c.duration), 0)
            : Math.max(0, state.currentTime);

        let activeTrack = track;
        if (placement === 'playhead' && hasOverlapOnTrack(workingClips, activeTrack.id, anchor, totalDur)) {
          const allAudioTracks = get().tracks.filter((t) => t.type === 'audio' && !t.locked);
          const startIdx = Math.max(0, allAudioTracks.findIndex((t) => t.id === activeTrack.id));
          let freeTrack: TimelineTrack | undefined;
          for (let i = startIdx + 1; i < allAudioTracks.length; i++) {
            if (!hasOverlapOnTrack(workingClips, allAudioTracks[i].id, anchor, totalDur)) {
              freeTrack = allAudioTracks[i];
              break;
            }
          }
          if (!freeTrack) {
            freeTrack = createTrackWithoutHistory('audio');
            createdAudioTrackNames.push(freeTrack.name);
          }
          activeTrack = freeTrack;
        } else if (placement === 'start') {
          workingClips = workingClips.map((c) =>
            c.trackId === activeTrack.id
              ? { ...c, startTime: Number((c.startTime + totalDur).toFixed(4)) }
              : c
          );
        }

        let cursor = anchor;
        for (const a of items) {
          const dur = a.type === 'image' ? 5 : Math.max(0.5, a.duration || 5);
          const clip = createBaseClip({
            id: createId('clip'),
            trackId: activeTrack.id,
            assetId: a.id,
            sourceFilePath: a.filePath,
            type: a.type,
            name: a.name,
            startTime: Number(cursor.toFixed(4)),
            duration: dur,
            sourceStart: 0,
            sourceDuration: dur,
          });
          workingClips.push(clip);
          createdIds.push(clip.id);
          cursor += dur;
        }
        workingClips = resolveTrackNoOverlap(workingClips, activeTrack.id, new Set(createdIds));
        firstInsertTime = anchor;
      } else {
        // Video / image track: exact insert at playhead (splitting an occupied clip if needed), start (0s), or end!
        const trackClips = workingClips.filter((c) => c.trackId === track.id);
        const anchor =
          placement === 'start'
            ? 0
            : placement === 'end'
            ? trackClips.reduce((max, c) => Math.max(max, c.startTime + c.duration), 0)
            : Math.max(0, state.currentTime);

        if (placement === 'start') {
          workingClips = workingClips.map((c) =>
            c.trackId === track.id
              ? { ...c, startTime: Number((c.startTime + totalDur).toFixed(4)) }
              : c
          );
        } else if (placement === 'playhead') {
          const splitApplied: TimelineClip[] = [];
          for (const c of workingClips) {
            if (c.trackId !== track.id) {
              splitApplied.push(c);
              continue;
            }
            const cEnd = c.startTime + c.duration;
            // Playhead is strictly inside this clip -> split into left & shifted right halves!
            if (anchor > c.startTime + 0.05 && anchor < cEnd - 0.05) {
              const leftDur = Number((anchor - c.startTime).toFixed(4));
              const rightDur = Number((c.duration - leftDur).toFixed(4));
              const leftSourceDur = leftDur * c.speed;
              const rightSourceStart = Number((c.sourceStart + leftSourceDur).toFixed(4));
              const leftClip: TimelineClip = {
                ...c,
                duration: leftDur,
                sourceDuration: leftSourceDur,
                keyframes: (c.keyframes || []).filter((k) => k.time <= leftDur + 0.01),
              };
              const rightClip: TimelineClip = {
                ...c,
                id: createId('clip'),
                startTime: Number((anchor + totalDur).toFixed(4)),
                duration: rightDur,
                sourceStart: rightSourceStart,
                sourceDuration: rightDur * c.speed,
                keyframes: (c.keyframes || [])
                  .filter((k) => k.time >= leftDur - 0.01)
                  .map((k) => ({ ...k, id: createId('kf'), time: Number((k.time - leftDur).toFixed(4)) })),
              };
              splitApplied.push(leftClip, rightClip);
            } else if (c.startTime >= anchor - 0.05) {
              // Clip starts at or after playhead -> shift right to make room without overlap
              splitApplied.push({
                ...c,
                startTime: Number((c.startTime + totalDur).toFixed(4)),
              });
            } else {
              splitApplied.push(c);
            }
          }
          workingClips = splitApplied;
        }

        let cursor = anchor;
        const newClipIds = new Set<string>();
        for (const a of items) {
          const dur = a.type === 'image' ? 5 : Math.max(0.5, a.duration || 5);
          const clip = createBaseClip({
            id: createId('clip'),
            trackId: track.id,
            assetId: a.id,
            sourceFilePath: a.filePath,
            type: a.type,
            name: a.name,
            startTime: Number(cursor.toFixed(4)),
            duration: dur,
            sourceStart: 0,
            sourceDuration: dur,
          });
          workingClips.push(clip);
          createdIds.push(clip.id);
          newClipIds.add(clip.id);
          cursor += dur;
        }
        workingClips = resolveTrackNoOverlap(workingClips, track.id, newClipIds);
        firstInsertTime = anchor;
      }
    }

    set(() => ({
      clips: workingClips,
      selectedClipId: createdIds[0] || null,
      selectedClipIds: createdIds,
      currentTime: firstInsertTime,
      inspectorTab: lastInsertedType === 'audio' ? 'audio' : 'video',
    }));

    if (createdAudioTrackNames.length > 0) {
      get().notify(`${createdAudioTrackNames[0]} otomatik oluşturuldu!`, 'success');
    }
  },

  addTextClip: (textPartial, startTime, duration = 4, name, opts) => {
    const state = get();
    state.pushHistory();
    const targetStart = Math.max(0, Number((startTime ?? state.currentTime).toFixed(4)));
    const targetDur = Math.max(0.25, duration);
    const targetEnd = targetStart + targetDur;

    const isTrackFreeAt = (tid: string) =>
      !state.clips.some(
        (c) =>
          c.trackId === tid &&
          c.startTime < targetEnd - 0.01 &&
          c.startTime + c.duration > targetStart + 0.01
      );

    // Search existing unlocked text tracks (bottom-up so Metin / Altyazı fills first, then Metin Katmanı 2, 3, ... unlimited!)
    const unlockedTextTracks = state.tracks.filter((t) => t.type === 'text' && !t.locked);
    let textTrack: TimelineTrack | undefined =
      opts?.trackId && unlockedTextTracks.some((t) => t.id === opts.trackId && isTrackFreeAt(t.id))
        ? unlockedTextTracks.find((t) => t.id === opts.trackId)
        : [...unlockedTextTracks].reverse().find((t) => isTrackFreeAt(t.id));

    let nextTracks = state.tracks;
    let createdTrackName: string | null = null;
    if (!textTrack) {
      const id = createId('track_text');
      const count = state.tracks.filter((t) => t.type === 'text').length + 1;
      textTrack = {
        id,
        name: `Metin Katmanı ${count}`,
        type: 'text',
        muted: false,
        hidden: false,
        locked: false,
        height: 44,
      };
      nextTracks = [textTrack, ...state.tracks];
      if (count > 1) createdTrackName = textTrack.name;
    }

    // Smart vertical stagger so multiple simultaneous texts stack neatly one below another (alt alta) instead of hiding each other!
    let yPos = 0;
    if (typeof opts?.yPercent === 'number') {
      yPos = clamp(opts.yPercent, -46, 46);
    } else {
      const overlappingYs = state.clips
        .filter(
          (c) =>
            (c.type === 'text' || c.type === 'caption' || c.type === 'sticker') &&
            !c.disabled &&
            c.startTime < targetEnd - 0.01 &&
            c.startTime + c.duration > targetStart + 0.01
        )
        .map((c) => c.transform?.y ?? 0);

      if (overlappingYs.length > 0) {
        const candidateSlots = [0, 12, 24, -12, -24, 36, -36, 44, -44, 6, 18, 30, -6, -18, -30];
        const freeSlot = candidateSlots.find((slot) => overlappingYs.every((oy) => Math.abs(oy - slot) >= 6.5));
        yPos = freeSlot !== undefined ? freeSlot : clamp(-38 + ((overlappingYs.length * 9) % 76), -44, 44);
      }
    }

    const text: TextSettings = { ...DEFAULT_TEXT, ...textPartial };
    const clip = createBaseClip({
      id: createId('text'),
      trackId: textTrack.id,
      type: 'text',
      name: name || text.content.slice(0, 22) || 'Metin',
      startTime: targetStart,
      duration: targetDur,
      sourceStart: 0,
      sourceDuration: targetDur,
      transform: { ...DEFAULT_TRANSFORM, y: yPos },
      text,
    });
    set((s) => ({
      tracks: nextTracks,
      clips: resolveTrackNoOverlap([...s.clips, clip], textTrack!.id, new Set([clip.id])),
      selectedClipId: clip.id,
      selectedClipIds: [clip.id],
      inspectorTab: 'text',
    }));
    if (createdTrackName) {
      get().notify(`${createdTrackName} otomatik oluşturuldu — sınırsız alt alta metin ekleyebilirsiniz!`, 'info');
    }
  },

  addStickerClip: (emoji, name, startTime) => {
    const state = get();
    state.pushHistory();
    const targetStart = Math.max(0, Number((startTime ?? state.currentTime).toFixed(4)));
    const targetDur = 3.5;
    const targetEnd = targetStart + targetDur;

    const isTrackFreeAt = (tid: string) =>
      !state.clips.some(
        (c) =>
          c.trackId === tid &&
          c.startTime < targetEnd - 0.01 &&
          c.startTime + c.duration > targetStart + 0.01
      );

    const unlockedTextTracks = state.tracks.filter((t) => t.type === 'text' && !t.locked);
    let textTrack = [...unlockedTextTracks].reverse().find((t) => isTrackFreeAt(t.id));
    let nextTracks = state.tracks;
    if (!textTrack) {
      const id = createId('track_text');
      const count = state.tracks.filter((t) => t.type === 'text').length + 1;
      textTrack = {
        id,
        name: `Metin Katmanı ${count}`,
        type: 'text',
        muted: false,
        hidden: false,
        locked: false,
        height: 44,
      };
      nextTracks = [textTrack, ...state.tracks];
    }

    const clip = createBaseClip({
      id: createId('sticker'),
      trackId: textTrack.id,
      type: 'sticker',
      name: `${emoji} ${name}`,
      startTime: targetStart,
      duration: targetDur,
      sourceStart: 0,
      sourceDuration: targetDur,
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
      tracks: nextTracks,
      clips: resolveTrackNoOverlap([...s.clips, clip], textTrack!.id, new Set([clip.id])),
      selectedClipId: clip.id,
      selectedClipIds: [clip.id],
      inspectorTab: 'video',
    }));
  },

  addCaptionsBatch: (items, style, opts) => {
    const cleaned = items
      .filter((it) => it && typeof it.text === 'string' && it.text.trim())
      .map((it) => ({
        start: Math.max(0, Number(it.start) || 0),
        end: Math.max(Math.max(0, Number(it.start) || 0) + 0.16, Number(it.end) || (Number(it.start) || 0) + 0.4),
        text: it.text.replace(/\s+/g, ' ').trim(),
      }))
      .sort((a, b) => a.start - b.start || a.end - b.end);
    if (cleaned.length === 0) return;

    // Strictly guarantee ZERO overlapping captions on the text track / preview canvas (20ms gap)
    const GAP = 0.02;
    const MIN_DUR = 0.14;
    const deoverlapped: { start: number; end: number; text: string }[] = [];
    for (const cur of cleaned) {
      let start = Number(cur.start.toFixed(3));
      let end = Number(Math.max(start + MIN_DUR, cur.end).toFixed(3));
      if (deoverlapped.length > 0) {
        const prev = deoverlapped[deoverlapped.length - 1];
        if (start < prev.end + GAP) {
          if (start - prev.start >= 0.2) {
            prev.end = Number(Math.max(prev.start + MIN_DUR, start - GAP).toFixed(3));
          }
          if (start < prev.end + GAP) {
            start = Number((prev.end + GAP).toFixed(3));
            if (end - start < MIN_DUR) {
              if (end + 0.1 <= start) continue;
              end = Number((start + 0.25).toFixed(3));
            }
          }
        }
      }
      deoverlapped.push({ start, end, text: cur.text });
    }
    for (let i = 0; i < deoverlapped.length - 1; i++) {
      const maxEnd = Number((deoverlapped[i + 1].start - GAP).toFixed(3));
      if (deoverlapped[i].end > maxEnd) {
        deoverlapped[i].end = Math.max(Number((deoverlapped[i].start + 0.12).toFixed(3)), maxEnd);
      }
    }
    if (deoverlapped.length === 0) return;

    const state = get();
    state.pushHistory();
    let textTrack = state.tracks.find((t) => t.type === 'text');
    let nextTracks = state.tracks;
    if (!textTrack) {
      const id = createId('track_text');
      const count = state.tracks.filter((t) => t.type === 'text').length + 1;
      const createdTrack: TimelineTrack = {
        id,
        name: `Metin Katmanı ${count}`,
        type: 'text',
        muted: false,
        hidden: false,
        locked: false,
        height: 44,
      };
      textTrack = createdTrack;
      nextTracks = [createdTrack, ...state.tracks];
    }
    const yPos = opts?.yPercent ?? 36;
    const opacity = opts?.opacity ?? 1;
    const newClips: TimelineClip[] = deoverlapped.map((item) => {
      const dur = Number(Math.max(0.14, item.end - item.start).toFixed(3));
      return createBaseClip({
        id: createId('cap'),
        trackId: textTrack!.id,
        type: 'caption',
        name: item.text.slice(0, 24),
        startTime: item.start,
        duration: dur,
        sourceStart: 0,
        sourceDuration: dur,
        transform: { ...DEFAULT_TRANSFORM, y: yPos, opacity },
        text: {
          ...DEFAULT_TEXT,
          fontSize: 48,
          fontWeight: 'bold',
          strokeColor: '#000000',
          strokeWidth: 4,
          animation: 'fade',
          exitAnimation: 'fade',
          karaokeHighlightColor: '#ffe600',
          ...style,
          content: item.text,
        },
      });
    });
    set((s) => {
      const baseClips = opts?.replaceExisting ? s.clips.filter((c) => c.type !== 'caption') : s.clips;
      return {
        tracks: nextTracks,
        clips: [...baseClips, ...newClips],
        selectedClipId: newClips[0].id,
        selectedClipIds: [newClips[0].id],
        inspectorTab: 'text',
      };
    });
  },

  clearAllCaptions: () => {
    const state = get();
    const count = state.clips.filter((c) => c.type === 'caption').length;
    if (count === 0) return;
    state.pushHistory();
    set((s) => {
      const remaining = s.clips.filter((c) => c.type !== 'caption');
      const validIds = new Set(remaining.map((c) => c.id));
      const nextSel = s.selectedClipIds.filter((id) => validIds.has(id));
      return {
        clips: remaining,
        selectedClipIds: nextSel,
        selectedClipId: nextSel[0] || null,
      };
    });
    state.notify(`${count} otomatik altyazı silindi (Ctrl+Z ile geri alınabilir).`, 'info');
  },

  applyTextStyleToAllCaptions: (sourceClipId) => {
    const state = get();
    const src = state.clips.find((c) => c.id === sourceClipId);
    if (!src || !src.text) return;
    const targetCount = state.clips.filter((c) => c.type === 'caption').length;
    if (targetCount === 0) return;

    state.pushHistory();
    const { content: _ignore, ...styleWithoutContent } = src.text;
    set((s) => ({
      clips: s.clips.map((c) => {
        if (c.type !== 'caption' || !c.text) return c;
        return {
          ...c,
          transform: {
            ...c.transform,
            opacity: src.transform.opacity,
            y: src.transform.y,
            x: src.transform.x,
            scale: src.transform.scale,
          },
          text: {
            ...c.text,
            ...styleWithoutContent,
            content: c.text.content,
          },
        };
      }),
    }));
    state.notify(`Stil (renk, boyut, opaklık, efekt) ${targetCount} altyazının tamamına uygulandı!`, 'success');
  },

  updateClip: (clipId, updater, recordHistory = false) => {
    if (recordHistory) get().pushHistory();
    set((state) => ({
      clips: state.clips.map((c) => (c.id === clipId ? updater(c) : c)),
    }));
  },

  moveClip: (clipId, newStartTime, newTrackId) => {
    set((state) => {
      const target = state.clips.find((c) => c.id === clipId);
      if (!target) return state;
      const destTrackId = newTrackId ?? target.trackId;
      const moved = state.clips.map((c) =>
        c.id === clipId
          ? {
              ...c,
              startTime: Math.max(0, newStartTime),
              trackId: destTrackId,
            }
          : c
      );
      return {
        clips: resolveTrackNoOverlap(moved, destTrackId, new Set([clipId])),
      };
    });
  },

  moveClipToNewAudioTrack: (clipId, newStartTime, recordHistory = false) => {
    const state = get();
    const clip = state.clips.find((c) => c.id === clipId);
    if (!clip || clip.type !== 'audio') return null;

    if (recordHistory) state.pushHistory();

    const audioCount = state.tracks.filter((t) => t.type === 'audio').length + 1;
    const newTrackId = createId('track_audio');
    const newTrack: TimelineTrack = {
      id: newTrackId,
      name: `Ses Katmanı ${audioCount}`,
      type: 'audio',
      muted: false,
      hidden: false,
      locked: false,
      height: 52,
    };

    set((s) => ({
      tracks: [...s.tracks, newTrack],
      clips: s.clips.map((c) =>
        c.id === clipId
          ? {
              ...c,
              trackId: newTrackId,
              startTime: Math.max(0, Number(newStartTime.toFixed(4))),
            }
          : c
      ),
    }));

    get().notify(`${newTrack.name} oluşturuldu!`, 'success');
    return newTrackId;
  },

  moveClipToNewTextTrack: (clipId, newStartTime, recordHistory = false) => {
    const state = get();
    const clip = state.clips.find((c) => c.id === clipId);
    if (!clip || (clip.type !== 'text' && clip.type !== 'caption' && clip.type !== 'sticker')) return null;

    if (recordHistory) state.pushHistory();

    const textCount = state.tracks.filter((t) => t.type === 'text').length + 1;
    const newTrackId = createId('track_text');
    const newTrack: TimelineTrack = {
      id: newTrackId,
      name: `Metin Katmanı ${textCount}`,
      type: 'text',
      muted: false,
      hidden: false,
      locked: false,
      height: 44,
    };

    set((s) => ({
      tracks: [newTrack, ...s.tracks],
      clips: s.clips.map((c) =>
        c.id === clipId
          ? {
              ...c,
              trackId: newTrackId,
              startTime: Math.max(0, Number(newStartTime.toFixed(4))),
            }
          : c
      ),
    }));

    get().notify(`${newTrack.name} oluşturuldu!`, 'success');
    return newTrackId;
  },

  moveClipsBatch: (initialStarts, deltaTime, primaryClipId, newTrackId, initialTrackSnapshot) => {
    const ids = Object.keys(initialStarts);
    if (ids.length === 0) return;
    let minInitial = Infinity;
    for (const id of ids) {
      if (initialStarts[id] < minInitial) minInitial = initialStarts[id];
    }
    const clampedDelta = Math.max(-minInitial, deltaTime);
    const movingIdSet = new Set(ids);

    set((state) => {
      // Restore static clips from initialTrackSnapshot when provided so live drag reordering is 100% reversible
      const baseClips = initialTrackSnapshot
        ? state.clips.map((c) => {
            const snap = initialTrackSnapshot[c.id];
            if (!snap || movingIdSet.has(c.id)) return c;
            return { ...c, startTime: snap.startTime, trackId: snap.trackId };
          })
        : state.clips;

      // Single-clip CapCut-style non-overlapping placement & reversible live reorder
      if (ids.length === 1) {
        const moveId = ids[0];
        const movingClip = baseClips.find((c) => c.id === moveId);
        if (!movingClip) return state;
        const destTrackId = primaryClipId === moveId && newTrackId ? newTrackId : movingClip.trackId;
        const desiredStart = Math.max(0, initialStarts[moveId] + clampedDelta);
        const desiredCenter = desiredStart + movingClip.duration / 2;

        const staticOnDest = baseClips
          .filter((c) => c.trackId === destTrackId && c.id !== moveId)
          .sort((a, b) => a.startTime - b.startTime);

        const before: TimelineClip[] = [];
        const after: TimelineClip[] = [];
        for (const s of staticOnDest) {
          const sCenter = s.startTime + s.duration / 2;
          if (sCenter < desiredCenter) before.push(s);
          else after.push(s);
        }

        const minStart = before.length > 0 ? before[before.length - 1].startTime + before[before.length - 1].duration : 0;
        const placedStart = Math.max(minStart, desiredStart);

        const updatedStarts = new Map<string, number>();
        updatedStarts.set(moveId, Number(placedStart.toFixed(4)));

        let cursor = placedStart + movingClip.duration;
        for (const s of after) {
          const nextS = Math.max(cursor, s.startTime);
          updatedStarts.set(s.id, Number(nextS.toFixed(4)));
          cursor = nextS + s.duration;
        }

        return {
          clips: baseClips.map((c) => {
            if (c.id === moveId) {
              return { ...c, startTime: updatedStarts.get(moveId)!, trackId: destTrackId };
            }
            if (updatedStarts.has(c.id)) {
              return { ...c, startTime: updatedStarts.get(c.id)! };
            }
            return c;
          }),
        };
      }

      // Multi-clip batch move: move batch and resolve any same-track overlaps cleanly
      const affectedTracks = new Set<string>();
      let nextClips = baseClips.map((c) => {
        if (initialStarts[c.id] === undefined) return c;
        affectedTracks.add(c.trackId);
        return {
          ...c,
          startTime: Math.max(0, Number((initialStarts[c.id] + clampedDelta).toFixed(4))),
        };
      });
      for (const tid of affectedTracks) {
        nextClips = resolveTrackNoOverlap(nextClips, tid, movingIdSet);
      }
      return { clips: nextClips };
    });
  },

  compactTrackGaps: (trackId, recordHistory = false) => {
    const state = get();
    const targetTrackId =
      trackId ||
      state.tracks.find((t) => t.id === 'track_video_1')?.id ||
      state.tracks.find((t) => t.type === 'video')?.id;
    if (!targetTrackId) return;

    const anchorAtZero = targetTrackId === 'track_video_1' || state.rippleMode;
    const { clips: compacted, closedSeconds } = compactTrackClips(state.clips, targetTrackId, anchorAtZero);
    if (closedSeconds > 0.004) {
      if (recordHistory) state.pushHistory();
      set({ clips: compacted });
    }
  },

  trimClipLeft: (clipId, newStartTime) => {
    set((state) => {
      const target = state.clips.find((c) => c.id === clipId);
      if (!target) return state;

      // Never allow left trim to overlap the preceding clip on the same track
      const prevEnd = state.clips
        .filter((c) => c.id !== clipId && c.trackId === target.trackId && c.startTime + c.duration <= target.startTime + 0.02)
        .reduce((max, c) => Math.max(max, c.startTime + c.duration), 0);

      return {
        clips: state.clips.map((c) => {
          if (c.id !== clipId) return c;
          const mediaMinStart =
            (c.type === 'video' || c.type === 'audio') && !c.frozen
              ? Math.max(0, c.startTime - c.sourceStart / c.speed)
              : 0;
          const minAllowedStart = Math.max(mediaMinStart, prevEnd);
          const clampedStart = clamp(newStartTime, minAllowedStart, c.startTime + c.duration - 0.1);
          const delta = clampedStart - c.startTime;
          const newSourceStart = c.frozen ? c.sourceStart : Math.max(0, c.sourceStart + delta * c.speed);
          const newDuration = Math.max(0.1, c.duration - delta);
          return {
            ...c,
            startTime: clampedStart,
            sourceStart: newSourceStart,
            duration: newDuration,
          };
        }),
      };
    });
  },

  trimClipRight: (clipId, newDuration) => {
    set((state) => {
      const target = state.clips.find((c) => c.id === clipId);
      if (!target) return state;

      // Never allow right trim to overlap the following clip on the same track
      const nextStart = state.clips
        .filter((c) => c.id !== clipId && c.trackId === target.trackId && c.startTime >= target.startTime + target.duration - 0.02)
        .reduce((min, c) => Math.min(min, c.startTime), Infinity);

      return {
        clips: state.clips.map((c) => {
          if (c.id !== clipId) return c;
          const mediaMaxDur =
            (c.type === 'video' || c.type === 'audio') && !c.frozen
              ? Math.max(0.1, (c.sourceDuration - c.sourceStart) / c.speed)
              : 600;
          const neighborMaxDur = Number.isFinite(nextStart) ? Math.max(0.1, nextStart - c.startTime) : 600;
          const maxDur = Math.min(mediaMaxDur, neighborMaxDur);
          return {
            ...c,
            duration: clamp(newDuration, 0.1, maxDur),
          };
        }),
      };
    });
  },

  splitClipAtPlayhead: (clipId) => {
    get().splitClipAtTime(get().currentTime, clipId);
  },

  splitClipAtTime: (t, clipId) => {
    const state = get();
    const targetId = clipId ?? state.selectedClipId;

    const candidates = targetId
      ? state.clips.filter((c) => c.id === targetId && t > c.startTime + 0.06 && t < c.startTime + c.duration - 0.06)
      : state.clips.filter((c) => t > c.startTime + 0.06 && t < c.startTime + c.duration - 0.06);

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
        groupId: null,
      };
      const rightClip: TimelineClip = {
        ...structuredClone(clip),
        id: createId('clip'),
        startTime: t,
        duration: clip.duration - splitOffset,
        sourceStart: clip.frozen ? clip.sourceStart : clip.sourceStart + splitOffset * clip.speed,
        transitionIn: null,
        groupId: null,
      };
      newClips.splice(idx, 1, leftClip, rightClip);
      lastCreatedId = rightClip.id;
    }

    set({
      clips: newClips,
      selectedClipId: lastCreatedId ?? state.selectedClipId,
      selectedClipIds: lastCreatedId ? [lastCreatedId] : state.selectedClipIds,
    });
  },

  trimStartToPlayhead: (clipId) => {
    const state = get();
    const t = state.currentTime;
    const targetId = clipId ?? state.selectedClipId;
    const clip = targetId
      ? state.clips.find((c) => c.id === targetId)
      : state.clips.find((c) => t > c.startTime + 0.06 && t < c.startTime + c.duration - 0.06);

    if (!clip || t <= clip.startTime + 0.05 || t >= clip.startTime + clip.duration - 0.05) {
      state.notify('Soldakini silmek için oynatma çubuğu klibin içinde olmalı.', 'info');
      return;
    }

    state.pushHistory();
    const cutAmt = t - clip.startTime;
    const useRipple = state.rippleMode;

    set((s) => ({
      clips: s.clips.map((c) => {
        if (c.id === clip.id) {
          return {
            ...c,
            startTime: useRipple ? clip.startTime : t,
            duration: Math.max(0.1, c.duration - cutAmt),
            sourceStart: c.frozen ? c.sourceStart : c.sourceStart + cutAmt * c.speed,
          };
        }
        if (useRipple && c.trackId === clip.trackId && c.startTime > clip.startTime) {
          return { ...c, startTime: Math.max(0, c.startTime - cutAmt) };
        }
        return c;
      }),
      currentTime: useRipple ? clip.startTime : t,
    }));
    state.notify('Sol kısım kırpıldı.', 'success');
  },

  trimEndToPlayhead: (clipId) => {
    const state = get();
    const t = state.currentTime;
    const targetId = clipId ?? state.selectedClipId;
    const clip = targetId
      ? state.clips.find((c) => c.id === targetId)
      : state.clips.find((c) => t > c.startTime + 0.06 && t < c.startTime + c.duration - 0.06);

    if (!clip || t <= clip.startTime + 0.05 || t >= clip.startTime + clip.duration - 0.05) {
      state.notify('Sağdakini silmek için oynatma çubuğu klibin içinde olmalı.', 'info');
      return;
    }

    state.pushHistory();
    const oldEnd = clip.startTime + clip.duration;
    const cutAmt = oldEnd - t;
    const useRipple = state.rippleMode;

    set((s) => ({
      clips: s.clips.map((c) => {
        if (c.id === clip.id) {
          return { ...c, duration: Math.max(0.1, t - c.startTime) };
        }
        if (useRipple && c.trackId === clip.trackId && c.startTime >= oldEnd - 0.02) {
          return { ...c, startTime: Math.max(0, c.startTime - cutAmt) };
        }
        return c;
      }),
    }));
    state.notify('Sağ kısım kırpıldı.', 'success');
  },

  deleteClip: (clipId, ripple) => {
    const state = get();
    const ids = clipId ? [clipId] : resolveTargetIds(state);
    state.deleteClips(ids, ripple);
  },

  deleteClips: (clipIds, ripple) => {
    const state = get();
    const ids = resolveTargetIds(state, clipIds);
    if (ids.length === 0) return;

    const idSet = new Set(ids);
    const targets = state.clips.filter((c) => idSet.has(c.id));
    if (targets.length === 0) return;

    state.pushHistory();
    const useRipple = ripple ?? state.rippleMode;
    let remaining = state.clips.filter((c) => !idSet.has(c.id));

    if (useRipple) {
      const affectedTracks = new Set(targets.map((t) => t.trackId));
      for (const tid of affectedTracks) {
        remaining = compactTrackClips(remaining, tid, true).clips;
      }
    }

    set({
      clips: remaining,
      selectedClipId: null,
      selectedClipIds: [],
    });
  },

  duplicateClip: (clipId) => {
    const state = get();
    const ids = clipId ? [clipId] : resolveTargetIds(state);
    if (ids.length === 0) return;
    const targets = state.clips.filter((c) => ids.includes(c.id));
    if (targets.length === 0) return;

    state.pushHistory();
    const maxEnd = targets.reduce((m, c) => Math.max(m, c.startTime + c.duration), 0);
    const minStart = targets.reduce((m, c) => Math.min(m, c.startTime), Infinity);
    const shift = maxEnd - minStart;
    const newGroupId = targets.length > 1 ? createId('grp') : null;

    const copies: TimelineClip[] = targets.map((t) => ({
      ...structuredClone(t),
      id: createId('clip'),
      startTime: t.startTime + shift,
      groupId: newGroupId,
    }));

    const affectedTracks = new Set(copies.map((c) => c.trackId));
    const copyIdSet = new Set(copies.map((c) => c.id));
    let nextClips = [...state.clips, ...copies];
    for (const tid of affectedTracks) {
      nextClips = resolveTrackNoOverlap(nextClips, tid, copyIdSet);
    }

    set({
      clips: nextClips,
      selectedClipId: copies[copies.length - 1].id,
      selectedClipIds: copies.map((c) => c.id),
    });
  },

  copyClips: (clipIds) => {
    const state = get();
    const ids = resolveTargetIds(state, clipIds);
    if (ids.length === 0) return;
    const targets = state.clips.filter((c) => ids.includes(c.id)).map((c) => structuredClone(c));
    set({ clipboardClips: targets });
    state.notify(`${targets.length} klip kopyalandı.`, 'info');
  },

  cutClips: (clipIds) => {
    const state = get();
    const ids = resolveTargetIds(state, clipIds);
    if (ids.length === 0) return;
    state.copyClips(ids);
    state.deleteClips(ids, state.rippleMode);
  },

  pasteClips: (atTime) => {
    const state = get();
    if (state.clipboardClips.length === 0) {
      state.notify('Panoda yapıştırılacak klip yok.', 'info');
      return;
    }
    state.pushHistory();
    const baseTime = atTime ?? state.currentTime;
    const minStart = state.clipboardClips.reduce((m, c) => Math.min(m, c.startTime), Infinity);
    const pasted: TimelineClip[] = state.clipboardClips.map((c) => ({
      ...structuredClone(c),
      id: createId('clip'),
      startTime: Math.max(0, baseTime + (c.startTime - minStart)),
      groupId: null,
    }));

    const affectedTracks = new Set(pasted.map((c) => c.trackId));
    const pastedIdSet = new Set(pasted.map((c) => c.id));
    let nextClips = [...state.clips, ...pasted];
    for (const tid of affectedTracks) {
      nextClips = resolveTrackNoOverlap(nextClips, tid, pastedIdSet);
    }

    set({
      clips: nextClips,
      selectedClipId: pasted[pasted.length - 1].id,
      selectedClipIds: pasted.map((c) => c.id),
    });
    state.notify(`${pasted.length} klip yapıştırıldı.`, 'success');
  },

  toggleClipReverse: (clipIds) => {
    const state = get();
    const ids = resolveTargetIds(state, clipIds);
    if (ids.length === 0) return;
    state.pushHistory();
    const idSet = new Set(ids);
    let nextRev = false;
    set((s) => ({
      clips: s.clips.map((c) => {
        if (!idSet.has(c.id)) return c;
        nextRev = !c.reversed;
        return { ...c, reversed: !c.reversed };
      }),
    }));
    state.notify(nextRev ? 'Klip ters çevrildi (Geri Oynatma aktif).' : 'Normal oynatma yönüne dönüldü.', 'success');
  },

  toggleClipFlipH: (clipIds) => {
    const state = get();
    const ids = resolveTargetIds(state, clipIds);
    if (ids.length === 0) return;
    state.pushHistory();
    const idSet = new Set(ids);
    let active = false;
    set((s) => ({
      clips: s.clips.map((c) => {
        if (!idSet.has(c.id)) return c;
        active = !c.transform.flipH;
        return { ...c, transform: { ...c.transform, flipH: !c.transform.flipH } };
      }),
    }));
    state.notify(active ? 'Yatay aynalama (Mirror) uygulandı.' : 'Yatay aynalama kaldırıldı.', 'success');
  },

  toggleClipFlipV: (clipIds) => {
    const state = get();
    const ids = resolveTargetIds(state, clipIds);
    if (ids.length === 0) return;
    state.pushHistory();
    const idSet = new Set(ids);
    set((s) => ({
      clips: s.clips.map((c) =>
        idSet.has(c.id) ? { ...c, transform: { ...c.transform, flipV: !c.transform.flipV } } : c
      ),
    }));
    state.notify('Dikey çevirme uygulandı.', 'success');
  },

  rotateClip90: (clipIds) => {
    const state = get();
    const ids = resolveTargetIds(state, clipIds);
    if (ids.length === 0) return;
    state.pushHistory();
    const idSet = new Set(ids);
    set((s) => ({
      clips: s.clips.map((c) => {
        if (!idSet.has(c.id)) return c;
        const nextRot = ((c.transform.rotation + 90 + 180) % 360) - 180;
        return { ...c, transform: { ...c.transform, rotation: nextRot === -180 ? 180 : nextRot } };
      }),
    }));
    state.notify('90° döndürüldü.', 'success');
  },

  fitClipToCanvas: (clipId) => {
    const state = get();
    const id = clipId ?? state.selectedClipId;
    if (!id) return;
    state.pushHistory();
    set((s) => ({
      clips: s.clips.map((c) =>
        c.id === id
          ? {
              ...c,
              transform: {
                ...c.transform,
                x: 0,
                y: 0,
                scale: 1,
                rotation: 0,
              },
            }
          : c
      ),
    }));
    state.notify('Klip tuvale ortalandı ve sıfırlandı.', 'info');
  },

  toggleClipMute: (clipIds) => {
    const state = get();
    const ids = resolveTargetIds(state, clipIds);
    if (ids.length === 0) return;
    state.pushHistory();
    const idSet = new Set(ids);
    let mutedNow = false;
    set((s) => ({
      clips: s.clips.map((c) => {
        if (!idSet.has(c.id)) return c;
        mutedNow = !c.audio.muted;
        return { ...c, audio: { ...c.audio, muted: !c.audio.muted } };
      }),
    }));
    state.notify(mutedNow ? 'Klip sesi kapatıldı.' : 'Klip sesi açıldı.', 'info');
  },

  toggleClipDisabled: (clipIds) => {
    const state = get();
    const ids = resolveTargetIds(state, clipIds);
    if (ids.length === 0) return;
    state.pushHistory();
    const idSet = new Set(ids);
    let disabledNow = false;
    set((s) => ({
      clips: s.clips.map((c) => {
        if (!idSet.has(c.id)) return c;
        disabledNow = !c.disabled;
        return { ...c, disabled: !c.disabled };
      }),
    }));
    state.notify(disabledNow ? 'Klip devre dışı bırakıldı.' : 'Klip etkinleştirildi.', 'info');
  },

  setClipSpeed: (clipId, speed) => {
    const clamped = clamp(speed, 0.25, 8);
    const state = get();
    const target = state.clips.find((c) => c.id === clipId);
    if (!target) return;
    state.pushHistory();
    set((s) => {
      let nextClips = s.clips.map((c) => {
        if (c.id !== clipId) return c;
        const nextDur = Math.max(0.15, (c.duration * c.speed) / clamped);
        return { ...c, speed: clamped, duration: nextDur };
      });
      nextClips = resolveTrackNoOverlap(nextClips, target.trackId, new Set([clipId]));
      if (s.rippleMode) {
        nextClips = compactTrackClips(nextClips, target.trackId, target.trackId === 'track_video_1').clips;
      }
      return { clips: nextClips };
    });
    get().notify(`Hız ${clamped}x olarak ayarlandı.`, 'success');
  },

  extractAudioFromClip: (clipId) => {
    const state = get();
    const id = clipId ?? state.selectedClipId;
    if (!id) return;
    const clip = state.clips.find((c) => c.id === id);
    if (!clip || clip.type !== 'video' || !clip.assetId) {
      state.notify('Ses ayırmak için bir video klibi seçin.', 'info');
      return;
    }

    state.pushHistory();
    let audioTrack = state.tracks.find(
      (t) => t.type === 'audio' && !t.locked && !hasOverlapOnTrack(state.clips, t.id, clip.startTime, clip.duration)
    );
    if (!audioTrack) {
      const count = get().tracks.filter((t) => t.type === 'audio').length + 1;
      const newTrack: TimelineTrack = {
        id: createId('track_audio'),
        name: `Ses Katmanı ${count}`,
        type: 'audio',
        muted: false,
        hidden: false,
        locked: false,
        height: 52,
      };
      set((s) => ({ tracks: [...s.tracks, newTrack] }));
      audioTrack = newTrack;
    }

    const audioClip: TimelineClip = createBaseClip({
      id: createId('aud'),
      trackId: audioTrack.id,
      assetId: clip.assetId,
      sourceFilePath: clip.sourceFilePath || state.mediaAssets.find((a) => a.id === clip.assetId)?.filePath,
      type: 'audio',
      name: `${clip.name} (Ses)`,
      startTime: clip.startTime,
      duration: clip.duration,
      sourceStart: clip.sourceStart,
      sourceDuration: clip.sourceDuration,
      speed: clip.speed,
      reversed: clip.reversed,
      audio: { ...clip.audio, muted: false },
    });

    set((s) => ({
      clips: [
        ...s.clips.map((c) => (c.id === clip.id ? { ...c, audio: { ...c.audio, muted: true } } : c)),
        audioClip,
      ],
      selectedClipId: audioClip.id,
      selectedClipIds: [audioClip.id],
      inspectorTab: 'audio',
    }));
    state.notify('Ses videodan başarıyla ayrıldı!', 'success');
  },

  restoreClipAudio: (clipId) => {
    const state = get();
    const id = clipId ?? state.selectedClipId;
    if (!id) return;
    const clip = state.clips.find((c) => c.id === id);
    if (!clip || clip.type !== 'video' || !clip.assetId) {
      state.notify('Sesi kurtarmak için bir video klibi seçin.', 'info');
      return;
    }

    state.pushHistory();

    // Check whether a separate audio clip from this video already exists on an audio track
    const hasExtractedCopy = state.clips.some(
      (c) =>
        c.type === 'audio' &&
        c.assetId === clip.assetId &&
        Math.abs(c.startTime - clip.startTime) <= 0.15 &&
        Math.abs(c.sourceStart - clip.sourceStart) <= 0.15
    );

    let extraAudioClip: TimelineClip | null = null;
    if (!hasExtractedCopy) {
      let audioTrack = state.tracks.find(
        (t) => t.type === 'audio' && !t.locked && !hasOverlapOnTrack(state.clips, t.id, clip.startTime, clip.duration)
      );
      if (!audioTrack) {
        const count = get().tracks.filter((t) => t.type === 'audio').length + 1;
        const newTrack: TimelineTrack = {
          id: createId('track_audio'),
          name: `Ses Katmanı ${count}`,
          type: 'audio',
          muted: false,
          hidden: false,
          locked: false,
          height: 52,
        };
        set((s) => ({ tracks: [...s.tracks, newTrack] }));
        audioTrack = newTrack;
      }
      extraAudioClip = createBaseClip({
        id: createId('aud'),
        trackId: audioTrack.id,
        assetId: clip.assetId,
        sourceFilePath: clip.sourceFilePath || state.mediaAssets.find((a) => a.id === clip.assetId)?.filePath,
        type: 'audio',
        name: `${clip.name} (Ses)`,
        startTime: clip.startTime,
        duration: clip.duration,
        sourceStart: clip.sourceStart,
        sourceDuration: clip.sourceDuration,
        speed: clip.speed,
        reversed: clip.reversed,
        audio: {
          ...clip.audio,
          muted: false,
          volume: clip.audio.volume > 0 ? clip.audio.volume : 1,
        },
      });
    }

    set((s) => ({
      clips: [
        ...s.clips.map((c) =>
          c.id === clip.id
            ? {
                ...c,
                audio: {
                  ...c.audio,
                  muted: false,
                  volume: c.audio.volume > 0 ? c.audio.volume : 1,
                },
              }
            : c
        ),
        ...(extraAudioClip ? [extraAudioClip] : []),
      ],
    }));

    state.notify(
      extraAudioClip
        ? 'Videonun sesi kurtarıldı ve ayrı ses dosyası da eklendi!'
        : 'Videonun sesi geri getirildi (ayrı ses dosyası korundu)!',
      'success'
    );
  },

  freezeFrameAtPlayhead: (clipId) => {
    const state = get();
    const id = clipId ?? state.selectedClipId;
    if (!id) return;
    const clip = state.clips.find((c) => c.id === id);
    if (!clip || clip.type !== 'video') {
      state.notify('Kare dondurmak için bir video klibi seçin.', 'info');
      return;
    }

    const t = clamp(state.currentTime, clip.startTime, clip.startTime + clip.duration);
    const localOffset = t - clip.startTime;
    const freezeDur = 3.0;
    const freezeSourceTime = clip.reversed
      ? Math.max(0, clip.sourceStart + clip.duration * clip.speed - localOffset * clip.speed)
      : clip.sourceStart + localOffset * clip.speed;

    state.pushHistory();

    const freezeClip: TimelineClip = {
      ...structuredClone(clip),
      id: createId('freeze'),
      name: `${clip.name} (Dondurulmuş)`,
      startTime: t,
      duration: freezeDur,
      sourceStart: freezeSourceTime,
      frozen: true,
      reversed: false,
      groupId: null,
      audio: { ...clip.audio, muted: true },
    };

    const nextClips: TimelineClip[] = [];
    for (const c of state.clips) {
      if (c.id === clip.id) {
        if (localOffset > 0.08 && localOffset < clip.duration - 0.08) {
          // Split into left + freeze + right
          nextClips.push({ ...c, duration: localOffset, transitionOut: null, groupId: null });
          nextClips.push(freezeClip);
          nextClips.push({
            ...structuredClone(c),
            id: createId('clip'),
            startTime: t + freezeDur,
            duration: clip.duration - localOffset,
            sourceStart: clip.sourceStart + localOffset * clip.speed,
            transitionIn: null,
            groupId: null,
          });
        } else {
          // Append freeze right after clip
          freezeClip.startTime = clip.startTime + clip.duration;
          nextClips.push(c, freezeClip);
        }
      } else if (c.trackId === clip.trackId && c.startTime >= t - 0.01) {
        nextClips.push({ ...c, startTime: c.startTime + freezeDur });
      } else {
        nextClips.push(c);
      }
    }

    set({
      clips: nextClips,
      selectedClipId: freezeClip.id,
      selectedClipIds: [freezeClip.id],
    });
    state.notify('3 saniyelik dondurulmuş kare eklendi!', 'success');
  },

  mergeClips: (clipIds) => {
    const state = get();
    let ids = resolveTargetIds(state, clipIds);

    // If only 1 clip is selected, automatically find the immediate right neighbor on the same track
    if (ids.length === 1) {
      const single = state.clips.find((c) => c.id === ids[0]);
      if (single) {
        const rightNeighbor = state.clips
          .filter((c) => c.id !== single.id && c.trackId === single.trackId && c.startTime >= single.startTime + single.duration - 0.5)
          .sort((a, b) => a.startTime - b.startTime)[0];
        if (rightNeighbor) {
          ids = [single.id, rightNeighbor.id];
        }
      }
    }

    if (ids.length < 2) {
      state.notify('Birleştirmek için en az 2 klip seçin (Ctrl+Tık) veya yan yana klip bulundurun.', 'info');
      return;
    }

    const targets = state.clips
      .filter((c) => ids.includes(c.id))
      .sort((a, b) => a.startTime - b.startTime);

    if (targets.length < 2) return;

    // Check if all selected clips are contiguous segments of the SAME media on the same track
    const first = targets[0];
    const sameTrack = targets.every((c) => c.trackId === first.trackId);
    const sameAsset =
      Boolean(first.assetId) &&
      targets.every(
        (c) =>
          c.assetId === first.assetId &&
          c.type === first.type &&
          Math.abs(c.speed - first.speed) < 0.01 &&
          c.reversed === first.reversed &&
          !c.frozen
      );

    let sourceContinuous = sameTrack && sameAsset;
    if (sourceContinuous) {
      for (let i = 1; i < targets.length; i++) {
        const prev = targets[i - 1];
        const curr = targets[i];
        const expectedSrc = prev.sourceStart + prev.duration * prev.speed;
        if (Math.abs(curr.sourceStart - expectedSrc) > 0.25) {
          sourceContinuous = false;
          break;
        }
      }
    }

    state.pushHistory();

    if (sourceContinuous) {
      // Seamless true single-clip merge!
      const totalDur = targets.reduce((sum, c) => sum + c.duration, 0);
      const merged: TimelineClip = {
        ...structuredClone(first),
        duration: totalDur,
        transitionOut: targets[targets.length - 1].transitionOut,
        groupId: null,
      };
      const removeSet = new Set(targets.map((c) => c.id));
      set({
        clips: [...state.clips.filter((c) => !removeSet.has(c.id)), merged],
        selectedClipId: merged.id,
        selectedClipIds: [merged.id],
      });
      state.notify(`${targets.length} parça tek klipte birleştirildi!`, 'success');
      return;
    }

    // Otherwise: snap clips tightly end-to-end (if same track) and bind into a Compound Group
    const groupId = createId('grp');
    const targetIds = new Set(targets.map((c) => c.id));
    const newStartMap = new Map<string, number>();

    if (sameTrack) {
      let cursor = first.startTime;
      for (const t of targets) {
        newStartMap.set(t.id, cursor);
        cursor += t.duration;
      }
    }

    set({
      clips: state.clips.map((c) =>
        targetIds.has(c.id)
          ? {
              ...c,
              startTime: newStartMap.has(c.id) ? newStartMap.get(c.id)! : c.startTime,
              groupId,
            }
          : c
      ),
      selectedClipId: first.id,
      selectedClipIds: targets.map((c) => c.id),
    });
    state.notify(
      sameTrack
        ? `${targets.length} klip boşluksuz bitiştirildi ve gruplandı!`
        : `${targets.length} klip bileşik grup olarak bağlandı!`,
      'success'
    );
  },

  ungroupClips: (clipIds) => {
    const state = get();
    const ids = resolveTargetIds(state, clipIds);
    if (ids.length === 0) return;
    const expanded = expandGroupMemberIds(state.clips, ids);
    const idSet = new Set(expanded);
    state.pushHistory();
    set((s) => ({
      clips: s.clips.map((c) => (idSet.has(c.id) ? { ...c, groupId: null } : c)),
    }));
    state.notify('Klip grubu çözüldü.', 'info');
  },

  closeGapOnTrack: (trackId, atTime) => {
    const state = get();
    const laneClips = state.clips
      .filter((c) => c.trackId === trackId)
      .sort((a, b) => a.startTime - b.startTime);

    const prevEnd = laneClips
      .filter((c) => c.startTime + c.duration <= atTime + 0.02)
      .reduce((max, c) => Math.max(max, c.startTime + c.duration), 0);

    const nextClip = laneClips.find((c) => c.startTime > atTime - 0.02);
    if (!nextClip) {
      state.notify('Bu noktadan sonra kapatılacak boşluk yok.', 'info');
      return;
    }

    const gap = nextClip.startTime - prevEnd;
    if (gap <= 0.02) return;

    state.pushHistory();
    set((s) => ({
      clips: s.clips.map((c) =>
        c.trackId === trackId && c.startTime >= nextClip.startTime - 0.01
          ? { ...c, startTime: Math.max(0, c.startTime - gap) }
          : c
      ),
    }));
    state.notify(`${gap.toFixed(2)}s boşluk kapatıldı.`, 'success');
  },

  copyClipAttributes: (clipId) => {
    const state = get();
    const id = clipId ?? state.selectedClipId;
    if (!id) return;
    const clip = state.clips.find((c) => c.id === id);
    if (!clip) return;
    set({
      copiedAttributes: {
        transform: structuredClone(clip.transform),
        crop: clip.crop ? structuredClone(clip.crop) : undefined,
        adjustments: structuredClone(clip.adjustments),
        lut: clip.lut ? structuredClone(clip.lut) : null,
        filterId: clip.filterId,
        filterIntensity: clip.filterIntensity,
        effects: structuredClone(clip.effects),
        audio: structuredClone(clip.audio),
      },
    });
    state.notify('Klip özellikleri (renk, LUT, kırpma, efekt, ses, dönüştürme) kopyalandı.', 'info');
  },

  pasteClipAttributes: (clipIds) => {
    const state = get();
    if (!state.copiedAttributes) {
      state.notify('Önce bir klipten "Özellikleri Kopyala" yapın.', 'info');
      return;
    }
    const ids = resolveTargetIds(state, clipIds);
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    const attrs = state.copiedAttributes;
    state.pushHistory();
    set((s) => ({
      clips: s.clips.map((c) =>
        idSet.has(c.id)
          ? {
              ...c,
              transform: structuredClone(attrs.transform),
              crop: attrs.crop ? structuredClone(attrs.crop) : undefined,
              adjustments: structuredClone(attrs.adjustments),
              lut: attrs.lut ? structuredClone(attrs.lut) : null,
              filterId: attrs.filterId,
              filterIntensity: attrs.filterIntensity,
              effects: structuredClone(attrs.effects),
              audio: structuredClone(attrs.audio),
            }
          : c
      ),
    }));
    state.notify('Özellikler yapıştırıldı!', 'success');
  },

  replaceClipMedia: (clipId, asset) => {
    const state = get();
    state.pushHistory();
    set((s) => ({
      clips: s.clips.map((c) =>
        c.id === clipId
          ? {
              ...c,
              assetId: asset.id,
              sourceFilePath: asset.filePath,
              name: asset.name,
              type: asset.type,
              sourceStart: 0,
              sourceDuration: asset.type === 'image' ? Math.max(5, c.duration) : Math.max(0.5, asset.duration || 5),
              duration:
                asset.type === 'image'
                  ? c.duration
                  : Math.min(c.duration, Math.max(0.5, (asset.duration || 5) / c.speed)),
            }
          : c
      ),
    }));
    state.notify(`Klip "${asset.name}" ile değiştirildi.`, 'success');
  },

  applySilenceCutToClip: (clipId, silentIntervals) => {
    const state = get();
    const target = state.clips.find((c) => c.id === clipId);
    if (!target || silentIntervals.length === 0) return;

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
        groupId: null,
      };
      timelineCursor += dur;
      return c;
    });

    const removedTotal = Math.max(0, target.duration - (timelineCursor - target.startTime));
    set((s) => ({
      clips: [...s.clips.filter((c) => c.id !== clipId), ...generatedClips],
      selectedClipId: generatedClips[0].id,
      selectedClipIds: [generatedClips[0].id],
    }));
    state.notify(
      `Sessizlikler kesildi! ${generatedClips.length} akıcı parça oluşturuldu (${removedTotal.toFixed(1)}s boşluk temizlendi).`,
      'success'
    );
  },

  addMarker: (time, label, color = '#f59e0b') => {
    const state = get();
    const t = Math.max(0, time ?? state.currentTime);
    const num = state.markers.length + 1;
    const marker: TimelineMarker = {
      id: createId('mrk'),
      time: t,
      label: label || `İşaret ${num}`,
      color,
    };
    set((s) => ({ markers: [...s.markers, marker].sort((a, b) => a.time - b.time) }));
    state.notify(`Yer imi eklendi (${t.toFixed(2)}s)`, 'info');
  },

  removeMarker: (id) =>
    set((s) => ({ markers: s.markers.filter((m) => m.id !== id) })),

  clearMarkers: () => set({ markers: [] }),

  addClipEffect: (clipId, effectId, name) => {
    const state = get();
    const clip = state.clips.find((c) => c.id === clipId);
    if (!clip) return;
    if (clip.type !== 'video' && clip.type !== 'image') {
      state.notify('Efektler yalnızca video veya görsel kliplere eklenebilir.', 'info');
      return;
    }
    if (clip.effects.some((e) => e.id === effectId)) {
      state.notify(`"${name}" efekti bu klipte zaten aktif.`, 'info');
      return;
    }
    state.pushHistory();
    set((s) => ({
      clips: s.clips.map((c) =>
        c.id === clipId ? { ...c, effects: [...c.effects, { id: effectId, name, intensity: 75 }] } : c
      ),
    }));
    state.notify(`"${name}" efekti eklendi!`, 'success');
  },

  removeClipEffect: (clipId, effectId) => {
    const state = get();
    const clip = state.clips.find((c) => c.id === clipId);
    if (!clip) return;
    const target = clip.effects.find((e) => e.id === effectId);
    if (!target) return;
    state.pushHistory();
    set((s) => ({
      clips: s.clips.map((c) =>
        c.id === clipId ? { ...c, effects: c.effects.filter((e) => e.id !== effectId) } : c
      ),
    }));
    state.notify(`"${target.name}" efekti kaldırıldı.`, 'info');
  },

  clearClipEffects: (clipId) => {
    const state = get();
    const clip = state.clips.find((c) => c.id === clipId);
    if (!clip || clip.effects.length === 0) return;
    state.pushHistory();
    set((s) => ({
      clips: s.clips.map((c) => (c.id === clipId ? { ...c, effects: [] } : c)),
    }));
    state.notify('Klipteki tüm efektler kaldırıldı.', 'info');
  },

  clearClipFilter: (clipId) => {
    const state = get();
    const clip = state.clips.find((c) => c.id === clipId);
    if (!clip || !clip.filterId) return;
    state.pushHistory();
    set((s) => ({
      clips: s.clips.map((c) => (c.id === clipId ? { ...c, filterId: null } : c)),
    }));
    state.notify('Renk filtresi kaldırıldı.', 'info');
  },

  applyScenePreset: (clipId, presetId) => {
    const state = get();
    const clip = state.clips.find((c) => c.id === clipId);
    const preset = SCENE_LOOK_PRESETS.find((p) => p.id === presetId);
    if (!clip || !preset) return;
    if (clip.type !== 'video' && clip.type !== 'image') {
      state.notify('Hazır sahne efektleri yalnızca video veya görsel kliplere uygulanabilir.', 'info');
      return;
    }
    state.pushHistory();
    const mappedEffects = preset.effectIds.map((efId) => {
      const meta = EFFECT_PRESETS.find((e) => e.id === efId);
      return { id: efId, name: meta?.name || efId, intensity: 75 };
    });
    set((s) => ({
      clips: s.clips.map((c) =>
        c.id === clipId
          ? {
              ...c,
              filterId: preset.filterId === 'none' ? null : preset.filterId,
              adjustments: { ...DEFAULT_ADJUSTMENTS, ...preset.adjustments },
              effects: mappedEffects,
            }
          : c
      ),
    }));
    state.notify(`"${preset.name}" sahne efekti tek tıkla uygulandı! (Ctrl+Z ile geri alabilirsiniz)`, 'success');
  },

  resetSceneLook: (clipId) => {
    const state = get();
    const clip = state.clips.find((c) => c.id === clipId);
    if (!clip) return;
    state.pushHistory();
    set((s) => ({
      clips: s.clips.map((c) =>
        c.id === clipId
          ? {
              ...c,
              filterId: null,
              adjustments: { ...DEFAULT_ADJUSTMENTS },
              effects: [],
              lut: null,
            }
          : c
      ),
    }));
    state.notify('Sahne efektleri ve renk ayarları sıfırlandı.', 'info');
  },

  applyColorMatchBatch: (updates, summaryMessage) => {
    if (!updates || updates.length === 0) return;
    const state = get();
    const map = new Map(updates.map((u) => [u.clipId, u.adjustments]));
    state.pushHistory();
    set((s) => ({
      clips: s.clips.map((c) => {
        const nextAdj = map.get(c.id);
        if (!nextAdj) return c;
        return {
          ...c,
          adjustments: {
            ...c.adjustments,
            ...nextAdj,
          },
        };
      }),
    }));
    state.notify(
      summaryMessage || `${updates.length} sahnenin renk farkı otomatik olarak eşitlendi!`,
      'success'
    );
  },

  addOrUpdateKeyframe: (clipId) => {
    const state = get();
    const clip = state.clips.find((c) => c.id === clipId);
    if (!clip) return;
    const localTime = clamp(state.currentTime - clip.startTime, 0, clip.duration);
    state.pushHistory();

    const kf: KeyframeItem = {
      id: createId('kf'),
      time: Number(localTime.toFixed(3)),
      x: clip.transform.x,
      y: clip.transform.y,
      scale: clip.transform.scale,
      rotation: clip.transform.rotation,
      opacity: clip.transform.opacity,
    };

    set((s) => ({
      clips: s.clips.map((c) => {
        if (c.id !== clipId) return c;
        const existing = (c.keyframes || []).filter((k) => Math.abs(k.time - kf.time) > 0.08);
        const next = [...existing, kf].sort((a, b) => a.time - b.time);
        return { ...c, keyframes: next };
      }),
    }));
    state.notify(`Anahtar kare (Keyframe) eklendi: ${localTime.toFixed(2)}s`, 'success');
  },

  removeKeyframe: (clipId, keyframeId) => {
    get().pushHistory();
    set((s) => ({
      clips: s.clips.map((c) =>
        c.id === clipId ? { ...c, keyframes: (c.keyframes || []).filter((k) => k.id !== keyframeId) } : c
      ),
    }));
  },

  clearKeyframes: (clipId) => {
    get().pushHistory();
    set((s) => ({
      clips: s.clips.map((c) => (c.id === clipId ? { ...c, keyframes: [] } : c)),
    }));
    get().notify('Anahtar kareler temizlendi.', 'info');
  },

  applyMotionPreset: (clipId, presetId) => {
    const state = get();
    const clip = state.clips.find((c) => c.id === clipId);
    const preset = MOTION_KEYFRAME_PRESETS.find((p) => p.id === presetId);
    if (!clip || !preset) return;
    state.pushHistory();
    const keyframes: KeyframeItem[] = [
      { id: createId('kf'), time: 0, ...preset.start },
      { id: createId('kf'), time: Number(clip.duration.toFixed(3)), ...preset.end },
    ];
    set((s) => ({
      clips: s.clips.map((c) => (c.id === clipId ? { ...c, keyframes } : c)),
    }));
    state.notify(`"${preset.name}" hareket animasyonu uygulandı!`, 'success');
  },

  applyTransitionToAllClips: (transition, side) => {
    const state = get();
    const visualIds = new Set(
      state.clips.filter((c) => c.type === 'video' || c.type === 'image').map((c) => c.id)
    );
    if (visualIds.size === 0) {
      state.notify('Geçiş uygulamak için zaman çizelgesinde video veya görsel olmalı.', 'info');
      return;
    }
    state.pushHistory();
    set((s) => ({
      clips: s.clips.map((c) => {
        if (!visualIds.has(c.id)) return c;
        return {
          ...c,
          transitionIn: side === 'in' || side === 'both' ? (transition ? { ...transition } : null) : c.transitionIn,
          transitionOut: side === 'out' || side === 'both' ? (transition ? { ...transition } : null) : c.transitionOut,
        };
      }),
    }));
    state.notify(
      transition
        ? `"${transition.name}" geçişi ${visualIds.size} sahneye uygulandı!`
        : 'Tüm sahnelerden geçişler kaldırıldı.',
      'success'
    );
  },

  applySeamTransition: (leftClipId, rightClipId, transition) => {
    const state = get();
    const leftClip = state.clips.find((c) => c.id === leftClipId);
    const rightClip = state.clips.find((c) => c.id === rightClipId);
    if (!leftClip || !rightClip) return;

    state.pushHistory();
    const maxSafeDur = Math.max(0.16, Math.min(leftClip.duration * 0.9, rightClip.duration * 0.9, 3.0));
    const seamTransition: TransitionSettings | null = transition
      ? {
          id: transition.id,
          name: transition.name,
          duration: Math.max(0.16, Math.min(maxSafeDur, Number(transition.duration || 0.7))),
          mode: 'seam',
        }
      : null;

    set((s) => ({
      clips: s.clips.map((c) => {
        if (c.id === rightClipId) {
          return { ...c, transitionIn: seamTransition };
        }
        if (c.id === leftClipId && seamTransition) {
          // Clear independent clipA exit fade so true A->B seam transition doesn't double-blend
          return { ...c, transitionOut: null };
        }
        return c;
      }),
    }));

    state.notify(
      seamTransition
        ? `"${seamTransition.name}" (${seamTransition.duration.toFixed(2)} sn) iki klip arasına eklendi!`
        : 'İki klip arasındaki geçiş kaldırıldı.',
      'success'
    );
  },

  applyTransitionToAllSeams: (transition, trackId) => {
    const state = get();
    const visualTracks = trackId
      ? state.tracks.filter((t) => t.id === trackId)
      : state.tracks.filter((t) => t.type === 'video');

    const seamUpdates = new Map<string, TransitionSettings | null>();
    const clearLeftOutIds = new Set<string>();
    let seamCount = 0;

    for (const tr of visualTracks) {
      const sorted = state.clips
        .filter((c) => c.trackId === tr.id && (c.type === 'video' || c.type === 'image') && !c.disabled)
        .sort((a, b) => a.startTime - b.startTime);

      for (let i = 0; i < sorted.length - 1; i++) {
        const leftClip = sorted[i];
        const rightClip = sorted[i + 1];
        if (Math.abs(leftClip.startTime + leftClip.duration - rightClip.startTime) <= 0.08) {
          seamCount += 1;
          if (transition) {
            const maxSafeDur = Math.max(0.16, Math.min(leftClip.duration * 0.9, rightClip.duration * 0.9, 3.0));
            seamUpdates.set(rightClip.id, {
              id: transition.id,
              name: transition.name,
              duration: Math.max(0.16, Math.min(maxSafeDur, Number(transition.duration || 0.7))),
              mode: 'seam',
            });
            clearLeftOutIds.add(leftClip.id);
          } else {
            seamUpdates.set(rightClip.id, null);
          }
        }
      }
    }

    if (seamCount === 0) {
      state.notify('Yan yana duran en az 2 video/görsel klip bulunamadı.', 'info');
      return;
    }

    state.pushHistory();
    set((s) => ({
      clips: s.clips.map((c) => {
        const hasRightUpdate = seamUpdates.has(c.id);
        const shouldClearOut = clearLeftOutIds.has(c.id);
        if (!hasRightUpdate && !shouldClearOut) return c;
        return {
          ...c,
          transitionIn: hasRightUpdate ? seamUpdates.get(c.id) ?? null : c.transitionIn,
          transitionOut: shouldClearOut ? null : c.transitionOut,
        };
      }),
    }));

    state.notify(
      transition
        ? `"${transition.name}" ${seamCount} birleşim noktasına uygulandı!`
        : `${seamCount} birleşim noktasından geçiş kaldırıldı.`,
      'success'
    );
  },

  exportCaptionsAsSRT: () => {
    const captions = get()
      .clips.filter((c) => (c.type === 'caption' || c.type === 'text') && c.text?.content)
      .sort((a, b) => a.startTime - b.startTime);

    const fmtSrt = (sec: number) => {
      const s = Math.max(0, sec);
      const hrs = Math.floor(s / 3600);
      const mins = Math.floor((s % 3600) / 60);
      const secs = Math.floor(s % 60);
      const ms = Math.round((s - Math.floor(s)) * 1000);
      const pad = (n: number, len = 2) => String(n).padStart(len, '0');
      return `${pad(hrs)}:${pad(mins)}:${pad(secs)},${pad(ms, 3)}`;
    };

    return captions
      .map(
        (c, i) => `${i + 1}\n${fmtSrt(c.startTime)} --> ${fmtSrt(c.startTime + c.duration)}\n${c.text!.content.trim()}`
      )
      .join('\n\n');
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
    const { projectName, aspectRatio, fps, backgroundMode, backgroundColor, backgroundGradient, mediaAssets, tracks, clips, markers } = get();
    return JSON.stringify(
      { version: 2, projectName, aspectRatio, fps, backgroundMode, backgroundColor, backgroundGradient, mediaAssets, tracks, clips, markers },
      null,
      2
    );
  },

  loadSerializedProject: (json) => {
    const data = JSON.parse(json);
    const loadedAssets: MediaAsset[] = data.mediaAssets || [];
    const assetById = new Map(loadedAssets.map((a) => [a.id, a]));
    const loadedClips: TimelineClip[] = (data.clips || []).map((c: TimelineClip) => {
      if (c.sourceFilePath || !c.assetId) return c;
      const a = assetById.get(c.assetId);
      return a?.filePath ? { ...c, sourceFilePath: a.filePath } : c;
    });
    set({
      projectName: data.projectName || 'Yüklenen Proje',
      aspectRatio: data.aspectRatio || ASPECT_RATIOS[0],
      fps: data.fps || 30,
      backgroundMode: data.backgroundMode || 'black',
      backgroundColor: data.backgroundColor || '#000000',
      backgroundGradient: data.backgroundGradient || CANVAS_GRADIENTS[0].id,
      mediaAssets: loadedAssets,
      tracks: data.tracks || DEFAULT_TRACKS,
      clips: loadedClips,
      markers: data.markers || [],
      currentTime: 0,
      isPlaying: false,
      selectedClipId: null,
      selectedClipIds: [],
      historyPast: [],
      historyFuture: [],
    });
  },

  resetProject: () => {
    set({
      projectName: 'Yeni Proje',
      aspectRatio: ASPECT_RATIOS[0],
      fps: 30,
      backgroundMode: 'black',
      backgroundColor: '#000000',
      backgroundGradient: CANVAS_GRADIENTS[0].id,
      mediaAssets: [],
      tracks: DEFAULT_TRACKS,
      clips: [],
      markers: [],
      currentTime: 0,
      isPlaying: false,
      selectedClipId: null,
      selectedClipIds: [],
      historyPast: [],
      historyFuture: [],
    });
  },

  notify: (text, type = 'info') => {
    const id = createId('toast');
    set((s) => ({ toasts: [...s.toasts.slice(-3), { id, text, type }] }));
    setTimeout(() => {
      get().dismissToast(id);
    }, 3600);
  },

  dismissToast: (id) =>
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));
