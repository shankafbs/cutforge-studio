import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeftToLine,
  ArrowRightToLine,
  Bookmark,
  Captions,
  ChevronLeft,
  ChevronRight,
  Copy,
  Eye,
  EyeOff,
  FlipHorizontal2,
  FlipVertical2,
  FoldHorizontal,
  Gauge,
  Group,
  Lock,
  Magnet,
  Maximize2,
  MousePointer2,
  Music,
  Plus,
  RotateCcw,
  RotateCw,
  Scissors,
  Snowflake,
  Sparkles,
  Trash2,
  Unlock,
  Volume2,
  VolumeX,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useEditorStore } from '../store/editorStore';
import { clamp, createId, formatShortTime, formatTimecode } from '../utils/format';
import { EFFECT_PRESETS, FILTER_PRESETS, TRANSITION_PRESETS } from '../utils/presets';
import { SFX_LIBRARY, synthesizeSfxWav } from '../utils/sfxEngine';
import { MediaAsset, TimelineClip } from '../types/editor';
import { ContextMenuState, TimelineContextMenu } from './TimelineContextMenu';
import { collectMissingCaptionTargets } from './AutoCaptionModal';

const TRACK_HEADER_W = 188;
const RULER_H = 28;

const CLIP_COLORS: Record<TimelineClip['type'], { bg: string; border: string; header: string }> = {
  video: { bg: '#152e38', border: 'var(--accent)', header: 'rgba(10, 24, 30, 0.78)' },
  image: { bg: '#1c3531', border: '#2ec4b6', header: 'rgba(15, 32, 29, 0.78)' },
  audio: { bg: 'linear-gradient(180deg, #0d856f 0%, #096858 100%)', border: '#14b89a', header: 'transparent' },
  text: { bg: '#2f1f48', border: '#a855f7', header: 'rgba(28, 17, 46, 0.82)' },
  caption: { bg: '#3b214d', border: '#d946ef', header: 'rgba(35, 18, 48, 0.82)' },
  sticker: { bg: '#422e15', border: '#f59e0b', header: 'rgba(42, 27, 10, 0.82)' },
};

/**
 * Isolated Playhead component: updates smoothly at 60fps without re-rendering any timeline tracks/clips!
 */
const TimelinePlayhead: React.FC<{
  zoom: number;
  onStartScrub: (e: React.MouseEvent) => void;
}> = ({ zoom, onStartScrub }) => {
  const currentTime = useEditorStore((s) => s.currentTime);
  const left = currentTime * zoom;

  return (
    <div
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        bottom: 0,
        transform: `translateX(${left}px)`,
        width: 2,
        background: 'var(--accent)',
        zIndex: 35,
        pointerEvents: 'none',
        boxShadow: '0 0 10px var(--accent-border)',
        willChange: 'transform',
      }}
    >
      <div
        onMouseDown={onStartScrub}
        title="Oynatma Çubuğunu Sürükle"
        style={{
          position: 'absolute',
          top: 0,
          left: -7,
          width: 16,
          height: 16,
          background: 'var(--accent)',
          clipPath: 'polygon(0 0, 100% 0, 100% 56%, 50% 100%, 0 56%)',
          pointerEvents: 'auto',
          cursor: 'ew-resize',
        }}
      />
    </div>
  );
};

interface SeamDescriptor {
  key: string;
  trackId: string;
  leftClip: TimelineClip;
  rightClip: TimelineClip;
  cutTime: number;
}

export const Timeline: React.FC = () => {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const headerScrollRef = useRef<HTMLDivElement | null>(null);
  const hScrollTrackRef = useRef<HTMLDivElement | null>(null);

  const tracks = useEditorStore((s) => s.tracks);
  const clips = useEditorStore((s) => s.clips);
  const markers = useEditorStore((s) => s.markers);
  const mediaAssets = useEditorStore((s) => s.mediaAssets);
  const fps = useEditorStore((s) => s.fps);
  const zoom = useEditorStore((s) => s.zoom);
  const snapEnabled = useEditorStore((s) => s.snapEnabled);
  const rippleMode = useEditorStore((s) => s.rippleMode);
  const toolMode = useEditorStore((s) => s.toolMode);
  const selectedClipId = useEditorStore((s) => s.selectedClipId);
  const selectedClipIds = useEditorStore((s) => s.selectedClipIds);

  const setCurrentTime = useEditorStore((s) => s.setCurrentTime);
  const setIsPlaying = useEditorStore((s) => s.setIsPlaying);
  const setZoom = useEditorStore((s) => s.setZoom);
  const setSnapEnabled = useEditorStore((s) => s.setSnapEnabled);
  const setRippleMode = useEditorStore((s) => s.setRippleMode);
  const setToolMode = useEditorStore((s) => s.setToolMode);
  const setSelectedClipId = useEditorStore((s) => s.setSelectedClipId);
  const setSelectedClipIds = useEditorStore((s) => s.setSelectedClipIds);
  const toggleSelectClip = useEditorStore((s) => s.toggleSelectClip);
  const addTrack = useEditorStore((s) => s.addTrack);
  const addMediaAssets = useEditorStore((s) => s.addMediaAssets);
  const addAssetToTimeline = useEditorStore((s) => s.addAssetToTimeline);
  const addMarker = useEditorStore((s) => s.addMarker);
  const removeMarker = useEditorStore((s) => s.removeMarker);
  const notify = useEditorStore((s) => s.notify);
  const toggleTrackMute = useEditorStore((s) => s.toggleTrackMute);
  const toggleTrackHidden = useEditorStore((s) => s.toggleTrackHidden);
  const toggleTrackLock = useEditorStore((s) => s.toggleTrackLock);
  const removeTrack = useEditorStore((s) => s.removeTrack);
  const splitClipAtPlayhead = useEditorStore((s) => s.splitClipAtPlayhead);
  const splitClipAtTime = useEditorStore((s) => s.splitClipAtTime);
  const trimStartToPlayhead = useEditorStore((s) => s.trimStartToPlayhead);
  const trimEndToPlayhead = useEditorStore((s) => s.trimEndToPlayhead);
  const deleteClips = useEditorStore((s) => s.deleteClips);
  const duplicateClip = useEditorStore((s) => s.duplicateClip);
  const moveClipToNewAudioTrack = useEditorStore((s) => s.moveClipToNewAudioTrack);
  const moveClipToNewTextTrack = useEditorStore((s) => s.moveClipToNewTextTrack);
  const moveClipsBatch = useEditorStore((s) => s.moveClipsBatch);
  const compactTrackGaps = useEditorStore((s) => s.compactTrackGaps);
  const trimClipLeft = useEditorStore((s) => s.trimClipLeft);
  const trimClipRight = useEditorStore((s) => s.trimClipRight);
  const toggleClipReverse = useEditorStore((s) => s.toggleClipReverse);
  const toggleClipFlipH = useEditorStore((s) => s.toggleClipFlipH);
  const toggleClipFlipV = useEditorStore((s) => s.toggleClipFlipV);
  const rotateClip90 = useEditorStore((s) => s.rotateClip90);
  const toggleClipMute = useEditorStore((s) => s.toggleClipMute);
  const setClipSpeed = useEditorStore((s) => s.setClipSpeed);
  const extractAudioFromClip = useEditorStore((s) => s.extractAudioFromClip);
  const freezeFrameAtPlayhead = useEditorStore((s) => s.freezeFrameAtPlayhead);
  const mergeClips = useEditorStore((s) => s.mergeClips);
  const addClipEffect = useEditorStore((s) => s.addClipEffect);
  const removeClipEffect = useEditorStore((s) => s.removeClipEffect);
  const clearClipEffects = useEditorStore((s) => s.clearClipEffects);
  const clearClipFilter = useEditorStore((s) => s.clearClipFilter);
  const applySeamTransition = useEditorStore((s) => s.applySeamTransition);
  const applyTransitionToAllSeams = useEditorStore((s) => s.applyTransitionToAllSeams);
  const updateClip = useEditorStore((s) => s.updateClip);
  const pushHistory = useEditorStore((s) => s.pushHistory);
  const getTotalDuration = useEditorStore((s) => s.getTotalDuration);

  const selectedClip = clips.find((c) => c.id === selectedClipId) || null;
  const totalContentDuration = getTotalDuration();
  const totalDuration = Math.max(30, totalContentDuration + 20);
  const timelineWidth = Math.max(960, Math.ceil(totalDuration * zoom));

  const [timelineHeight, setTimelineHeight] = useState(315);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [effectMenu, setEffectMenu] = useState<{
    x: number;
    y: number;
    clipId: string;
    effectId: string | null;
    effectName: string;
    kind: 'effect' | 'filter' | 'overflow';
    icon: string;
    color: string;
  } | null>(null);
  const [speedMenuOpen, setSpeedMenuOpen] = useState(false);
  const [hoverTime, setHoverTime] = useState<number | null>(null);
  const [snapGuideTime, setSnapGuideTime] = useState<number | null>(null);
  const [dragTooltip, setDragTooltip] = useState<{ x: number; y: number; text: string } | null>(null);
  const [marquee, setMarquee] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null);
  const [isDraggingTransition, setIsDraggingTransition] = useState(false);
  const [dragOverSeamKey, setDragOverSeamKey] = useState<string | null>(null);
  const [dragOverEffectClipId, setDragOverEffectClipId] = useState<string | null>(null);
  const [dragOverNewAudioZone, setDragOverNewAudioZone] = useState(false);
  const [pendingNewAudioDrop, setPendingNewAudioDrop] = useState<{
    clipId: string;
    startTime: number;
    duration: number;
    name: string;
  } | null>(null);
  const pendingNewAudioDropRef = useRef<{
    clipId: string;
    startTime: number;
    duration: number;
    name: string;
  } | null>(null);
  const pendingNewTextDropRef = useRef<{
    clipId: string;
    startTime: number;
    duration: number;
    name: string;
  } | null>(null);
  const [scrollMetrics, setScrollMetrics] = useState<{
    scrollLeft: number;
    scrollWidth: number;
    clientWidth: number;
  }>({ scrollLeft: 0, scrollWidth: 960, clientWidth: 960 });
  const [seamPicker, setSeamPicker] = useState<{
    leftClipId: string;
    rightClipId: string;
    trackId: string;
    cutTime: number;
    x: number;
    y: number;
  } | null>(null);
  const [seamDurationDraft, setSeamDurationDraft] = useState<number>(0.75);

  const syncScrollMetrics = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    setScrollMetrics((prev) => {
      if (
        prev.scrollLeft === el.scrollLeft &&
        prev.scrollWidth === el.scrollWidth &&
        prev.clientWidth === el.clientWidth
      ) {
        return prev;
      }
      return {
        scrollLeft: el.scrollLeft,
        scrollWidth: el.scrollWidth,
        clientWidth: el.clientWidth,
      };
    });
  }, []);

  const scrollTimelineTo = useCallback(
    (nextLeft: number) => {
      const el = scrollRef.current;
      if (!el) return;
      const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
      el.scrollLeft = clamp(nextLeft, 0, maxScroll);
      syncScrollMetrics();
    },
    [syncScrollMetrics]
  );

  const scrollTimelineBy = useCallback(
    (deltaPx: number) => {
      const el = scrollRef.current;
      if (!el) return;
      scrollTimelineTo(el.scrollLeft + deltaPx);
    },
    [scrollTimelineTo]
  );

  useEffect(() => {
    syncScrollMetrics();
  }, [timelineWidth, zoom, clips.length, syncScrollMetrics]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => syncScrollMetrics());
    ro.observe(el);
    return () => ro.disconnect();
  }, [syncScrollMetrics]);

  useEffect(() => {
    const clearDrag = () => {
      setIsDraggingTransition(false);
      setDragOverSeamKey(null);
      setDragOverEffectClipId(null);
      setDragOverNewAudioZone(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSeamPicker(null);
        setEffectMenu(null);
      }
    };
    window.addEventListener('dragend', clearDrag);
    window.addEventListener('drop', clearDrag);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('dragend', clearDrag);
      window.removeEventListener('drop', clearDrag);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  const [dragState, setDragState] = useState<{
    mode: 'move' | 'trim-left' | 'trim-right' | 'scrub' | 'marquee' | 'resize-height' | 'fade-in' | 'fade-out' | 'hscroll';
    clipId?: string;
    startX: number;
    startY: number;
    initialStart?: number;
    initialDuration?: number;
    initialStarts?: Record<string, number>;
    initialTrackSnapshot?: Record<string, { startTime: number; trackId: string }>;
    initialTrackId?: string;
    initialHeight?: number;
    initialFade?: number;
    initialScrollLeft?: number;
    trackUsablePx?: number;
    maxScroll?: number;
  } | null>(null);

  const getSnapTime = useCallback(
    (
      rawTime: number,
      excludeIds: Set<string>,
      includePlayhead = true
    ): { time: number; snappedTo: number | null } => {
      if (!snapEnabled) return { time: Math.max(0, rawTime), snappedTo: null };
      const snapThreshold = 14 / zoom;
      const st = useEditorStore.getState();
      const points: number[] = [0, ...st.markers.map((m) => m.time)];
      if (includePlayhead) points.push(st.currentTime);
      for (const c of st.clips) {
        if (excludeIds.has(c.id)) continue;
        points.push(c.startTime, c.startTime + c.duration);
      }
      let best = rawTime;
      let bestDist = snapThreshold;
      let snappedTo: number | null = null;
      for (const p of points) {
        const d = Math.abs(rawTime - p);
        if (d < bestDist) {
          bestDist = d;
          best = p;
          snappedTo = p;
        }
      }
      return { time: Math.max(0, best), snappedTo };
    },
    [snapEnabled, zoom]
  );

  // Global mouse listeners for drag / trim / scrub / marquee / timeline-height resize / hscroll
  useEffect(() => {
    if (!dragState) return;
    let historyPushed = false;

    const handleMouseMove = (e: MouseEvent) => {
      if (dragState.mode === 'resize-height') {
        const dy = dragState.startY - e.clientY;
        setTimelineHeight(clamp((dragState.initialHeight ?? 315) + dy, 210, 540));
        return;
      }

      if (dragState.mode === 'hscroll') {
        const usable = Math.max(1, dragState.trackUsablePx ?? 1);
        const maxScroll = Math.max(0, dragState.maxScroll ?? 0);
        const dx = e.clientX - dragState.startX;
        const nextLeft = (dragState.initialScrollLeft ?? 0) + (dx / usable) * maxScroll;
        scrollTimelineTo(nextLeft);
        return;
      }

      if (dragState.mode === 'scrub') {
        if (!scrollRef.current) return;
        const rect = scrollRef.current.getBoundingClientRect();
        const x = e.clientX - rect.left + scrollRef.current.scrollLeft;
        const rawT = Math.max(0, x / zoom);
        const snap = getSnapTime(rawT, new Set(), false);
        setSnapGuideTime(snap.snappedTo);
        setCurrentTime(snap.time);
        setDragTooltip({ x: e.clientX, y: e.clientY - 34, text: formatTimecode(snap.time, fps) });
        return;
      }

      if (dragState.mode === 'marquee') {
        if (!scrollRef.current) return;
        const rect = scrollRef.current.getBoundingClientRect();
        const x2 = e.clientX - rect.left + scrollRef.current.scrollLeft;
        const y2 = e.clientY - rect.top + scrollRef.current.scrollTop;
        setMarquee((prev) => (prev ? { ...prev, x2, y2 } : null));
        return;
      }

      if (!dragState.clipId) return;
      if (!historyPushed) {
        if (Math.abs(e.clientX - dragState.startX) < 3 && Math.abs(e.clientY - dragState.startY) < 3) {
          return;
        }
        pushHistory();
        historyPushed = true;
      }
      const dxSec = (e.clientX - dragState.startX) / zoom;

      if (dragState.mode === 'move' && dragState.initialStarts) {
        const movingIds = new Set(Object.keys(dragState.initialStarts));
        const primaryInit = dragState.initialStarts[dragState.clipId] ?? 0;
        const rawPrimaryStart = primaryInit + dxSec;
        const snapStart = getSnapTime(rawPrimaryStart, movingIds);

        // Also check snapping the right edge of the primary clip
        const primaryClip = useEditorStore.getState().clips.find((c) => c.id === dragState.clipId);
        let finalStart = snapStart.time;
        let guide = snapStart.snappedTo;

        if (primaryClip && guide === null) {
          const snapEnd = getSnapTime(rawPrimaryStart + primaryClip.duration, movingIds);
          if (snapEnd.snappedTo !== null) {
            finalStart = Math.max(0, snapEnd.time - primaryClip.duration);
            guide = snapEnd.snappedTo;
          }
        }

        setSnapGuideTime(guide);
        const delta = finalStart - primaryInit;

        // Detect compatible target track, downward drag past last track (new audio track), or upward drag past top track (new text track)!
        let targetTrackId: string | undefined;
        let wantsNewAudioTrack = false;
        let wantsNewTextTrack = false;
        const isTextLike =
          primaryClip?.type === 'text' || primaryClip?.type === 'caption' || primaryClip?.type === 'sticker';
        if (movingIds.size === 1 && scrollRef.current && primaryClip) {
          const rect = scrollRef.current.getBoundingClientRect();
          const relY = e.clientY - rect.top + scrollRef.current.scrollTop - RULER_H;
          const totalTracksH = tracks.reduce((sum, tr) => sum + tr.height, 0);
          if (primaryClip.type === 'audio' && relY >= totalTracksH - 4) {
            wantsNewAudioTrack = true;
          } else if (isTextLike && relY < -2) {
            wantsNewTextTrack = true;
          } else if (relY >= 0) {
            let accY = 0;
            for (const tr of tracks) {
              if (relY >= accY && relY < accY + tr.height && !tr.locked) {
                const compat =
                  (primaryClip.type === 'audio' && tr.type === 'audio') ||
                  ((primaryClip.type === 'video' || primaryClip.type === 'image') && tr.type === 'video') ||
                  (isTextLike && tr.type === 'text');
                if (compat) targetTrackId = tr.id;
                break;
              }
              accY += tr.height;
            }
          }
        }

        if (wantsNewAudioTrack && primaryClip) {
          pendingNewTextDropRef.current = null;
          const nextPending = {
            clipId: primaryClip.id,
            startTime: Math.max(0, finalStart),
            duration: primaryClip.duration,
            name: primaryClip.name,
          };
          pendingNewAudioDropRef.current = nextPending;
          setPendingNewAudioDrop(nextPending);
          setDragTooltip({
            x: e.clientX,
            y: e.clientY - 34,
            text: `↓ Yeni Ses Katmanı • ${formatTimecode(nextPending.startTime, fps)}`,
          });
          return;
        }

        if (wantsNewTextTrack && primaryClip) {
          if (pendingNewAudioDropRef.current) {
            pendingNewAudioDropRef.current = null;
            setPendingNewAudioDrop(null);
          }
          const nextPending = {
            clipId: primaryClip.id,
            startTime: Math.max(0, finalStart),
            duration: primaryClip.duration,
            name: primaryClip.name,
          };
          pendingNewTextDropRef.current = nextPending;
          setDragTooltip({
            x: e.clientX,
            y: e.clientY - 34,
            text: `↑ Yeni Metin Katmanı • ${formatTimecode(nextPending.startTime, fps)}`,
          });
          return;
        }

        if (pendingNewAudioDropRef.current) {
          pendingNewAudioDropRef.current = null;
          setPendingNewAudioDrop(null);
        }
        if (pendingNewTextDropRef.current) {
          pendingNewTextDropRef.current = null;
        }

        moveClipsBatch(
          dragState.initialStarts,
          delta,
          dragState.clipId,
          targetTrackId,
          dragState.initialTrackSnapshot
        );
        const movedNow = useEditorStore.getState().clips.find((c) => c.id === dragState.clipId);
        setDragTooltip({
          x: e.clientX,
          y: e.clientY - 34,
          text: `Başlangıç: ${formatTimecode(movedNow ? movedNow.startTime : finalStart, fps)}`,
        });
      } else if (dragState.mode === 'trim-left') {
        const rawStart = (dragState.initialStart ?? 0) + dxSec;
        const snap = getSnapTime(rawStart, new Set([dragState.clipId]));
        setSnapGuideTime(snap.snappedTo);
        trimClipLeft(dragState.clipId, snap.time);
        const updated = useEditorStore.getState().clips.find((c) => c.id === dragState.clipId);
        if (updated) {
          setDragTooltip({
            x: e.clientX,
            y: e.clientY - 34,
            text: `Süre: ${updated.duration.toFixed(2)}s`,
          });
        }
      } else if (dragState.mode === 'trim-right') {
        const initStart = dragState.initialStart ?? 0;
        const rawEnd = initStart + (dragState.initialDuration ?? 1) + dxSec;
        const snap = getSnapTime(rawEnd, new Set([dragState.clipId]));
        setSnapGuideTime(snap.snappedTo);
        const nextDur = Math.max(0.1, snap.time - initStart);
        trimClipRight(dragState.clipId, nextDur);
        const updated = useEditorStore.getState().clips.find((c) => c.id === dragState.clipId);
        if (updated) {
          setDragTooltip({
            x: e.clientX,
            y: e.clientY - 34,
            text: `Süre: ${updated.duration.toFixed(2)}s`,
          });
        }
      } else if (dragState.mode === 'fade-in') {
        const target = useEditorStore.getState().clips.find((c) => c.id === dragState.clipId);
        if (target) {
          const maxFade = Math.max(0, target.duration - target.audio.fadeOut - 0.05);
          const nextFade = Math.round(clamp((dragState.initialFade ?? 0) + dxSec, 0, maxFade) * 100) / 100;
          useEditorStore.getState().updateClip(target.id, (c) => ({
            ...c,
            audio: { ...c.audio, fadeIn: nextFade },
          }));
          setDragTooltip({ x: e.clientX, y: e.clientY - 34, text: `Fade In: ${nextFade.toFixed(2)} sn` });
        }
      } else if (dragState.mode === 'fade-out') {
        const target = useEditorStore.getState().clips.find((c) => c.id === dragState.clipId);
        if (target) {
          const maxFade = Math.max(0, target.duration - target.audio.fadeIn - 0.05);
          const nextFade = Math.round(clamp((dragState.initialFade ?? 0) - dxSec, 0, maxFade) * 100) / 100;
          useEditorStore.getState().updateClip(target.id, (c) => ({
            ...c,
            audio: { ...c.audio, fadeOut: nextFade },
          }));
          setDragTooltip({ x: e.clientX, y: e.clientY - 34, text: `Fade Out: ${nextFade.toFixed(2)} sn` });
        }
      }
    };

    const handleMouseUp = () => {
      if (dragState.mode === 'marquee' && marquee) {
        const minX = Math.min(marquee.x1, marquee.x2);
        const maxX = Math.max(marquee.x1, marquee.x2);
        const minY = Math.min(marquee.y1, marquee.y2);
        const maxY = Math.max(marquee.y1, marquee.y2);
        if (maxX - minX > 6 || maxY - minY > 6) {
          const hitIds: string[] = [];
          let accY = RULER_H;
          for (const tr of tracks) {
            const trTop = accY;
            const trBottom = accY + tr.height;
            if (trBottom >= minY && trTop <= maxY) {
              for (const c of clips) {
                if (c.trackId !== tr.id) continue;
                const cx1 = c.startTime * zoom;
                const cx2 = (c.startTime + c.duration) * zoom;
                if (cx2 >= minX && cx1 <= maxX) {
                  hitIds.push(c.id);
                }
              }
            }
            accY += tr.height;
          }
          setSelectedClipIds(hitIds);
        }
      }

      // If an audio clip was dragged down below the last track, create a brand-new audio track and place it there!
      const pendingAudio = pendingNewAudioDropRef.current;
      const pendingText = pendingNewTextDropRef.current;
      if (dragState.mode === 'move' && pendingAudio) {
        pendingNewAudioDropRef.current = null;
        setPendingNewAudioDrop(null);
        // First restore static clips on original track if any shifted earlier in the drag
        if (dragState.initialTrackSnapshot) {
          const snap = dragState.initialTrackSnapshot;
          useEditorStore.setState((s) => ({
            clips: s.clips.map((c) =>
              c.id !== pendingAudio.clipId && snap[c.id]
                ? { ...c, startTime: snap[c.id].startTime, trackId: snap[c.id].trackId }
                : c
            ),
          }));
        }
        moveClipToNewAudioTrack(pendingAudio.clipId, pendingAudio.startTime, false);
        if (useEditorStore.getState().rippleMode && dragState.initialTrackId) {
          compactTrackGaps(dragState.initialTrackId, false);
        }
        requestAnimationFrame(() => {
          if (scrollRef.current) {
            scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
          }
        });
      } else if (dragState.mode === 'move' && pendingText) {
        pendingNewTextDropRef.current = null;
        if (dragState.initialTrackSnapshot) {
          const snap = dragState.initialTrackSnapshot;
          useEditorStore.setState((s) => ({
            clips: s.clips.map((c) =>
              c.id !== pendingText.clipId && snap[c.id]
                ? { ...c, startTime: snap[c.id].startTime, trackId: snap[c.id].trackId }
                : c
            ),
          }));
        }
        moveClipToNewTextTrack(pendingText.clipId, pendingText.startTime, false);
        requestAnimationFrame(() => {
          if (scrollRef.current) {
            scrollRef.current.scrollTop = 0;
          }
        });
      } else {
        // Auto-close gaps when Ripple Mode (Otomatik Boşluk Kapatma) is enabled after trim or move!
        const liveState = useEditorStore.getState();
        if (
          liveState.rippleMode &&
          (dragState.mode === 'move' || dragState.mode === 'trim-left' || dragState.mode === 'trim-right') &&
          dragState.clipId
        ) {
          const updatedClip = liveState.clips.find((c) => c.id === dragState.clipId);
          const tracksToCompact = new Set<string>();
          if (dragState.initialTrackId) tracksToCompact.add(dragState.initialTrackId);
          if (updatedClip?.trackId) tracksToCompact.add(updatedClip.trackId);
          for (const tid of tracksToCompact) {
            compactTrackGaps(tid, false);
          }
        }
      }

      setMarquee(null);
      setSnapGuideTime(null);
      setDragTooltip(null);
      setDragState(null);
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [dragState, zoom, tracks, clips, fps, marquee, getSnapTime, moveClipsBatch, moveClipToNewAudioTrack, moveClipToNewTextTrack, compactTrackGaps, trimClipLeft, trimClipRight, setCurrentTime, setSelectedClipIds, scrollTimelineTo]);

  const startScrubAtEvent = (e: React.MouseEvent) => {
    if (!scrollRef.current) return;
    setIsPlaying(false);
    const rect = scrollRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left + scrollRef.current.scrollLeft;
    setCurrentTime(Math.max(0, x / zoom));
    setDragState({ mode: 'scrub', startX: e.clientX, startY: e.clientY });
  };

  // Ctrl + Mouse Wheel smooth zoom & Shift + Mouse Wheel horizontal scroll (CapCut Web style)
  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.15 : 0.87;
      setZoom(Math.round(zoom * factor));
    } else if (e.shiftKey && Math.abs(e.deltaY) > 0 && scrollRef.current) {
      e.preventDefault();
      scrollTimelineBy(e.deltaY);
    }
  };

  const handleFitZoom = () => {
    if (!scrollRef.current) return;
    const availW = Math.max(400, scrollRef.current.clientWidth - 40);
    const dur = Math.max(5, getTotalDuration() + 2);
    setZoom(clamp(Math.floor(availW / dur), 14, 260));
  };

  const getTrackSeams = useCallback(
    (trackId: string): SeamDescriptor[] => {
      const sorted = clips
        .filter((c) => c.trackId === trackId && (c.type === 'video' || c.type === 'image') && !c.disabled)
        .sort((a, b) => a.startTime - b.startTime);
      const out: SeamDescriptor[] = [];
      for (let i = 0; i < sorted.length - 1; i++) {
        const leftClip = sorted[i];
        const rightClip = sorted[i + 1];
        if (Math.abs(leftClip.startTime + leftClip.duration - rightClip.startTime) <= 0.08) {
          out.push({
            key: `${leftClip.id}__${rightClip.id}`,
            trackId,
            leftClip,
            rightClip,
            cutTime: rightClip.startTime,
          });
        }
      }
      return out;
    },
    [clips]
  );

  // Drop effect, transition, media, or built-in SFX directly from LeftSidebar onto a specific timeline track & time!
  const handleLaneDrop = async (e: React.DragEvent<HTMLDivElement>, trackId: string, trackType: string) => {
    const effectJson = e.dataTransfer.getData('application/x-cutforge-effect');
    if (effectJson && scrollRef.current) {
      e.preventDefault();
      e.stopPropagation();
      setDragOverEffectClipId(null);
      try {
        const parsed = JSON.parse(effectJson) as { id: string; name: string };
        if (!parsed?.id) return;
        const rect = scrollRef.current.getBoundingClientRect();
        const dropX = e.clientX - rect.left + scrollRef.current.scrollLeft;
        const dropTime = Math.max(0, dropX / zoom);
        const targetClip = clips.find(
          (c) =>
            c.trackId === trackId &&
            (c.type === 'video' || c.type === 'image') &&
            dropTime >= c.startTime &&
            dropTime <= c.startTime + c.duration
        );
        if (targetClip) {
          setSelectedClipId(targetClip.id);
          addClipEffect(targetClip.id, parsed.id, parsed.name);
        } else {
          notify('Efekt eklemek için bir video veya görsel klibin üzerine bırakın.', 'info');
        }
      } catch {
        // ignore malformed payload
      }
      return;
    }

    const transJson = e.dataTransfer.getData('application/x-cutforge-transition');
    if (transJson && scrollRef.current) {
      e.preventDefault();
      e.stopPropagation();
      setIsDraggingTransition(false);
      setDragOverSeamKey(null);

      try {
        const parsed = JSON.parse(transJson) as { id: string; name: string; duration: number };
        if (!parsed?.id) return;
        const rect = scrollRef.current.getBoundingClientRect();
        const dropX = e.clientX - rect.left + scrollRef.current.scrollLeft;
        const dropTime = Math.max(0, dropX / zoom);

        // 1. Check nearest seam on this track (within 64px) -> true A->B seam transition!
        const seams = getTrackSeams(trackId);
        let bestSeam: SeamDescriptor | null = null;
        let bestDist = 64;
        for (const s of seams) {
          const dist = Math.abs(s.cutTime * zoom - dropX);
          if (dist < bestDist) {
            bestDist = dist;
            bestSeam = s;
          }
        }
        if (bestSeam) {
          applySeamTransition(bestSeam.leftClip.id, bestSeam.rightClip.id, {
            id: parsed.id,
            name: parsed.name,
            duration: parsed.duration || 0.7,
            mode: 'seam',
          });
          if (!useEditorStore.getState().isPlaying) {
            setCurrentTime(bestSeam.cutTime);
          }
          return;
        }

        // 2. Fallback: dropped onto a single visual clip (left half = Fade In, right half = Fade Out)
        const targetClip = clips.find(
          (c) =>
            c.trackId === trackId &&
            (c.type === 'video' || c.type === 'image') &&
            dropTime >= c.startTime &&
            dropTime <= c.startTime + c.duration
        );
        if (targetClip) {
          const isLeftHalf = dropTime < targetClip.startTime + targetClip.duration / 2;
          const dur = Math.min(targetClip.duration * 0.48, Math.max(0.2, Number(parsed.duration || 0.7)));
          updateClip(
            targetClip.id,
            (c) =>
              isLeftHalf
                ? { ...c, transitionIn: { id: parsed.id, name: parsed.name, duration: dur, mode: 'edge' } }
                : { ...c, transitionOut: { id: parsed.id, name: parsed.name, duration: dur, mode: 'edge' } },
            true
          );
          notify(
            `"${parsed.name}" klibin ${isLeftHalf ? 'girişine' : 'çıkışına'} eklendi!`,
            'success'
          );
        } else {
          notify('Geçiş eklemek için iki video klibin arasına veya bir klibin üzerine bırakın.', 'info');
        }
      } catch {
        // ignore malformed drag payload
      }
      return;
    }

    const sfxId = e.dataTransfer.getData('application/x-cutforge-sfx');
    if (sfxId && scrollRef.current) {
      e.preventDefault();
      e.stopPropagation();
      const preset = SFX_LIBRARY.find((p) => p.id === sfxId);
      if (!preset) return;
      const rect = scrollRef.current.getBoundingClientRect();
      const rawDropTime = Math.max(0, (e.clientX - rect.left + scrollRef.current.scrollLeft) / zoom);
      const dropTime = getSnapTime(rawDropTime, new Set()).time;
      const targetAudioTrack = trackType === 'audio' ? trackId : undefined;
      const existing = useEditorStore.getState().mediaAssets.find((a) => a.id === `sfx_${preset.id}`);
      if (existing) {
        addAssetToTimeline(existing, dropTime, targetAudioTrack);
        notify(`"${preset.name}" eklendi!`, 'success');
        return;
      }
      try {
        if (window.cutforge?.materializeSfx) {
          const probed = await window.cutforge.materializeSfx(preset.id);
          const asset = { id: `sfx_${preset.id}`, ...probed };
          addMediaAssets([asset]);
          addAssetToTimeline(asset, dropTime, targetAudioTrack);
        } else {
          const gen = synthesizeSfxWav(preset.id, 44100);
          const copy = new Uint8Array(gen.wavBytes.byteLength);
          copy.set(gen.wavBytes);
          const url = URL.createObjectURL(new Blob([copy.buffer], { type: 'audio/wav' }));
          const asset = {
            id: `sfx_${preset.id}`,
            name: preset.name,
            type: 'audio' as const,
            filePath: `${preset.id}.wav`,
            url,
            duration: gen.duration,
            size: copy.byteLength,
            hasAudio: true,
            waveform: gen.waveform,
          };
          addMediaAssets([asset]);
          addAssetToTimeline(asset, dropTime, targetAudioTrack);
        }
        notify(`"${preset.name}" ses katmanına bırakıldı!`, 'success');
      } catch (err) {
        notify(`Ses efekti eklenemedi: ${String(err)}`, 'error');
      }
      return;
    }

    const probeExternalFiles = async (fileList: FileList): Promise<MediaAsset[]> => {
      const files = Array.from(fileList || []);
      const loaded: MediaAsset[] = [];
      for (const file of files) {
        if (window.cutforge?.getPathForFile) {
          try {
            const fullPath = window.cutforge.getPathForFile(file);
            if (fullPath) {
              const info = await window.cutforge.probeMedia(fullPath);
              loaded.push({ id: createId('media'), ...info });
            }
          } catch (err) {
            notify(`Dosya okunamadı (${file.name}): ${err instanceof Error ? err.message : String(err)}`, 'error');
          }
        } else {
          const url = URL.createObjectURL(file);
          const ext = file.name.toLowerCase();
          const isAudio = file.type.startsWith('audio') || /\.(mp3|wav|m4a|aac|ogg|flac|opus|wma)$/.test(ext);
          const type = isAudio ? 'audio' : file.type.startsWith('video') ? 'video' : 'image';
          loaded.push({
            id: createId('media'),
            name: file.name,
            type,
            filePath: file.name,
            url,
            duration: 5,
            size: file.size,
            hasAudio: type !== 'image',
          });
        }
      }
      return loaded;
    };

    const assetId = e.dataTransfer.getData('application/x-cutforge-asset');
    if (assetId) {
      e.preventDefault();
      e.stopPropagation();
      const asset = mediaAssets.find((a) => a.id === assetId);
      if (!asset || !scrollRef.current) return;
      const compat =
        (asset.type === 'audio' && trackType === 'audio') ||
        ((asset.type === 'video' || asset.type === 'image') && trackType === 'video');
      const rect = scrollRef.current.getBoundingClientRect();
      const rawDropTime = Math.max(0, (e.clientX - rect.left + scrollRef.current.scrollLeft) / zoom);
      const dropTime = getSnapTime(rawDropTime, new Set()).time;
      addAssetToTimeline(asset, dropTime, compat ? trackId : undefined);
      return;
    }

    // Direct drag-and-drop from Windows Explorer onto any timeline lane!
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0 && scrollRef.current) {
      e.preventDefault();
      e.stopPropagation();
      const rect = scrollRef.current.getBoundingClientRect();
      const rawDropTime = Math.max(0, (e.clientX - rect.left + scrollRef.current.scrollLeft) / zoom);
      let cursor = getSnapTime(rawDropTime, new Set()).time;
      const loaded = await probeExternalFiles(e.dataTransfer.files);
      if (loaded.length > 0) {
        addMediaAssets(loaded);
        for (const asset of loaded) {
          const compat =
            (asset.type === 'audio' && trackType === 'audio') ||
            ((asset.type === 'video' || asset.type === 'image') && trackType === 'video');
          addAssetToTimeline(asset, cursor, compat ? trackId : undefined);
          cursor += asset.type === 'image' ? 5 : Math.max(0.5, asset.duration || 5);
          if (asset.type === 'video' && window.cutforge?.extractFilmstrip) {
            window.cutforge.extractFilmstrip(asset.filePath, asset.duration, 8).then((thumbs) => {
              if (thumbs.length > 0) {
                useEditorStore.getState().updateMediaAssetThumbnails(asset.id, thumbs);
              }
            });
          }
        }
        notify(`${loaded.length} dosya doğrudan zaman çizelgesine eklendi!`, 'success');
      }
    }
  };

  // CapCut-style bottom drop lane: dropping an audio asset, SFX, or external MP3/WAV here ALWAYS creates a fresh audio track row below!
  const handleNewAudioZoneDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    setDragOverNewAudioZone(false);
    if (!scrollRef.current) return;
    const rect = scrollRef.current.getBoundingClientRect();
    const rawDropTime = Math.max(0, (e.clientX - rect.left + scrollRef.current.scrollLeft) / zoom);
    const dropTime = getSnapTime(rawDropTime, new Set()).time;

    const sfxId = e.dataTransfer.getData('application/x-cutforge-sfx');
    if (sfxId) {
      e.preventDefault();
      e.stopPropagation();
      const preset = SFX_LIBRARY.find((p) => p.id === sfxId);
      if (!preset) return;
      const existing = useEditorStore.getState().mediaAssets.find((a) => a.id === `sfx_${preset.id}`);
      if (existing) {
        addAssetToTimeline(existing, dropTime, '__NEW_AUDIO_TRACK__');
        requestAnimationFrame(() => {
          if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
        });
        return;
      }
      try {
        if (window.cutforge?.materializeSfx) {
          const probed = await window.cutforge.materializeSfx(preset.id);
          const asset = { id: `sfx_${preset.id}`, ...probed };
          addMediaAssets([asset]);
          addAssetToTimeline(asset, dropTime, '__NEW_AUDIO_TRACK__');
        } else {
          const gen = synthesizeSfxWav(preset.id, 44100);
          const copy = new Uint8Array(gen.wavBytes.byteLength);
          copy.set(gen.wavBytes);
          const url = URL.createObjectURL(new Blob([copy.buffer], { type: 'audio/wav' }));
          const asset = {
            id: `sfx_${preset.id}`,
            name: preset.name,
            type: 'audio' as const,
            filePath: `${preset.id}.wav`,
            url,
            duration: gen.duration,
            size: copy.byteLength,
            hasAudio: true,
            waveform: gen.waveform,
          };
          addMediaAssets([asset]);
          addAssetToTimeline(asset, dropTime, '__NEW_AUDIO_TRACK__');
        }
        requestAnimationFrame(() => {
          if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
        });
      } catch (err) {
        notify(`Ses efekti eklenemedi: ${String(err)}`, 'error');
      }
      return;
    }

    const assetId = e.dataTransfer.getData('application/x-cutforge-asset');
    if (assetId) {
      e.preventDefault();
      e.stopPropagation();
      const asset = mediaAssets.find((a) => a.id === assetId);
      if (!asset) return;
      if (asset.type === 'audio') {
        addAssetToTimeline(asset, dropTime, '__NEW_AUDIO_TRACK__');
        requestAnimationFrame(() => {
          if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
        });
      } else {
        addAssetToTimeline(asset, dropTime);
      }
      return;
    }

    // External OS audio files dropped directly onto "+ Yeni Ses Katmanı" lane
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      e.preventDefault();
      e.stopPropagation();
      const files = Array.from(e.dataTransfer.files);
      const loaded: MediaAsset[] = [];
      for (const file of files) {
        if (window.cutforge?.getPathForFile) {
          try {
            const fullPath = window.cutforge.getPathForFile(file);
            if (fullPath) {
              const info = await window.cutforge.probeMedia(fullPath);
              loaded.push({ id: createId('media'), ...info });
            }
          } catch (err) {
            notify(`Dosya okunamadı (${file.name}): ${err instanceof Error ? err.message : String(err)}`, 'error');
          }
        }
      }
      if (loaded.length > 0) {
        addMediaAssets(loaded);
        let cursor = dropTime;
        for (const asset of loaded) {
          addAssetToTimeline(asset, cursor, asset.type === 'audio' ? '__NEW_AUDIO_TRACK__' : undefined);
          cursor += Math.max(0.5, asset.duration || 5);
        }
        requestAnimationFrame(() => {
          if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
        });
        notify(`${loaded.length} dosya yeni ses katmanına eklendi!`, 'success');
      }
    }
  };

  // Ruler ticks
  const tickStep = zoom >= 140 ? 1 : zoom >= 65 ? 2 : zoom >= 30 ? 5 : 10;
  const subDivisions = zoom >= 90 ? 5 : 2;
  const ticks: number[] = [];
  for (let t = 0; t <= totalDuration; t += tickStep) {
    ticks.push(t);
  }

  return (
    <section
      style={{
        height: timelineHeight,
        display: 'flex',
        flexDirection: 'column',
        background: 'var(--bg-topbar)',
        flexShrink: 0,
        position: 'relative',
      }}
    >
      {/* Draggable Top Resize Bar */}
      <div
        title="Zaman çizelgesi yüksekliğini ayarla"
        onMouseDown={(e) => {
          e.preventDefault();
          setDragState({
            mode: 'resize-height',
            startX: e.clientX,
            startY: e.clientY,
            initialHeight: timelineHeight,
          });
        }}
        style={{
          height: 5,
          cursor: 'ns-resize',
          background: '#161920',
          borderTop: '1px solid #232834',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <div style={{ width: 42, height: 2, borderRadius: 2, background: '#363d4f' }} />
      </div>

      {/* CapCut Web+ Direct Editing Toolbar */}
      <div
        style={{
          height: 38,
          borderBottom: '1px solid var(--border-subtle)',
          padding: '0 10px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          background: '#14171d',
          gap: 8,
          overflowX: 'auto',
        }}
      >
        {/* Left: Core Direct Clip Actions */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 3, flexShrink: 0 }}>
          <button
            className={`btn-icon ${toolMode === 'select' ? 'active' : ''}`}
            title="Seçim Aracı (V)"
            onClick={() => setToolMode('select')}
          >
            <MousePointer2 size={14} />
          </button>
          <button
            className={`btn-icon ${toolMode === 'blade' ? 'active' : ''}`}
            title="Jilet / Tıklayarak Böl Aracı (B)"
            onClick={() => setToolMode('blade')}
          >
            <Scissors size={14} />
          </button>

          <div className="tl-sep" />

          <button
            className="btn-secondary"
            style={{ padding: '4px 9px', fontSize: 11 }}
            title="Oynatma Çubuğundan Böl (Ctrl+B)"
            onClick={() => splitClipAtPlayhead()}
          >
            <Scissors size={12} /> Böl
          </button>
          <button
            className="btn-icon"
            title="Soldakini Sil / Kırp (Q)"
            disabled={!selectedClip}
            onClick={() => trimStartToPlayhead()}
          >
            <ArrowLeftToLine size={14} />
          </button>
          <button
            className="btn-icon"
            title="Sağdakini Sil / Kırp (W)"
            disabled={!selectedClip}
            onClick={() => trimEndToPlayhead()}
          >
            <ArrowRightToLine size={14} />
          </button>

          <div className="tl-sep" />

          <button
            className="btn-icon"
            title="Birleştir / Grupla (Ctrl+G) — 2+ klip seçin veya yan yana klipleri birleştirin"
            disabled={!selectedClip}
            onClick={() => mergeClips()}
          >
            <Group size={14} />
          </button>
          <button
            className={`btn-icon ${selectedClip?.reversed ? 'active' : ''}`}
            title="Ters Çevir / Geri Oynat (R)"
            disabled={!selectedClip || (selectedClip.type !== 'video' && selectedClip.type !== 'audio')}
            onClick={() => toggleClipReverse()}
          >
            <RotateCcw size={14} />
          </button>
          <button
            className={`btn-icon ${selectedClip?.transform.flipH ? 'active' : ''}`}
            title="Yatay Aynala / Mirror (H)"
            disabled={!selectedClip || selectedClip.type === 'audio'}
            onClick={() => toggleClipFlipH()}
          >
            <FlipHorizontal2 size={14} />
          </button>
          <button
            className={`btn-icon ${selectedClip?.transform.flipV ? 'active' : ''}`}
            title="Dikey Çevir"
            disabled={!selectedClip || selectedClip.type === 'audio'}
            onClick={() => toggleClipFlipV()}
          >
            <FlipVertical2 size={14} />
          </button>
          <button
            className="btn-icon"
            title="90° Sağa Döndür"
            disabled={!selectedClip || selectedClip.type === 'audio'}
            onClick={() => rotateClip90()}
          >
            <RotateCw size={14} />
          </button>
          <button
            className={`btn-icon ${selectedClip?.frozen ? 'active' : ''}`}
            title="Kareyi Dondur (Freeze Frame)"
            disabled={!selectedClip || selectedClip.type !== 'video'}
            onClick={() => freezeFrameAtPlayhead()}
          >
            <Snowflake size={14} />
          </button>

          {/* Quick Speed Popover */}
          <div style={{ position: 'relative' }}>
            <button
              className={`btn-icon ${selectedClip && selectedClip.speed !== 1 ? 'active' : ''}`}
              title="Oynatma Hızı"
              disabled={!selectedClip || (selectedClip.type !== 'video' && selectedClip.type !== 'audio')}
              onClick={() => setSpeedMenuOpen((v) => !v)}
            >
              <Gauge size={14} />
            </button>
            {speedMenuOpen && selectedClip && (
              <div
                onMouseLeave={() => setSpeedMenuOpen(false)}
                style={{
                  position: 'absolute',
                  bottom: 32,
                  left: 0,
                  background: 'var(--bg-panel)',
                  border: '1px solid var(--border-strong)',
                  borderRadius: 8,
                  padding: 4,
                  display: 'flex',
                  gap: 3,
                  zIndex: 400,
                  boxShadow: '0 10px 28px rgba(0,0,0,0.6)',
                }}
              >
                {[0.25, 0.5, 1, 1.5, 2, 3, 4].map((sp) => (
                  <button
                    key={sp}
                    className="btn-secondary"
                    style={{
                      padding: '3px 7px',
                      fontSize: 10,
                      borderColor: Math.abs(selectedClip.speed - sp) < 0.01 ? 'var(--accent)' : undefined,
                      color: Math.abs(selectedClip.speed - sp) < 0.01 ? 'var(--accent)' : undefined,
                    }}
                    onClick={() => {
                      setClipSpeed(selectedClip.id, sp);
                      setSpeedMenuOpen(false);
                    }}
                  >
                    {sp}x
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            className="btn-icon"
            title="Sesi Ayır (Extract Audio)"
            disabled={!selectedClip || selectedClip.type !== 'video'}
            onClick={() => extractAudioFromClip()}
          >
            <Music size={14} />
          </button>
          <button
            className={`btn-icon ${selectedClip?.audio.muted ? 'active' : ''}`}
            title="Klip Sesini Kapat / Aç (M)"
            disabled={!selectedClip || (selectedClip.type !== 'video' && selectedClip.type !== 'audio')}
            onClick={() => toggleClipMute()}
          >
            {selectedClip?.audio.muted ? <VolumeX size={14} color="#ff6b7a" /> : <Volume2 size={14} />}
          </button>

          <div className="tl-sep" />

          <button
            className="btn-icon"
            title="Çoğalt (Ctrl+D)"
            disabled={!selectedClip}
            onClick={() => duplicateClip()}
          >
            <Copy size={14} />
          </button>
          <button
            className="btn-icon"
            title="Sil (Delete)"
            disabled={selectedClipIds.length === 0}
            onClick={() => deleteClips()}
            style={{ color: selectedClipIds.length > 0 ? '#ff6b7a' : undefined }}
          >
            <Trash2 size={14} />
          </button>
        </div>

        {/* Center: Add Track Quick Buttons */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0 }}>
          <button className="btn-secondary" style={{ padding: '3px 7px', fontSize: 10 }} onClick={() => addTrack('video')}>
            <Plus size={11} /> Video
          </button>
          <button className="btn-secondary" style={{ padding: '3px 7px', fontSize: 10 }} onClick={() => addTrack('audio')}>
            <Plus size={11} /> Ses
          </button>
          <button className="btn-secondary" style={{ padding: '3px 7px', fontSize: 10 }} onClick={() => addTrack('text')}>
            <Plus size={11} /> Metin
          </button>
          <button
            className="btn-secondary"
            title="Zaman çizelgesindeki videoları tarayıp tek tıkla Türkçe altyazı oluştur (arka planda çalışabilir)"
            style={{
              padding: '3px 8px',
              fontSize: 10,
              borderColor: 'rgba(255, 214, 10, 0.45)',
              color: '#ffe066',
              background: 'rgba(255, 214, 10, 0.1)',
            }}
            onClick={() => {
              const st = useEditorStore.getState();
              if (st.bgCaption.status === 'running') {
                st.restoreCaptionModal();
                return;
              }
              const hasMedia = st.clips.some((c) => c.type === 'video' || c.type === 'audio');
              if (!hasMedia) {
                st.notify('Önce zaman çizelgesine video veya ses klibi ekleyin.', 'info');
                return;
              }
              st.setCaptionModalClipId('__ALL_TIMELINE__');
            }}
          >
            <Captions size={11} color="#ffd60a" /> Altyazı (AI)
          </button>
          {(() => {
            const hasCaptions = clips.some((c) => c.type === 'caption');
            if (!hasCaptions) return null;
            const hasUnmutedVideo = clips.some(
              (c) => c.type === 'video' && !c.disabled && !c.audio?.muted
            );
            const missingScope = hasUnmutedVideo ? 'videos_only' : 'audio_only';
            const missingTargets = collectMissingCaptionTargets(
              clips,
              tracks,
              mediaAssets,
              missingScope
            );
            if (missingTargets.length === 0) return null;
            return (
              <button
                className="btn-secondary"
                title={`Mevcut altyazılara dokunmadan eksik ${missingTargets.length} klibi tara ve altyazı ekle (Ctrl+Z ile geri alınabilir)`}
                style={{
                  padding: '3px 8px',
                  fontSize: 10,
                  borderColor: 'rgba(16, 185, 129, 0.5)',
                  color: '#6ee7b7',
                  background: 'rgba(16, 185, 129, 0.12)',
                }}
                onClick={() => {
                  const st = useEditorStore.getState();
                  if (st.bgCaption.status === 'running') {
                    st.restoreCaptionModal();
                    return;
                  }
                  st.setCaptionModalClipId('__MISSING_CAPTIONS__');
                }}
              >
                <Sparkles size={10} color="#34d399" /> Eksikleri Tamamla ({missingTargets.length})
              </button>
            );
          })()}
          {clips.some((c) => c.type === 'caption') && (
            <button
              className="btn-secondary"
              title="Zaman çizelgesindeki tüm otomatik altyazıları tek tıkla temizle (Ctrl+Z ile geri alınabilir)"
              style={{
                padding: '3px 7px',
                fontSize: 10,
                borderColor: 'rgba(255, 107, 122, 0.4)',
                color: '#ff9aa6',
                background: 'rgba(255, 77, 109, 0.08)',
              }}
              onClick={() => useEditorStore.getState().clearAllCaptions()}
            >
              <Trash2 size={10} /> Altyazıları Sil
            </button>
          )}
        </div>

        {/* Right: Marker, Snap, Ripple, Fit & Zoom Controls */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
          <button
            className="btn-icon"
            title="Yer İmi / Sahne İşareti Ekle (Shift+M)"
            onClick={() => addMarker()}
            style={{ color: '#f59e0b' }}
          >
            <Bookmark size={14} />
          </button>
          <button
            className={`btn-secondary ${snapEnabled ? 'active' : ''}`}
            title={
              snapEnabled
                ? 'Otomatik Hizalama (Mıknatıs) AÇIK — Klipler ve oynatma çubuğu kenarlara manyetik olarak yapışır'
                : 'Otomatik Hizalama (Mıknatıs) KAPALI — Açmak için tıklayın'
            }
            onClick={() => setSnapEnabled(!snapEnabled)}
            style={{
              padding: '3px 7px',
              fontSize: 10,
              gap: 4,
              background: snapEnabled ? 'var(--accent-soft)' : undefined,
              borderColor: snapEnabled ? 'var(--accent)' : undefined,
              color: snapEnabled ? 'var(--accent)' : 'var(--text-secondary)',
            }}
          >
            <Magnet size={12} /> Hizala
          </button>
          <button
            className={`btn-secondary ${rippleMode ? 'active' : ''}`}
            title={
              rippleMode
                ? 'Otomatik Boşluk Kapatma AÇIK — Silme, kırpma ve taşıma sonrası boşluklar otomatik kapanır'
                : 'Otomatik Boşluk Kapatma KAPALI — Açıldığında ana katmandaki boşlukları kapatır'
            }
            onClick={() => setRippleMode(!rippleMode)}
            style={{
              padding: '3px 7px',
              fontSize: 10,
              gap: 4,
              background: rippleMode ? 'rgba(16, 185, 129, 0.2)' : undefined,
              borderColor: rippleMode ? '#10b981' : undefined,
              color: rippleMode ? '#34d399' : 'var(--text-secondary)',
            }}
          >
            <FoldHorizontal size={12} /> Boşluk Kapat
          </button>

          <div className="tl-sep" />

          <button className="btn-icon" title="Zaman Çizelgesini Ekrana Sığdır" onClick={handleFitZoom}>
            <Maximize2 size={13} />
          </button>
          <button className="btn-icon" title="Uzaklaştır" onClick={() => setZoom(zoom - 16)}>
            <ZoomOut size={14} />
          </button>
          <input
            type="range"
            min={14}
            max={280}
            value={zoom}
            onChange={(e) => setZoom(Number(e.target.value))}
            style={{ width: 84 }}
          />
          <button className="btn-icon" title="Yakınlaştır" onClick={() => setZoom(zoom + 16)}>
            <ZoomIn size={14} />
          </button>
        </div>
      </div>

      {/* Tracks & Scrollable Timeline Body */}
      <div style={{ flex: 1, display: 'flex', minHeight: 0, overflow: 'hidden' }}>
        {/* Left Track Headers Column */}
        <div
          style={{
            width: TRACK_HEADER_W,
            flexShrink: 0,
            borderRight: '1px solid var(--border-subtle)',
            background: '#13151a',
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          <div
            style={{
              height: RULER_H,
              borderBottom: '1px solid var(--border-subtle)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '0 10px',
              fontSize: 10,
              color: 'var(--text-muted)',
              fontWeight: 700,
              letterSpacing: '0.4px',
            }}
          >
            <span>KATMANLAR</span>
            {selectedClipIds.length > 1 && (
              <span style={{ color: 'var(--accent)', fontSize: 9 }}>{selectedClipIds.length} seçili</span>
            )}
          </div>
          <div ref={headerScrollRef} style={{ flex: 1, overflowY: 'hidden' }}>
            {tracks.map((track) => (
              <div
                key={track.id}
                style={{
                  height: track.height,
                  borderBottom: '1px solid #1d212a',
                  padding: '0 8px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 4,
                  background: track.id === 'track_video_1' ? 'var(--accent-soft)' : 'transparent',
                }}
              >
                <span
                  title={track.name}
                  style={{
                    fontSize: 11,
                    fontWeight: 600,
                    color: track.hidden ? '#596170' : '#c6cdd9',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {track.name}
                </span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                  <button
                    className="btn-icon"
                    style={{ width: 22, height: 22 }}
                    title={track.muted ? 'Sesi Aç' : 'Sessize Al'}
                    onClick={() => toggleTrackMute(track.id)}
                  >
                    {track.muted ? <VolumeX size={12} color="#ff6b7a" /> : <Volume2 size={12} />}
                  </button>
                  {track.type !== 'audio' && (
                    <button
                      className="btn-icon"
                      style={{ width: 22, height: 22 }}
                      title={track.hidden ? 'Göster' : 'Gizle'}
                      onClick={() => toggleTrackHidden(track.id)}
                    >
                      {track.hidden ? <EyeOff size={12} color="#ff6b7a" /> : <Eye size={12} />}
                    </button>
                  )}
                  <button
                    className="btn-icon"
                    style={{ width: 22, height: 22 }}
                    title={track.locked ? 'Kilidi Aç' : 'Kilitle'}
                    onClick={() => toggleTrackLock(track.id)}
                  >
                    {track.locked ? <Lock size={12} color="#f59e0b" /> : <Unlock size={12} />}
                  </button>
                  {track.id !== 'track_video_1' &&
                    track.id !== 'track_audio_1' &&
                    track.id !== 'track_text_1' &&
                    !clips.some((c) => c.trackId === track.id) && (
                      <button
                        className="btn-icon"
                        style={{ width: 18, height: 20, color: 'var(--text-secondary)' }}
                        title="Boş katmanı kaldır"
                        onClick={() => removeTrack(track.id)}
                      >
                        <X size={11} />
                      </button>
                    )}
                </div>
              </div>
            ))}

            {/* Aligned Bottom + Yeni Ses Katmanı Header Row */}
            <button
              type="button"
              onClick={() => {
                addTrack('audio');
                requestAnimationFrame(() => {
                  if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
                });
              }}
              title="Yeni ses katmanı oluştur (veya bir ses dosyasını alt satıra sürükleyip bırakın)"
              style={{
                width: '100%',
                height: 46,
                border: 'none',
                borderBottom: '1px dashed #222a36',
                background:
                  dragOverNewAudioZone || pendingNewAudioDrop
                    ? 'rgba(16, 185, 129, 0.16)'
                    : 'rgba(16, 185, 129, 0.03)',
                color: dragOverNewAudioZone || pendingNewAudioDrop ? '#34d399' : '#6c798c',
                padding: '0 10px',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                fontSize: 10.5,
                fontWeight: 700,
                cursor: 'pointer',
                textAlign: 'left',
                transition: 'background 0.12s, color 0.12s',
              }}
            >
              <Plus size={12} color="#10b981" />
              <span>Yeni Ses Katmanı</span>
            </button>
          </div>
        </div>

        {/* Right Scrollable Tracks & Playhead */}
        <div
          ref={scrollRef}
          className="timeline-scroll-container"
          onWheel={handleWheel}
          onScroll={(e) => {
            if (headerScrollRef.current) {
              headerScrollRef.current.scrollTop = e.currentTarget.scrollTop;
            }
            syncScrollMetrics();
          }}
          onMouseMove={(e) => {
            if (!scrollRef.current) return;
            const rect = scrollRef.current.getBoundingClientRect();
            const x = e.clientX - rect.left + scrollRef.current.scrollLeft;
            setHoverTime(Math.max(0, x / zoom));
          }}
          onMouseLeave={() => setHoverTime(null)}
          style={{
            flex: 1,
            overflowX: 'auto',
            overflowY: 'auto',
            position: 'relative',
            background: '#0d0f13',
          }}
        >
          <div style={{ width: timelineWidth, minHeight: '100%', position: 'relative' }}>
            {/* Time Ruler */}
            <div
              onMouseDown={startScrubAtEvent}
              style={{
                height: RULER_H,
                borderBottom: '1px solid #232834',
                background: '#13161c',
                position: 'sticky',
                top: 0,
                zIndex: 25,
                cursor: 'ew-resize',
              }}
            >
              {ticks.map((t) => (
                <React.Fragment key={t}>
                  <div
                    style={{
                      position: 'absolute',
                      left: t * zoom,
                      top: 0,
                      height: '100%',
                      borderLeft: '1px solid #323848',
                      paddingLeft: 4,
                      fontSize: 10,
                      color: '#8c95a6',
                      fontFamily: 'monospace',
                      lineHeight: '22px',
                      pointerEvents: 'none',
                    }}
                  >
                    {formatShortTime(t)}
                  </div>
                  {Array.from({ length: subDivisions - 1 }).map((_, idx) => {
                    const subT = t + ((idx + 1) * tickStep) / subDivisions;
                    if (subT > totalDuration) return null;
                    return (
                      <div
                        key={idx}
                        style={{
                          position: 'absolute',
                          left: subT * zoom,
                          bottom: 0,
                          height: 6,
                          borderLeft: '1px solid #242936',
                          pointerEvents: 'none',
                        }}
                      />
                    );
                  })}
                </React.Fragment>
              ))}

              {/* Timeline Bookmarks / Markers (OpenCut & CapCut Pro) */}
              {markers.map((m) => (
                <div
                  key={m.id}
                  title={`${m.label} (${m.time.toFixed(2)}s) — Atlamak için tıkla, silmek için sağ tıkla`}
                  onMouseDown={(e) => {
                    e.stopPropagation();
                    if (e.button === 0) {
                      setIsPlaying(false);
                      setCurrentTime(m.time);
                    }
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    removeMarker(m.id);
                    notify(`"${m.label}" yer imi silindi.`, 'info');
                  }}
                  style={{
                    position: 'absolute',
                    left: m.time * zoom - 5,
                    bottom: 1,
                    width: 10,
                    height: 12,
                    background: m.color || '#f59e0b',
                    clipPath: 'polygon(0 0, 100% 0, 100% 65%, 50% 100%, 0 65%)',
                    cursor: 'pointer',
                    zIndex: 28,
                  }}
                />
              ))}
            </div>

            {/* Track Lanes */}
            {tracks.map((track) => {
              const trackClips = clips.filter((c) => c.trackId === track.id);
              const trackSeams = track.type === 'video' ? getTrackSeams(track.id) : [];
              return (
                <div
                  key={track.id}
                  onDragOver={(e) => {
                    const types = Array.from(e.dataTransfer.types || []);
                    if (types.includes('application/x-cutforge-effect')) {
                      if (track.type === 'video' && scrollRef.current) {
                        e.preventDefault();
                        e.dataTransfer.dropEffect = 'copy';
                        const rect = scrollRef.current.getBoundingClientRect();
                        const overTime = Math.max(0, (e.clientX - rect.left + scrollRef.current.scrollLeft) / zoom);
                        const hit = trackClips.find(
                          (c) =>
                            (c.type === 'video' || c.type === 'image') &&
                            overTime >= c.startTime &&
                            overTime <= c.startTime + c.duration
                        );
                        const nextId = hit ? hit.id : null;
                        if (nextId !== dragOverEffectClipId) setDragOverEffectClipId(nextId);
                      }
                      return;
                    }
                    if (types.includes('application/x-cutforge-transition')) {
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'copy';
                      if (!isDraggingTransition) setIsDraggingTransition(true);
                      if (scrollRef.current && trackSeams.length > 0) {
                        const rect = scrollRef.current.getBoundingClientRect();
                        const overX = e.clientX - rect.left + scrollRef.current.scrollLeft;
                        let nearestKey: string | null = null;
                        let bestDist = 64;
                        for (const s of trackSeams) {
                          const dist = Math.abs(s.cutTime * zoom - overX);
                          if (dist < bestDist) {
                            bestDist = dist;
                            nearestKey = s.key;
                          }
                        }
                        if (nearestKey !== dragOverSeamKey) setDragOverSeamKey(nearestKey);
                      }
                      return;
                    }
                    if (
                      types.includes('application/x-cutforge-asset') ||
                      types.includes('application/x-cutforge-sfx') ||
                      types.includes('Files')
                    ) {
                      e.preventDefault();
                    }
                  }}
                  onDragLeave={() => {
                    if (dragOverEffectClipId) setDragOverEffectClipId(null);
                  }}
                  onDrop={(e) => handleLaneDrop(e, track.id, track.type)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    setEffectMenu(null);
                    if (!scrollRef.current) return;
                    const rect = scrollRef.current.getBoundingClientRect();
                    const clickTime = Math.max(0, (e.clientX - rect.left + scrollRef.current.scrollLeft) / zoom);
                    setContextMenu({
                      x: e.clientX,
                      y: e.clientY,
                      clipId: null,
                      trackId: track.id,
                      clickTime,
                    });
                  }}
                  onMouseDown={(e) => {
                    if (e.button !== 0) return;
                    if (e.target !== e.currentTarget || !scrollRef.current) return;
                    setContextMenu(null);
                    setSelectedClipId(null);
                    const rect = scrollRef.current.getBoundingClientRect();
                    const x = e.clientX - rect.left + scrollRef.current.scrollLeft;
                    const y = e.clientY - rect.top + scrollRef.current.scrollTop;
                    // Immediately move playhead to clicked position so user sees exact frame!
                    setIsPlaying(false);
                    setCurrentTime(Math.max(0, x / zoom));
                    // Also allow dragging for marquee box multi-selection
                    setMarquee({ x1: x, y1: y, x2: x, y2: y });
                    setDragState({ mode: 'marquee', startX: e.clientX, startY: e.clientY });
                  }}
                  style={{
                    height: track.height,
                    borderBottom: '1px solid #1b1f29',
                    position: 'relative',
                    background: track.locked
                      ? 'repeating-linear-gradient(135deg, rgba(245,158,11,0.03), rgba(245,158,11,0.03) 8px, transparent 8px, transparent 16px)'
                      : track.id === 'track_video_1'
                      ? 'var(--accent-soft)'
                      : 'transparent',
                  }}
                >
                  {trackClips.map((clip) => {
                    const left = clip.startTime * zoom;
                    const width = Math.max(18, clip.duration * zoom);
                    const isSelected = selectedClipIds.includes(clip.id);
                    const isPrimary = clip.id === selectedClipId;
                    const palette = CLIP_COLORS[clip.type];
                    const asset = clip.assetId ? mediaAssets.find((a) => a.id === clip.assetId) : undefined;

                    // Compute smoothly resampled dense waveform slice matching clip.sourceStart & clip.duration
                    let slicedWave: number[] = [];
                    const targetBars = Math.min(220, Math.max(14, Math.floor(width / 3.5)));
                    if (asset?.waveform && asset.waveform.length > 0 && asset.duration > 0) {
                      const wf = asset.waveform;
                      const startRatio = clamp(clip.sourceStart / asset.duration, 0, 1);
                      const endRatio = clamp((clip.sourceStart + clip.duration * clip.speed) / asset.duration, startRatio, 1);
                      const iStart = Math.floor(startRatio * wf.length);
                      const iEnd = Math.max(iStart + 1, Math.ceil(endRatio * wf.length));
                      const seg = wf.slice(iStart, iEnd);
                      if (seg.length === 1) {
                        slicedWave = Array(targetBars).fill(seg[0]);
                      } else {
                        for (let i = 0; i < targetBars; i++) {
                          const pos = (i / Math.max(1, targetBars - 1)) * (seg.length - 1);
                          const lo = Math.floor(pos);
                          const hi = Math.min(seg.length - 1, lo + 1);
                          const frac = pos - lo;
                          slicedWave.push(seg[lo] * (1 - frac) + seg[hi] * frac);
                        }
                      }
                    } else if (clip.type === 'audio') {
                      // Subtle fallback pattern if waveform hasn't been extracted yet
                      for (let i = 0; i < targetBars; i++) {
                        slicedWave.push(0.28 + Math.abs(Math.sin(i * 0.45 + clip.startTime)) * 0.56);
                      }
                    }

                    // Filmstrip frames for video clips
                    const thumbs =
                      clip.type === 'video'
                        ? asset?.thumbnails && asset.thumbnails.length > 0
                          ? asset.thumbnails
                          : asset?.thumbnailUrl
                          ? [asset.thumbnailUrl]
                          : []
                        : clip.type === 'image' && asset?.url
                        ? [asset.url]
                        : [];

                    const isEffectDropTarget = dragOverEffectClipId === clip.id;

                    return (
                      <div
                        key={clip.id}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setEffectMenu(null);
                          if (!scrollRef.current) return;
                          if (!selectedClipIds.includes(clip.id)) {
                            setSelectedClipId(clip.id);
                          }
                          const rect = scrollRef.current.getBoundingClientRect();
                          const clickTime = Math.max(0, (e.clientX - rect.left + scrollRef.current.scrollLeft) / zoom);
                          setContextMenu({
                            x: e.clientX,
                            y: e.clientY,
                            clipId: clip.id,
                            trackId: track.id,
                            clickTime,
                          });
                        }}
                        onMouseDown={(e) => {
                          if (e.button !== 0) return;
                          e.stopPropagation();
                          setContextMenu(null);
                          setEffectMenu(null);
                          if (track.locked) return;

                          if (toolMode === 'blade') {
                            if (scrollRef.current) {
                              const rect = scrollRef.current.getBoundingClientRect();
                              const clickX = e.clientX - rect.left + scrollRef.current.scrollLeft;
                              const splitT = Math.max(0, clickX / zoom);
                              setIsPlaying(false);
                              setCurrentTime(splitT);
                              splitClipAtTime(splitT, clip.id);
                            }
                            return;
                          }

                          if (e.ctrlKey || e.metaKey || e.shiftKey) {
                            toggleSelectClip(clip.id);
                            return;
                          }

                          // Select clip (or keep multi-selection if clicking an already-selected clip)
                          let activeSelection = selectedClipIds;
                          if (!selectedClipIds.includes(clip.id)) {
                            setSelectedClipId(clip.id);
                            activeSelection = useEditorStore.getState().selectedClipIds;
                          }

                          const liveClips = useEditorStore.getState().clips;
                          const initialStarts: Record<string, number> = {};
                          const initialTrackSnapshot: Record<string, { startTime: number; trackId: string }> = {};
                          for (const c of liveClips) {
                            initialTrackSnapshot[c.id] = { startTime: c.startTime, trackId: c.trackId };
                            if (activeSelection.includes(c.id)) {
                              initialStarts[c.id] = c.startTime;
                            }
                          }
                          if (initialStarts[clip.id] === undefined) {
                            initialStarts[clip.id] = clip.startTime;
                          }

                          setDragState({
                            mode: 'move',
                            clipId: clip.id,
                            startX: e.clientX,
                            startY: e.clientY,
                            initialStart: clip.startTime,
                            initialStarts,
                            initialTrackSnapshot,
                            initialTrackId: clip.trackId,
                          });
                        }}
                        style={{
                          position: 'absolute',
                          left,
                          top: 4,
                          width,
                          height: track.height - 8,
                          background: palette.bg,
                          border: isEffectDropTarget
                            ? '2px dashed #00f5d4'
                            : isPrimary
                            ? '2px solid #ffffff'
                            : isSelected
                            ? '2px solid var(--accent)'
                            : `1px solid ${palette.border}`,
                          borderRadius: clip.type === 'audio' ? 9 : 7,
                          overflow: 'hidden',
                          cursor: track.locked ? 'not-allowed' : toolMode === 'blade' ? 'crosshair' : 'grab',
                          boxShadow: isEffectDropTarget
                            ? '0 0 14px rgba(0, 245, 212, 0.65)'
                            : isSelected
                            ? '0 0 0 2px var(--accent-border)'
                            : 'none',
                          opacity: clip.disabled ? 0.38 : 1,
                          display: 'flex',
                          flexDirection: 'column',
                          justifyContent: clip.type === 'audio' ? 'center' : 'flex-start',
                        }}
                      >
                        {/* Filmstrip Background for Video / Image */}
                        {thumbs.length > 0 && (
                          <div
                            style={{
                              position: 'absolute',
                              inset: 0,
                              display: 'flex',
                              pointerEvents: 'none',
                              opacity: 0.65,
                            }}
                          >
                            {Array.from({ length: Math.max(1, Math.min(20, Math.ceil(width / 64))) }).map((_, i, arr) => {
                              const thumbIdx = Math.min(
                                thumbs.length - 1,
                                Math.floor((i / Math.max(1, arr.length)) * thumbs.length)
                              );
                              return (
                                <img
                                  key={i}
                                  src={thumbs[thumbIdx]}
                                  alt=""
                                  draggable={false}
                                  style={{
                                    flex: 1,
                                    minWidth: 0,
                                    height: '100%',
                                    objectFit: 'cover',
                                    borderRight: '1px solid rgba(0,0,0,0.25)',
                                    transform: `${clip.transform.flipH ? 'scaleX(-1)' : ''} ${clip.transform.flipV ? 'scaleY(-1)' : ''}`.trim() || undefined,
                                  }}
                                />
                              );
                            })}
                          </div>
                        )}

                        {/* Full-Height CapCut Pro Audio Waveform (Emerald-Mint Body + Warm Orange/Red Loudness Peak Tips) */}
                        {clip.type === 'audio' && slicedWave.length > 0 && !clip.audio.muted && (
                          <div
                            style={{
                              position: 'absolute',
                              inset: 0,
                              zIndex: 1,
                              display: 'flex',
                              alignItems: 'flex-end',
                              gap: 1,
                              padding: '3px 2px 0',
                              pointerEvents: 'none',
                            }}
                          >
                            {slicedWave.map((amp, idx) => {
                              const pct = Math.max(12, Math.min(98, Math.round(amp * 98)));
                              const hasPeak = amp >= 0.72;
                              return (
                                <div
                                  key={idx}
                                  style={{
                                    flex: 1,
                                    height: `${pct}%`,
                                    borderRadius: '1.5px 1.5px 0 0',
                                    background: hasPeak
                                      ? 'linear-gradient(to top, #10b88f 0%, #24e2b2 66%, #f97316 84%, #ef4444 100%)'
                                      : 'linear-gradient(to top, #0ea882 0%, #26dfa9 100%)',
                                    opacity: 0.94,
                                  }}
                                />
                              );
                            })}
                          </div>
                        )}

                        {/* Clip Top Header (Video/Text) OR Clean Floating Filename Overlay (Audio — CapCut Style) */}
                        <div
                          style={{
                            position: 'relative',
                            zIndex: 3,
                            padding: clip.type === 'audio' ? '0 10px' : '2px 8px',
                            background: clip.type === 'audio' ? 'transparent' : palette.header,
                            backdropFilter: clip.type === 'audio' ? undefined : 'blur(2px)',
                            fontSize: clip.type === 'audio' ? 11 : 10,
                            fontWeight: 600,
                            color: '#ffffff',
                            textShadow: clip.type === 'audio' ? '0 1px 4px rgba(0, 0, 0, 0.9), 0 0 2px rgba(0, 0, 0, 0.8)' : undefined,
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 4,
                            flexShrink: 0,
                            pointerEvents: 'none',
                          }}
                        >
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{clip.name}</span>
                          <span style={{ display: 'flex', alignItems: 'center', gap: 3, flexShrink: 0 }}>
                            {clip.groupId && (
                              <span className="clip-pill" style={{ background: 'var(--accent)', color: 'var(--accent-text)' }}>
                                GRUP
                              </span>
                            )}
                            {clip.reversed && (
                              <span className="clip-pill" style={{ background: '#a855f7', color: '#fff' }}>
                                ⟲ TERS
                              </span>
                            )}
                            {clip.transform.flipH && (
                              <span className="clip-pill" style={{ background: '#0ea5e9', color: '#fff' }}>
                                ⇄ AYNA
                              </span>
                            )}
                            {clip.frozen && (
                              <span className="clip-pill" style={{ background: '#38bdf8', color: '#082032' }}>
                                ❄ DONUK
                              </span>
                            )}
                            {clip.speed !== 1 && (
                              <span className="clip-pill" style={{ background: '#22c55e', color: '#052e16' }}>
                                {clip.speed.toFixed(1)}x
                              </span>
                            )}
                            {clip.audio.muted && (clip.type === 'video' || clip.type === 'audio') && (
                              <span className="clip-pill" style={{ background: '#ef4444', color: '#fff' }}>
                                🔇
                              </span>
                            )}
                            {clip.disabled && (
                              <span className="clip-pill" style={{ background: '#475569', color: '#fff' }}>
                                KAPALI
                              </span>
                            )}
                          </span>
                        </div>

                        {/* Dedicated Non-Overlapping Effect & Filter Icon Strip (Right-Click Any Icon to Remove) */}
                        {(clip.type === 'video' || clip.type === 'image') &&
                          (clip.effects.length > 0 || Boolean(clip.filterId)) &&
                          (() => {
                            const badgeItems: {
                              key: string;
                              id: string;
                              name: string;
                              shortName: string;
                              icon: string;
                              color: string;
                              kind: 'effect' | 'filter';
                            }[] = clip.effects.map((ef) => {
                              const preset = EFFECT_PRESETS.find((p) => p.id === ef.id);
                              return {
                                key: `ef_${ef.id}`,
                                id: ef.id,
                                name: preset?.name || ef.name,
                                shortName: preset?.shortName || ef.name.slice(0, 8),
                                icon: preset?.icon || '✦',
                                color: preset?.previewColor || 'var(--accent)',
                                kind: 'effect' as const,
                              };
                            });
                            if (clip.filterId) {
                              const flt = FILTER_PRESETS.find((f) => f.id === clip.filterId);
                              badgeItems.push({
                                key: `flt_${clip.filterId}`,
                                id: clip.filterId,
                                name: `Filtre: ${flt?.name || clip.filterId}`,
                                shortName: (flt?.name || 'Filtre').slice(0, 8),
                                icon: '🎨',
                                color: '#38bdf8',
                                kind: 'filter',
                              });
                            }

                            const availW = Math.max(0, width - 22);
                            const showLabels = availW >= badgeItems.length * 64;
                            const iconSlotPx = 21; // 18px badge + 3px gap
                            const maxFitIcons = Math.max(1, Math.floor(availW / iconSlotPx));
                            const needsOverflow = !showLabels && badgeItems.length > maxFitIcons;
                            const visibleItems = needsOverflow
                              ? badgeItems.slice(0, Math.max(1, maxFitIcons - 1))
                              : badgeItems;
                            const hiddenCount = badgeItems.length - visibleItems.length;

                            return (
                              <div
                                style={{
                                  position: 'relative',
                                  zIndex: 8,
                                  display: 'flex',
                                  alignItems: 'center',
                                  flexWrap: 'nowrap',
                                  gap: 3,
                                  padding: '2px 11px 0',
                                  height: 19,
                                  minHeight: 19,
                                  overflow: 'hidden',
                                  flexShrink: 0,
                                  pointerEvents: 'none',
                                }}
                              >
                                {visibleItems.map((item) => (
                                  <button
                                    key={item.key}
                                    type="button"
                                    title={`${item.name} — Kaldırmak için sağ tıklayın`}
                                    onMouseDown={(e) => {
                                      e.stopPropagation();
                                    }}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setSelectedClipId(clip.id);
                                      setContextMenu(null);
                                      setSeamPicker(null);
                                      const r = e.currentTarget.getBoundingClientRect();
                                      setEffectMenu({
                                        x: r.left,
                                        y: r.bottom + 4,
                                        clipId: clip.id,
                                        effectId: item.id,
                                        effectName: item.name,
                                        kind: item.kind,
                                        icon: item.icon,
                                        color: item.color,
                                      });
                                    }}
                                    onContextMenu={(e) => {
                                      e.preventDefault();
                                      e.stopPropagation();
                                      setSelectedClipId(clip.id);
                                      setContextMenu(null);
                                      setSeamPicker(null);
                                      setEffectMenu({
                                        x: e.clientX,
                                        y: e.clientY,
                                        clipId: clip.id,
                                        effectId: item.id,
                                        effectName: item.name,
                                        kind: item.kind,
                                        icon: item.icon,
                                        color: item.color,
                                      });
                                    }}
                                    style={{
                                      pointerEvents: 'auto',
                                      flexShrink: 0,
                                      height: 16,
                                      minWidth: showLabels ? undefined : 18,
                                      padding: showLabels ? '0 5px' : '0 3px',
                                      borderRadius: 4,
                                      border: `1px solid ${item.color}`,
                                      background: 'rgba(11, 14, 20, 0.88)',
                                      boxShadow: `0 1px 4px rgba(0,0,0,0.65), inset 0 0 6px ${item.color}44`,
                                      color: '#ffffff',
                                      fontSize: 9.5,
                                      fontWeight: 700,
                                      lineHeight: 1,
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                      gap: 3,
                                      cursor: 'pointer',
                                      whiteSpace: 'nowrap',
                                    }}
                                  >
                                    <span style={{ fontSize: 10, lineHeight: 1 }}>{item.icon}</span>
                                    {showLabels && <span>{item.shortName}</span>}
                                  </button>
                                ))}

                                {hiddenCount > 0 && (
                                  <button
                                    type="button"
                                    title={`+${hiddenCount} efekt daha — Tüm efektleri görmek/kaldırmak için tıklayın veya sağ tıklayın`}
                                    onMouseDown={(e) => e.stopPropagation()}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setSelectedClipId(clip.id);
                                      setContextMenu(null);
                                      setSeamPicker(null);
                                      const r = e.currentTarget.getBoundingClientRect();
                                      setEffectMenu({
                                        x: r.left,
                                        y: r.bottom + 4,
                                        clipId: clip.id,
                                        effectId: null,
                                        effectName: `Tüm Efektler (${badgeItems.length})`,
                                        kind: 'overflow',
                                        icon: '✦',
                                        color: 'var(--accent)',
                                      });
                                    }}
                                    onContextMenu={(e) => {
                                      e.preventDefault();
                                      e.stopPropagation();
                                      setSelectedClipId(clip.id);
                                      setContextMenu(null);
                                      setSeamPicker(null);
                                      setEffectMenu({
                                        x: e.clientX,
                                        y: e.clientY,
                                        clipId: clip.id,
                                        effectId: null,
                                        effectName: `Tüm Efektler (${badgeItems.length})`,
                                        kind: 'overflow',
                                        icon: '✦',
                                        color: 'var(--accent)',
                                      });
                                    }}
                                    style={{
                                      pointerEvents: 'auto',
                                      flexShrink: 0,
                                      height: 16,
                                      padding: '0 4px',
                                      borderRadius: 4,
                                      border: '1px solid var(--accent)',
                                      background: 'var(--accent-soft)',
                                      color: '#e0fbff',
                                      fontSize: 9,
                                      fontWeight: 800,
                                      lineHeight: 1,
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                      cursor: 'pointer',
                                    }}
                                  >
                                    +{hiddenCount}
                                  </button>
                                )}
                              </div>
                            );
                          })()}

                        {/* Lower Audio Waveform Band for Video Clips */}
                        {clip.type === 'video' && slicedWave.length > 0 && !clip.audio.muted && (
                          <div
                            style={{
                              position: 'relative',
                              zIndex: 2,
                              height: 16,
                              marginTop: 'auto',
                              display: 'flex',
                              alignItems: 'flex-end',
                              gap: 1,
                              padding: '1px 4px 2px',
                              background: 'linear-gradient(transparent, rgba(0,0,0,0.62))',
                              pointerEvents: 'none',
                            }}
                          >
                            {slicedWave.map((amp, idx) => (
                              <div
                                key={idx}
                                style={{
                                  flex: 1,
                                  height: `${Math.max(14, Math.round(amp * 100))}%`,
                                  background:
                                    amp >= 0.76
                                      ? 'linear-gradient(to top, var(--accent) 0%, #f59e0b 82%, #ef4444 100%)'
                                      : 'var(--accent)',
                                  opacity: 0.85,
                                  borderRadius: 1,
                                }}
                              />
                            ))}
                          </div>
                        )}

                        {/* CapCut-Style Curved Audio Fade-In & Fade-Out Envelopes + Draggable Handles */}
                        {(clip.type === 'audio' || clip.type === 'video') &&
                          !clip.audio.muted &&
                          (() => {
                            const fadeInPx = Math.min(width * 0.9, Math.max(0, (clip.audio.fadeIn || 0) * zoom));
                            const fadeOutPx = Math.min(width * 0.9, Math.max(0, (clip.audio.fadeOut || 0) * zoom));
                            const showHandles = isSelected || fadeInPx > 2 || fadeOutPx > 2;
                            const isAudioClip = clip.type === 'audio';

                            return (
                              <>
                                {/* Fade-In Curved Dark Envelope */}
                                {fadeInPx > 2 && (
                                  <svg
                                    viewBox="0 0 100 100"
                                    preserveAspectRatio="none"
                                    style={{
                                      position: 'absolute',
                                      left: 0,
                                      top: isAudioClip ? 0 : 'auto',
                                      bottom: 0,
                                      width: fadeInPx,
                                      height: isAudioClip ? '100%' : 24,
                                      zIndex: 4,
                                      pointerEvents: 'none',
                                    }}
                                  >
                                    <path d="M 0 0 L 100 0 Q 26 16 0 100 Z" fill="rgba(5, 18, 17, 0.74)" />
                                    <path
                                      d="M 0 100 Q 26 16 100 0"
                                      fill="none"
                                      stroke="rgba(255, 255, 255, 0.62)"
                                      strokeWidth="2"
                                      vectorEffect="non-scaling-stroke"
                                    />
                                  </svg>
                                )}

                                {/* Fade-Out Curved Dark Envelope + Clear Start-Point Line */}
                                {fadeOutPx > 2 && (
                                  <>
                                    <svg
                                      viewBox="0 0 100 100"
                                      preserveAspectRatio="none"
                                      style={{
                                        position: 'absolute',
                                        right: 0,
                                        top: isAudioClip ? 0 : 'auto',
                                        bottom: 0,
                                        width: fadeOutPx,
                                        height: isAudioClip ? '100%' : 24,
                                        zIndex: 4,
                                        pointerEvents: 'none',
                                      }}
                                    >
                                      <path d="M 0 0 L 100 0 L 100 100 Q 74 16 0 0 Z" fill="rgba(5, 18, 17, 0.74)" />
                                      <path
                                        d="M 0 0 Q 74 16 100 100"
                                        fill="none"
                                        stroke="rgba(255, 255, 255, 0.62)"
                                        strokeWidth="2"
                                        vectorEffect="non-scaling-stroke"
                                      />
                                    </svg>
                                    <div
                                      style={{
                                        position: 'absolute',
                                        right: fadeOutPx,
                                        top: isAudioClip ? 0 : 'auto',
                                        bottom: 0,
                                        height: isAudioClip ? '100%' : 24,
                                        width: 1,
                                        background: 'rgba(255, 255, 255, 0.35)',
                                        zIndex: 4,
                                        pointerEvents: 'none',
                                      }}
                                    />
                                  </>
                                )}

                                {/* Draggable Fade-In Handle Dot */}
                                {showHandles && width > 42 && !track.locked && (
                                  <div
                                    title={`Ses Girişi (Fade In): ${(clip.audio.fadeIn || 0).toFixed(2)} sn — Sürükleyip ayarlayın`}
                                    onMouseDown={(e) => {
                                      if (e.button !== 0) return;
                                      e.stopPropagation();
                                      setSelectedClipId(clip.id);
                                      setDragState({
                                        mode: 'fade-in',
                                        clipId: clip.id,
                                        startX: e.clientX,
                                        startY: e.clientY,
                                        initialFade: clip.audio.fadeIn || 0,
                                      });
                                    }}
                                    style={{
                                      position: 'absolute',
                                      left: Math.max(9, Math.min(width - 18, fadeInPx - 5)),
                                      top: isAudioClip ? 2 : undefined,
                                      bottom: isAudioClip ? undefined : 18,
                                      width: 10,
                                      height: 10,
                                      borderRadius: '50%',
                                      background: fadeInPx > 2 ? '#ffffff' : 'rgba(255,255,255,0.65)',
                                      border: '2px solid #096858',
                                      boxShadow: '0 1px 5px rgba(0,0,0,0.75)',
                                      cursor: 'ew-resize',
                                      zIndex: 7,
                                    }}
                                  />
                                )}

                                {/* Draggable Fade-Out Handle Dot (marks exact Fade Out start point!) */}
                                {showHandles && width > 42 && !track.locked && (
                                  <div
                                    title={`Ses Çıkışı (Fade Out): ${(clip.audio.fadeOut || 0).toFixed(2)} sn — Sürükleyip ayarlayın`}
                                    onMouseDown={(e) => {
                                      if (e.button !== 0) return;
                                      e.stopPropagation();
                                      setSelectedClipId(clip.id);
                                      setDragState({
                                        mode: 'fade-out',
                                        clipId: clip.id,
                                        startX: e.clientX,
                                        startY: e.clientY,
                                        initialFade: clip.audio.fadeOut || 0,
                                      });
                                    }}
                                    style={{
                                      position: 'absolute',
                                      right: Math.max(9, Math.min(width - 18, fadeOutPx - 5)),
                                      top: isAudioClip ? 2 : undefined,
                                      bottom: isAudioClip ? undefined : 18,
                                      width: 10,
                                      height: 10,
                                      borderRadius: '50%',
                                      background: fadeOutPx > 2 ? '#ffffff' : 'rgba(255,255,255,0.65)',
                                      border: '2px solid #096858',
                                      boxShadow: '0 1px 5px rgba(0,0,0,0.75)',
                                      cursor: 'ew-resize',
                                      zIndex: 7,
                                    }}
                                  />
                                )}
                              </>
                            );
                          })()}

                        {/* Transition In & Out Badges (edge-only; seam transitions have their own bowtie widget on the cut line) */}
                        {clip.transitionIn && clip.transitionIn.mode !== 'seam' && (
                          <div
                            title={`Giriş Geçişi: ${clip.transitionIn.name} (${clip.transitionIn.duration.toFixed(2)}s)`}
                            style={{
                              position: 'absolute',
                              left: 4,
                              bottom: 3,
                              zIndex: 4,
                              background: 'var(--accent-border)',
                              color: 'var(--accent-text)',
                              fontSize: 9,
                              fontWeight: 800,
                              padding: '0 4px',
                              borderRadius: 3,
                            }}
                          >
                            IN ⇄
                          </div>
                        )}
                        {clip.transitionOut && (
                          <div
                            title={`Çıkış Geçişi: ${clip.transitionOut.name} (${clip.transitionOut.duration.toFixed(2)}s)`}
                            style={{
                              position: 'absolute',
                              right: 4,
                              bottom: 3,
                              zIndex: 4,
                              background: 'rgba(155, 93, 229, 0.92)',
                              color: '#ffffff',
                              fontSize: 9,
                              fontWeight: 800,
                              padding: '0 4px',
                              borderRadius: 3,
                            }}
                          >
                            OUT ⇄
                          </div>
                        )}

                        {/* Keyframe Diamonds on Clip */}
                        {clip.keyframes &&
                          clip.keyframes.map((kf) => (
                            <div
                              key={kf.id}
                              title={`Anahtar Kare (${kf.time.toFixed(2)}s • Ölçek ${Math.round(kf.scale * 100)}%)`}
                              onMouseDown={(e) => {
                                e.stopPropagation();
                                setIsPlaying(false);
                                setCurrentTime(clip.startTime + kf.time);
                              }}
                              style={{
                                position: 'absolute',
                                left: Math.max(4, Math.min(width - 10, kf.time * zoom - 4)),
                                bottom: 4,
                                width: 8,
                                height: 8,
                                background: '#ffe600',
                                border: '1px solid #0e1117',
                                transform: 'rotate(45deg)',
                                zIndex: 5,
                                cursor: 'pointer',
                              }}
                            />
                          ))}

                        {/* Left Trim Handle (CapCut Pill Style) */}
                        <div
                          title="Sol kenardan kısalt / uzat"
                          onMouseDown={(e) => {
                            if (e.button !== 0) return;
                            e.stopPropagation();
                            if (track.locked) return;
                            setSelectedClipId(clip.id);
                            setDragState({
                              mode: 'trim-left',
                              clipId: clip.id,
                              startX: e.clientX,
                              startY: e.clientY,
                              initialStart: clip.startTime,
                              initialDuration: clip.duration,
                              initialTrackId: clip.trackId,
                            });
                          }}
                          className="clip-trim-handle left"
                          style={{
                            background: isSelected ? 'rgba(255,255,255,0.9)' : undefined,
                          }}
                        >
                          {isSelected && <div className="clip-trim-grip" />}
                        </div>

                        {/* Right Trim Handle (CapCut Pill Style) */}
                        <div
                          title="Sağ kenardan kısalt / uzat"
                          onMouseDown={(e) => {
                            if (e.button !== 0) return;
                            e.stopPropagation();
                            if (track.locked) return;
                            setSelectedClipId(clip.id);
                            setDragState({
                              mode: 'trim-right',
                              clipId: clip.id,
                              startX: e.clientX,
                              startY: e.clientY,
                              initialStart: clip.startTime,
                              initialDuration: clip.duration,
                              initialTrackId: clip.trackId,
                            });
                          }}
                          className="clip-trim-handle right"
                          style={{
                            background: isSelected ? 'rgba(255,255,255,0.9)' : undefined,
                          }}
                        >
                          {isSelected && <div className="clip-trim-grip" />}
                        </div>
                      </div>
                    );
                  })}

                  {/* CapCut-Style Seam Transition Widgets Between Every Pair of Adjacent Visual Clips */}
                  {trackSeams.map((seam) => {
                    const activeTr = seam.rightClip.transitionIn?.mode === 'seam' ? seam.rightClip.transitionIn : null;
                    const preset = activeTr ? TRANSITION_PRESETS.find((p) => p.id === activeTr.id) : null;
                    const seamX = seam.cutTime * zoom;
                    const isHotDrop = dragOverSeamKey === seam.key;
                    const halfD = activeTr
                      ? Math.min(activeTr.duration / 2, seam.leftClip.duration * 0.45, seam.rightClip.duration * 0.45)
                      : 0;
                    const spanW = Math.max(22, halfD * 2 * zoom);

                    return (
                      <React.Fragment key={seam.key}>
                        {/* Visual Transition Duration Span Overlay across Clip A & Clip B */}
                        {activeTr && (
                          <div
                            style={{
                              position: 'absolute',
                              left: Math.max(0, seamX - spanW / 2),
                              top: 4,
                              bottom: 4,
                              width: spanW,
                              background:
                                'linear-gradient(90deg, var(--accent-soft), var(--accent-border) 50%, rgba(168,85,247,0.08))',
                              borderLeft: '1px dashed var(--accent-border)',
                              borderRight: '1px dashed rgba(168,85,247,0.55)',
                              borderRadius: 4,
                              pointerEvents: 'none',
                              zIndex: 14,
                            }}
                          />
                        )}

                        {/* Interactive Seam Transition Button & Drop Zone */}
                        <button
                          type="button"
                          title={
                            activeTr
                              ? `${activeTr.name} (${activeTr.duration.toFixed(2)} sn) — Düzenlemek veya kaldırmak için tıklayın, yeni geçiş sürükleyip bırakabilirsiniz`
                              : 'İki klip arasına geçiş eklemek için tıklayın veya Sol Panel → Geçişler’den sürükleyip bırakın'
                          }
                          onMouseDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            setContextMenu(null);
                            const rect = e.currentTarget.getBoundingClientRect();
                            setSeamDurationDraft(activeTr ? activeTr.duration : 0.75);
                            setSeamPicker({
                              leftClipId: seam.leftClip.id,
                              rightClipId: seam.rightClip.id,
                              trackId: track.id,
                              cutTime: seam.cutTime,
                              x: rect.left + rect.width / 2,
                              y: rect.top,
                            });
                            if (!useEditorStore.getState().isPlaying) {
                              setCurrentTime(seam.cutTime);
                            }
                          }}
                          onDragOver={(e) => {
                            if (Array.from(e.dataTransfer.types || []).includes('application/x-cutforge-transition')) {
                              e.preventDefault();
                              e.stopPropagation();
                              e.dataTransfer.dropEffect = 'copy';
                              if (!isDraggingTransition) setIsDraggingTransition(true);
                              if (dragOverSeamKey !== seam.key) setDragOverSeamKey(seam.key);
                            }
                          }}
                          onDrop={(e) => {
                            const raw = e.dataTransfer.getData('application/x-cutforge-transition');
                            if (!raw) return;
                            e.preventDefault();
                            e.stopPropagation();
                            setIsDraggingTransition(false);
                            setDragOverSeamKey(null);
                            try {
                              const parsed = JSON.parse(raw) as { id: string; name: string; duration: number };
                              if (parsed?.id) {
                                applySeamTransition(seam.leftClip.id, seam.rightClip.id, {
                                  id: parsed.id,
                                  name: parsed.name,
                                  duration: parsed.duration || 0.7,
                                  mode: 'seam',
                                });
                                if (!useEditorStore.getState().isPlaying) {
                                  setCurrentTime(seam.cutTime);
                                }
                              }
                            } catch {
                              // ignore
                            }
                          }}
                          style={{
                            position: 'absolute',
                            left: seamX - (isHotDrop ? 16 : activeTr ? 13 : isDraggingTransition ? 14 : 10),
                            top: '50%',
                            transform: 'translateY(-50%)',
                            width: isHotDrop ? 32 : activeTr ? 26 : isDraggingTransition ? 28 : 20,
                            height: isHotDrop ? 32 : activeTr ? 26 : isDraggingTransition ? 28 : 20,
                            borderRadius: 6,
                            border: isHotDrop
                              ? '2px solid #ffffff'
                              : activeTr
                              ? '1.5px solid #e0fbff'
                              : isDraggingTransition
                              ? '1.5px dashed var(--accent)'
                              : '1px solid #475266',
                            background: isHotDrop
                              ? 'linear-gradient(135deg, #00f5d4, #00bbf9)'
                              : activeTr
                              ? 'linear-gradient(135deg, var(--accent), #8b5cf6)'
                              : isDraggingTransition
                              ? 'var(--accent-border)'
                              : 'rgba(20, 24, 33, 0.94)',
                            color: isHotDrop || activeTr ? '#061116' : '#c6d0e0',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: activeTr ? 13 : 11,
                            fontWeight: 800,
                            cursor: 'pointer',
                            zIndex: isHotDrop ? 24 : 18,
                            boxShadow: isHotDrop
                              ? '0 0 18px rgba(0, 245, 212, 0.95)'
                              : activeTr
                              ? '0 2px 10px var(--accent-border)'
                              : isDraggingTransition
                              ? '0 0 12px var(--accent-border)'
                              : '0 2px 6px rgba(0,0,0,0.65)',
                            transition: 'all 0.12s ease',
                            padding: 0,
                          }}
                        >
                          {isHotDrop ? '✓' : activeTr ? preset?.icon || '⇄' : '◫'}
                        </button>
                      </React.Fragment>
                    );
                  })}
                </div>
              );
            })}

            {/* CapCut-Style Bottom Audio Drop Lane: Drag Any Audio File / SFX / Audio Clip Here to Spawn a New Audio Track! */}
            <div
              onDragOver={(e) => {
                const types = Array.from(e.dataTransfer.types || []);
                if (
                  types.includes('application/x-cutforge-audio-asset') ||
                  types.includes('application/x-cutforge-sfx') ||
                  types.includes('application/x-cutforge-asset') ||
                  types.includes('Files')
                ) {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'copy';
                  if (!dragOverNewAudioZone) setDragOverNewAudioZone(true);
                }
              }}
              onDragLeave={() => {
                if (dragOverNewAudioZone) setDragOverNewAudioZone(false);
              }}
              onDrop={handleNewAudioZoneDrop}
              style={{
                height: 46,
                position: 'relative',
                borderBottom:
                  dragOverNewAudioZone || pendingNewAudioDrop
                    ? '1.5px dashed #10b981'
                    : '1px dashed #1d2430',
                background:
                  dragOverNewAudioZone || pendingNewAudioDrop
                    ? 'rgba(16, 185, 129, 0.14)'
                    : 'rgba(16, 185, 129, 0.02)',
                display: 'flex',
                alignItems: 'center',
                paddingLeft: 14,
                transition: 'background 0.12s, border-color 0.12s',
              }}
            >
              {!pendingNewAudioDrop && (
                <span
                  style={{
                    fontSize: 10.5,
                    fontWeight: 600,
                    color: dragOverNewAudioZone ? '#34d399' : '#4f5b6e',
                    pointerEvents: 'none',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {dragOverNewAudioZone
                    ? '↓ Bırakın: Yeni ses katmanı otomatik oluşturulacak'
                    : '↓ Yeni ses katmanı (Ses 2, Ses 3...) açmak için ses dosyasını veya klibi bu satıra sürükleyin'}
                </span>
              )}

              {pendingNewAudioDrop && (
                <div
                  style={{
                    position: 'absolute',
                    left: pendingNewAudioDrop.startTime * zoom,
                    top: 5,
                    width: Math.max(24, pendingNewAudioDrop.duration * zoom),
                    height: 36,
                    borderRadius: 8,
                    border: '2px dashed #34d399',
                    background: 'rgba(16, 185, 129, 0.34)',
                    boxShadow: '0 0 14px rgba(16, 185, 129, 0.45)',
                    display: 'flex',
                    alignItems: 'center',
                    padding: '0 10px',
                    fontSize: 11,
                    fontWeight: 700,
                    color: '#ecfdf5',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    pointerEvents: 'none',
                  }}
                >
                  + Yeni Ses Katmanı: {pendingNewAudioDrop.name}
                </div>
              )}
            </div>

            {/* Hover Ghost Line (CapCut Web style) */}
            {hoverTime !== null && !dragState && (
              <div
                style={{
                  position: 'absolute',
                  left: hoverTime * zoom,
                  top: 0,
                  bottom: 0,
                  width: 1,
                  background: 'rgba(255, 255, 255, 0.18)',
                  pointerEvents: 'none',
                  zIndex: 20,
                }}
              />
            )}

            {/* Magnetic Snap Guide Line */}
            {snapGuideTime !== null && (
              <div
                style={{
                  position: 'absolute',
                  left: snapGuideTime * zoom,
                  top: 0,
                  bottom: 0,
                  width: 1.5,
                  background: '#ffe600',
                  boxShadow: '0 0 8px rgba(255, 230, 0, 0.8)',
                  pointerEvents: 'none',
                  zIndex: 32,
                }}
              />
            )}

            {/* Marquee Selection Box */}
            {marquee && (
              <div
                style={{
                  position: 'absolute',
                  left: Math.min(marquee.x1, marquee.x2),
                  top: Math.min(marquee.y1, marquee.y2),
                  width: Math.abs(marquee.x2 - marquee.x1),
                  height: Math.abs(marquee.y2 - marquee.y1),
                  background: 'var(--accent-soft)',
                  border: '1px solid var(--accent)',
                  borderRadius: 3,
                  pointerEvents: 'none',
                  zIndex: 34,
                }}
              />
            )}

            {/* Isolated 60fps Playhead */}
            <TimelinePlayhead zoom={zoom} onStartScrub={startScrubAtEvent} />
          </div>
        </div>
      </div>

      {/* Dedicated Bottom Horizontal Scrollbar / Timeline Navigator Bar */}
      {(() => {
        const effScrollW = Math.max(scrollMetrics.scrollWidth, timelineWidth);
        const effClientW = Math.max(1, scrollMetrics.clientWidth);
        const maxScroll = Math.max(0, effScrollW - effClientW);
        const canScroll = maxScroll > 2;
        const thumbPct = canScroll ? clamp((effClientW / effScrollW) * 100, 9, 92) : 100;
        const scrollRatio = canScroll ? clamp(scrollMetrics.scrollLeft / maxScroll, 0, 1) : 0;
        const thumbLeftPct = scrollRatio * (100 - thumbPct);
        const visibleStartSec = Math.max(0, scrollMetrics.scrollLeft / zoom);
        const visibleEndSec = Math.min(totalDuration, (scrollMetrics.scrollLeft + effClientW) / zoom);
        const isDraggingBar = dragState?.mode === 'hscroll';

        return (
          <div
            style={{
              height: 24,
              flexShrink: 0,
              background: '#10131a',
              borderTop: '1px solid #222735',
              display: 'flex',
              alignItems: 'center',
              userSelect: 'none',
            }}
          >
            {/* Left Info Spacer Aligned with Track Headers */}
            <div
              style={{
                width: TRACK_HEADER_W,
                flexShrink: 0,
                height: '100%',
                borderRight: '1px solid #20242e',
                padding: '0 10px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                fontSize: 10,
                color: 'var(--text-secondary)',
                fontFamily: 'monospace',
              }}
              title="Zaman çizelgesi yatay kaydırma çubuğu (Shift + Fare Tekerleği ile de kaydırabilirsiniz)"
            >
              <span>⇄</span>
              <span>
                {formatShortTime(visibleStartSec)} – {formatShortTime(visibleEndSec)}
              </span>
            </div>

            {/* Right Interactive Horizontal Scrollbar */}
            <div
              style={{
                flex: 1,
                height: '100%',
                display: 'flex',
                alignItems: 'center',
                gap: 5,
                padding: '0 6px',
              }}
            >
              <button
                type="button"
                className="btn-icon"
                style={{ width: 20, height: 18, borderRadius: 4, flexShrink: 0 }}
                disabled={!canScroll || scrollMetrics.scrollLeft <= 1}
                title="Sola kaydır"
                onClick={() => scrollTimelineBy(-Math.max(140, effClientW * 0.3))}
              >
                <ChevronLeft size={13} />
              </button>

              <div
                ref={hScrollTrackRef}
                title={canScroll ? 'Zaman çizelgesini sağa/sola kaydırmak için çubuğu sürükleyin veya tıklayın' : 'Tüm zaman çizelgesi görünür durumda'}
                onMouseDown={(e) => {
                  if (e.button !== 0 || !canScroll || !hScrollTrackRef.current) return;
                  const rect = hScrollTrackRef.current.getBoundingClientRect();
                  const clickFrac = clamp((e.clientX - rect.left) / Math.max(1, rect.width), 0, 1);
                  const halfThumbFrac = thumbPct / 200;
                  const targetRatio = clamp((clickFrac - halfThumbFrac) / Math.max(0.01, 1 - thumbPct / 100), 0, 1);
                  const nextLeft = targetRatio * maxScroll;
                  scrollTimelineTo(nextLeft);
                  const trackUsablePx = Math.max(1, rect.width * ((100 - thumbPct) / 100));
                  setDragState({
                    mode: 'hscroll',
                    startX: e.clientX,
                    startY: e.clientY,
                    initialScrollLeft: nextLeft,
                    trackUsablePx,
                    maxScroll,
                  });
                }}
                style={{
                  flex: 1,
                  height: 14,
                  borderRadius: 7,
                  background: '#171c26',
                  border: '1px solid #262d3d',
                  position: 'relative',
                  cursor: canScroll ? 'pointer' : 'default',
                  overflow: 'hidden',
                }}
              >
                {/* Mini Clip Position Footprints */}
                {clips.map((c) => {
                  const leftP = clamp((c.startTime / totalDuration) * 100, 0, 100);
                  const widthP = clamp((c.duration / totalDuration) * 100, 0.5, 100 - leftP);
                  const color =
                    c.type === 'audio'
                      ? 'rgba(20, 184, 154, 0.45)'
                      : c.type === 'text' || c.type === 'caption'
                      ? 'rgba(168, 85, 247, 0.45)'
                      : 'var(--accent-border)';
                  return (
                    <div
                      key={c.id}
                      style={{
                        position: 'absolute',
                        left: `${leftP}%`,
                        width: `${widthP}%`,
                        bottom: 1,
                        height: 3,
                        borderRadius: 2,
                        background: color,
                        pointerEvents: 'none',
                      }}
                    />
                  );
                })}

                {/* Draggable Horizontal Thumb */}
                <div
                  onMouseDown={(e) => {
                    if (e.button !== 0 || !canScroll || !hScrollTrackRef.current || !scrollRef.current) return;
                    e.stopPropagation();
                    const rect = hScrollTrackRef.current.getBoundingClientRect();
                    const trackUsablePx = Math.max(1, rect.width * ((100 - thumbPct) / 100));
                    setDragState({
                      mode: 'hscroll',
                      startX: e.clientX,
                      startY: e.clientY,
                      initialScrollLeft: scrollRef.current.scrollLeft,
                      trackUsablePx,
                      maxScroll,
                    });
                  }}
                  style={{
                    position: 'absolute',
                    top: 1,
                    bottom: 1,
                    left: `${thumbLeftPct}%`,
                    width: `${thumbPct}%`,
                    minWidth: 34,
                    borderRadius: 6,
                    background: isDraggingBar
                      ? 'linear-gradient(90deg, var(--accent), #38bdf8)'
                      : canScroll
                      ? 'linear-gradient(90deg, #3b475f, #4c5b78)'
                      : '#262d3d',
                    border: isDraggingBar
                      ? '1px solid #9ef5ff'
                      : canScroll
                      ? '1px solid var(--accent-border)'
                      : '1px solid #2e3648',
                    boxShadow: isDraggingBar ? '0 0 10px var(--accent-border)' : '0 1px 3px rgba(0,0,0,0.45)',
                    cursor: canScroll ? (isDraggingBar ? 'grabbing' : 'grab') : 'default',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 2,
                  }}
                >
                  {canScroll && (
                    <>
                      <span style={{ width: 1.5, height: 6, borderRadius: 1, background: isDraggingBar ? 'var(--accent-text)' : 'rgba(255,255,255,0.45)' }} />
                      <span style={{ width: 1.5, height: 6, borderRadius: 1, background: isDraggingBar ? 'var(--accent-text)' : 'rgba(255,255,255,0.45)' }} />
                      <span style={{ width: 1.5, height: 6, borderRadius: 1, background: isDraggingBar ? 'var(--accent-text)' : 'rgba(255,255,255,0.45)' }} />
                    </>
                  )}
                </div>
              </div>

              <button
                type="button"
                className="btn-icon"
                style={{ width: 20, height: 18, borderRadius: 4, flexShrink: 0 }}
                disabled={!canScroll || scrollMetrics.scrollLeft >= maxScroll - 1}
                title="Sağa kaydır"
                onClick={() => scrollTimelineBy(Math.max(140, effClientW * 0.3))}
              >
                <ChevronRight size={13} />
              </button>
            </div>
          </div>
        );
      })()}

      {/* Live Drag / Trim Floating Tooltip */}
      {dragTooltip && (
        <div
          style={{
            position: 'fixed',
            left: dragTooltip.x + 12,
            top: dragTooltip.y,
            background: '#0e1117',
            border: '1px solid var(--accent)',
            color: 'var(--accent)',
            padding: '3px 8px',
            borderRadius: 6,
            fontSize: 11,
            fontFamily: 'monospace',
            fontWeight: 700,
            pointerEvents: 'none',
            zIndex: 3500,
            boxShadow: '0 6px 18px rgba(0,0,0,0.6)',
          }}
        >
          {dragTooltip.text}
        </div>
      )}

      {/* CapCut-Style Seam Transition Quick-Picker Popover */}
      {seamPicker &&
        (() => {
          const leftClip = clips.find((c) => c.id === seamPicker.leftClipId);
          const rightClip = clips.find((c) => c.id === seamPicker.rightClipId);
          if (!leftClip || !rightClip) return null;
          const activeTr = rightClip.transitionIn?.mode === 'seam' ? rightClip.transitionIn : null;
          const maxDur = Math.max(0.25, Math.min(2.5, Number((Math.min(leftClip.duration, rightClip.duration) * 0.9).toFixed(2))));
          const popW = 310;
          const popH = 385;
          const safeLeft = clamp(seamPicker.x - popW / 2, 12, Math.max(12, window.innerWidth - popW - 12));
          const safeTop = clamp(seamPicker.y - popH - 12, 12, Math.max(12, window.innerHeight - popH - 12));

          return (
            <>
              <div
                onClick={() => setSeamPicker(null)}
                style={{ position: 'fixed', inset: 0, zIndex: 2590 }}
              />
              <div
                onMouseDown={(e) => e.stopPropagation()}
                style={{
                  position: 'fixed',
                  left: safeLeft,
                  top: safeTop,
                  width: popW,
                  maxHeight: popH,
                  background: '#13161d',
                  border: '1px solid #2b3344',
                  borderRadius: 12,
                  boxShadow: '0 18px 46px rgba(0,0,0,0.78)',
                  zIndex: 2600,
                  display: 'flex',
                  flexDirection: 'column',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    padding: '9px 12px',
                    borderBottom: '1px solid #212633',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    background: '#171b24',
                  }}
                >
                  <div>
                    <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-primary)' }}>
                      Sahne Geçişi (A ⇄ B)
                    </div>
                    <div style={{ fontSize: 10, color: '#8690a3' }}>
                      {leftClip.name.slice(0, 14)} → {rightClip.name.slice(0, 14)}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn-icon"
                    style={{ width: 24, height: 24 }}
                    onClick={() => setSeamPicker(null)}
                  >
                    <X size={13} />
                  </button>
                </div>

                {/* Duration Slider */}
                <div style={{ padding: '9px 12px 6px', borderBottom: '1px solid #1e222e' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginBottom: 4 }}>
                    <span style={{ color: 'var(--text-secondary)' }}>Geçiş Süresi</span>
                    <span style={{ color: 'var(--accent)', fontFamily: 'monospace', fontWeight: 700 }}>
                      {Math.min(seamDurationDraft, maxDur).toFixed(2)} sn
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.2}
                    max={maxDur}
                    step={0.05}
                    value={Math.min(seamDurationDraft, maxDur)}
                    onChange={(e) => {
                      const d = Number(e.target.value);
                      setSeamDurationDraft(d);
                      if (activeTr) {
                        applySeamTransition(leftClip.id, rightClip.id, {
                          ...activeTr,
                          duration: d,
                          mode: 'seam',
                        });
                      }
                    }}
                    style={{ width: '100%' }}
                  />
                </div>

                {/* 14 Transition Presets Grid */}
                <div
                  style={{
                    padding: 10,
                    overflowY: 'auto',
                    display: 'grid',
                    gridTemplateColumns: '1fr 1fr',
                    gap: 6,
                    flex: 1,
                  }}
                >
                  {TRANSITION_PRESETS.map((tr) => {
                    const isSelectedTr = activeTr?.id === tr.id;
                    return (
                      <button
                        key={tr.id}
                        type="button"
                        onClick={() => {
                          const d = Math.min(seamDurationDraft, maxDur);
                          applySeamTransition(leftClip.id, rightClip.id, {
                            id: tr.id,
                            name: tr.name,
                            duration: d,
                            mode: 'seam',
                          });
                          if (!useEditorStore.getState().isPlaying) {
                            setCurrentTime(seamPicker.cutTime);
                          }
                        }}
                        style={{
                          background: isSelectedTr ? 'var(--accent-soft)' : '#1b1f29',
                          border: isSelectedTr ? '1px solid var(--accent)' : '1px solid #282e3d',
                          borderRadius: 7,
                          padding: '7px 6px',
                          cursor: 'pointer',
                          color: 'var(--text-primary)',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 7,
                          textAlign: 'left',
                        }}
                      >
                        <span style={{ fontSize: 16, color: 'var(--accent)', flexShrink: 0 }}>{tr.icon}</span>
                        <span style={{ fontSize: 10.5, fontWeight: 600, lineHeight: 1.2 }}>{tr.name}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Footer Actions */}
                <div
                  style={{
                    padding: '8px 10px',
                    borderTop: '1px solid #212633',
                    background: '#171b24',
                    display: 'flex',
                    gap: 6,
                  }}
                >
                  <button
                    type="button"
                    className="btn-primary"
                    style={{ flex: 1, fontSize: 10.5, padding: '6px 8px' }}
                    onClick={() => {
                      const tr = activeTr || {
                        id: TRANSITION_PRESETS[0].id,
                        name: TRANSITION_PRESETS[0].name,
                        duration: Math.min(seamDurationDraft, maxDur),
                        mode: 'seam' as const,
                      };
                      applyTransitionToAllSeams(
                        { ...tr, duration: Math.min(seamDurationDraft, maxDur), mode: 'seam' },
                        seamPicker.trackId
                      );
                      setSeamPicker(null);
                    }}
                  >
                    Tüm Birleşimlere Uygula
                  </button>
                  {activeTr && (
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ fontSize: 10.5, padding: '6px 9px', color: '#ff7b8a' }}
                      onClick={() => {
                        applySeamTransition(leftClip.id, rightClip.id, null);
                        setSeamPicker(null);
                      }}
                    >
                      Kaldır
                    </button>
                  )}
                </div>
              </div>
            </>
          );
        })()}

      {/* Dedicated Effect Badge Right-Click Context Menu */}
      {effectMenu &&
        (() => {
          const targetClip = clips.find((c) => c.id === effectMenu.clipId);
          if (!targetClip) return null;
          const menuW = 228;
          const estH = 120 + targetClip.effects.length * 28 + (targetClip.filterId ? 28 : 0);
          const safeLeft = clamp(effectMenu.x, 10, Math.max(10, window.innerWidth - menuW - 10));
          const safeTop = clamp(effectMenu.y, 10, Math.max(10, window.innerHeight - Math.min(340, estH) - 10));

          return (
            <>
              <div
                onClick={() => setEffectMenu(null)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  setEffectMenu(null);
                }}
                style={{ position: 'fixed', inset: 0, zIndex: 2790 }}
              />
              <div
                onMouseDown={(e) => e.stopPropagation()}
                style={{
                  position: 'fixed',
                  left: safeLeft,
                  top: safeTop,
                  width: menuW,
                  background: '#141720',
                  border: '1px solid #2d3548',
                  borderRadius: 10,
                  boxShadow: '0 16px 40px rgba(0, 0, 0, 0.78)',
                  zIndex: 2800,
                  overflow: 'hidden',
                  padding: 6,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 4,
                }}
              >
                {/* Header */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 6,
                    padding: '4px 6px 6px',
                    borderBottom: '1px solid #232938',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                    <span
                      style={{
                        width: 20,
                        height: 20,
                        borderRadius: 5,
                        background: `${effectMenu.color}28`,
                        border: `1px solid ${effectMenu.color}`,
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: 11,
                        flexShrink: 0,
                      }}
                    >
                      {effectMenu.icon}
                    </span>
                    <span
                      style={{
                        fontSize: 11.5,
                        fontWeight: 700,
                        color: 'var(--text-primary)',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {effectMenu.effectName}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="btn-icon"
                    style={{ width: 20, height: 20 }}
                    onClick={() => setEffectMenu(null)}
                  >
                    <X size={12} />
                  </button>
                </div>

                {/* Primary Remove Action for Clicked Badge */}
                {effectMenu.kind === 'effect' && effectMenu.effectId && (
                  <button
                    type="button"
                    onClick={() => {
                      removeClipEffect(targetClip.id, effectMenu.effectId!);
                      setEffectMenu(null);
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 7,
                      width: '100%',
                      padding: '6px 8px',
                      borderRadius: 6,
                      border: '1px solid rgba(255, 77, 109, 0.38)',
                      background: 'rgba(255, 77, 109, 0.14)',
                      color: '#ff8da1',
                      fontSize: 11.5,
                      fontWeight: 700,
                      cursor: 'pointer',
                      textAlign: 'left',
                    }}
                  >
                    <Trash2 size={13} />
                    <span>Bu Efekti Kaldır</span>
                  </button>
                )}

                {effectMenu.kind === 'filter' && (
                  <button
                    type="button"
                    onClick={() => {
                      clearClipFilter(targetClip.id);
                      setEffectMenu(null);
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 7,
                      width: '100%',
                      padding: '6px 8px',
                      borderRadius: 6,
                      border: '1px solid rgba(255, 77, 109, 0.38)',
                      background: 'rgba(255, 77, 109, 0.14)',
                      color: '#ff8da1',
                      fontSize: 11.5,
                      fontWeight: 700,
                      cursor: 'pointer',
                      textAlign: 'left',
                    }}
                  >
                    <Trash2 size={13} />
                    <span>Renk Filtresini Kaldır</span>
                  </button>
                )}

                {/* Stacked Effects List (always shown when >1 effect or opened from +N overflow) */}
                {(targetClip.effects.length > 1 || effectMenu.kind === 'overflow') && (
                  <div
                    style={{
                      marginTop: 2,
                      paddingTop: 5,
                      borderTop: '1px solid #232938',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 3,
                      maxHeight: 160,
                      overflowY: 'auto',
                    }}
                  >
                    <div
                      style={{
                        fontSize: 10,
                        fontWeight: 700,
                        color: 'var(--text-secondary)',
                        padding: '0 4px 2px',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 4,
                      }}
                    >
                      <Sparkles size={10} color="var(--accent)" />
                      <span>Klipteki Aktif Efektler ({targetClip.effects.length})</span>
                    </div>
                    {targetClip.effects.map((ef) => {
                      const preset = EFFECT_PRESETS.find((p) => p.id === ef.id);
                      return (
                        <div
                          key={ef.id}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 6,
                            padding: '4px 6px',
                            borderRadius: 6,
                            background: '#1b1f2b',
                            border: `1px solid ${(preset?.previewColor || 'var(--accent)')}44`,
                          }}
                        >
                          <span
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: 5,
                              fontSize: 11,
                              color: '#e6ebf2',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            <span>{preset?.icon || '✦'}</span>
                            <span>{preset?.name || ef.name}</span>
                          </span>
                          <button
                            type="button"
                            title={`${preset?.name || ef.name} efektini kaldır`}
                            onClick={() => {
                              removeClipEffect(targetClip.id, ef.id);
                              if (targetClip.effects.length <= 1 && !targetClip.filterId) {
                                setEffectMenu(null);
                              }
                            }}
                            style={{
                              width: 18,
                              height: 18,
                              borderRadius: 4,
                              border: 'none',
                              background: 'rgba(255, 77, 109, 0.16)',
                              color: '#ff8da1',
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              flexShrink: 0,
                            }}
                          >
                            <X size={11} />
                          </button>
                        </div>
                      );
                    })}
                    {targetClip.filterId &&
                      (() => {
                        const flt = FILTER_PRESETS.find((f) => f.id === targetClip.filterId);
                        return (
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: 6,
                              padding: '4px 6px',
                              borderRadius: 6,
                              background: '#1b1f2b',
                              border: '1px solid rgba(56, 189, 248, 0.35)',
                            }}
                          >
                            <span style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11, color: '#e6ebf2' }}>
                              <span>🎨</span>
                              <span>Filtre: {flt?.name || targetClip.filterId}</span>
                            </span>
                            <button
                              type="button"
                              title="Renk filtresini kaldır"
                              onClick={() => {
                                clearClipFilter(targetClip.id);
                                if (targetClip.effects.length === 0) setEffectMenu(null);
                              }}
                              style={{
                                width: 18,
                                height: 18,
                                borderRadius: 4,
                                border: 'none',
                                background: 'rgba(255, 77, 109, 0.16)',
                                color: '#ff8da1',
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                flexShrink: 0,
                              }}
                            >
                              <X size={11} />
                            </button>
                          </div>
                        );
                      })()}
                  </div>
                )}

                {/* Clear All Effects Button */}
                {targetClip.effects.length > 1 && (
                  <button
                    type="button"
                    onClick={() => {
                      clearClipEffects(targetClip.id);
                      setEffectMenu(null);
                    }}
                    style={{
                      marginTop: 2,
                      padding: '5px 8px',
                      borderRadius: 6,
                      border: '1px solid #2d3548',
                      background: '#1b1f2b',
                      color: '#fca5a5',
                      fontSize: 11,
                      fontWeight: 600,
                      cursor: 'pointer',
                      textAlign: 'center',
                    }}
                  >
                    Tüm Efektleri Temizle ({targetClip.effects.length})
                  </button>
                )}
              </div>
            </>
          );
        })()}

      {/* Full CapCut Pro Right-Click Context Menu */}
      <TimelineContextMenu menu={contextMenu} onClose={() => setContextMenu(null)} />
    </section>
  );
};
