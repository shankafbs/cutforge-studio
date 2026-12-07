import React, { useEffect, useRef, useState } from 'react';
import {
  Copy,
  Eye,
  EyeOff,
  Lock,
  Magnet,
  MousePointer2,
  Plus,
  Scissors,
  Trash2,
  Unlock,
  Volume2,
  VolumeX,
  ZoomIn,
  ZoomOut,
  ArrowLeftToLine,
} from 'lucide-react';
import { useEditorStore } from '../store/editorStore';
import { formatShortTime } from '../utils/format';
import { TimelineClip } from '../types/editor';

const TRACK_HEADER_W = 165;

const CLIP_COLORS: Record<TimelineClip['type'], { bg: string; border: string; header: string }> = {
  video: { bg: '#183742', border: '#00d4e5', header: '#0f2830' },
  image: { bg: '#213a36', border: '#2ec4b6', header: '#162926' },
  audio: { bg: '#153b2e', border: '#10b981', header: '#0e281f' },
  text: { bg: '#32224d', border: '#a855f7', header: '#231736' },
  caption: { bg: '#3c254f', border: '#d946ef', header: '#281736' },
  sticker: { bg: '#453118', border: '#f59e0b', header: '#2f200e' },
};

export const Timeline: React.FC = () => {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const headerScrollRef = useRef<HTMLDivElement | null>(null);

  const tracks = useEditorStore((s) => s.tracks);
  const clips = useEditorStore((s) => s.clips);
  const mediaAssets = useEditorStore((s) => s.mediaAssets);
  const currentTime = useEditorStore((s) => s.currentTime);
  const zoom = useEditorStore((s) => s.zoom);
  const snapEnabled = useEditorStore((s) => s.snapEnabled);
  const rippleMode = useEditorStore((s) => s.rippleMode);
  const toolMode = useEditorStore((s) => s.toolMode);
  const selectedClipId = useEditorStore((s) => s.selectedClipId);

  const setCurrentTime = useEditorStore((s) => s.setCurrentTime);
  const setZoom = useEditorStore((s) => s.setZoom);
  const setSnapEnabled = useEditorStore((s) => s.setSnapEnabled);
  const setRippleMode = useEditorStore((s) => s.setRippleMode);
  const setToolMode = useEditorStore((s) => s.setToolMode);
  const setSelectedClipId = useEditorStore((s) => s.setSelectedClipId);
  const addTrack = useEditorStore((s) => s.addTrack);
  const toggleTrackMute = useEditorStore((s) => s.toggleTrackMute);
  const toggleTrackHidden = useEditorStore((s) => s.toggleTrackHidden);
  const toggleTrackLock = useEditorStore((s) => s.toggleTrackLock);
  const splitClipAtPlayhead = useEditorStore((s) => s.splitClipAtPlayhead);
  const deleteClip = useEditorStore((s) => s.deleteClip);
  const duplicateClip = useEditorStore((s) => s.duplicateClip);
  const moveClip = useEditorStore((s) => s.moveClip);
  const trimClipLeft = useEditorStore((s) => s.trimClipLeft);
  const trimClipRight = useEditorStore((s) => s.trimClipRight);
  const pushHistory = useEditorStore((s) => s.pushHistory);
  const getTotalDuration = useEditorStore((s) => s.getTotalDuration);

  const totalDuration = Math.max(30, getTotalDuration() + 15);
  const timelineWidth = Math.max(900, Math.ceil(totalDuration * zoom));

  const [dragState, setDragState] = useState<{
    mode: 'move' | 'trim-left' | 'trim-right' | 'scrub';
    clipId?: string;
    startX: number;
    initialStart?: number;
    initialDuration?: number;
  } | null>(null);

  const getSnapTime = (rawTime: number, excludeClipId?: string): number => {
    if (!snapEnabled) return Math.max(0, rawTime);
    const snapThreshold = 10 / zoom; // 10px in seconds
    const points = [0, currentTime];
    for (const c of clips) {
      if (c.id === excludeClipId) continue;
      points.push(c.startTime, c.startTime + c.duration);
    }
    let best = rawTime;
    let bestDist = snapThreshold;
    for (const p of points) {
      const d = Math.abs(rawTime - p);
      if (d < bestDist) {
        bestDist = d;
        best = p;
      }
    }
    return Math.max(0, best);
  };

  useEffect(() => {
    if (!dragState) return;

    const handleMouseMove = (e: MouseEvent) => {
      if (dragState.mode === 'scrub') {
        if (!scrollRef.current) return;
        const rect = scrollRef.current.getBoundingClientRect();
        const x = e.clientX - rect.left + scrollRef.current.scrollLeft;
        setCurrentTime(Math.max(0, x / zoom));
        return;
      }
      if (!dragState.clipId) return;
      const dxSec = (e.clientX - dragState.startX) / zoom;

      if (dragState.mode === 'move') {
        const nextStart = getSnapTime((dragState.initialStart ?? 0) + dxSec, dragState.clipId);
        // Determine target compatible track under cursor Y
        let targetTrackId: string | undefined;
        if (scrollRef.current) {
          const rect = scrollRef.current.getBoundingClientRect();
          const relY = e.clientY - rect.top + scrollRef.current.scrollTop - 26; // subtract ruler height
          const movingClip = clips.find((c) => c.id === dragState.clipId);
          if (movingClip && relY >= 0) {
            let accY = 0;
            for (const tr of tracks) {
              if (relY >= accY && relY < accY + tr.height && !tr.locked) {
                const compat =
                  (movingClip.type === 'audio' && tr.type === 'audio') ||
                  ((movingClip.type === 'video' || movingClip.type === 'image') && tr.type === 'video') ||
                  ((movingClip.type === 'text' || movingClip.type === 'caption' || movingClip.type === 'sticker') &&
                    tr.type === 'text');
                if (compat) targetTrackId = tr.id;
                break;
              }
              accY += tr.height;
            }
          }
        }
        moveClip(dragState.clipId, nextStart, targetTrackId);
      } else if (dragState.mode === 'trim-left') {
        const nextStart = getSnapTime((dragState.initialStart ?? 0) + dxSec, dragState.clipId);
        trimClipLeft(dragState.clipId, nextStart);
      } else if (dragState.mode === 'trim-right') {
        const nextDur = Math.max(0.15, (dragState.initialDuration ?? 1) + dxSec);
        trimClipRight(dragState.clipId, nextDur);
      }
    };

    const handleMouseUp = () => setDragState(null);
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [dragState, zoom, snapEnabled, clips, currentTime]);

  const handleRulerMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!scrollRef.current) return;
    const rect = scrollRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left + scrollRef.current.scrollLeft;
    setCurrentTime(Math.max(0, x / zoom));
    setDragState({ mode: 'scrub', startX: e.clientX });
  };

  // Ruler ticks
  const tickStep = zoom >= 120 ? 1 : zoom >= 50 ? 2 : 5;
  const ticks: number[] = [];
  for (let t = 0; t <= totalDuration; t += tickStep) {
    ticks.push(t);
  }

  return (
    <section
      style={{
        height: 290,
        display: 'flex',
        flexDirection: 'column',
        background: '#111317',
        flexShrink: 0,
      }}
    >
      {/* Timeline Toolbar (CapCut Style) */}
      <div
        style={{
          height: 36,
          borderBottom: '1px solid #222630',
          padding: '0 10px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          background: '#14161b',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <button
            className={`btn-icon ${toolMode === 'select' ? 'active' : ''}`}
            title="Seçim Aracı (V)"
            onClick={() => setToolMode('select')}
          >
            <MousePointer2 size={14} />
          </button>
          <button
            className={`btn-icon ${toolMode === 'blade' ? 'active' : ''}`}
            title="Bölme / Jilet Aracı (B)"
            onClick={() => setToolMode('blade')}
          >
            <Scissors size={14} />
          </button>

          <div style={{ width: 1, height: 16, background: '#272c38', margin: '0 4px' }} />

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
            title="Klibi Çoğalt (Ctrl+D)"
            disabled={!selectedClipId}
            onClick={() => duplicateClip()}
          >
            <Copy size={14} />
          </button>
          <button
            className="btn-icon"
            title="Klibi Sil (Delete)"
            disabled={!selectedClipId}
            onClick={() => deleteClip()}
            style={{ color: selectedClipId ? '#ff6b7a' : undefined }}
          >
            <Trash2 size={14} />
          </button>

          <div style={{ width: 1, height: 16, background: '#272c38', margin: '0 4px' }} />

          <button
            className={`btn-icon ${snapEnabled ? 'active' : ''}`}
            title="Mıknatıs / Hizalama"
            onClick={() => setSnapEnabled(!snapEnabled)}
          >
            <Magnet size={14} />
          </button>
          <button
            className={`btn-icon ${rippleMode ? 'active' : ''}`}
            title="Silince Boşluğu Otomatik Kapat (Ripple)"
            onClick={() => setRippleMode(!rippleMode)}
          >
            <ArrowLeftToLine size={14} />
          </button>
        </div>

        {/* Center: Add Track Quick Buttons */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button className="btn-secondary" style={{ padding: '3px 8px', fontSize: 10 }} onClick={() => addTrack('video')}>
            <Plus size={11} /> Video Katmanı
          </button>
          <button className="btn-secondary" style={{ padding: '3px 8px', fontSize: 10 }} onClick={() => addTrack('audio')}>
            <Plus size={11} /> Ses Katmanı
          </button>
          <button className="btn-secondary" style={{ padding: '3px 8px', fontSize: 10 }} onClick={() => addTrack('text')}>
            <Plus size={11} /> Metin Katmanı
          </button>
        </div>

        {/* Right: Zoom Controls */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button className="btn-icon" title="Uzaklaştır" onClick={() => setZoom(zoom - 15)}>
            <ZoomOut size={14} />
          </button>
          <input
            type="range"
            min={18}
            max={260}
            value={zoom}
            onChange={(e) => setZoom(Number(e.target.value))}
            style={{ width: 92 }}
          />
          <button className="btn-icon" title="Yakınlaştır" onClick={() => setZoom(zoom + 15)}>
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
            borderRight: '1px solid #222630',
            background: '#13151a',
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          {/* Ruler corner */}
          <div
            style={{
              height: 26,
              borderBottom: '1px solid #222630',
              display: 'flex',
              alignItems: 'center',
              paddingLeft: 10,
              fontSize: 10,
              color: '#6e7787',
              fontWeight: 600,
            }}
          >
            KATMANLAR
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
                }}
              >
                <span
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
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Right Scrollable Tracks & Playhead */}
        <div
          ref={scrollRef}
          onScroll={(e) => {
            if (headerScrollRef.current) {
              headerScrollRef.current.scrollTop = e.currentTarget.scrollTop;
            }
          }}
          style={{
            flex: 1,
            overflowX: 'auto',
            overflowY: 'auto',
            position: 'relative',
            background: '#0e1014',
          }}
        >
          <div style={{ width: timelineWidth, minHeight: '100%', position: 'relative' }}>
            {/* Time Ruler */}
            <div
              onMouseDown={handleRulerMouseDown}
              style={{
                height: 26,
                borderBottom: '1px solid #222630',
                background: '#13151a',
                position: 'sticky',
                top: 0,
                zIndex: 20,
                cursor: 'ew-resize',
              }}
            >
              {ticks.map((t) => (
                <div
                  key={t}
                  style={{
                    position: 'absolute',
                    left: t * zoom,
                    top: 0,
                    height: '100%',
                    borderLeft: '1px solid #2c313f',
                    paddingLeft: 4,
                    fontSize: 10,
                    color: '#7a8394',
                    fontFamily: 'monospace',
                    lineHeight: '22px',
                    pointerEvents: 'none',
                  }}
                >
                  {formatShortTime(t)}
                </div>
              ))}
            </div>

            {/* Track Lanes */}
            {tracks.map((track) => {
              const trackClips = clips.filter((c) => c.trackId === track.id);
              return (
                <div
                  key={track.id}
                  onMouseDown={(e) => {
                    if (e.target === e.currentTarget) {
                      setSelectedClipId(null);
                    }
                  }}
                  style={{
                    height: track.height,
                    borderBottom: '1px solid #1a1e26',
                    position: 'relative',
                    background: track.locked ? 'rgba(245, 158, 11, 0.03)' : 'transparent',
                  }}
                >
                  {trackClips.map((clip) => {
                    const left = clip.startTime * zoom;
                    const width = Math.max(16, clip.duration * zoom);
                    const selected = clip.id === selectedClipId;
                    const palette = CLIP_COLORS[clip.type];
                    const asset = clip.assetId ? mediaAssets.find((a) => a.id === clip.assetId) : undefined;

                    return (
                      <div
                        key={clip.id}
                        onMouseDown={(e) => {
                          e.stopPropagation();
                          if (track.locked) return;
                          setSelectedClipId(clip.id);
                          if (toolMode === 'blade') {
                            if (scrollRef.current) {
                              const rect = scrollRef.current.getBoundingClientRect();
                              const clickX = e.clientX - rect.left + scrollRef.current.scrollLeft;
                              setCurrentTime(Math.max(0, clickX / zoom));
                              setTimeout(() => splitClipAtPlayhead(clip.id), 0);
                            }
                            return;
                          }
                          pushHistory();
                          setDragState({
                            mode: 'move',
                            clipId: clip.id,
                            startX: e.clientX,
                            initialStart: clip.startTime,
                          });
                        }}
                        style={{
                          position: 'absolute',
                          left,
                          top: 4,
                          width,
                          height: track.height - 8,
                          background: palette.bg,
                          border: selected ? '2px solid #ffffff' : `1px solid ${palette.border}`,
                          borderRadius: 6,
                          overflow: 'hidden',
                          cursor: track.locked ? 'not-allowed' : toolMode === 'blade' ? 'crosshair' : 'grab',
                          boxShadow: selected ? '0 0 0 2px rgba(0,212,229,0.4)' : 'none',
                          display: 'flex',
                          flexDirection: 'column',
                          justifyContent: 'space-between',
                        }}
                      >
                        {/* Clip Top Label */}
                        <div
                          style={{
                            padding: '2px 7px',
                            background: palette.header,
                            fontSize: 10,
                            fontWeight: 600,
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 4,
                          }}
                        >
                          <span>{clip.name}</span>
                          {clip.speed !== 1 && (
                            <span style={{ color: '#00d4e5', fontSize: 9 }}>{clip.speed.toFixed(1)}x</span>
                          )}
                        </div>

                        {/* Waveform visualization for audio / video */}
                        {asset?.waveform && asset.waveform.length > 0 && (
                          <div
                            style={{
                              flex: 1,
                              display: 'flex',
                              alignItems: 'flex-end',
                              gap: 1,
                              padding: '2px 4px',
                              opacity: 0.7,
                              pointerEvents: 'none',
                            }}
                          >
                            {asset.waveform.slice(0, Math.min(80, Math.max(8, Math.floor(width / 4)))).map((amp, idx) => (
                              <div
                                key={idx}
                                style={{
                                  flex: 1,
                                  height: `${Math.max(12, Math.round(amp * 100))}%`,
                                  background: palette.border,
                                  borderRadius: 1,
                                }}
                              />
                            ))}
                          </div>
                        )}

                        {/* Transition Badge */}
                        {clip.transitionIn && (
                          <div
                            title={`Geçiş: ${clip.transitionIn.name}`}
                            style={{
                              position: 'absolute',
                              left: 2,
                              bottom: 2,
                              background: 'rgba(0, 212, 229, 0.85)',
                              color: '#071318',
                              fontSize: 9,
                              fontWeight: 800,
                              padding: '0 4px',
                              borderRadius: 3,
                            }}
                          >
                            ⇄
                          </div>
                        )}

                        {/* Left Trim Handle */}
                        <div
                          onMouseDown={(e) => {
                            e.stopPropagation();
                            if (track.locked) return;
                            pushHistory();
                            setSelectedClipId(clip.id);
                            setDragState({
                              mode: 'trim-left',
                              clipId: clip.id,
                              startX: e.clientX,
                              initialStart: clip.startTime,
                            });
                          }}
                          style={{
                            position: 'absolute',
                            left: 0,
                            top: 0,
                            bottom: 0,
                            width: 7,
                            cursor: 'ew-resize',
                            background: selected ? 'rgba(255,255,255,0.35)' : 'transparent',
                          }}
                        />

                        {/* Right Trim Handle */}
                        <div
                          onMouseDown={(e) => {
                            e.stopPropagation();
                            if (track.locked) return;
                            pushHistory();
                            setSelectedClipId(clip.id);
                            setDragState({
                              mode: 'trim-right',
                              clipId: clip.id,
                              startX: e.clientX,
                              initialDuration: clip.duration,
                            });
                          }}
                          style={{
                            position: 'absolute',
                            right: 0,
                            top: 0,
                            bottom: 0,
                            width: 7,
                            cursor: 'ew-resize',
                            background: selected ? 'rgba(255,255,255,0.35)' : 'transparent',
                          }}
                        />
                      </div>
                    );
                  })}
                </div>
              );
            })}

            {/* Playhead Line */}
            <div
              style={{
                position: 'absolute',
                left: currentTime * zoom,
                top: 0,
                bottom: 0,
                width: 2,
                background: '#00d4e5',
                zIndex: 30,
                pointerEvents: 'none',
                boxShadow: '0 0 8px rgba(0,212,229,0.7)',
              }}
            >
              <div
                style={{
                  position: 'absolute',
                  top: 0,
                  left: -6,
                  width: 14,
                  height: 14,
                  background: '#00d4e5',
                  clipPath: 'polygon(0 0, 100% 0, 100% 55%, 50% 100%, 0 55%)',
                }}
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
