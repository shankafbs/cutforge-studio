import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Grid,
  Maximize,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useEditorStore } from '../store/editorStore';
import { formatTimecode } from '../utils/format';
import { CANVAS_GRADIENTS, FILTER_PRESETS } from '../utils/presets';
import { applyCubeLutToImageData, getCachedCubeLut } from '../utils/cubeLut';
import { computeCanvasTextLayout } from '../utils/textLayout';
import { MaskSettings, TimelineClip } from '../types/editor';

function evaluateTransform(clip: TimelineClip, localTime: number) {
  const kfs = clip.keyframes;
  if (!kfs || kfs.length === 0) return clip.transform;
  const sorted = [...kfs].sort((a, b) => a.time - b.time);
  if (localTime <= sorted[0].time) {
    return { ...clip.transform, ...sorted[0] };
  }
  const last = sorted[sorted.length - 1];
  if (localTime >= last.time) {
    return { ...clip.transform, ...last };
  }
  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (localTime >= a.time && localTime <= b.time) {
      const span = Math.max(0.0001, b.time - a.time);
      const raw = (localTime - a.time) / span;
      // Smooth ease-in-out cubic interpolation
      const t = raw < 0.5 ? 4 * raw * raw * raw : 1 - Math.pow(-2 * raw + 2, 3) / 2;
      return {
        ...clip.transform,
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
        scale: a.scale + (b.scale - a.scale) * t,
        rotation: a.rotation + (b.rotation - a.rotation) * t,
        opacity: a.opacity + (b.opacity - a.opacity) * t,
      };
    }
  }
  return clip.transform;
}

function applyMaskClipPath(ctx: CanvasRenderingContext2D, mask: MaskSettings | undefined, drawW: number, drawH: number) {
  if (!mask || mask.shape === 'none') return;
  const s = Math.max(0.2, Math.min(1, (mask.scale || 80) / 100));
  ctx.beginPath();
  if (mask.shape === 'circle') {
    const rx = (drawW / 2) * s;
    const ry = (drawH / 2) * s;
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
  } else if (mask.shape === 'rect') {
    const rw = drawW * s;
    const rh = drawH * s;
    const r = Math.min(rw, rh) * 0.5 * ((mask.roundness || 0) / 100);
    ctx.roundRect(-rw / 2, -rh / 2, rw, rh, r);
  } else if (mask.shape === 'letterbox') {
    const lh = drawH * 0.76;
    ctx.rect(-drawW / 2, -lh / 2, drawW, lh);
  } else if (mask.shape === 'splitH') {
    ctx.rect(-drawW / 2, -drawH / 2, drawW, drawH * 0.5);
  } else if (mask.shape === 'splitV') {
    ctx.rect(-drawW / 2, -drawH / 2, drawW * 0.5, drawH);
  }
  ctx.clip();
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const num = parseInt(clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function buildCssFilter(clip: TimelineClip): string {
  const parts: string[] = [];
  const adj = clip.adjustments;
  const brightDelta = adj.brightness + adj.exposure * 0.7 + (adj.highlights || 0) * 0.25 + (adj.shadows || 0) * 0.2;
  if (Math.abs(brightDelta) > 0.5) {
    parts.push(`brightness(${Math.max(0.05, 1 + brightDelta / 100).toFixed(2)})`);
  }
  const contrastDelta = adj.contrast + (adj.sharpen || 0) * 0.22 - (adj.fade || 0) * 0.28;
  if (Math.abs(contrastDelta) > 0.5) {
    parts.push(`contrast(${Math.max(0.05, 1 + contrastDelta / 100).toFixed(2)})`);
  }
  if (adj.saturation !== 0) {
    parts.push(`saturate(${Math.max(0, 1 + adj.saturation / 100).toFixed(2)})`);
  }
  const hueTotal = adj.hue + (adj.temperature < 0 ? adj.temperature * 0.25 : 0) + (adj.tint || 0) * 0.35;
  if (Math.abs(hueTotal) > 0.5) {
    parts.push(`hue-rotate(${hueTotal.toFixed(1)}deg)`);
  }
  if (adj.temperature > 0) {
    parts.push(`sepia(${(adj.temperature / 250).toFixed(2)})`);
  }
  if (adj.blur > 0) {
    parts.push(`blur(${adj.blur}px)`);
  }
  if (clip.filterId && clip.filterId !== 'none') {
    const preset = FILTER_PRESETS.find((f) => f.id === clip.filterId);
    if (preset && preset.cssFilter !== 'none') {
      parts.push(preset.cssFilter);
    }
  }
  return parts.length > 0 ? parts.join(' ') : 'none';
}

function computeClipMediaTime(clip: TimelineClip, timelineTime: number): number {
  const localTime = Math.max(0, Math.min(clip.duration, timelineTime - clip.startTime));
  if (clip.frozen) return Math.max(0, clip.sourceStart);
  if (clip.reversed) {
    return Math.max(0, clip.sourceStart + clip.duration * clip.speed - localTime * clip.speed);
  }
  return Math.max(0, clip.sourceStart + localTime * clip.speed);
}

/**
 * Isolated timecode display so 60fps playback never re-renders VideoPreview.
 */
const PreviewTimecode: React.FC = () => {
  const currentTime = useEditorStore((s) => s.currentTime);
  const fps = useEditorStore((s) => s.fps);
  const totalDuration = useEditorStore((s) => s.getTotalDuration());

  return (
    <div style={{ fontFamily: 'monospace', fontSize: 12, color: 'var(--accent)', fontWeight: 600, minWidth: 155 }}>
      {formatTimecode(currentTime, fps)}{' '}
      <span style={{ color: 'var(--text-muted)' }}>/ {formatTimecode(totalDuration, fps)}</span>
    </div>
  );
};

interface SeekState {
  lastRequested: number;
  pending: number | null;
}

export const VideoPreview: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const offscreenRef = useRef<HTMLCanvasElement | null>(null);
  const mediaHostRef = useRef<HTMLDivElement | null>(null);

  // Per-clip media elements & frame caches (keeps overlapping/split clips independent and flicker-free)
  const clipMediaRef = useRef<Map<string, HTMLVideoElement | HTMLAudioElement>>(new Map());
  const imageCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const lastFrameCacheRef = useRef<Map<string, HTMLCanvasElement>>(new Map());
  const seekStateRef = useRef<Map<string, SeekState>>(new Map());
  const playingClipsRef = useRef<Set<string>>(new Set());
  const masterMutedRef = useRef<boolean>(false);
  const proxyInFlightRef = useRef<Set<string>>(new Set());
  const proxyCompletedRef = useRef<Set<string>>(new Set());
  const proxyFailedRef = useRef<Set<string>>(new Set());
  const audioCtxRef = useRef<AudioContext | null>(null);
  const clipAudioGraphRef = useRef<
    Map<
      string,
      {
        source: MediaElementAudioSourceNode;
        bass: BiquadFilterNode;
        mid: BiquadFilterNode;
        treble: BiquadFilterNode;
        voiceHp: BiquadFilterNode;
        voiceLp: BiquadFilterNode;
        voicePeak: BiquadFilterNode;
        echoDelay: DelayNode;
        echoGain: GainNode;
        dryGain: GainNode;
        panner: StereoPannerNode;
        masterGain: GainNode;
      }
    >
  >(new Map());

  const aspectRatio = useEditorStore((s) => s.aspectRatio);
  const fps = useEditorStore((s) => s.fps);
  const backgroundMode = useEditorStore((s) => s.backgroundMode);
  const backgroundColor = useEditorStore((s) => s.backgroundColor);
  const backgroundGradient = useEditorStore((s) => s.backgroundGradient);
  const clips = useEditorStore((s) => s.clips);
  const tracks = useEditorStore((s) => s.tracks);
  const mediaAssets = useEditorStore((s) => s.mediaAssets);
  const isPlaying = useEditorStore((s) => s.isPlaying);
  const selectedClipId = useEditorStore((s) => s.selectedClipId);
  const showSafeZones = useEditorStore((s) => s.showSafeZones);

  const togglePlay = useEditorStore((s) => s.togglePlay);
  const setCurrentTime = useEditorStore((s) => s.setCurrentTime);
  const setShowSafeZones = useEditorStore((s) => s.setShowSafeZones);
  const setSelectedClipId = useEditorStore((s) => s.setSelectedClipId);
  const pushHistory = useEditorStore((s) => s.pushHistory);
  const fitClipToCanvas = useEditorStore((s) => s.fitClipToCanvas);
  const updateClip = useEditorStore((s) => s.updateClip);

  // Boolean-only playhead selector so VideoPreview does NOT re-render at 60fps during playback!
  const isSelectedVisibleAtPlayhead = useEditorStore((s) => {
    if (!s.selectedClipId) return false;
    const c = s.clips.find((x) => x.id === s.selectedClipId);
    if (!c || c.disabled || c.type === 'audio') return false;
    const tr = s.tracks.find((t) => t.id === c.trackId);
    if (tr?.hidden) return false;
    return s.currentTime >= c.startTime - 0.05 && s.currentTime <= c.startTime + c.duration + 0.05;
  });

  const [masterMuted, setMasterMuted] = useState(false);
  const [previewZoom, setPreviewZoom] = useState<number>(1);
  const [canvasBox, setCanvasBox] = useState<{ left: number; top: number; width: number; height: number }>({
    left: 0,
    top: 0,
    width: 0,
    height: 0,
  });
  const [snapGuides, setSnapGuides] = useState<{ x: boolean; y: boolean }>({ x: false, y: false });
  const [proxyStatus, setProxyStatus] = useState<string | null>(null);
  const [captureFlash, setCaptureFlash] = useState(false);
  const [snapshotCopied, setSnapshotCopied] = useState(false);
  const [transformDrag, setTransformDrag] = useState<{
    mode: 'move' | 'scale-corner' | 'scale-x' | 'scale-y' | 'rotate';
    handle?: 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';
    clipId: string;
    startMx: number;
    startMy: number;
    centerScreenX: number;
    centerScreenY: number;
    initX: number;
    initY: number;
    initScale: number;
    initRotation: number;
    initDist: number;
    initAngle: number;
    canvasW: number;
    canvasH: number;
    baseW: number;
    baseH: number;
  } | null>(null);

  useEffect(() => {
    const el = canvasRef.current;
    const stage = stageRef.current;
    if (!el || !stage) return;
    const syncSize = () => {
      const cr = el.getBoundingClientRect();
      const sr = stage.getBoundingClientRect();
      const next = {
        left: cr.left - sr.left,
        top: cr.top - sr.top,
        width: cr.width,
        height: cr.height,
      };
      setCanvasBox((prev) =>
        Math.abs(prev.left - next.left) < 0.5 &&
        Math.abs(prev.top - next.top) < 0.5 &&
        Math.abs(prev.width - next.width) < 0.5 &&
        Math.abs(prev.height - next.height) < 0.5
          ? prev
          : next
      );
    };
    syncSize();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(syncSize);
    ro.observe(el);
    ro.observe(stage);
    return () => ro.disconnect();
  }, [aspectRatio, previewZoom]);

  useEffect(() => {
    masterMutedRef.current = masterMuted;
  }, [masterMuted]);

  /**
   * Automatically transcodes a universally Chromium-playable WebM preview proxy via embedded FFmpeg
   * whenever a video uses a codec/profile that Electron cannot decode natively (e.g. H.265/HEVC, MKV, AVI, 10-bit, or non-proprietary H.264 builds).
   */
  const triggerPreviewProxy = useCallback((assetId: string) => {
    if (
      proxyInFlightRef.current.has(assetId) ||
      proxyCompletedRef.current.has(assetId) ||
      proxyFailedRef.current.has(assetId)
    ) {
      return;
    }
    const st = useEditorStore.getState();
    const asset = st.mediaAssets.find((a) => a.id === assetId);
    if (!asset || asset.type !== 'video' || !asset.filePath) return;

    if (!window.cutforge?.createPreviewProxy) {
      proxyFailedRef.current.add(assetId);
      st.notify(`Video codec'i tarayıcıda desteklenmiyor: ${asset.name}`, 'error');
      return;
    }

    proxyInFlightRef.current.add(assetId);
    setProxyStatus(`Uyumlu önizleme hazırlanıyor: ${asset.name}`);
    st.notify(`"${asset.name}" için uyumlu önizleme oluşturuluyor...`, 'info');

    window.cutforge
      .createPreviewProxy(asset.filePath, asset.hasAudio ?? true)
      .then((proxyUrl) => {
        proxyInFlightRef.current.delete(assetId);
        proxyCompletedRef.current.add(assetId);
        useEditorStore.getState().updateMediaAssetUrl(assetId, proxyUrl);
        useEditorStore.getState().notify(`"${asset.name}" oynatmaya hazır!`, 'success');
        if (proxyInFlightRef.current.size === 0) {
          setProxyStatus(null);
        }
      })
      .catch((err) => {
        proxyInFlightRef.current.delete(assetId);
        proxyFailedRef.current.add(assetId);
        useEditorStore.getState().notify(`Video önizlemesi hazırlanamadı: ${String(err)}`, 'error');
        if (proxyInFlightRef.current.size === 0) {
          setProxyStatus(null);
        }
      });
  }, []);

  const snapshotVideoFrame = useCallback((clipId: string, video: HTMLVideoElement) => {
    if (video.readyState < 2 || video.videoWidth <= 0 || video.videoHeight <= 0) return;
    let cache = lastFrameCacheRef.current.get(clipId);
    if (!cache) {
      cache = document.createElement('canvas');
      lastFrameCacheRef.current.set(clipId, cache);
    }
    const maxW = 960;
    const scale = Math.min(1, maxW / video.videoWidth);
    const cw = Math.max(2, Math.round(video.videoWidth * scale));
    const ch = Math.max(2, Math.round(video.videoHeight * scale));
    if (cache.width !== cw || cache.height !== ch) {
      cache.width = cw;
      cache.height = ch;
    }
    const cctx = cache.getContext('2d');
    if (cctx) {
      cctx.drawImage(video, 0, 0, cw, ch);
    }
  }, []);

  /**
   * Pure Canvas Render Function — reads latest store state directly, never triggers React re-renders
   * and NEVER modifies video.currentTime (eliminating infinite seek loops and black flashes).
   */
  const drawCanvas = useCallback(
    (
      overrideTime?: number,
      captureOpts?: { targetCanvas?: HTMLCanvasElement; hideOverlays?: boolean; useNativeResolution?: boolean }
    ) => {
      const canvas = captureOpts?.targetCanvas ?? canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;

      const state = useEditorStore.getState();
      const time = overrideTime ?? state.currentTime;
      const ar = state.aspectRatio;

      const previewWidth = captureOpts?.useNativeResolution
        ? Math.max(2, Math.round(ar.width))
        : ar.width >= ar.height
        ? 960
        : Math.round((960 * ar.width) / ar.height);
      const previewHeight = captureOpts?.useNativeResolution
        ? Math.max(2, Math.round(ar.height))
        : ar.height > ar.width
        ? 960
        : Math.round((960 * ar.height) / ar.width);

      if (canvas.width !== previewWidth || canvas.height !== previewHeight) {
        canvas.width = previewWidth;
        canvas.height = previewHeight;
      }

      // 1. Canvas Background (Black / Custom Color / Gradient)
      ctx.save();
      if (state.backgroundMode === 'color') {
        ctx.fillStyle = state.backgroundColor || '#000000';
        ctx.fillRect(0, 0, previewWidth, previewHeight);
      } else if (state.backgroundMode === 'gradient') {
        const gPreset = CANVAS_GRADIENTS.find((g) => g.id === state.backgroundGradient) || CANVAS_GRADIENTS[0];
        const grad = ctx.createLinearGradient(0, 0, previewWidth, previewHeight);
        grad.addColorStop(0, gPreset.colors[0]);
        grad.addColorStop(1, gPreset.colors[1]);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, previewWidth, previewHeight);
      } else {
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, previewWidth, previewHeight);
      }
      ctx.restore();

      const trackOrder = [...state.tracks].reverse();

      for (const track of trackOrder) {
        if (track.hidden) continue;

        type RenderEntry = {
          clip: TimelineClip;
          seamRole?: 'outgoing' | 'incoming';
          seamProgress?: number;
          seamId?: string;
        };

        const renderItems: RenderEntry[] = [];
        const seamHandledIds = new Set<string>();

        // Detect active true A->B seam transitions between adjacent visual clips on this track
        if (track.type === 'video') {
          const sortedVisual = state.clips
            .filter((c) => !c.disabled && c.trackId === track.id && (c.type === 'video' || c.type === 'image'))
            .sort((a, b) => a.startTime - b.startTime);

          for (let i = 0; i < sortedVisual.length - 1; i++) {
            const clipA = sortedVisual[i];
            const clipB = sortedVisual[i + 1];
            const seamTr = clipB.transitionIn?.mode === 'seam' ? clipB.transitionIn : null;
            if (!seamTr) continue;
            if (Math.abs(clipA.startTime + clipA.duration - clipB.startTime) > 0.08) continue;

            const halfD = Math.max(0.06, Math.min(seamTr.duration / 2, clipA.duration * 0.45, clipB.duration * 0.45));
            const cutT = clipB.startTime;
            if (time >= cutT - halfD && time <= cutT + halfD) {
              const p = Math.max(0, Math.min(1, (time - (cutT - halfD)) / (2 * halfD)));
              renderItems.push({ clip: clipA, seamRole: 'outgoing', seamProgress: p, seamId: seamTr.id });
              renderItems.push({ clip: clipB, seamRole: 'incoming', seamProgress: p, seamId: seamTr.id });
              seamHandledIds.add(clipA.id);
              seamHandledIds.add(clipB.id);
            }
          }
        }

        const trackClips = state.clips.filter(
          (c) =>
            !c.disabled &&
            c.trackId === track.id &&
            !seamHandledIds.has(c.id) &&
            time >= c.startTime - 0.001 &&
            time <= c.startTime + c.duration + 0.001
        );
        for (const c of trackClips) {
          renderItems.push({ clip: c });
        }

        for (const item of renderItems) {
          const { clip, seamRole, seamProgress, seamId } = item;
          if (clip.type === 'audio') continue;

          const localTime = Math.max(0, Math.min(clip.duration, time - clip.startTime));
          const remainingTime = Math.max(0, clip.duration - localTime);
          const progress = clip.duration > 0 ? localTime / clip.duration : 0;

          // Evaluate Keyframe-interpolated transform
          const evalT = evaluateTransform(clip, localTime);

          let transAlpha = 1;
          let transDx = 0;
          let transDy = 0;
          let transScale = 1;
          let transRot = 0;
          let transBlur = 0;
          let flashOverlay: { color: string; alpha: number } | null = null;
          let wipeClip: { dir: 'left' | 'right' | 'up' | 'down' | 'iris'; ratio: number } | null = null;

          // True A->B Seam Transition Rendering (no black gap!)
          if (seamRole && seamProgress !== undefined && seamId) {
            const p = seamProgress;
            const ease = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;

            if (
              seamId === 'dip_black' ||
              seamId === 'flash_white' ||
              seamId === 'flashback_white' ||
              seamId === 'film_burn' ||
              seamId === 'camera_shutter'
            ) {
              const color =
                seamId === 'dip_black' || seamId === 'camera_shutter'
                  ? '#000000'
                  : seamId === 'film_burn'
                  ? '#ff7a18'
                  : seamId === 'flashback_white'
                  ? '#fff8eb'
                  : '#ffffff';
              if (seamRole === 'outgoing') {
                if (p >= 0.5) continue;
                const intensity = seamId === 'camera_shutter' ? Math.pow(p * 2, 0.55) : p * 2;
                if (seamId === 'flashback_white') transBlur += p * 26;
                if (seamId === 'camera_shutter') transScale *= 1 + p * 0.14;
                flashOverlay = { color, alpha: Math.min(1, intensity) };
              } else {
                if (p < 0.5) continue;
                const intensity = seamId === 'camera_shutter' ? Math.pow((1 - p) * 2, 0.55) : (1 - p) * 2;
                if (seamId === 'flashback_white') transBlur += (1 - p) * 26;
                if (seamId === 'camera_shutter') transScale *= 1 + (1 - p) * 0.14;
                flashOverlay = { color, alpha: Math.min(1, intensity) };
              }
            } else if (seamRole === 'outgoing') {
              switch (seamId) {
                case 'blur':
                  transBlur += ease * 22;
                  break;
                case 'dream_dissolve':
                  transBlur += ease * 14;
                  transScale *= 1 + ease * 0.08;
                  break;
                case 'slide_left':
                  transDx -= ease * previewWidth;
                  break;
                case 'slide_right':
                  transDx += ease * previewWidth;
                  break;
                case 'whip_left':
                  transDx -= ease * previewWidth;
                  transBlur += Math.sin(p * Math.PI) * 26;
                  break;
                case 'whip_right':
                  transDx += ease * previewWidth;
                  transBlur += Math.sin(p * Math.PI) * 26;
                  break;
                case 'slide_up':
                  transDy -= ease * previewHeight;
                  break;
                case 'slide_down':
                  transDy += ease * previewHeight;
                  break;
                case 'zoom_in':
                  transScale *= 1 + ease * 0.45;
                  transBlur += ease * 8;
                  break;
                case 'zoom_blur':
                  transScale *= 1 + ease * 0.65;
                  transBlur += Math.sin(p * Math.PI) * 24;
                  break;
                case 'zoom_out':
                  transScale *= 1 - ease * 0.35;
                  break;
                case 'glitch_cut':
                  transDx += Math.sin(p * 48) * 24 * (1 - Math.abs(p - 0.5) * 2);
                  break;
                case 'spin':
                  transRot -= ease * 90;
                  break;
                // fade / dissolve / wipe_left / wipe_right / wipe_up / iris_circle: Clip A stays opaque underneath!
              }
            } else {
              // incoming Clip B composited directly over Clip A
              switch (seamId) {
                case 'fade':
                case 'dissolve':
                  transAlpha *= ease;
                  break;
                case 'blur':
                  transBlur += (1 - ease) * 22;
                  transAlpha *= ease;
                  break;
                case 'dream_dissolve':
                  transBlur += (1 - ease) * 16;
                  transScale *= 1.08 - 0.08 * ease;
                  transAlpha *= ease;
                  flashOverlay = { color: '#fff5e6', alpha: Math.sin(p * Math.PI) * 0.32 };
                  break;
                case 'slide_left':
                  transDx += (1 - ease) * previewWidth;
                  break;
                case 'slide_right':
                  transDx -= (1 - ease) * previewWidth;
                  break;
                case 'whip_left':
                  transDx += (1 - ease) * previewWidth;
                  transBlur += Math.sin(p * Math.PI) * 26;
                  break;
                case 'whip_right':
                  transDx -= (1 - ease) * previewWidth;
                  transBlur += Math.sin(p * Math.PI) * 26;
                  break;
                case 'slide_up':
                  transDy += (1 - ease) * previewHeight;
                  break;
                case 'slide_down':
                  transDy -= (1 - ease) * previewHeight;
                  break;
                case 'zoom_in':
                  transScale *= 0.65 + 0.35 * ease;
                  transAlpha *= ease;
                  break;
                case 'zoom_blur':
                  transScale *= 0.55 + 0.45 * ease;
                  transBlur += Math.sin(p * Math.PI) * 24;
                  transAlpha *= ease;
                  break;
                case 'zoom_out':
                  transScale *= 1.45 - 0.45 * ease;
                  transAlpha *= ease;
                  break;
                case 'glitch_cut':
                  transDx += Math.cos(p * 55) * 22 * (1 - ease);
                  transAlpha *= ease;
                  flashOverlay = { color: p < 0.5 ? '#00f5d4' : '#ff006e', alpha: Math.sin(p * Math.PI) * 0.28 };
                  break;
                case 'wipe_left':
                  wipeClip = { dir: 'left', ratio: ease };
                  break;
                case 'wipe_right':
                  wipeClip = { dir: 'right', ratio: ease };
                  break;
                case 'wipe_up':
                  wipeClip = { dir: 'up', ratio: ease };
                  break;
                case 'iris_circle':
                  wipeClip = { dir: 'iris', ratio: ease };
                  break;
                case 'spin':
                  transRot += (1 - ease) * 90;
                  transAlpha *= ease;
                  break;
              }
            }
          }

          // Edge Transition IN (skip when handled by seam mode)
          if (!seamRole && clip.transitionIn && clip.transitionIn.mode !== 'seam' && localTime < clip.transitionIn.duration) {
            const d = Math.min(clip.duration * 0.48, Math.max(0.05, clip.transitionIn.duration));
            if (localTime < d) {
              const p = Math.min(1, localTime / d);
              const ease = 1 - Math.pow(1 - p, 3);
              switch (clip.transitionIn.id) {
                case 'fade':
                case 'dissolve':
                  transAlpha *= ease;
                  break;
                case 'dip_black':
                case 'camera_shutter':
                  flashOverlay = { color: '#000000', alpha: 1 - ease };
                  break;
                case 'flash_white':
                  flashOverlay = { color: '#ffffff', alpha: 1 - ease };
                  break;
                case 'flashback_white':
                  flashOverlay = { color: '#fff8eb', alpha: 1 - ease };
                  transBlur += (1 - ease) * 18;
                  break;
                case 'film_burn':
                  flashOverlay = { color: '#ff7a18', alpha: (1 - ease) * 0.9 };
                  break;
                case 'warm_flash':
                  flashOverlay = { color: '#fbbf24', alpha: (1 - ease) * 0.9 };
                  break;
                case 'cold_flash':
                  flashOverlay = { color: '#7dd3fc', alpha: (1 - ease) * 0.88 };
                  break;
                case 'flash_red':
                  flashOverlay = { color: '#ef4444', alpha: (1 - ease) * 0.85 };
                  break;
                case 'rgb_split_cut':
                  transBlur += (1 - ease) * 14;
                  transDx += (1 - ease) * Math.sin(p * Math.PI * 6) * 28;
                  break;
                case 'zoom_snap':
                  transScale *= 1 + (1 - ease) * 0.45;
                  transAlpha *= Math.min(1, p * 1.6);
                  break;
                case 'wipe_down':
                  wipeClip = { dir: 'down', ratio: ease };
                  break;
                case 'blur':
                case 'dream_dissolve':
                  transBlur += (1 - ease) * 18;
                  transAlpha *= ease;
                  break;
                case 'slide_left':
                case 'whip_left':
                  transDx += (1 - ease) * previewWidth;
                  if (clip.transitionIn.id === 'whip_left') transBlur += (1 - ease) * 20;
                  break;
                case 'slide_right':
                case 'whip_right':
                  transDx -= (1 - ease) * previewWidth;
                  if (clip.transitionIn.id === 'whip_right') transBlur += (1 - ease) * 20;
                  break;
                case 'slide_up':
                  transDy += (1 - ease) * previewHeight;
                  break;
                case 'slide_down':
                  transDy -= (1 - ease) * previewHeight;
                  break;
                case 'zoom_in':
                case 'zoom_blur':
                  transScale *= 0.6 + 0.4 * ease;
                  if (clip.transitionIn.id === 'zoom_blur') transBlur += (1 - ease) * 20;
                  transAlpha *= ease;
                  break;
                case 'zoom_out':
                  transScale *= 1.4 - 0.4 * ease;
                  transAlpha *= ease;
                  break;
                case 'glitch_cut':
                  transDx += Math.sin(p * 42) * 18 * (1 - ease);
                  transAlpha *= ease;
                  break;
                case 'wipe_left':
                  wipeClip = { dir: 'left', ratio: ease };
                  break;
                case 'wipe_right':
                  wipeClip = { dir: 'right', ratio: ease };
                  break;
                case 'wipe_up':
                  wipeClip = { dir: 'up', ratio: ease };
                  break;
                case 'iris_circle':
                  wipeClip = { dir: 'iris', ratio: ease };
                  break;
                case 'spin':
                  transRot += (1 - ease) * 180;
                  transAlpha *= ease;
                  break;
              }
            }
          }

          // Edge Transition OUT (skip when handled by seam mode)
          if (!seamRole && clip.transitionOut && remainingTime < clip.transitionOut.duration) {
            const d = Math.min(clip.duration * 0.48, Math.max(0.05, clip.transitionOut.duration));
            if (remainingTime < d) {
              const p = Math.min(1, remainingTime / d); // 1 -> 0 as clip ends
              const ease = 1 - Math.pow(1 - p, 3);
              switch (clip.transitionOut.id) {
                case 'fade':
                case 'dissolve':
                  transAlpha *= ease;
                  break;
                case 'dip_black':
                case 'camera_shutter':
                  flashOverlay = { color: '#000000', alpha: 1 - ease };
                  break;
                case 'flash_white':
                  flashOverlay = { color: '#ffffff', alpha: 1 - ease };
                  break;
                case 'flashback_white':
                  flashOverlay = { color: '#fff8eb', alpha: 1 - ease };
                  transBlur += (1 - ease) * 18;
                  break;
                case 'film_burn':
                  flashOverlay = { color: '#ff7a18', alpha: (1 - ease) * 0.9 };
                  break;
                case 'blur':
                case 'dream_dissolve':
                  transBlur += (1 - ease) * 18;
                  transAlpha *= ease;
                  break;
                case 'slide_left':
                case 'whip_left':
                  transDx -= (1 - ease) * previewWidth;
                  if (clip.transitionOut.id === 'whip_left') transBlur += (1 - ease) * 20;
                  break;
                case 'slide_right':
                case 'whip_right':
                  transDx += (1 - ease) * previewWidth;
                  if (clip.transitionOut.id === 'whip_right') transBlur += (1 - ease) * 20;
                  break;
                case 'slide_up':
                  transDy -= (1 - ease) * previewHeight;
                  break;
                case 'slide_down':
                  transDy += (1 - ease) * previewHeight;
                  break;
                case 'zoom_in':
                case 'zoom_blur':
                  transScale *= 1 + (1 - ease) * 0.4;
                  if (clip.transitionOut.id === 'zoom_blur') transBlur += (1 - ease) * 20;
                  transAlpha *= ease;
                  break;
                case 'zoom_out':
                  transScale *= 0.6 + 0.4 * ease;
                  transAlpha *= ease;
                  break;
                case 'glitch_cut':
                  transDx += Math.sin(p * 42) * 18 * (1 - ease);
                  transAlpha *= ease;
                  break;
                case 'wipe_left':
                  wipeClip = { dir: 'left', ratio: ease };
                  break;
                case 'wipe_right':
                  wipeClip = { dir: 'right', ratio: ease };
                  break;
                case 'wipe_up':
                  wipeClip = { dir: 'up', ratio: ease };
                  break;
                case 'iris_circle':
                  wipeClip = { dir: 'iris', ratio: ease };
                  break;
                case 'spin':
                  transRot -= (1 - ease) * 180;
                  transAlpha *= ease;
                  break;
              }
            }
          }

          let effDx = 0;
          let effDy = 0;
          let effScale = 1;
          const hasShake = clip.effects.some((e) => e.id === 'shake');
          const hasPulse = clip.effects.some((e) => e.id === 'zoom_pulse');
          const hasGlitch = clip.effects.some((e) => e.id === 'glitch');
          const hasVhs = clip.effects.some((e) => e.id === 'vhs');
          const hasFilmGrain = clip.effects.some((e) => e.id === 'film_grain');
          const hasFlash = clip.effects.some((e) => e.id === 'flash');
          const hasBloom = clip.effects.some((e) => e.id === 'bloom');
          const hasDreamHaze = clip.effects.some((e) => e.id === 'dream_haze');
          const hasOldFilmScratch = clip.effects.some((e) => e.id === 'old_film_scratch');
          const hasLightLeak = clip.effects.some((e) => e.id === 'light_leak');
          const hasCinemaBars = clip.effects.some((e) => e.id === 'cinema_bars');
          const hasEdgeBlur = clip.effects.some((e) => e.id === 'edge_blur_focus');
          const hasHeartbeat = clip.effects.some((e) => e.id === 'heartbeat_pulse');
          const hasChromatic = clip.effects.some((e) => e.id === 'chromatic');
          const hasVignetteDark = clip.effects.some((e) => e.id === 'vignette_dark');
          const hasPixelate = clip.effects.some((e) => e.id === 'pixelate');
          const hasRainOverlay = clip.effects.some((e) => e.id === 'rain_overlay');
          const hasSnowOverlay = clip.effects.some((e) => e.id === 'snow_overlay');
          const hasDustParticles = clip.effects.some((e) => e.id === 'dust_particles');
          const hasStrobeFlash = clip.effects.some((e) => e.id === 'strobe_flash');
          const hasScanlinesCrt = clip.effects.some((e) => e.id === 'scanlines_crt');
          const hasWarmGlow = clip.effects.some((e) => e.id === 'warm_glow');
          const hasRedAlertPulse = clip.effects.some((e) => e.id === 'red_alert_pulse');
          const hasColdMist = clip.effects.some((e) => e.id === 'cold_mist');

          if (hasShake) {
            effDx = Math.sin(time * 42) * 10;
            effDy = Math.cos(time * 37) * 8;
          }
          if (hasPulse) {
            effScale = 1 + Math.sin(time * 8) * 0.05;
          }
          if (hasHeartbeat) {
            const hb = Math.pow(Math.max(0, Math.sin(time * 4.2)), 8);
            effScale *= 1 + hb * 0.035;
          }

          // Resolve visual drawable for video/image
          let sourceDrawable: CanvasImageSource | null = null;
          let natW = 0;
          let natH = 0;

          if (clip.type === 'video' || clip.type === 'image') {
            if (clip.type === 'video') {
              const el = clipMediaRef.current.get(clip.id);
              if (el instanceof HTMLVideoElement) {
                if (el.readyState >= 2 && el.videoWidth > 0 && el.videoHeight > 0 && (state.isPlaying || !el.seeking)) {
                  sourceDrawable = el;
                  natW = el.videoWidth;
                  natH = el.videoHeight;
                } else {
                  const cached = lastFrameCacheRef.current.get(clip.id);
                  if (cached && cached.width > 0 && cached.height > 0) {
                    sourceDrawable = cached;
                    natW = cached.width;
                    natH = cached.height;
                  } else if (el.readyState >= 2 && el.videoWidth > 0) {
                    sourceDrawable = el;
                    natW = el.videoWidth;
                    natH = el.videoHeight;
                  }
                }
              }
            } else if (clip.assetId) {
              const img = imageCacheRef.current.get(clip.assetId);
              if (img && img.complete && img.naturalWidth > 0) {
                sourceDrawable = img;
                natW = img.naturalWidth;
                natH = img.naturalHeight;
              }
            }

            // Auto-Blurred Fill Background behind foreground clip (perfect for 16:9 -> 9:16 Reels!)
            if (state.backgroundMode === 'blur' && sourceDrawable && natW > 0 && natH > 0) {
              ctx.save();
              const coverScale = Math.max(previewWidth / natW, previewHeight / natH);
              const bw = natW * coverScale;
              const bh = natH * coverScale;
              ctx.globalAlpha = Math.max(0, Math.min(1, transAlpha * 0.9));
              ctx.filter = 'blur(22px) brightness(0.75)';
              ctx.drawImage(sourceDrawable, (previewWidth - bw) / 2, (previewHeight - bh) / 2, bw, bh);
              ctx.restore();
            }
          }

          ctx.save();

          if (wipeClip) {
            ctx.beginPath();
            if (wipeClip.dir === 'left') {
              ctx.rect(0, 0, previewWidth * wipeClip.ratio, previewHeight);
            } else if (wipeClip.dir === 'right') {
              const w = previewWidth * wipeClip.ratio;
              ctx.rect(previewWidth - w, 0, w, previewHeight);
            } else if (wipeClip.dir === 'up') {
              const h = previewHeight * wipeClip.ratio;
              ctx.rect(0, previewHeight - h, previewWidth, h);
            } else if (wipeClip.dir === 'down') {
              ctx.rect(0, 0, previewWidth, previewHeight * wipeClip.ratio);
            } else if (wipeClip.dir === 'iris') {
              const maxR = Math.hypot(previewWidth, previewHeight) * 0.54;
              ctx.arc(previewWidth / 2, previewHeight / 2, Math.max(1, maxR * wipeClip.ratio), 0, Math.PI * 2);
            }
            ctx.clip();
          }

          ctx.globalAlpha = Math.max(0, Math.min(1, evalT.opacity * transAlpha));
          ctx.globalCompositeOperation = evalT.blendMode || 'source-over';

          const cx = previewWidth / 2 + (evalT.x / 100) * previewWidth + transDx + effDx;
          const cy = previewHeight / 2 + (evalT.y / 100) * previewHeight + transDy + effDy;

          ctx.translate(cx, cy);
          ctx.rotate(((evalT.rotation + transRot) * Math.PI) / 180);
          ctx.scale(
            evalT.scale * transScale * effScale * (evalT.flipH ? -1 : 1),
            evalT.scale * transScale * effScale * (evalT.flipV ? -1 : 1)
          );

          if ((clip.type === 'video' || clip.type === 'image') && sourceDrawable && natW > 0 && natH > 0) {
            const fitScale = Math.min(previewWidth / Math.max(1, natW), previewHeight / Math.max(1, natH));
            const cTop = Math.max(0, Math.min(45, clip.crop?.top || 0)) / 100;
            const cBot = Math.max(0, Math.min(45, clip.crop?.bottom || 0)) / 100;
            const cLeft = Math.max(0, Math.min(45, clip.crop?.left || 0)) / 100;
            const cRight = Math.max(0, Math.min(45, clip.crop?.right || 0)) / 100;
            const cwFrac = Math.max(0.1, 1 - cLeft - cRight);
            const chFrac = Math.max(0.1, 1 - cTop - cBot);
            const srcCropX = natW * cLeft;
            const srcCropY = natH * cTop;
            const srcCropW = natW * cwFrac;
            const srcCropH = natH * chFrac;
            const drawW = natW * fitScale * cwFrac;
            const drawH = natH * fitScale * chFrac;

            ctx.save();
            applyMaskClipPath(ctx, clip.mask, drawW, drawH);

            const baseFilter = buildCssFilter(clip);
            const blurPart = transBlur > 0.2 ? `blur(${transBlur.toFixed(1)}px)` : '';
            ctx.filter = [baseFilter !== 'none' ? baseFilter : '', blurPart].filter(Boolean).join(' ') || 'none';

            const activeLut =
              clip.lut?.filePath && (clip.lut.intensity ?? 100) > 0
                ? getCachedCubeLut(clip.lut.filePath)
                : null;
            const lutMix = activeLut ? Math.max(0, Math.min(100, clip.lut?.intensity ?? 100)) / 100 : 0;

            if (clip.chromaKey.enabled || clip.aiBackground.enabled || activeLut) {
              if (!offscreenRef.current) offscreenRef.current = document.createElement('canvas');
              const off = offscreenRef.current;
              const ow = Math.min(480, Math.max(64, Math.round(drawW / 2)));
              const oh = Math.min(480, Math.max(64, Math.round(drawH / 2)));
              off.width = ow;
              off.height = oh;
              const octx = off.getContext('2d', { willReadFrequently: true });
              if (octx) {
                if (clip.aiBackground.enabled && clip.aiBackground.mode === 'blur') {
                  ctx.save();
                  ctx.filter = `blur(${clip.aiBackground.blurAmount || 14}px)`;
                  ctx.drawImage(sourceDrawable, srcCropX, srcCropY, srcCropW, srcCropH, -drawW / 2, -drawH / 2, drawW, drawH);
                  ctx.restore();
                }

                octx.clearRect(0, 0, ow, oh);
                octx.drawImage(sourceDrawable, srcCropX, srcCropY, srcCropW, srcCropH, 0, 0, ow, oh);
                const imgData = octx.getImageData(0, 0, ow, oh);
                const data = imgData.data;

                if (activeLut) {
                  applyCubeLutToImageData(imgData, activeLut, lutMix);
                }

                if (clip.chromaKey.enabled) {
                  const [kr, kg, kb] = hexToRgb(clip.chromaKey.color);
                  const tol = (clip.chromaKey.similarity / 100) * 210;
                  const smooth = Math.max(1, (clip.chromaKey.smoothness / 100) * 80);
                  for (let i = 0; i < data.length; i += 4) {
                    const dr = data[i] - kr;
                    const dg = data[i + 1] - kg;
                    const db = data[i + 2] - kb;
                    const dist = Math.sqrt(dr * dr + dg * dg + db * db);
                    if (dist < tol) {
                      data[i + 3] = 0;
                    } else if (dist < tol + smooth) {
                      data[i + 3] = Math.round(((dist - tol) / smooth) * 255);
                    }
                  }
                } else if (clip.aiBackground.enabled) {
                  const br = data[0];
                  const bg = data[1];
                  const bb = data[2];
                  const thresh = 25 + (clip.aiBackground.threshold / 100) * 140;
                  const [fr, fg, fb] = hexToRgb(clip.aiBackground.bgColor);
                  for (let i = 0; i < data.length; i += 4) {
                    const dist = Math.hypot(data[i] - br, data[i + 1] - bg, data[i + 2] - bb);
                    if (dist < thresh) {
                      if (clip.aiBackground.mode === 'remove' || clip.aiBackground.mode === 'blur') {
                        data[i + 3] = 0;
                      } else if (clip.aiBackground.mode === 'color') {
                        data[i] = fr;
                        data[i + 1] = fg;
                        data[i + 2] = fb;
                      }
                    }
                  }
                }
                octx.putImageData(imgData, 0, 0);
                ctx.drawImage(off, -drawW / 2, -drawH / 2, drawW, drawH);
              }
            } else if (hasPixelate) {
              if (!offscreenRef.current) offscreenRef.current = document.createElement('canvas');
              const off = offscreenRef.current;
              const pw = Math.max(24, Math.min(72, Math.round(drawW / 14)));
              const ph = Math.max(16, Math.min(72, Math.round(drawH / 14)));
              off.width = pw;
              off.height = ph;
              const octx = off.getContext('2d');
              if (octx) {
                octx.imageSmoothingEnabled = true;
                octx.drawImage(sourceDrawable, srcCropX, srcCropY, srcCropW, srcCropH, 0, 0, pw, ph);
                const prevSmooth = ctx.imageSmoothingEnabled;
                ctx.imageSmoothingEnabled = false;
                ctx.drawImage(off, -drawW / 2, -drawH / 2, drawW, drawH);
                ctx.imageSmoothingEnabled = prevSmooth;
              } else {
                ctx.drawImage(sourceDrawable, srcCropX, srcCropY, srcCropW, srcCropH, -drawW / 2, -drawH / 2, drawW, drawH);
              }
            } else {
              ctx.drawImage(sourceDrawable, srcCropX, srcCropY, srcCropW, srcCropH, -drawW / 2, -drawH / 2, drawW, drawH);
            }

            ctx.filter = 'none';

            if (hasBloom) {
              ctx.save();
              ctx.globalAlpha = 0.34;
              ctx.globalCompositeOperation = 'screen';
              ctx.filter = 'blur(12px) brightness(1.35) saturate(1.25)';
              ctx.drawImage(sourceDrawable, srcCropX, srcCropY, srcCropW, srcCropH, -drawW / 2, -drawH / 2, drawW, drawH);
              ctx.restore();
            }
            if (hasChromatic) {
              ctx.save();
              ctx.globalAlpha = 0.28;
              ctx.globalCompositeOperation = 'screen';
              ctx.filter = 'hue-rotate(-35deg) saturate(1.8)';
              ctx.drawImage(sourceDrawable, -drawW / 2 - 6, -drawH / 2, drawW, drawH);
              ctx.filter = 'hue-rotate(155deg) saturate(1.8)';
              ctx.drawImage(sourceDrawable, -drawW / 2 + 6, -drawH / 2, drawW, drawH);
              ctx.restore();
            }
            if (hasGlitch) {
              ctx.save();
              ctx.globalAlpha = 0.35;
              ctx.globalCompositeOperation = 'screen';
              const shift = Math.sin(time * 35) * 14;
              ctx.drawImage(sourceDrawable, -drawW / 2 + shift, -drawH / 2, drawW, drawH);
              ctx.restore();
            }
            if (hasVhs) {
              ctx.save();
              ctx.fillStyle = 'rgba(255,255,255,0.06)';
              for (let y = -drawH / 2; y < drawH / 2; y += 6) {
                ctx.fillRect(-drawW / 2, y, drawW, 2);
              }
              ctx.restore();
            }
            if (hasFlash) {
              const pulse = Math.pow(Math.max(0, Math.sin(time * 5.2)), 6);
              if (pulse > 0.02) {
                ctx.save();
                ctx.globalCompositeOperation = 'screen';
                ctx.fillStyle = `rgba(255, 255, 255, ${(pulse * 0.72).toFixed(2)})`;
                ctx.fillRect(-drawW / 2, -drawH / 2, drawW, drawH);
                ctx.restore();
              }
            }
            if ((clip.adjustments.fade || 0) > 0) {
              ctx.save();
              ctx.globalCompositeOperation = 'lighten';
              const lift = Math.min(0.45, ((clip.adjustments.fade || 0) / 100) * 0.35);
              ctx.fillStyle = `rgba(38, 42, 52, ${lift.toFixed(2)})`;
              ctx.fillRect(-drawW / 2, -drawH / 2, drawW, drawH);
              ctx.restore();
            }
            if (hasDreamHaze) {
              ctx.save();
              ctx.globalCompositeOperation = 'screen';
              const halo = ctx.createRadialGradient(0, 0, drawW * 0.16, 0, 0, drawW * 0.68);
              halo.addColorStop(0, 'rgba(255, 240, 250, 0.08)');
              halo.addColorStop(0.65, 'rgba(240, 224, 255, 0.16)');
              halo.addColorStop(1, 'rgba(255, 248, 240, 0.34)');
              ctx.fillStyle = halo;
              ctx.fillRect(-drawW / 2, -drawH / 2, drawW, drawH);
              ctx.restore();
            }
            if (hasLightLeak) {
              ctx.save();
              ctx.globalCompositeOperation = 'screen';
              const sweepX = Math.sin(time * 1.1) * drawW * 0.25;
              const leak = ctx.createRadialGradient(-drawW * 0.36 + sweepX, -drawH * 0.15, drawW * 0.04, -drawW * 0.25 + sweepX, 0, drawW * 0.65);
              leak.addColorStop(0, 'rgba(255, 168, 60, 0.42)');
              leak.addColorStop(0.45, 'rgba(255, 92, 48, 0.2)');
              leak.addColorStop(1, 'rgba(255, 80, 0, 0)');
              ctx.fillStyle = leak;
              ctx.fillRect(-drawW / 2, -drawH / 2, drawW, drawH);
              ctx.restore();
            }
            if (hasOldFilmScratch) {
              ctx.save();
              const frameTick = Math.floor(time * 18);
              // Subtle old projector flicker
              const flicker = ((Math.sin(frameTick * 19.3) + 1) * 0.5) * 0.08;
              ctx.fillStyle = `rgba(255, 232, 190, ${flicker.toFixed(3)})`;
              ctx.fillRect(-drawW / 2, -drawH / 2, drawW, drawH);
              // Vertical film scratches & dust flecks
              ctx.strokeStyle = 'rgba(255, 244, 220, 0.28)';
              ctx.lineWidth = 1;
              for (let s = 0; s < 3; s++) {
                const sx = ((((Math.sin(frameTick * 7.1 + s * 41.7) * 43758.5) % 1) + 1) % 1 - 0.5) * drawW;
                ctx.beginPath();
                ctx.moveTo(sx, -drawH / 2);
                ctx.lineTo(sx + Math.sin(s + frameTick) * 2, drawH / 2);
                ctx.stroke();
              }
              ctx.fillStyle = 'rgba(30, 22, 14, 0.35)';
              for (let d = 0; d < 8; d++) {
                const dx = ((((Math.sin(frameTick * 13.7 + d * 29.1) * 19283.5) % 1) + 1) % 1 - 0.5) * drawW;
                const dy = ((((Math.sin(frameTick * 23.3 + d * 17.9) * 19283.5) % 1) + 1) % 1 - 0.5) * drawH;
                ctx.fillRect(dx, dy, 2.5, 2.5);
              }
              ctx.restore();
            }
            if (hasEdgeBlur) {
              ctx.save();
              const edgeGrad = ctx.createRadialGradient(0, 0, drawW * 0.24, 0, 0, drawW * 0.68);
              edgeGrad.addColorStop(0, 'rgba(255,255,255,0)');
              edgeGrad.addColorStop(0.75, 'rgba(220,210,195,0.12)');
              edgeGrad.addColorStop(1, 'rgba(18,16,22,0.42)');
              ctx.fillStyle = edgeGrad;
              ctx.fillRect(-drawW / 2, -drawH / 2, drawW, drawH);
              ctx.restore();
            }
            if (hasFilmGrain || (clip.adjustments.grain || 0) > 0) {
              const gAmt = Math.max(hasFilmGrain ? 0.35 : 0, (clip.adjustments.grain || 0) / 100);
              ctx.save();
              const dots = Math.min(260, Math.round(gAmt * 220));
              const seedBase = Math.floor(time * 24) * 97;
              for (let i = 0; i < dots; i++) {
                const rx = ((Math.sin(seedBase + i * 12.9898) * 43758.5453) % 1 + 1) % 1;
                const ry = ((Math.sin(seedBase + i * 78.233) * 43758.5453) % 1 + 1) % 1;
                ctx.fillStyle = i % 2 === 0 ? `rgba(255,255,255,${(gAmt * 0.16).toFixed(2)})` : `rgba(0,0,0,${(gAmt * 0.18).toFixed(2)})`;
                ctx.fillRect(-drawW / 2 + rx * drawW, -drawH / 2 + ry * drawH, 2, 2);
              }
              ctx.restore();
            }
            if (clip.adjustments.vignette > 0 || hasVignetteDark || hasHeartbeat) {
              const hbExtra = hasHeartbeat ? Math.pow(Math.max(0, Math.sin(time * 4.2)), 6) * 0.35 : 0;
              const vig = Math.min(1, Math.max(clip.adjustments.vignette / 100, hasVignetteDark ? 0.82 : 0, hasHeartbeat ? 0.65 + hbExtra : 0));
              const grad = ctx.createRadialGradient(0, 0, drawW * 0.2, 0, 0, drawW * 0.7);
              grad.addColorStop(0, 'rgba(0,0,0,0)');
              grad.addColorStop(1, `rgba(0,0,0,${(vig * 0.9).toFixed(2)})`);
              ctx.fillStyle = grad;
              ctx.fillRect(-drawW / 2, -drawH / 2, drawW, drawH);
            }
            if (hasCinemaBars) {
              ctx.save();
              const barH = drawH * 0.12;
              ctx.fillStyle = '#000000';
              ctx.fillRect(-drawW / 2, -drawH / 2, drawW, barH);
              ctx.fillRect(-drawW / 2, drawH / 2 - barH, drawW, barH);
              ctx.restore();
            }
            if (hasWarmGlow) {
              ctx.save();
              ctx.globalCompositeOperation = 'screen';
              const g = ctx.createRadialGradient(0, -drawH * 0.1, drawW * 0.05, 0, 0, drawW * 0.65);
              g.addColorStop(0, 'rgba(255, 214, 120, 0.36)');
              g.addColorStop(0.6, 'rgba(255, 165, 60, 0.14)');
              g.addColorStop(1, 'rgba(255, 130, 0, 0)');
              ctx.fillStyle = g;
              ctx.fillRect(-drawW / 2, -drawH / 2, drawW, drawH);
              ctx.restore();
            }
            if (hasColdMist) {
              ctx.save();
              const m = ctx.createLinearGradient(0, drawH * 0.05, 0, drawH * 0.5);
              m.addColorStop(0, 'rgba(186, 215, 240, 0)');
              m.addColorStop(0.55, 'rgba(186, 215, 240, 0.18)');
              m.addColorStop(1, 'rgba(210, 232, 250, 0.36)');
              ctx.fillStyle = m;
              ctx.fillRect(-drawW / 2, -drawH / 2, drawW, drawH);
              ctx.restore();
            }
            if (hasRedAlertPulse) {
              const rp = 0.12 + Math.pow((Math.sin(time * 4.5) + 1) * 0.5, 2) * 0.32;
              ctx.save();
              ctx.globalCompositeOperation = 'screen';
              const rg = ctx.createRadialGradient(0, 0, drawW * 0.2, 0, 0, drawW * 0.72);
              rg.addColorStop(0, 'rgba(255, 40, 40, 0)');
              rg.addColorStop(1, `rgba(239, 68, 68, ${rp.toFixed(3)})`);
              ctx.fillStyle = rg;
              ctx.fillRect(-drawW / 2, -drawH / 2, drawW, drawH);
              ctx.restore();
            }
            if (hasStrobeFlash) {
              const st = Math.floor(time * 12) % 4 === 0 ? 0.32 : 0;
              if (st > 0) {
                ctx.save();
                ctx.globalCompositeOperation = 'screen';
                ctx.fillStyle = `rgba(255, 250, 220, ${st})`;
                ctx.fillRect(-drawW / 2, -drawH / 2, drawW, drawH);
                ctx.restore();
              }
            }
            if (hasScanlinesCrt) {
              ctx.save();
              ctx.fillStyle = 'rgba(0, 20, 12, 0.22)';
              for (let y = -drawH / 2; y < drawH / 2; y += 4) {
                ctx.fillRect(-drawW / 2, y, drawW, 1.5);
              }
              const sweepY = ((time * 110) % drawH) - drawH / 2;
              ctx.fillStyle = 'rgba(52, 211, 153, 0.08)';
              ctx.fillRect(-drawW / 2, sweepY, drawW, 18);
              ctx.restore();
            }
            if (hasRainOverlay) {
              ctx.save();
              ctx.strokeStyle = 'rgba(195, 225, 255, 0.42)';
              ctx.lineWidth = 1.25;
              const drops = 95;
              for (let i = 0; i < drops; i++) {
                const seed = (i * 73.17) % 1;
                const rx = (((Math.sin(i * 19.7) * 43758.5) % 1) + 1) % 1;
                const ry = (seed + time * (1.7 + (i % 5) * 0.22)) % 1;
                const px = -drawW / 2 + rx * drawW;
                const py = -drawH / 2 + ry * drawH;
                ctx.beginPath();
                ctx.moveTo(px, py);
                ctx.lineTo(px - 4, py + 18 + (i % 3) * 6);
                ctx.stroke();
              }
              ctx.restore();
            }
            if (hasSnowOverlay) {
              ctx.save();
              ctx.fillStyle = 'rgba(240, 249, 255, 0.72)';
              const flakes = 72;
              for (let i = 0; i < flakes; i++) {
                const base = (i * 37.9) % 1;
                const rx = (((Math.sin(i * 11.3) * 9123.7) % 1) + 1) % 1;
                const sway = Math.sin(time * 1.4 + i) * 14;
                const ry = (base + time * (0.14 + (i % 4) * 0.05)) % 1;
                const px = -drawW / 2 + rx * drawW + sway;
                const py = -drawH / 2 + ry * drawH;
                ctx.beginPath();
                ctx.arc(px, py, 1.5 + (i % 3) * 1.1, 0, Math.PI * 2);
                ctx.fill();
              }
              ctx.restore();
            }
            if (hasDustParticles) {
              ctx.save();
              ctx.globalCompositeOperation = 'screen';
              const specks = 38;
              for (let i = 0; i < specks; i++) {
                const rx = ((((Math.sin(i * 23.1) * 12345.6) % 1) + 1) % 1 + time * 0.025 * (i % 2 === 0 ? 1 : -1) + 1) % 1;
                const ry = ((((Math.cos(i * 41.7) * 23456.7) % 1) + 1) % 1 - time * 0.018 + 1) % 1;
                const px = -drawW / 2 + rx * drawW;
                const py = -drawH / 2 + ry * drawH;
                const r = 2 + (i % 4) * 1.8;
                const a = 0.16 + ((Math.sin(time * 2.2 + i) + 1) * 0.5) * 0.22;
                ctx.fillStyle = `rgba(255, 224, 150, ${a.toFixed(3)})`;
                ctx.beginPath();
                ctx.arc(px, py, r, 0, Math.PI * 2);
                ctx.fill();
              }
              ctx.restore();
            }
            ctx.restore();
          } else if ((clip.type === 'text' || clip.type === 'caption' || clip.type === 'sticker') && clip.text) {
            const t = clip.text;
            const animD = Math.min(clip.duration * 0.45, Math.max(0.15, t.transitionDuration || 0.4));
            let textScale = 1;
            let textOffsetX = 0;
            let textOffsetY = 0;
            let textAlpha = 1;
            let textRotDeg = 0;
            let textBlurPx = 0;
            let extraSpacing = t.letterSpacing || 0;
            let textWipeClip: { dir: 'left' | 'right' | 'up'; ratio: number; erase?: boolean } | null = null;
            let activeGlitch = false;
            let rainbowHueShift: number | null = null;

            // Entrance Animations (20 CapCut Pro styles)
            const pin = Math.min(1, localTime / animD);
            const easeIn = 1 - Math.pow(1 - pin, 3);
            switch (t.animation) {
              case 'fade':
                textAlpha *= easeIn;
                break;
              case 'pop':
                textScale *= 0.35 + 0.65 * (1 + Math.sin(pin * Math.PI * 0.5) * 0.16);
                textAlpha *= Math.min(1, pin * 2);
                break;
              case 'elasticPop': {
                const elastic =
                  pin >= 1
                    ? 1
                    : Math.pow(2, -9 * pin) * Math.sin((pin * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1;
                textScale *= Math.max(0.1, elastic);
                textAlpha *= Math.min(1, pin * 3);
                break;
              }
              case 'slideUp':
                textOffsetY += (1 - easeIn) * 48;
                textAlpha *= easeIn;
                break;
              case 'slideDown':
                textOffsetY -= (1 - easeIn) * 48;
                textAlpha *= easeIn;
                break;
              case 'slideLeft':
                textOffsetX += (1 - easeIn) * 90;
                textAlpha *= easeIn;
                break;
              case 'slideRight':
                textOffsetX -= (1 - easeIn) * 90;
                textAlpha *= easeIn;
                break;
              case 'flyInLeft':
                textOffsetX -= (1 - easeIn) * previewWidth * 0.72;
                textAlpha *= Math.min(1, pin * 2.2);
                break;
              case 'flyInRight':
                textOffsetX += (1 - easeIn) * previewWidth * 0.72;
                textAlpha *= Math.min(1, pin * 2.2);
                break;
              case 'wipeRight':
                if (pin < 1) textWipeClip = { dir: 'right', ratio: easeIn };
                break;
              case 'wipeLeft':
                if (pin < 1) textWipeClip = { dir: 'left', ratio: easeIn };
                break;
              case 'zoomIn':
                textScale *= 0.5 + 0.5 * easeIn;
                textAlpha *= easeIn;
                break;
              case 'blurIn':
                textBlurPx += (1 - easeIn) * 18;
                textScale *= 1.15 - 0.15 * easeIn;
                textAlpha *= easeIn;
                break;
              case 'spinIn':
                textRotDeg += (1 - easeIn) * -360;
                textScale *= 0.25 + 0.75 * easeIn;
                textAlpha *= easeIn;
                break;
              case 'bounce':
                textOffsetY -= Math.abs(Math.sin(localTime * 6)) * 14;
                break;
              case 'cinematic':
                textAlpha *= easeIn;
                extraSpacing += (1 - easeIn) * 14 + progress * 6;
                break;
              case 'glitch':
                if (localTime < animD || Math.sin(time * 24) > 0.86) {
                  textOffsetX += Math.sin(time * 95) * 8;
                  activeGlitch = true;
                }
                break;
            }

            // Continuous Loop Animations (6 CapCut Pro styles)
            switch (t.loopAnimation) {
              case 'pulse':
                textScale *= 1 + Math.sin(localTime * 5.2) * 0.065;
                break;
              case 'float':
                textOffsetY += Math.sin(localTime * 3.4) * 10;
                break;
              case 'shake':
                textOffsetX += Math.sin(localTime * 38) * 4.5;
                textOffsetY += Math.cos(localTime * 31) * 3.5;
                break;
              case 'wave':
                textRotDeg += Math.sin(localTime * 4.2) * 4.5;
                textOffsetY += Math.cos(localTime * 4.2) * 5;
                break;
              case 'flicker':
                textAlpha *= 0.62 + 0.38 * (Math.sin(localTime * 28) > -0.35 ? 1 : 0.25);
                break;
              case 'rainbow':
                rainbowHueShift = (localTime * 150) % 360;
                break;
            }

            // Exit Animations (16 CapCut Pro styles — Silinerek Kaybolma, Uçarak Kaybolma, Harf Harf Silinme, vb.)
            let exitEraseRatio: number | null = null;
            if (t.exitAnimation && t.exitAnimation !== 'none' && remainingTime < animD) {
              const pout = Math.max(0, Math.min(1, remainingTime / animD)); // 1 -> 0 as clip ends
              const pExit = 1 - pout; // 0 -> 1 as clip exits
              const easeOut = 1 - Math.pow(1 - pout, 3);
              const easeAccel = pExit * pExit * pExit;
              switch (t.exitAnimation) {
                case 'fade':
                  textAlpha *= easeOut;
                  break;
                case 'wipeRight':
                  // Silinerek Kaybolma (Soldan Sağa silinir)
                  textWipeClip = { dir: 'right', ratio: pout, erase: true };
                  break;
                case 'wipeLeft':
                  // Silinerek Kaybolma (Sağdan Sola silinir)
                  textWipeClip = { dir: 'left', ratio: pout, erase: true };
                  break;
                case 'wipeUp':
                  // Yukarı Silinerek Kaybolma
                  textWipeClip = { dir: 'up', ratio: pout, erase: true };
                  break;
                case 'flyOutUp':
                  // Yukarı Uçarak Kaybolma
                  textOffsetY -= easeAccel * previewHeight * 0.58;
                  textScale *= 1 + easeAccel * 0.14;
                  textAlpha *= Math.min(1, pout * 1.45);
                  break;
                case 'flyOutRight':
                  // Sağa Uçarak Kaybolma
                  textOffsetX += easeAccel * previewWidth * 0.78;
                  textRotDeg += easeAccel * 12;
                  textAlpha *= Math.min(1, pout * 1.45);
                  break;
                case 'flyOutLeft':
                  // Sola Uçarak Kaybolma
                  textOffsetX -= easeAccel * previewWidth * 0.78;
                  textRotDeg -= easeAccel * 12;
                  textAlpha *= Math.min(1, pout * 1.45);
                  break;
                case 'slideDown':
                  textOffsetY += (1 - easeOut) * 48;
                  textAlpha *= easeOut;
                  break;
                case 'dropOut':
                  // Yerçekimiyle Düşerek Çıkma
                  textOffsetY += easeAccel * previewHeight * 0.52;
                  textRotDeg += easeAccel * 26;
                  textAlpha *= Math.min(1, pout * 1.4);
                  break;
                case 'zoomOut':
                  textScale *= 0.45 + 0.55 * easeOut;
                  textAlpha *= easeOut;
                  break;
                case 'zoomBurstOut':
                  // Büyüyerek Patlayıp Kaybolma
                  textScale *= 1 + easeAccel * 1.65;
                  textBlurPx += easeAccel * 14;
                  textAlpha *= easeOut;
                  break;
                case 'blurOut':
                  // Bulanıklaşarak Kaybolma
                  textBlurPx += (1 - easeOut) * 20;
                  textAlpha *= easeOut;
                  break;
                case 'spinOut':
                  // Dönerek Küçülüp Kaybolma
                  textRotDeg += (1 - easeOut) * 360;
                  textScale *= Math.max(0.05, easeOut);
                  textAlpha *= easeOut;
                  break;
                case 'glitchOut':
                  activeGlitch = true;
                  textOffsetX += Math.sin(time * 120) * (1 - pout) * 22;
                  textAlpha *= Math.max(0, pout * (Math.sin(time * 75) > -0.3 ? 1 : 0.3));
                  break;
                case 'typewriterErase':
                  exitEraseRatio = pout;
                  break;
              }
            }

            ctx.globalAlpha *= Math.max(0, Math.min(1, textAlpha));
            ctx.translate(textOffsetX, textOffsetY);
            if (Math.abs(textRotDeg) > 0.05) {
              ctx.rotate((textRotDeg * Math.PI) / 180);
            }
            ctx.scale(textScale, textScale);
            if (textBlurPx > 0.3) {
              ctx.filter = `blur(${textBlurPx.toFixed(1)}px)`;
            }

            const rawContent = t.uppercase ? t.content.toLocaleUpperCase('tr') : t.content;
            let displayText = rawContent;
            if (t.animation === 'typewriter') {
              const chars = Math.max(1, Math.floor(progress * rawContent.length * 1.4));
              displayText = rawContent.slice(0, chars);
            }
            if (exitEraseRatio !== null) {
              const keep = Math.max(0, Math.ceil(displayText.length * exitEraseRatio));
              displayText = displayText.slice(0, keep);
            }

            const resFactor = previewWidth / 1280;
            const layout = computeCanvasTextLayout({
              ctx,
              text: displayText,
              baseFontSize: t.fontSize,
              fontWeight: t.fontWeight,
              fontFamily: t.fontFamily,
              italic: t.italic,
              canvasWidth: previewWidth,
              canvasHeight: previewHeight,
              clipScale: Math.max(0.15, evalT.scale * transScale * effScale),
              boxPadding: t.boxPadding ?? 18,
              strokeWidth: t.strokeWidth || 0,
              letterSpacingPx: extraSpacing,
            });

            const scaledFontSize = layout.fontSize;
            const lines = layout.lines;
            const lineHeight = layout.lineHeight;
            const padX = layout.boxPadX;
            const boxR = Math.max(2, (t.boxRadius ?? 10) * resFactor);
            const boxW = layout.boxWidth;
            const boxH = layout.boxHeight;
            const bx = t.align === 'center' ? -boxW / 2 : t.align === 'right' ? -boxW + padX : -padX;
            const scaledStrokeW = t.strokeWidth > 0 ? Math.max(1, t.strokeWidth * resFactor) : 0;

            ctx.textAlign = t.align;
            ctx.textBaseline = 'middle';

            // Track rendered box dimensions for tight selection border
            const renderedSelW = boxW + 18 * resFactor;
            const renderedSelH = boxH + 14 * resFactor;

            // Apply Canvas Clip-Rect for Wipe Entrance & Wipe Erase (Silinerek Kaybolma!)
            if (textWipeClip) {
              const margin = 40;
              const cw = boxW + margin * 2;
              const ch = boxH + margin * 2;
              const cx0 = bx - margin;
              const cy0 = -boxH / 2 - margin;
              const r = Math.max(0, Math.min(1, textWipeClip.ratio));
              ctx.beginPath();
              if (textWipeClip.erase) {
                if (textWipeClip.dir === 'right') {
                  // Left-to-right erase: keep right side shrinking to 0
                  const cutX = cw * (1 - r);
                  ctx.rect(cx0 + cutX, cy0, cw - cutX, ch);
                } else if (textWipeClip.dir === 'left') {
                  // Right-to-left erase: keep left side shrinking to 0
                  ctx.rect(cx0, cy0, cw * r, ch);
                } else {
                  // Bottom-to-top wipe erase
                  ctx.rect(cx0, cy0, cw, ch * r);
                }
              } else {
                if (textWipeClip.dir === 'right') {
                  ctx.rect(cx0, cy0, cw * r, ch);
                } else {
                  const visW = cw * r;
                  ctx.rect(cx0 + (cw - visW), cy0, visW, ch);
                }
              }
              ctx.clip();
            }

            if (t.backgroundOpacity > 0 && displayText.length > 0) {
              ctx.save();
              ctx.fillStyle = t.backgroundColor;
              ctx.globalAlpha *= t.backgroundOpacity;
              ctx.beginPath();
              ctx.roundRect(bx, -boxH / 2, boxW, boxH, boxR);
              ctx.fill();
              ctx.restore();
            }

            const resolveFillStyle = (ly: number): string | CanvasGradient => {
              if (rainbowHueShift !== null) {
                return `hsl(${Math.round(rainbowHueShift)}, 95%, 62%)`;
              }
              if (t.gradientColors && t.gradientColors.length === 2) {
                const g = ctx.createLinearGradient(0, ly - scaledFontSize * 0.55, 0, ly + scaledFontSize * 0.55);
                g.addColorStop(0, t.gradientColors[0]);
                g.addColorStop(1, t.gradientColors[1]);
                return g;
              }
              return t.color;
            };

            const shOffX = (t.shadowOffsetX || 0) * resFactor;
            const shOffY = (t.shadowOffsetY || 0) * resFactor;
            const glowAmt = (t.glowIntensity || 0) * resFactor;

            ctx.shadowColor = t.shadowColor;
            ctx.shadowBlur = (t.shadowBlur || 0) * resFactor;
            ctx.shadowOffsetX = shOffX;
            ctx.shadowOffsetY = shOffY;

            if (t.animation === 'karaoke' && displayText.length > 0) {
              const allWords = displayText.split(/\s+/).filter(Boolean);
              const activeGlobalIdx = Math.min(Math.max(0, allWords.length - 1), Math.floor(progress * allWords.length));
              let globalWordCursor = 0;
              const startY = -((lines.length - 1) * lineHeight) / 2;

              lines.forEach((line, lIdx) => {
                const ly = startY + lIdx * lineHeight;
                const lineWords = line.split(/\s+/).filter(Boolean);
                const totalW = ctx.measureText(line).width;
                let xCursor = t.align === 'right' ? -totalW : t.align === 'left' ? 0 : -totalW / 2;
                ctx.textAlign = 'left';
                lineWords.forEach((word, wIdx) => {
                  const isActive = globalWordCursor === activeGlobalIdx;
                  globalWordCursor++;
                  const wordWithSpace = wIdx < lineWords.length - 1 ? `${word} ` : word;
                  if (glowAmt > 0 && t.glowColor) {
                    ctx.save();
                    ctx.shadowColor = t.glowColor;
                    ctx.shadowBlur = glowAmt;
                    ctx.shadowOffsetX = 0;
                    ctx.shadowOffsetY = 0;
                    ctx.fillStyle = isActive ? t.karaokeHighlightColor || '#ffe600' : t.color;
                    ctx.fillText(wordWithSpace, xCursor, ly);
                    ctx.restore();
                  }
                  if (scaledStrokeW > 0) {
                    ctx.lineWidth = scaledStrokeW;
                    ctx.strokeStyle = t.strokeColor;
                    ctx.lineJoin = 'round';
                    ctx.strokeText(wordWithSpace, xCursor, ly);
                  }
                  ctx.fillStyle = isActive ? t.karaokeHighlightColor || '#ffe600' : resolveFillStyle(ly);
                  ctx.fillText(wordWithSpace, xCursor, ly);
                  xCursor += ctx.measureText(wordWithSpace).width;
                });
              });
            } else if (displayText.length > 0) {
              const startY = -((lines.length - 1) * lineHeight) / 2;
              lines.forEach((line, lIdx) => {
                const ly = startY + lIdx * lineHeight;
                if (activeGlitch || t.animation === 'glitch') {
                  ctx.save();
                  ctx.fillStyle = 'rgba(0, 245, 212, 0.65)';
                  ctx.fillText(line, -4 * resFactor, ly);
                  ctx.fillStyle = 'rgba(255, 0, 85, 0.65)';
                  ctx.fillText(line, 4 * resFactor, ly);
                  ctx.restore();
                }
                // CapCut Pro Neon Glow pass
                if (glowAmt > 0 && t.glowColor) {
                  ctx.save();
                  ctx.shadowColor = t.glowColor;
                  ctx.shadowBlur = glowAmt * 1.15;
                  ctx.shadowOffsetX = 0;
                  ctx.shadowOffsetY = 0;
                  ctx.fillStyle = t.glowColor;
                  ctx.fillText(line, 0, ly);
                  ctx.restore();
                }
                // CapCut Pro Double Outline pass
                if (t.effectPreset === 'outline_double') {
                  ctx.save();
                  ctx.lineWidth = Math.max(6 * resFactor, scaledStrokeW + 5 * resFactor);
                  ctx.strokeStyle = t.glowColor || '#00d4e5';
                  ctx.lineJoin = 'round';
                  ctx.strokeText(line, 0, ly);
                  ctx.restore();
                }
                if (scaledStrokeW > 0) {
                  ctx.lineWidth = scaledStrokeW;
                  ctx.strokeStyle = t.strokeColor;
                  ctx.lineJoin = 'round';
                  ctx.strokeText(line, 0, ly);
                }
                ctx.fillStyle = resolveFillStyle(ly);
                ctx.fillText(line, 0, ly);
              });
            }
            ctx.filter = 'none';
            ctx.shadowOffsetX = 0;
            ctx.shadowOffsetY = 0;

            if (!captureOpts?.hideOverlays && clip.id === state.selectedClipId && !state.isPlaying) {
              ctx.strokeStyle = '#00d4e5';
              ctx.lineWidth = 2;
              ctx.setLineDash([6, 4]);
              ctx.strokeRect(-renderedSelW / 2, -renderedSelH / 2, renderedSelW, renderedSelH);
              ctx.setLineDash([]);
            }
          }

          if (
            !captureOpts?.hideOverlays &&
            clip.id === state.selectedClipId &&
            !state.isPlaying &&
            !(clip.type === 'text' || clip.type === 'caption' || clip.type === 'sticker')
          ) {
            ctx.strokeStyle = '#00d4e5';
            ctx.lineWidth = 2;
            ctx.setLineDash([6, 4]);
            const fw = previewWidth * 0.92;
            const fh = previewHeight * 0.92;
            ctx.strokeRect(-fw / 2, -fh / 2, fw, fh);
            ctx.setLineDash([]);
          }

          ctx.restore();

          // Flash White / Dip to Black full-frame transition overlay
          if (flashOverlay && flashOverlay.alpha > 0.01) {
            ctx.save();
            ctx.fillStyle = flashOverlay.color;
            ctx.globalAlpha = Math.max(0, Math.min(1, flashOverlay.alpha));
            ctx.fillRect(0, 0, previewWidth, previewHeight);
            ctx.restore();
          }
        }
      }

      if (!captureOpts?.hideOverlays && state.showSafeZones) {
        ctx.save();
        ctx.strokeStyle = 'rgba(0, 212, 229, 0.45)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([6, 6]);
        ctx.strokeRect(previewWidth * 0.08, previewHeight * 0.08, previewWidth * 0.84, previewHeight * 0.84);
        ctx.beginPath();
        ctx.moveTo(previewWidth / 2, 0);
        ctx.lineTo(previewWidth / 2, previewHeight);
        ctx.moveTo(0, previewHeight / 2);
        ctx.lineTo(previewWidth, previewHeight / 2);
        ctx.stroke();
        ctx.restore();
      }
    },
    []
  );

  /**
   * Smart non-looping seek helper for paused scrubbing & initial frame decoding.
   * Snapshots last decoded frame before seeking so canvas never flashes black.
   */
  const requestPausedSeek = useCallback(
    (clipId: string, el: HTMLVideoElement | HTMLAudioElement, targetTime: number, force = false) => {
      if (el.readyState < 1) return; // wait for loadedmetadata
      const maxDur = Number.isFinite(el.duration) && el.duration > 0 ? Math.max(0, el.duration - 0.02) : targetTime;
      const clamped = Math.max(0, Math.min(maxDur, targetTime));
      // Use 0.001 for t=0 on videos so Chromium guarantees decoding frame 0
      const seekTarget = el instanceof HTMLVideoElement && clamped < 0.001 && maxDur > 0.01 ? 0.001 : clamped;

      let st = seekStateRef.current.get(clipId);
      if (!st) {
        st = { lastRequested: -1, pending: null };
        seekStateRef.current.set(clipId, st);
      }

      if (!force && Math.abs(el.currentTime - seekTarget) < 0.02 && !el.seeking) {
        st.lastRequested = seekTarget;
        st.pending = null;
        return;
      }

      if (!force && Math.abs(st.lastRequested - seekTarget) < 0.012) {
        return;
      }

      if (el.seeking) {
        // Coalesce rapid scrub seeks: remember latest target and apply immediately on seeked
        st.pending = seekTarget;
        return;
      }

      if (el instanceof HTMLVideoElement) {
        snapshotVideoFrame(clipId, el);
      }

      st.lastRequested = seekTarget;
      st.pending = null;
      try {
        el.currentTime = seekTarget;
      } catch {
        // ignore before ready
      }
    },
    [snapshotVideoFrame]
  );

  /**
   * Sync all active video/audio elements to a paused timeline position and draw immediately.
   */
  const syncPausedAtTime = useCallback(
    (time: number, forceSeek = false) => {
      const state = useEditorStore.getState();
      const tracksById = new Map(state.tracks.map((t) => [t.id, t]));
      const soughtIds = new Set<string>();

      for (const clip of state.clips) {
        if (clip.type !== 'video' && clip.type !== 'audio') continue;
        const el = clipMediaRef.current.get(clip.id);
        if (!el) continue;

        if (!el.paused) el.pause();

        const track = tracksById.get(clip.trackId);
        if (clip.disabled || track?.hidden) continue;

        if (time >= clip.startTime - 0.001 && time <= clip.startTime + clip.duration + 0.001) {
          const mediaTime = computeClipMediaTime(clip, time);
          requestPausedSeek(clip.id, el, mediaTime, forceSeek);
          soughtIds.add(clip.id);
        }
      }

      // Also sync both clips of any active A->B seam transition at `time` so scrubbing shows exact morphing frames
      for (const track of state.tracks) {
        if (track.hidden || track.type !== 'video') continue;
        const sortedVisual = state.clips
          .filter((c) => !c.disabled && c.trackId === track.id && c.type === 'video')
          .sort((a, b) => a.startTime - b.startTime);

        for (let i = 0; i < sortedVisual.length - 1; i++) {
          const clipA = sortedVisual[i];
          const clipB = sortedVisual[i + 1];
          const seamTr = clipB.transitionIn?.mode === 'seam' ? clipB.transitionIn : null;
          if (!seamTr) continue;
          if (Math.abs(clipA.startTime + clipA.duration - clipB.startTime) > 0.08) continue;

          const halfD = Math.max(0.06, Math.min(seamTr.duration / 2, clipA.duration * 0.45, clipB.duration * 0.45));
          const cutT = clipB.startTime;
          if (time >= cutT - halfD && time <= cutT + halfD) {
            if (!soughtIds.has(clipA.id)) {
              const elA = clipMediaRef.current.get(clipA.id);
              if (elA) {
                const mediaTimeA = computeClipMediaTime(clipA, clipA.startTime + Math.max(0, clipA.duration - 0.02));
                requestPausedSeek(clipA.id, elA, mediaTimeA, forceSeek);
              }
            }
            if (!soughtIds.has(clipB.id)) {
              const elB = clipMediaRef.current.get(clipB.id);
              if (elB) {
                const mediaTimeB = computeClipMediaTime(clipB, clipB.startTime);
                requestPausedSeek(clipB.id, elB, mediaTimeB, forceSeek);
              }
            }
          }
        }
      }

      drawCanvas(time);
    },
    [drawCanvas, requestPausedSeek]
  );

  // Maintain per-clip HTMLVideoElement / HTMLAudioElement pool and image cache
  useEffect(() => {
    const mediaMap = clipMediaRef.current;
    const imgMap = imageCacheRef.current;
    const assetsById = new Map(mediaAssets.map((a) => [a.id, a]));
    const activeClipIds = new Set(clips.map((c) => c.id));
    const activeAssetIds = new Set(mediaAssets.map((a) => a.id));

    for (const [cid, el] of mediaMap.entries()) {
      if (!activeClipIds.has(cid)) {
        el.pause();
        el.removeAttribute('src');
        el.load();
        el.remove();
        mediaMap.delete(cid);
        lastFrameCacheRef.current.delete(cid);
        seekStateRef.current.delete(cid);
        playingClipsRef.current.delete(cid);
        const ag = clipAudioGraphRef.current.get(cid);
        if (ag) {
          try {
            ag.source.disconnect();
            ag.masterGain.disconnect();
          } catch {
            // ignore
          }
          clipAudioGraphRef.current.delete(cid);
        }
      }
    }
    for (const [aid] of imgMap.entries()) {
      if (!activeAssetIds.has(aid)) {
        imgMap.delete(aid);
      }
    }

    for (const asset of mediaAssets) {
      if (asset.type === 'image' && !imgMap.has(asset.id)) {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => drawCanvas();
        img.src = asset.url;
        imgMap.set(asset.id, img);
      }
    }

    for (const clip of clips) {
      if (!clip.assetId || (clip.type !== 'video' && clip.type !== 'audio')) continue;
      const asset = assetsById.get(clip.assetId);
      if (!asset) continue;

      const existing = mediaMap.get(clip.id);
      if (existing) {
        if (existing.dataset.assetUrl !== asset.url) {
          existing.pause();
          existing.dataset.assetUrl = asset.url;
          existing.src = asset.url;
          existing.load();
          lastFrameCacheRef.current.delete(clip.id);
          seekStateRef.current.delete(clip.id);
        }
        continue;
      }

      if (clip.type === 'video') {
        const v = document.createElement('video');
        v.crossOrigin = 'anonymous';
        v.preload = 'auto';
        v.playsInline = true;
        v.muted = true;
        v.dataset.assetUrl = asset.url;
        v.dataset.assetId = asset.id;

        const cid = clip.id;
        const aid = asset.id;

        v.addEventListener('error', () => {
          triggerPreviewProxy(aid);
        });

        v.addEventListener('loadedmetadata', () => {
          // Some containers (e.g. HEVC/H.265 + AAC MP4/MOV) fire loadedmetadata for audio ONLY with videoWidth === 0!
          if (v.videoWidth === 0 || v.videoHeight === 0) {
            triggerPreviewProxy(aid);
            return;
          }
          const st = useEditorStore.getState();
          const c = st.clips.find((x) => x.id === cid);
          if (!c) return;
          if (!st.isPlaying) {
            const mediaTime = computeClipMediaTime(c, st.currentTime);
            requestPausedSeek(cid, v, mediaTime, true);
          }
        });

        v.addEventListener('loadeddata', () => {
          if (v.videoWidth === 0 || v.videoHeight === 0) {
            triggerPreviewProxy(aid);
            return;
          }
          snapshotVideoFrame(cid, v);
          if (!useEditorStore.getState().isPlaying) {
            drawCanvas();
          }
        });

        v.addEventListener('canplay', () => {
          snapshotVideoFrame(cid, v);
          if (!useEditorStore.getState().isPlaying) {
            drawCanvas();
          }
        });

        v.addEventListener('seeked', () => {
          snapshotVideoFrame(cid, v);
          const s = seekStateRef.current.get(cid);
          if (s && s.pending !== null) {
            const nextPending = s.pending;
            s.pending = null;
            if (!useEditorStore.getState().isPlaying) {
              drawCanvas();
              requestPausedSeek(cid, v, nextPending, true);
            }
          } else if (!useEditorStore.getState().isPlaying) {
            drawCanvas();
          }
        });

        mediaHostRef.current?.appendChild(v);
        v.src = asset.url;
        v.load();
        mediaMap.set(cid, v);
      } else if (clip.type === 'audio') {
        const aud = document.createElement('audio');
        aud.crossOrigin = 'anonymous';
        aud.preload = 'auto';
        aud.dataset.assetUrl = asset.url;
        mediaHostRef.current?.appendChild(aud);
        aud.src = asset.url;
        aud.load();
        mediaMap.set(clip.id, aud);
      }
    }

    // Immediately sync & paint whenever clips/tracks/aspectRatio/background/selection/safeZones change while paused
    if (!useEditorStore.getState().isPlaying) {
      syncPausedAtTime(useEditorStore.getState().currentTime, false);
    }
  }, [clips, tracks, mediaAssets, aspectRatio, backgroundMode, backgroundColor, backgroundGradient, selectedClipId, showSafeZones, drawCanvas, requestPausedSeek, snapshotVideoFrame, syncPausedAtTime, triggerPreviewProxy]);

  // Subscribe to currentTime changes ONLY when paused (scrubbing / arrow keys / clicking timeline)
  useEffect(() => {
    const unsub = useEditorStore.subscribe((state, prevState) => {
      if (state.isPlaying) return;
      if (state.currentTime !== prevState.currentTime) {
        syncPausedAtTime(state.currentTime, false);
      }
    });
    return unsub;
  }, [syncPausedAtTime]);

  // Cleanup all media elements on unmount
  useEffect(() => {
    return () => {
      for (const el of clipMediaRef.current.values()) {
        el.pause();
        el.removeAttribute('src');
        el.load();
        el.remove();
      }
      clipMediaRef.current.clear();
      lastFrameCacheRef.current.clear();
    };
  }, []);

  // Master-Clock Playback Engine: Zero-flicker, uninterrupted native audio & smooth 60fps canvas!
  useEffect(() => {
    if (!isPlaying) {
      playingClipsRef.current.clear();
      for (const el of clipMediaRef.current.values()) {
        if (!el.paused) el.pause();
      }
      syncPausedAtTime(useEditorStore.getState().currentTime, false);
      return;
    }

    let rafId = 0;
    let lastTs = performance.now();
    let clockTime = useEditorStore.getState().currentTime;
    let lastReverseSeekTs = 0;
    let masterStallFrames = 0;
    let bufferHoldFrames = 0;
    const activeBefore = new Set<string>();

    const applyAudioSettings = (
      el: HTMLVideoElement | HTMLAudioElement,
      clip: TimelineClip,
      trackMuted: boolean,
      localTime: number
    ) => {
      const aud = clip.audio;
      let vol = masterMutedRef.current || trackMuted || aud.muted || clip.reversed || clip.frozen ? 0 : aud.volume;
      if (aud.fadeIn > 0 && localTime < aud.fadeIn) {
        vol *= Math.max(0, localTime / aud.fadeIn);
      }
      if (aud.fadeOut > 0 && clip.duration - localTime < aud.fadeOut) {
        vol *= Math.max(0, (clip.duration - localTime) / aud.fadeOut);
      }

      // Live Preserves Pitch toggle (CapCut speed pitch lock!)
      const wantPreservePitch = aud.preservesPitch !== false;
      const pitchEl = el as HTMLMediaElement & { preservesPitch?: boolean; webkitPreservesPitch?: boolean };
      if (typeof pitchEl.preservesPitch === 'boolean' && pitchEl.preservesPitch !== wantPreservePitch) {
        pitchEl.preservesPitch = wantPreservePitch;
      }
      if (typeof pitchEl.webkitPreservesPitch === 'boolean' && pitchEl.webkitPreservesPitch !== wantPreservePitch) {
        pitchEl.webkitPreservesPitch = wantPreservePitch;
      }

      const voiceEffect = aud.voiceEffect || 'none';
      const eqBass = aud.eqBass || 0;
      const eqMid = aud.eqMid || 0;
      const eqTreble = aud.eqTreble || 0;
      const pan = aud.pan || 0;
      const needsWebAudio =
        vol > 1.01 ||
        voiceEffect !== 'none' ||
        Math.abs(eqBass) >= 0.5 ||
        Math.abs(eqMid) >= 0.5 ||
        Math.abs(eqTreble) >= 0.5 ||
        Math.abs(pan) >= 0.03 ||
        clipAudioGraphRef.current.has(clip.id);

      if (needsWebAudio && typeof AudioContext !== 'undefined') {
        try {
          if (!audioCtxRef.current) {
            audioCtxRef.current = new AudioContext();
          }
          const actx = audioCtxRef.current;
          if (actx.state === 'suspended') {
            actx.resume().catch(() => {});
          }
          let graph = clipAudioGraphRef.current.get(clip.id);
          if (!graph) {
            const source = actx.createMediaElementSource(el);
            const bass = actx.createBiquadFilter();
            bass.type = 'lowshelf';
            bass.frequency.value = 110;
            const mid = actx.createBiquadFilter();
            mid.type = 'peaking';
            mid.frequency.value = 1000;
            mid.Q.value = 1.0;
            const treble = actx.createBiquadFilter();
            treble.type = 'highshelf';
            treble.frequency.value = 6500;
            const voiceHp = actx.createBiquadFilter();
            voiceHp.type = 'highpass';
            voiceHp.frequency.value = 20;
            const voiceLp = actx.createBiquadFilter();
            voiceLp.type = 'lowpass';
            voiceLp.frequency.value = 20000;
            const voicePeak = actx.createBiquadFilter();
            voicePeak.type = 'peaking';
            voicePeak.frequency.value = 1400;
            voicePeak.Q.value = 1.2;
            const echoDelay = actx.createDelay(0.6);
            echoDelay.delayTime.value = 0.18;
            const echoGain = actx.createGain();
            echoGain.gain.value = 0;
            const dryGain = actx.createGain();
            dryGain.gain.value = 1;
            const panner = actx.createStereoPanner();
            const masterGain = actx.createGain();

            source.connect(bass);
            bass.connect(mid);
            mid.connect(treble);
            treble.connect(voiceHp);
            voiceHp.connect(voiceLp);
            voiceLp.connect(voicePeak);
            voicePeak.connect(dryGain);
            voicePeak.connect(echoDelay);
            echoDelay.connect(echoGain);
            echoGain.connect(panner);
            dryGain.connect(panner);
            panner.connect(masterGain);
            masterGain.connect(actx.destination);

            graph = { source, bass, mid, treble, voiceHp, voiceLp, voicePeak, echoDelay, echoGain, dryGain, panner, masterGain };
            clipAudioGraphRef.current.set(clip.id, graph);
          }

          // Apply 3-Band EQ + Voice Changer tonal shaping live
          let extraBass = 0;
          let extraTreble = 0;
          let hpFreq = 20;
          let lpFreq = 20000;
          let peakGain = 0;
          let echoAmt = 0;
          let echoTime = 0.18;
          switch (voiceEffect) {
            case 'deep':
              extraBass = 8;
              extraTreble = -4;
              lpFreq = 5500;
              break;
            case 'chipmunk':
              hpFreq = 260;
              extraTreble = 5;
              break;
            case 'helium':
              hpFreq = 380;
              extraTreble = 7;
              break;
            case 'demon':
              extraBass = 11;
              extraTreble = -5;
              echoAmt = 0.42;
              echoTime = 0.065;
              break;
            case 'robot':
              hpFreq = 220;
              lpFreq = 3800;
              peakGain = 8;
              echoAmt = 0.55;
              echoTime = 0.022;
              break;
            case 'megaphone':
              hpFreq = 540;
              lpFreq = 2600;
              peakGain = 9;
              break;
            case 'echo':
              echoAmt = 0.5;
              echoTime = 0.19;
              break;
            case 'radio':
              hpFreq = 350;
              lpFreq = 2900;
              peakGain = 5;
              break;
            case 'podcast':
              hpFreq = 85;
              extraBass = 3.5;
              extraTreble = 2.5;
              peakGain = 2;
              break;
          }

          graph.bass.gain.value = eqBass + extraBass;
          graph.mid.gain.value = eqMid;
          graph.treble.gain.value = eqTreble + extraTreble;
          graph.voiceHp.frequency.value = hpFreq;
          graph.voiceLp.frequency.value = lpFreq;
          graph.voicePeak.gain.value = peakGain;
          graph.echoDelay.delayTime.value = echoTime;
          graph.echoGain.gain.value = echoAmt;
          graph.panner.pan.value = Math.max(-1, Math.min(1, pan));
          graph.masterGain.gain.value = Math.max(0, Math.min(3, vol));

          el.volume = 1;
          el.muted = vol === 0;
          return;
        } catch {
          // Fallback to native element volume if Web Audio fails
        }
      }

      const clampedVol = Math.max(0, Math.min(1, vol));
      el.volume = clampedVol;
      el.muted = clampedVol === 0;
    };

    const step = (now: number) => {
      const state = useEditorStore.getState();
      if (!state.isPlaying) return;

      const dt = Math.min(0.05, Math.max(0, (now - lastTs) / 1000));
      lastTs = now;

      const tracksById = new Map(state.tracks.map((t) => [t.id, t]));
      const total = state.getTotalDuration();

      // Advance clock using primary playing forward video element as master audio/video clock when available
      let masterClockUsed = false;
      let waitingForPrimaryBuffer = false;
      for (const clip of state.clips) {
        if (
          clip.type !== 'video' ||
          clip.disabled ||
          clip.frozen ||
          clip.reversed
        ) {
          continue;
        }
        const tr = tracksById.get(clip.trackId);
        if (tr?.hidden) continue;
        if (clockTime < clip.startTime || clockTime >= clip.startTime + clip.duration) continue;

        const el = clipMediaRef.current.get(clip.id);
        if (el instanceof HTMLVideoElement) {
          if (
            activeBefore.has(clip.id) &&
            !el.paused &&
            !el.seeking &&
            !el.ended &&
            el.readyState >= 2
          ) {
            const mediaTimelineTime = clip.startTime + (el.currentTime - clip.sourceStart) / clip.speed;
            if (
              Number.isFinite(mediaTimelineTime) &&
              mediaTimelineTime >= clip.startTime - 0.08 &&
              mediaTimelineTime <= clip.startTime + clip.duration + 0.1 &&
              Math.abs(mediaTimelineTime - (clockTime + dt)) < 0.5
            ) {
              if (mediaTimelineTime > clockTime + 0.0005) {
                clockTime = mediaTimelineTime;
                masterStallFrames = 0;
                bufferHoldFrames = 0;
                masterClockUsed = true;
              } else {
                masterStallFrames += 1;
                if (masterStallFrames <= 8) {
                  masterClockUsed = true;
                }
              }
              break;
            }
          } else if (
            el.readyState < 2 &&
            !el.error &&
            !(clip.assetId && proxyFailedRef.current.has(clip.assetId))
          ) {
            waitingForPrimaryBuffer = true;
          }
        }
      }

      if (!masterClockUsed) {
        masterStallFrames = 0;
        if (waitingForPrimaryBuffer && bufferHoldFrames < 24) {
          bufferHoldFrames += 1;
        } else {
          clockTime += dt;
        }
      }

      if (total > 0 && clockTime >= total) {
        state.setCurrentTime(total);
        state.setIsPlaying(false);
        return;
      }

      const activeNow = new Set<string>();

      for (const clip of state.clips) {
        if (clip.type !== 'video' && clip.type !== 'audio') continue;
        const el = clipMediaRef.current.get(clip.id);
        if (!el) continue;

        const tr = tracksById.get(clip.trackId);
        const isVisuallyActive =
          !clip.disabled &&
          !(clip.type === 'video' && tr?.hidden) &&
          clockTime >= clip.startTime &&
          clockTime < clip.startTime + clip.duration;

        if (!isVisuallyActive) {
          if (!el.paused) el.pause();
          continue;
        }

        if (el instanceof HTMLVideoElement && el.error && clip.assetId) {
          triggerPreviewProxy(clip.assetId);
          continue;
        }

        activeNow.add(clip.id);
        const localTime = Math.max(0, clockTime - clip.startTime);
        const mediaTime = computeClipMediaTime(clip, clockTime);
        const maxDur = Number.isFinite(el.duration) && el.duration > 0 ? Math.max(0, el.duration - 0.02) : mediaTime;
        const targetMediaTime = Math.max(0, Math.min(maxDur, mediaTime));
        const justEntered = !activeBefore.has(clip.id);

        applyAudioSettings(el, clip, Boolean(tr?.muted), localTime);

        if (clip.frozen) {
          if (!el.paused) el.pause();
          if (justEntered && el.readyState >= 1 && Math.abs(el.currentTime - targetMediaTime) > 0.04) {
            try {
              el.currentTime = targetMediaTime;
            } catch {
              // ignore
            }
          }
        } else if (clip.reversed) {
          if (!el.paused) el.pause();
          // Smooth stepped reverse playback without black flicker
          if (el.readyState >= 1 && !el.seeking && now - lastReverseSeekTs >= 55) {
            lastReverseSeekTs = now;
            if (el instanceof HTMLVideoElement) snapshotVideoFrame(clip.id, el);
            try {
              el.currentTime = targetMediaTime;
            } catch {
              // ignore
            }
          }
        } else {
          const desiredRate = Math.min(4, Math.max(0.25, clip.speed));
          if (Math.abs(el.playbackRate - desiredRate) > 0.01) {
            el.playbackRate = desiredRate;
          }

          if (justEntered) {
            if (el.readyState < 1) {
              // Kickstart loading/decoding so Chromium doesn't defer preload, then retry exact entry once metadata arrives
              if (el.paused && !el.error) {
                el.play().catch(() => {});
              }
              activeNow.delete(clip.id);
              continue;
            }
            if (Math.abs(el.currentTime - targetMediaTime) > 0.08) {
              if (el instanceof HTMLVideoElement) snapshotVideoFrame(clip.id, el);
              try {
                el.currentTime = targetMediaTime;
              } catch {
                // ignore
              }
            }
            if (el.paused) {
              el.play().catch(() => {});
            }
          } else {
            // Only correct major drift (>0.45s) on secondary clips; never interrupt smooth primary stream
            const drift = Math.abs(el.currentTime - targetMediaTime);
            if (drift > 0.45 && !el.seeking && el.readyState >= 2) {
              if (el instanceof HTMLVideoElement) snapshotVideoFrame(clip.id, el);
              try {
                el.currentTime = targetMediaTime;
              } catch {
                // ignore
              }
            }
            if (el.paused && !el.ended && el.readyState >= 2) {
              el.play().catch(() => {});
            }
          }
        }
      }

      // Pause any clips no longer active (snapshot final frame first so outgoing A->B seam transitions hold crisp!)
      for (const cid of activeBefore) {
        if (!activeNow.has(cid)) {
          const el = clipMediaRef.current.get(cid);
          if (el instanceof HTMLVideoElement) {
            snapshotVideoFrame(cid, el);
          }
          if (el && !el.paused) el.pause();
        }
      }

      // Pre-snapshot upcoming seam incoming clip frame 0 so the first half of A->B transition renders immediately
      for (const clip of state.clips) {
        if (
          clip.type === 'video' &&
          !clip.disabled &&
          clip.transitionIn?.mode === 'seam' &&
          clockTime >= clip.startTime - Math.max(1.2, clip.transitionIn.duration) &&
          clockTime < clip.startTime &&
          !lastFrameCacheRef.current.has(clip.id)
        ) {
          const el = clipMediaRef.current.get(clip.id);
          if (el instanceof HTMLVideoElement && el.readyState >= 2) {
            snapshotVideoFrame(clip.id, el);
          }
        }
      }

      activeBefore.clear();
      for (const cid of activeNow) activeBefore.add(cid);

      // Update store playhead & draw crisp 60fps canvas frame
      useEditorStore.setState({ currentTime: clockTime });
      drawCanvas(clockTime);

      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(rafId);
      for (const el of clipMediaRef.current.values()) {
        if (!el.paused) el.pause();
      }
    };
  }, [isPlaying, drawCanvas, snapshotVideoFrame, syncPausedAtTime, triggerPreviewProxy]);

  /**
   * Computes the base (unscaled) CSS pixel dimensions of a visual clip inside the rendered canvas.
   */
  const getClipBaseBox = useCallback(
    (clip: TimelineClip, canvasW: number, canvasH: number): { baseW: number; baseH: number } => {
      if (canvasW <= 0 || canvasH <= 0) return { baseW: 0, baseH: 0 };
      if (clip.type === 'video' || clip.type === 'image') {
        let natW = 0;
        let natH = 0;
        if (clip.type === 'video') {
          const el = clipMediaRef.current.get(clip.id);
          if (el instanceof HTMLVideoElement && el.videoWidth > 0 && el.videoHeight > 0) {
            natW = el.videoWidth;
            natH = el.videoHeight;
          } else {
            const cached = lastFrameCacheRef.current.get(clip.id);
            if (cached && cached.width > 0 && cached.height > 0) {
              natW = cached.width;
              natH = cached.height;
            }
          }
        } else if (clip.assetId) {
          const img = imageCacheRef.current.get(clip.assetId);
          if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
            natW = img.naturalWidth;
            natH = img.naturalHeight;
          }
        }
        if (natW <= 0 || natH <= 0) {
          const asset = clip.assetId ? mediaAssets.find((a) => a.id === clip.assetId) : undefined;
          natW = asset?.width || aspectRatio.width;
          natH = asset?.height || aspectRatio.height;
        }
        const fitScale = Math.min(canvasW / Math.max(1, natW), canvasH / Math.max(1, natH));
        const cTop = Math.max(0, Math.min(45, clip.crop?.top || 0)) / 100;
        const cBot = Math.max(0, Math.min(45, clip.crop?.bottom || 0)) / 100;
        const cLeft = Math.max(0, Math.min(45, clip.crop?.left || 0)) / 100;
        const cRight = Math.max(0, Math.min(45, clip.crop?.right || 0)) / 100;
        const cwFrac = Math.max(0.1, 1 - cLeft - cRight);
        const chFrac = Math.max(0.1, 1 - cTop - cBot);
        return { baseW: natW * fitScale * cwFrac, baseH: natH * fitScale * chFrac };
      }

      // Text / Caption / Sticker box estimate relative to 960px canvas scale
      const previewLong = 960;
      const cssScale = Math.max(canvasW, canvasH) / previewLong;
      const fontSize = (clip.text?.fontSize || 48) * cssScale;
      const lines = (clip.text?.content || 'Metin').split('\n');
      const longest = Math.max(1, ...lines.map((l) => l.length));
      const estW = Math.max(fontSize * 1.4, Math.min(canvasW * 0.92, longest * fontSize * 0.62 + 28));
      const estH = Math.max(fontSize * 1.35, lines.length * fontSize * 1.3 + 18);
      return { baseW: estW, baseH: estH };
    },
    [mediaAssets, aspectRatio]
  );

  const startTransformInteraction = (
    e: React.MouseEvent,
    clip: TimelineClip,
    mode: 'move' | 'scale-corner' | 'scale-x' | 'scale-y' | 'rotate',
    handle?: 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w'
  ) => {
    if (e.button !== 0 || !canvasRef.current) return;
    e.preventDefault();
    e.stopPropagation();
    const rect = canvasRef.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const { baseW, baseH } = getClipBaseBox(clip, rect.width, rect.height);
    const centerScreenX = rect.left + rect.width / 2 + (clip.transform.x / 100) * rect.width;
    const centerScreenY = rect.top + rect.height / 2 + (clip.transform.y / 100) * rect.height;
    const initDist = Math.hypot(e.clientX - centerScreenX, e.clientY - centerScreenY);
    const initAngle = Math.atan2(e.clientY - centerScreenY, e.clientX - centerScreenX);

    setTransformDrag({
      mode,
      handle,
      clipId: clip.id,
      startMx: e.clientX,
      startMy: e.clientY,
      centerScreenX,
      centerScreenY,
      initX: clip.transform.x,
      initY: clip.transform.y,
      initScale: clip.transform.scale,
      initRotation: clip.transform.rotation,
      initDist,
      initAngle,
      canvasW: rect.width,
      canvasH: rect.height,
      baseW,
      baseH,
    });
  };

  const handleCanvasMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (e.button !== 0 || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const st = useEditorStore.getState();
    const t = st.currentTime;
    const hiddenTracks = new Set(st.tracks.filter((tr) => tr.hidden || tr.locked).map((tr) => tr.id));
    const trackOrder = new Map(st.tracks.map((tr, idx) => [tr.id, idx]));

    const visible = st.clips
      .filter(
        (c) =>
          !c.disabled &&
          c.type !== 'audio' &&
          !hiddenTracks.has(c.trackId) &&
          t >= c.startTime - 0.05 &&
          t <= c.startTime + c.duration + 0.05
      )
      .sort((a, b) => (trackOrder.get(a.trackId) ?? 99) - (trackOrder.get(b.trackId) ?? 99));

    // Check rotated bounding-box hit on any visible text / caption / sticker from topmost layer down!
    // Allows clicking directly on ANY of unlimited stacked texts on the preview canvas!
    const isPointInsideClip = (clip: TimelineClip): boolean => {
      const { baseW, baseH } = getClipBaseBox(clip, rect.width, rect.height);
      const scale = Math.max(0.1, clip.transform.scale || 1);
      const halfW = (baseW * scale) / 2 + 10;
      const halfH = (baseH * scale) / 2 + 8;
      const cx = rect.left + rect.width / 2 + (clip.transform.x / 100) * rect.width;
      const cy = rect.top + rect.height / 2 + (clip.transform.y / 100) * rect.height;
      const dx = e.clientX - cx;
      const dy = e.clientY - cy;
      const rad = -((clip.transform.rotation || 0) * Math.PI) / 180;
      const lx = dx * Math.cos(rad) - dy * Math.sin(rad);
      const ly = dx * Math.sin(rad) + dy * Math.cos(rad);
      return Math.abs(lx) <= halfW && Math.abs(ly) <= halfH;
    };

    const visibleOverlays = visible.filter((c) => c.type === 'text' || c.type === 'caption' || c.type === 'sticker');
    let target: TimelineClip | undefined = visibleOverlays.find(isPointInsideClip);

    if (target) {
      if (target.id !== st.selectedClipId) {
        setSelectedClipId(target.id);
      }
      if (target.type === 'text' || target.type === 'caption') {
        st.setInspectorTab('text');
      }
      startTransformInteraction(e, target, 'move');
      return;
    }

    // Fallback: prefer already-selected visual clip if visible at playhead; otherwise topmost visible visual clip
    target = st.selectedClipId ? visible.find((c) => c.id === st.selectedClipId) : undefined;
    if (!target) {
      target = visible[0];
      if (target) {
        setSelectedClipId(target.id);
      }
    }

    if (!target) return;
    startTransformInteraction(e, target, 'move');
  };

  useEffect(() => {
    if (!transformDrag) return;
    const d = transformDrag;
    let historyPushed = false;

    const handleMove = (e: MouseEvent) => {
      if (!historyPushed) {
        if (Math.abs(e.clientX - d.startMx) < 2 && Math.abs(e.clientY - d.startMy) < 2) {
          return;
        }
        pushHistory();
        historyPushed = true;
      }
      if (d.mode === 'move') {
        const dxPct = ((e.clientX - d.startMx) / Math.max(1, d.canvasW)) * 100;
        const dyPct = ((e.clientY - d.startMy) / Math.max(1, d.canvasH)) * 100;
        let nextX = Math.max(-200, Math.min(200, d.initX + dxPct));
        let nextY = Math.max(-200, Math.min(200, d.initY + dyPct));

        let snapX = false;
        let snapY = false;
        if (!e.altKey) {
          if (Math.abs(nextX) < 1.8) {
            nextX = 0;
            snapX = true;
          }
          if (Math.abs(nextY) < 1.8) {
            nextY = 0;
            snapY = true;
          }
        }
        setSnapGuides({ x: snapX, y: snapY });
        updateClip(d.clipId, (c) => ({
          ...c,
          transform: {
            ...c.transform,
            x: Math.round(nextX * 10) / 10,
            y: Math.round(nextY * 10) / 10,
          },
        }));
      } else if (d.mode === 'scale-corner') {
        const currDist = Math.hypot(e.clientX - d.centerScreenX, e.clientY - d.centerScreenY);
        const rawScale = d.initScale * (currDist / Math.max(14, d.initDist));
        const nextScale = Math.round(Math.max(0.1, Math.min(5, rawScale)) * 1000) / 1000;
        updateClip(d.clipId, (c) => ({
          ...c,
          transform: { ...c.transform, scale: nextScale },
        }));
      } else if (d.mode === 'scale-x') {
        const rad = (d.initRotation * Math.PI) / 180;
        const sign = d.handle === 'e' ? 1 : -1;
        const vx = e.clientX - d.centerScreenX;
        const vy = e.clientY - d.centerScreenY;
        const proj = (vx * Math.cos(rad) + vy * Math.sin(rad)) * sign;
        const initHalfW = Math.max(14, (d.baseW * d.initScale) / 2);
        const rawScale = d.initScale * (Math.max(10, proj) / initHalfW);
        const nextScale = Math.round(Math.max(0.1, Math.min(5, rawScale)) * 1000) / 1000;
        updateClip(d.clipId, (c) => ({
          ...c,
          transform: { ...c.transform, scale: nextScale },
        }));
      } else if (d.mode === 'scale-y') {
        const rad = (d.initRotation * Math.PI) / 180;
        const sign = d.handle === 's' ? 1 : -1;
        const vx = e.clientX - d.centerScreenX;
        const vy = e.clientY - d.centerScreenY;
        const proj = (-vx * Math.sin(rad) + vy * Math.cos(rad)) * sign;
        const initHalfH = Math.max(14, (d.baseH * d.initScale) / 2);
        const rawScale = d.initScale * (Math.max(10, proj) / initHalfH);
        const nextScale = Math.round(Math.max(0.1, Math.min(5, rawScale)) * 1000) / 1000;
        updateClip(d.clipId, (c) => ({
          ...c,
          transform: { ...c.transform, scale: nextScale },
        }));
      } else if (d.mode === 'rotate') {
        const currAngle = Math.atan2(e.clientY - d.centerScreenY, e.clientX - d.centerScreenX);
        let deg = d.initRotation + ((currAngle - d.initAngle) * 180) / Math.PI;
        while (deg > 180) deg -= 360;
        while (deg < -180) deg += 360;
        for (const snapDeg of [-180, -90, 0, 90, 180]) {
          if (Math.abs(deg - snapDeg) < 3.5) {
            deg = snapDeg;
            break;
          }
        }
        updateClip(d.clipId, (c) => ({
          ...c,
          transform: { ...c.transform, rotation: Math.round(deg) },
        }));
      }
    };

    const handleUp = () => {
      setTransformDrag(null);
      setSnapGuides({ x: false, y: false });
    };

    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);
    return () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
    };
  }, [transformDrag, updateClip]);

  const stepFrame = (dir: -1 | 1) => {
    const state = useEditorStore.getState();
    if (state.isPlaying) state.setIsPlaying(false);
    state.setCurrentTime(Math.max(0, state.currentTime + (dir * 1) / state.fps));
  };

  const captureCurrentFrame = useCallback(
    async (mode: 'save' | 'copy') => {
      const state = useEditorStore.getState();
      if (state.isPlaying) {
        state.setIsPlaying(false);
      }

      const captureCanvas = document.createElement('canvas');
      drawCanvas(state.currentTime, {
        targetCanvas: captureCanvas,
        hideOverlays: true,
        useNativeResolution: true,
      });

      if (captureCanvas.width < 2 || captureCanvas.height < 2) {
        state.notify('Ekran görüntüsü alınamadı: Tuval boş.', 'error');
        return;
      }

      setCaptureFlash(true);
      window.setTimeout(() => setCaptureFlash(false), 180);

      let dataUrl = '';
      try {
        dataUrl = captureCanvas.toDataURL('image/png');
      } catch (err) {
        state.notify(`Ekran görüntüsü oluşturulamadı: ${String(err)}`, 'error');
        return;
      }

      const safeProject = (state.projectName || 'CutForge')
        .replace(/[^\p{L}\p{N}_-]+/gu, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 32) || 'CutForge';
      const tcLabel = formatTimecode(state.currentTime, state.fps).replace(/[:;]/g, '-');
      const defaultName = `${safeProject}_Kare_${tcLabel}.png`;
      const dimText = `${captureCanvas.width}×${captureCanvas.height}`;

      if (mode === 'copy') {
        try {
          if (window.cutforge?.copySnapshot) {
            await window.cutforge.copySnapshot({ dataUrl });
          } else if (navigator.clipboard && 'ClipboardItem' in window) {
            const blob = await new Promise<Blob | null>((res) => captureCanvas.toBlob(res, 'image/png'));
            if (blob) {
              await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
            }
          }
          setSnapshotCopied(true);
          window.setTimeout(() => setSnapshotCopied(false), 1600);
          state.notify(`📋 Kare panoya kopyalandı (${dimText}) — Yapay zekaya Ctrl+V ile yapıştırabilirsiniz!`, 'success');
        } catch (err) {
          state.notify(`Panoya kopyalanamadı: ${String(err)}`, 'error');
        }
        return;
      }

      try {
        if (window.cutforge?.saveSnapshot) {
          const res = await window.cutforge.saveSnapshot({
            dataUrl,
            defaultName,
            alsoCopyToClipboard: true,
          });
          if (res.canceled) return;
          const savedName = res.filePath ? res.filePath.split(/[\\/]/).pop() || defaultName : defaultName;
          setSnapshotCopied(true);
          window.setTimeout(() => setSnapshotCopied(false), 1600);
          state.notify(
            res.copiedToClipboard
              ? `📸 Kare kaydedildi (${dimText}) ve panoya kopyalandı: ${savedName}`
              : `📸 Kare kaydedildi (${dimText}): ${savedName}`,
            'success'
          );
        } else {
          const a = document.createElement('a');
          a.href = dataUrl;
          a.download = defaultName;
          a.click();
          state.notify(`📸 Kare indirildi (${dimText}): ${defaultName}`, 'success');
        }
      } catch (err) {
        state.notify(`Ekran görüntüsü kaydedilemedi: ${String(err)}`, 'error');
      }
    },
    [drawCanvas]
  );

  useEffect(() => {
    const onCaptureEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<{ mode?: 'save' | 'copy' }>).detail;
      void captureCurrentFrame(detail?.mode === 'copy' ? 'copy' : 'save');
    };
    window.addEventListener('cutforge:capture-frame', onCaptureEvent);
    return () => window.removeEventListener('cutforge:capture-frame', onCaptureEvent);
  }, [captureCurrentFrame]);

  const activeSelectedClip =
    isSelectedVisibleAtPlayhead && selectedClipId
      ? clips.find((c) => c.id === selectedClipId) || null
      : null;

  const isClipTransformed = Boolean(
    activeSelectedClip &&
      (Math.abs(activeSelectedClip.transform.scale - 1) > 0.005 ||
        Math.abs(activeSelectedClip.transform.x) > 0.1 ||
        Math.abs(activeSelectedClip.transform.y) > 0.1 ||
        Math.abs(activeSelectedClip.transform.rotation) > 0.1)
  );

  return (
    <section
      style={{
        flex: 1,
        display: 'flex',
        flexDirection: 'column',
        background: 'var(--bg-stage)',
        minWidth: 320,
        position: 'relative',
      }}
    >
      <div
        style={{
          height: 32,
          padding: '0 12px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          borderBottom: '1px solid #1b1e26',
          background: 'var(--bg-topbar)',
          fontSize: 11,
          color: 'var(--text-secondary)',
          gap: 8,
        }}
      >
        <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          Önizleme ({aspectRatio.width}×{aspectRatio.height} • {fps} FPS)
        </span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0 }}>
          {activeSelectedClip && (
            <span
              style={{
                fontSize: 10,
                fontFamily: 'monospace',
                color: 'var(--accent)',
                background: 'var(--accent-soft)',
                border: '1px solid var(--accent-soft)',
                borderRadius: 4,
                padding: '1px 6px',
              }}
              title="Klip ölçeği — Önizleme ekranındaki köşe veya kenarlardan çekiştirerek değiştirebilirsiniz"
            >
              {Math.round(activeSelectedClip.transform.scale * 100)}%
            </span>
          )}
          {isClipTransformed && activeSelectedClip && (
            <button
              type="button"
              className="btn-secondary"
              style={{ padding: '2px 6px', fontSize: 10, gap: 3 }}
              title="Klibin boyutunu ve konumunu %100 orijinale sıfırla"
              onClick={() => fitClipToCanvas(activeSelectedClip.id)}
            >
              <RotateCcw size={10} /> Sıfırla
            </button>
          )}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              background: 'var(--bg-panel-elevated)',
              border: '1px solid var(--border-subtle)',
              borderRadius: 5,
              padding: 1,
            }}
            title="Önizleme çalışma alanı yakınlaştırması — Videoyu %100'den fazla büyütürken kenar tutamaçlarını görmek için %75 veya %50 seçebilirsiniz"
          >
            {[
              { v: 1, label: 'Sığdır' },
              { v: 0.75, label: '75%' },
              { v: 0.5, label: '50%' },
            ].map((opt) => (
              <button
                key={opt.v}
                type="button"
                onClick={() => setPreviewZoom(opt.v)}
                style={{
                  border: 'none',
                  borderRadius: 4,
                  padding: '1px 5px',
                  fontSize: 9.5,
                  fontWeight: 700,
                  cursor: 'pointer',
                  background: previewZoom === opt.v ? 'var(--accent)' : 'transparent',
                  color: previewZoom === opt.v ? 'var(--accent-text)' : 'var(--text-secondary)',
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <button
            className={`btn-icon ${showSafeZones ? 'active' : ''}`}
            style={{ width: 24, height: 24 }}
            title="Güvenli Alan Kılavuzu"
            onClick={() => setShowSafeZones(!showSafeZones)}
          >
            <Grid size={13} />
          </button>
          <button
            className="btn-icon"
            style={{ width: 24, height: 24 }}
            title={masterMuted ? 'Sesi Aç' : 'Sesi Kapat'}
            onClick={() => setMasterMuted(!masterMuted)}
          >
            {masterMuted ? <VolumeX size={13} color="#ff6b7a" /> : <Volume2 size={13} />}
          </button>
        </div>
      </div>

      <div
        ref={stageRef}
        onWheel={(e) => {
          if ((e.ctrlKey || e.metaKey) && activeSelectedClip) {
            e.preventDefault();
            const factor = e.deltaY < 0 ? 1.08 : 0.92;
            const nextScale = Math.round(Math.max(0.1, Math.min(5, activeSelectedClip.transform.scale * factor)) * 1000) / 1000;
            updateClip(activeSelectedClip.id, (c) => ({
              ...c,
              transform: { ...c.transform, scale: nextScale },
            }));
          }
        }}
        style={{
          flex: 1,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 18,
          minHeight: 0,
          position: 'relative',
          overflow: 'hidden',
          userSelect: 'none',
        }}
      >
        <canvas
          ref={canvasRef}
          onMouseDown={handleCanvasMouseDown}
          className="checkerboard-bg"
          style={{
            maxWidth: `${previewZoom * 100}%`,
            maxHeight: `${previewZoom * 100}%`,
            aspectRatio: `${aspectRatio.width} / ${aspectRatio.height}`,
            borderRadius: 6,
            boxShadow: '0 10px 40px rgba(0,0,0,0.65)',
            border: '1px solid var(--border-strong)',
            cursor: transformDrag?.mode === 'move' ? 'grabbing' : clips.length > 0 ? 'grab' : 'default',
          }}
        />

        {/* CapCut-Style Interactive Bounding Box, 8 Resize Handles & Rotation Knob */}
        {activeSelectedClip && canvasBox.width > 10 && canvasBox.height > 10 && (() => {
          const { baseW, baseH } = getClipBaseBox(activeSelectedClip, canvasBox.width, canvasBox.height);
          const scale = activeSelectedClip.transform.scale;
          const boxW = Math.max(24, baseW * scale);
          const boxH = Math.max(24, baseH * scale);
          const cx = canvasBox.width / 2 + (activeSelectedClip.transform.x / 100) * canvasBox.width;
          const cy = canvasBox.height / 2 + (activeSelectedClip.transform.y / 100) * canvasBox.height;
          const rot = activeSelectedClip.transform.rotation;

          const cornerHandleStyle: React.CSSProperties = {
            position: 'absolute',
            width: 11,
            height: 11,
            borderRadius: '50%',
            background: '#ffffff',
            border: '2px solid var(--accent)',
            boxShadow: '0 1px 5px rgba(0, 0, 0, 0.85)',
            pointerEvents: 'auto',
          };

          const edgeBarStyleH: React.CSSProperties = {
            position: 'absolute',
            width: 22,
            height: 6,
            borderRadius: 3,
            background: '#ffffff',
            border: '1.5px solid var(--accent)',
            boxShadow: '0 1px 5px rgba(0, 0, 0, 0.85)',
            pointerEvents: 'auto',
          };

          const edgeBarStyleV: React.CSSProperties = {
            position: 'absolute',
            width: 6,
            height: 22,
            borderRadius: 3,
            background: '#ffffff',
            border: '1.5px solid var(--accent)',
            boxShadow: '0 1px 5px rgba(0, 0, 0, 0.85)',
            pointerEvents: 'auto',
          };

          return (
            <div
              style={{
                position: 'absolute',
                left: canvasBox.left,
                top: canvasBox.top,
                width: canvasBox.width,
                height: canvasBox.height,
                overflow: 'visible',
                pointerEvents: 'none',
                zIndex: 15,
              }}
            >
              {/* Magnetic Center Alignment Crosshairs */}
              {snapGuides.x && (
                <div
                  style={{
                    position: 'absolute',
                    left: '50%',
                    top: 0,
                    bottom: 0,
                    width: 1,
                    borderLeft: '1px dashed #00f5d4',
                    boxShadow: '0 0 8px rgba(0, 245, 212, 0.85)',
                  }}
                />
              )}
              {snapGuides.y && (
                <div
                  style={{
                    position: 'absolute',
                    top: '50%',
                    left: 0,
                    right: 0,
                    height: 1,
                    borderTop: '1px dashed #00f5d4',
                    boxShadow: '0 0 8px rgba(0, 245, 212, 0.85)',
                  }}
                />
              )}

              {/* Transformed Selection Frame */}
              <div
                style={{
                  position: 'absolute',
                  left: cx - boxW / 2,
                  top: cy - boxH / 2,
                  width: boxW,
                  height: boxH,
                  transform: `rotate(${rot}deg)`,
                  transformOrigin: 'center center',
                  border: '1.5px solid var(--accent)',
                  boxShadow: '0 0 0 1px rgba(0,0,0,0.65), inset 0 0 0 1px rgba(0,0,0,0.45)',
                  pointerEvents: 'none',
                }}
              >
                {/* 4 Corner Handles */}
                <div
                  title="Köşeden büyüt / küçült"
                  onMouseDown={(e) => startTransformInteraction(e, activeSelectedClip, 'scale-corner', 'nw')}
                  style={{ ...cornerHandleStyle, left: -6, top: -6, cursor: 'nwse-resize' }}
                />
                <div
                  title="Köşeden büyüt / küçült"
                  onMouseDown={(e) => startTransformInteraction(e, activeSelectedClip, 'scale-corner', 'ne')}
                  style={{ ...cornerHandleStyle, right: -6, top: -6, cursor: 'nesw-resize' }}
                />
                <div
                  title="Köşeden büyüt / küçült"
                  onMouseDown={(e) => startTransformInteraction(e, activeSelectedClip, 'scale-corner', 'sw')}
                  style={{ ...cornerHandleStyle, left: -6, bottom: -6, cursor: 'nesw-resize' }}
                />
                <div
                  title="Köşeden büyüt / küçült"
                  onMouseDown={(e) => startTransformInteraction(e, activeSelectedClip, 'scale-corner', 'se')}
                  style={{ ...cornerHandleStyle, right: -6, bottom: -6, cursor: 'nwse-resize' }}
                />

                {/* 4 Side Edge Handles (CapCut-style left/right/top/bottom stretch-to-zoom pills) */}
                <div
                  title="Üst kenardan büyüt / küçült"
                  onMouseDown={(e) => startTransformInteraction(e, activeSelectedClip, 'scale-y', 'n')}
                  style={{ ...edgeBarStyleH, top: -4, left: '50%', transform: 'translateX(-50%)', cursor: 'ns-resize' }}
                />
                <div
                  title="Alt kenardan büyüt / küçült"
                  onMouseDown={(e) => startTransformInteraction(e, activeSelectedClip, 'scale-y', 's')}
                  style={{ ...edgeBarStyleH, bottom: -4, left: '50%', transform: 'translateX(-50%)', cursor: 'ns-resize' }}
                />
                <div
                  title="Sol kenardan sağa/sola çekiştirerek büyüt / küçült"
                  onMouseDown={(e) => startTransformInteraction(e, activeSelectedClip, 'scale-x', 'w')}
                  style={{ ...edgeBarStyleV, left: -4, top: '50%', transform: 'translateY(-50%)', cursor: 'ew-resize' }}
                />
                <div
                  title="Sağ kenardan sağa/sola çekiştirerek büyüt / küçült"
                  onMouseDown={(e) => startTransformInteraction(e, activeSelectedClip, 'scale-x', 'e')}
                  style={{ ...edgeBarStyleV, right: -4, top: '50%', transform: 'translateY(-50%)', cursor: 'ew-resize' }}
                />

                {/* Top Rotation Handle */}
                <div
                  style={{
                    position: 'absolute',
                    left: '50%',
                    top: -22,
                    width: 1.5,
                    height: 18,
                    background: 'var(--accent)',
                    transform: 'translateX(-50%)',
                    pointerEvents: 'none',
                  }}
                />
                <div
                  title="Döndürmek için sürükleyin"
                  onMouseDown={(e) => startTransformInteraction(e, activeSelectedClip, 'rotate')}
                  style={{
                    position: 'absolute',
                    left: '50%',
                    top: -31,
                    transform: 'translateX(-50%)',
                    width: 16,
                    height: 16,
                    borderRadius: '50%',
                    background: '#131720',
                    border: '1.5px solid var(--accent)',
                    color: 'var(--accent)',
                    fontSize: 10,
                    fontWeight: 800,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'grab',
                    pointerEvents: 'auto',
                    boxShadow: '0 2px 6px rgba(0,0,0,0.75)',
                  }}
                >
                  ↻
                </div>
              </div>
            </div>
          );
        })()}

        {/* Live Transform HUD Pill while resizing / moving / rotating */}
        {transformDrag && activeSelectedClip && (
          <div
            style={{
              position: 'absolute',
              top: 10,
              left: '50%',
              transform: 'translateX(-50%)',
              background: 'rgba(12, 15, 22, 0.94)',
              border: '1px solid var(--accent)',
              color: '#e8fbff',
              padding: '4px 11px',
              borderRadius: 999,
              fontSize: 11,
              fontFamily: 'monospace',
              fontWeight: 700,
              pointerEvents: 'none',
              zIndex: 25,
              boxShadow: '0 6px 18px rgba(0,0,0,0.65)',
              whiteSpace: 'nowrap',
            }}
          >
            Ölçek: {Math.round(activeSelectedClip.transform.scale * 100)}% • X:{' '}
            {activeSelectedClip.transform.x >= 0 ? '+' : ''}
            {activeSelectedClip.transform.x.toFixed(1)}% • Y:{' '}
            {activeSelectedClip.transform.y >= 0 ? '+' : ''}
            {activeSelectedClip.transform.y.toFixed(1)}% • {activeSelectedClip.transform.rotation}°
          </div>
        )}

        {clips.length === 0 && (
          <div
            style={{
              position: 'absolute',
              pointerEvents: 'none',
              textAlign: 'center',
              color: 'var(--text-muted)',
            }}
          >
            <div style={{ fontSize: 14, fontWeight: 600, color: '#a5aebd', marginBottom: 4 }}>
              CutForge Studio Tuvali
            </div>
            <div style={{ fontSize: 11 }}>
              Sol panelden veya sürükle-bırak ile video, görsel ya da ses ekleyin
            </div>
          </div>
        )}
        {proxyStatus && (
          <div
            style={{
              position: 'absolute',
              top: 18,
              left: '50%',
              transform: 'translateX(-50%)',
              background: 'rgba(13, 15, 20, 0.92)',
              border: '1px solid var(--accent)',
              color: 'var(--accent)',
              padding: '6px 14px',
              borderRadius: 999,
              fontSize: 11,
              fontWeight: 600,
              pointerEvents: 'none',
              boxShadow: '0 6px 20px rgba(0,0,0,0.6)',
              zIndex: 20,
            }}
          >
            ⏳ {proxyStatus}
          </div>
        )}
        {captureFlash && (
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              inset: 0,
              background: 'rgba(255, 255, 255, 0.42)',
              pointerEvents: 'none',
              zIndex: 30,
              transition: 'opacity 0.16s ease-out',
            }}
          />
        )}
        <div
          ref={mediaHostRef}
          aria-hidden="true"
          style={{
            position: 'fixed',
            width: 1,
            height: 1,
            opacity: 0,
            pointerEvents: 'none',
            left: -9999,
            top: -9999,
            overflow: 'hidden',
          }}
        />
      </div>

      <div
        style={{
          height: 40,
          borderTop: '1px solid #1b1e26',
          background: 'var(--bg-topbar)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0 14px',
        }}
      >
        <PreviewTimecode />

        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <button
            className="btn-icon"
            title="Başa Sar"
            onClick={() => {
              useEditorStore.getState().setIsPlaying(false);
              setCurrentTime(0);
            }}
          >
            <SkipBack size={14} />
          </button>
          <button className="btn-icon" title="1 Kare Geri (←)" onClick={() => stepFrame(-1)}>
            <ChevronLeft size={15} />
          </button>
          <button
            onClick={togglePlay}
            title="Oynat / Duraklat (Space)"
            style={{
              width: 30,
              height: 30,
              borderRadius: '50%',
              border: 'none',
              background: 'var(--text-primary)',
              color: 'var(--bg-root)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              margin: '0 2px',
            }}
          >
            {isPlaying ? <Pause size={15} fill="var(--bg-root)" /> : <Play size={15} fill="var(--bg-root)" style={{ marginLeft: 2 }} />}
          </button>
          <button className="btn-icon" title="1 Kare İleri (→)" onClick={() => stepFrame(1)}>
            <ChevronRight size={15} />
          </button>
          <button
            className="btn-icon"
            title="Sona Git"
            onClick={() => {
              const st = useEditorStore.getState();
              st.setIsPlaying(false);
              setCurrentTime(st.getTotalDuration());
            }}
          >
            <SkipForward size={14} />
          </button>
        </div>

        <div style={{ minWidth: 160, display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 6 }}>
          <button
            type="button"
            onClick={() => void captureCurrentFrame('save')}
            title="Bu karenin ekran görüntüsünü Full HD olarak kaydet & panoya kopyala (Ctrl+Shift+S)"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              height: 26,
              padding: '0 9px',
              borderRadius: 6,
              border: '1px solid var(--accent-border)',
              background: 'var(--accent-soft)',
              color: 'var(--accent)',
              fontSize: 11,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            <Camera size={13} />
            <span>Kare Al</span>
          </button>
          <button
            type="button"
            className="btn-icon"
            style={{
              width: 26,
              height: 26,
              color: snapshotCopied ? '#22c55e' : undefined,
              borderColor: snapshotCopied ? 'rgba(34, 197, 94, 0.45)' : undefined,
            }}
            title="Kareyi doğrudan panoya kopyala — Yapay zekaya Ctrl+V ile yapıştır (Ctrl+Shift+C)"
            onClick={() => void captureCurrentFrame('copy')}
          >
            {snapshotCopied ? <Check size={13} /> : <Copy size={13} />}
          </button>
          <span style={{ fontSize: 11, color: 'var(--text-muted)', marginLeft: 2 }}>{aspectRatio.ratioText}</span>
          <button
            className="btn-icon"
            title="Tam Ekran Önizleme"
            onClick={() => canvasRef.current?.requestFullscreen?.()}
          >
            <Maximize size={13} />
          </button>
        </div>
      </div>
    </section>
  );
};
