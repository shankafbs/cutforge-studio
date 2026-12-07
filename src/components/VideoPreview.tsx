import React, { useEffect, useRef, useState } from 'react';
import {
  Grid,
  Maximize,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useEditorStore } from '../store/editorStore';
import { formatTimecode } from '../utils/format';
import { FILTER_PRESETS } from '../utils/presets';
import { TimelineClip } from '../types/editor';

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const num = parseInt(clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function buildCssFilter(clip: TimelineClip): string {
  const parts: string[] = [];
  const adj = clip.adjustments;
  if (adj.brightness !== 0 || adj.exposure !== 0) {
    parts.push(`brightness(${Math.max(0.05, 1 + (adj.brightness + adj.exposure * 0.7) / 100)})`);
  }
  if (adj.contrast !== 0) {
    parts.push(`contrast(${Math.max(0.05, 1 + adj.contrast / 100)})`);
  }
  if (adj.saturation !== 0) {
    parts.push(`saturate(${Math.max(0, 1 + adj.saturation / 100)})`);
  }
  if (adj.hue !== 0) {
    parts.push(`hue-rotate(${adj.hue}deg)`);
  }
  if (adj.temperature > 0) {
    parts.push(`sepia(${(adj.temperature / 250).toFixed(2)})`);
  } else if (adj.temperature < 0) {
    parts.push(`hue-rotate(${(adj.temperature * 0.25).toFixed(1)}deg)`);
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

export const VideoPreview: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const offscreenRef = useRef<HTMLCanvasElement | null>(null);
  // Key video/audio elements by clip.id so overlapping split/duplicated clips never fight over currentTime
  const clipMediaRef = useRef<Map<string, HTMLVideoElement | HTMLAudioElement>>(new Map());
  const imageCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());

  const aspectRatio = useEditorStore((s) => s.aspectRatio);
  const fps = useEditorStore((s) => s.fps);
  const clips = useEditorStore((s) => s.clips);
  const tracks = useEditorStore((s) => s.tracks);
  const mediaAssets = useEditorStore((s) => s.mediaAssets);
  const currentTime = useEditorStore((s) => s.currentTime);
  const isPlaying = useEditorStore((s) => s.isPlaying);
  const selectedClipId = useEditorStore((s) => s.selectedClipId);
  const showSafeZones = useEditorStore((s) => s.showSafeZones);

  const togglePlay = useEditorStore((s) => s.togglePlay);
  const setCurrentTime = useEditorStore((s) => s.setCurrentTime);
  const setIsPlaying = useEditorStore((s) => s.setIsPlaying);
  const setShowSafeZones = useEditorStore((s) => s.setShowSafeZones);
  const updateClip = useEditorStore((s) => s.updateClip);
  const getTotalDuration = useEditorStore((s) => s.getTotalDuration);

  const [masterMuted, setMasterMuted] = useState(false);
  const [renderTick, setRenderTick] = useState(0);
  const [draggingCanvas, setDraggingCanvas] = useState(false);
  const dragStartRef = useRef<{ mx: number; my: number; cx: number; cy: number } | null>(null);

  const totalDuration = getTotalDuration();

  // Keep per-clip video/audio elements and per-asset image cache synced
  useEffect(() => {
    const mediaMap = clipMediaRef.current;
    const imgMap = imageCacheRef.current;
    const assetsById = new Map(mediaAssets.map((a) => [a.id, a]));
    const activeClipIds = new Set(clips.map((c) => c.id));
    const activeAssetIds = new Set(mediaAssets.map((a) => a.id));

    for (const [cid, el] of mediaMap.entries()) {
      if (!activeClipIds.has(cid)) {
        el.pause();
        el.src = '';
        mediaMap.delete(cid);
      }
    }
    for (const [aid] of imgMap.entries()) {
      if (!activeAssetIds.has(aid)) {
        imgMap.delete(aid);
      }
    }

    const triggerRedraw = () => setRenderTick((t) => (t + 1) % 100000);

    for (const asset of mediaAssets) {
      if (asset.type === 'image' && !imgMap.has(asset.id)) {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = triggerRedraw;
        img.src = asset.url;
        imgMap.set(asset.id, img);
      }
    }

    for (const clip of clips) {
      if (!clip.assetId || (clip.type !== 'video' && clip.type !== 'audio')) continue;
      if (mediaMap.has(clip.id)) continue;
      const asset = assetsById.get(clip.assetId);
      if (!asset) continue;

      if (clip.type === 'video') {
        const v = document.createElement('video');
        v.src = asset.url;
        v.crossOrigin = 'anonymous';
        v.preload = 'auto';
        v.playsInline = true;
        v.addEventListener('loadeddata', triggerRedraw);
        v.addEventListener('seeked', triggerRedraw);
        mediaMap.set(clip.id, v);
      } else if (clip.type === 'audio') {
        const aud = document.createElement('audio');
        aud.src = asset.url;
        aud.preload = 'auto';
        mediaMap.set(clip.id, aud);
      }
    }
  }, [clips, mediaAssets]);

  // Cleanup all media elements on unmount
  useEffect(() => {
    return () => {
      for (const el of clipMediaRef.current.values()) {
        el.pause();
        el.src = '';
      }
      clipMediaRef.current.clear();
    };
  }, []);

  // Playback loop
  useEffect(() => {
    if (!isPlaying) {
      for (const el of clipMediaRef.current.values()) {
        if (!el.paused) el.pause();
      }
      return;
    }

    let rafId = 0;
    let lastTs = performance.now();

    const step = (now: number) => {
      const dt = (now - lastTs) / 1000;
      lastTs = now;
      const state = useEditorStore.getState();
      const nextTime = state.currentTime + dt;
      const total = state.getTotalDuration();
      if (total > 0 && nextTime >= total) {
        state.setCurrentTime(total);
        state.setIsPlaying(false);
        return;
      }
      state.setCurrentTime(nextTime);
      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying]);

  // Sync media elements & render current frame to canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    const previewWidth = aspectRatio.width >= aspectRatio.height ? 960 : Math.round((960 * aspectRatio.width) / aspectRatio.height);
    const previewHeight = aspectRatio.height > aspectRatio.width ? 960 : Math.round((960 * aspectRatio.height) / aspectRatio.width);

    if (canvas.width !== previewWidth || canvas.height !== previewHeight) {
      canvas.width = previewWidth;
      canvas.height = previewHeight;
    }

    ctx.save();
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, previewWidth, previewHeight);
    ctx.restore();

    const trackOrder = [...tracks].reverse();
    const activeClipIds = new Set<string>();

    for (const track of trackOrder) {
      if (track.hidden) continue;
      const trackClips = clips.filter(
        (c) => c.trackId === track.id && currentTime >= c.startTime && currentTime <= c.startTime + c.duration
      );

      for (const clip of trackClips) {
        const localTime = currentTime - clip.startTime;
        const progress = clip.duration > 0 ? localTime / clip.duration : 0;

        // Handle Audio/Video media synchronization per clip
        if (clip.type === 'video' || clip.type === 'audio') {
          activeClipIds.add(clip.id);
          const el = clipMediaRef.current.get(clip.id);
          if (el) {
            const mediaTime = clip.frozen
              ? clip.sourceStart
              : clip.reversed
              ? Math.max(0, clip.sourceStart + clip.duration * clip.speed - localTime * clip.speed)
              : clip.sourceStart + localTime * clip.speed;

            const drift = Math.abs(el.currentTime - mediaTime);
            if (!isPlaying || drift > 0.22 || clip.reversed) {
              try {
                const maxDur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : mediaTime;
                el.currentTime = Math.max(0, Math.min(maxDur, mediaTime));
              } catch {
                // ignore seek error before metadata
              }
            }
            el.playbackRate = Math.min(4, Math.max(0.25, clip.speed));

            let vol = masterMuted || track.muted || clip.audio.muted ? 0 : clip.audio.volume;
            if (clip.audio.fadeIn > 0 && localTime < clip.audio.fadeIn) {
              vol *= localTime / clip.audio.fadeIn;
            }
            if (clip.audio.fadeOut > 0 && clip.duration - localTime < clip.audio.fadeOut) {
              vol *= Math.max(0, (clip.duration - localTime) / clip.audio.fadeOut);
            }
            el.volume = Math.max(0, Math.min(1, vol));
            el.muted = vol === 0;

            if (isPlaying && el.paused && !clip.frozen && !clip.reversed) {
              el.play().catch(() => {});
            } else if ((!isPlaying || clip.reversed) && !el.paused) {
              el.pause();
            }
          }
        }

        if (clip.type === 'audio') continue;

        let transAlpha = 1;
        let transDx = 0;
        let transDy = 0;
        let transScale = 1;
        let transRot = 0;

        if (clip.transitionIn && localTime < clip.transitionIn.duration) {
          const p = Math.min(1, localTime / Math.max(0.05, clip.transitionIn.duration));
          const ease = 1 - Math.pow(1 - p, 3);
          switch (clip.transitionIn.id) {
            case 'fade':
            case 'dissolve':
              transAlpha *= ease;
              break;
            case 'slide_left':
              transDx += (1 - ease) * previewWidth;
              break;
            case 'slide_right':
              transDx -= (1 - ease) * previewWidth;
              break;
            case 'slide_up':
              transDy += (1 - ease) * previewHeight;
              break;
            case 'zoom_in':
              transScale *= 0.6 + 0.4 * ease;
              transAlpha *= ease;
              break;
            case 'zoom_out':
              transScale *= 1.4 - 0.4 * ease;
              transAlpha *= ease;
              break;
            case 'spin':
              transRot += (1 - ease) * 180;
              transAlpha *= ease;
              break;
            case 'flash_white':
              transAlpha *= ease;
              break;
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

        if (hasShake) {
          effDx = Math.sin(currentTime * 42) * 10;
          effDy = Math.cos(currentTime * 37) * 8;
        }
        if (hasPulse) {
          effScale = 1 + Math.sin(currentTime * 8) * 0.05;
        }

        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, clip.transform.opacity * transAlpha));
        ctx.globalCompositeOperation = clip.transform.blendMode || 'source-over';

        const cx = previewWidth / 2 + (clip.transform.x / 100) * previewWidth + transDx + effDx;
        const cy = previewHeight / 2 + (clip.transform.y / 100) * previewHeight + transDy + effDy;

        ctx.translate(cx, cy);
        ctx.rotate(((clip.transform.rotation + transRot) * Math.PI) / 180);
        ctx.scale(
          clip.transform.scale * transScale * effScale * (clip.transform.flipH ? -1 : 1),
          clip.transform.scale * transScale * effScale * (clip.transform.flipV ? -1 : 1)
        );

        if (clip.type === 'video' || clip.type === 'image') {
          const el =
            clip.type === 'video'
              ? clipMediaRef.current.get(clip.id)
              : clip.assetId
              ? imageCacheRef.current.get(clip.assetId)
              : undefined;

          const ready =
            el instanceof HTMLVideoElement
              ? el.readyState >= 2
              : el instanceof HTMLImageElement
              ? el.complete && el.naturalWidth > 0
              : false;

          if (ready && (el instanceof HTMLVideoElement || el instanceof HTMLImageElement)) {
            const natW = el instanceof HTMLVideoElement ? el.videoWidth : el.naturalWidth;
            const natH = el instanceof HTMLVideoElement ? el.videoHeight : el.naturalHeight;
            const fitScale = Math.min(previewWidth / Math.max(1, natW), previewHeight / Math.max(1, natH));
            const drawW = natW * fitScale;
            const drawH = natH * fitScale;

            ctx.filter = buildCssFilter(clip);

            if (clip.chromaKey.enabled || clip.aiBackground.enabled) {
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
                  ctx.drawImage(el, -drawW / 2, -drawH / 2, drawW, drawH);
                  ctx.restore();
                }

                octx.drawImage(el, 0, 0, ow, oh);
                const imgData = octx.getImageData(0, 0, ow, oh);
                const data = imgData.data;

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
            } else {
              ctx.drawImage(el, -drawW / 2, -drawH / 2, drawW, drawH);
            }

            ctx.filter = 'none';

            if (hasGlitch) {
              ctx.save();
              ctx.globalAlpha = 0.35;
              ctx.globalCompositeOperation = 'screen';
              const shift = Math.sin(currentTime * 35) * 14;
              ctx.drawImage(el, -drawW / 2 + shift, -drawH / 2, drawW, drawH);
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
            if (hasFilmGrain || clip.adjustments.vignette > 0) {
              const vig = clip.adjustments.vignette / 100;
              if (vig > 0) {
                const grad = ctx.createRadialGradient(0, 0, drawW * 0.25, 0, 0, drawW * 0.7);
                grad.addColorStop(0, 'rgba(0,0,0,0)');
                grad.addColorStop(1, `rgba(0,0,0,${(vig * 0.85).toFixed(2)})`);
                ctx.fillStyle = grad;
                ctx.fillRect(-drawW / 2, -drawH / 2, drawW, drawH);
              }
            }
          }
        } else if ((clip.type === 'text' || clip.type === 'caption' || clip.type === 'sticker') && clip.text) {
          const t = clip.text;
          let textScale = 1;
          let textOffsetY = 0;
          let textAlpha = 1;

          if (t.animation === 'fade') {
            textAlpha = Math.min(1, localTime / 0.35);
          } else if (t.animation === 'pop') {
            const p = Math.min(1, localTime / 0.25);
            textScale = 0.4 + 0.6 * (1 + Math.sin(p * Math.PI * 0.5) * 0.15);
          } else if (t.animation === 'slideUp') {
            const p = Math.min(1, localTime / 0.35);
            textOffsetY = (1 - p) * 40;
            textAlpha = p;
          } else if (t.animation === 'bounce') {
            textOffsetY = -Math.abs(Math.sin(localTime * 6)) * 14;
          }

          ctx.globalAlpha *= textAlpha;
          ctx.scale(textScale, textScale);
          ctx.translate(0, textOffsetY);

          const scaledFontSize = (t.fontSize * previewWidth) / 1280;
          ctx.font = `${t.fontWeight} ${scaledFontSize}px ${t.fontFamily}`;
          ctx.textAlign = t.align;
          ctx.textBaseline = 'middle';

          let displayText = t.content;
          if (t.animation === 'typewriter') {
            const chars = Math.max(1, Math.floor(progress * t.content.length * 1.4));
            displayText = t.content.slice(0, chars);
          }

          const metrics = ctx.measureText(displayText);
          const padX = 18;
          const padY = 10;
          const boxW = metrics.width + padX * 2;
          const boxH = scaledFontSize + padY * 2;

          if (t.backgroundOpacity > 0) {
            ctx.save();
            ctx.fillStyle = t.backgroundColor;
            ctx.globalAlpha *= t.backgroundOpacity;
            const bx = t.align === 'center' ? -boxW / 2 : t.align === 'right' ? -boxW + padX : -padX;
            ctx.beginPath();
            ctx.roundRect(bx, -boxH / 2, boxW, boxH, 10);
            ctx.fill();
            ctx.restore();
          }

          ctx.shadowColor = t.shadowColor;
          ctx.shadowBlur = t.shadowBlur;

          if (t.animation === 'karaoke') {
            const words = displayText.split(/\s+/).filter(Boolean);
            const activeWordIdx = Math.min(words.length - 1, Math.floor(progress * words.length));
            const totalW = ctx.measureText(displayText).width;
            let xCursor = -totalW / 2;
            ctx.textAlign = 'left';
            words.forEach((word, idx) => {
              const wordWithSpace = idx < words.length - 1 ? `${word} ` : word;
              if (t.strokeWidth > 0) {
                ctx.lineWidth = t.strokeWidth;
                ctx.strokeStyle = t.strokeColor;
                ctx.lineJoin = 'round';
                ctx.strokeText(wordWithSpace, xCursor, 0);
              }
              ctx.fillStyle = idx === activeWordIdx ? t.karaokeHighlightColor || '#ffe600' : t.color;
              ctx.fillText(wordWithSpace, xCursor, 0);
              xCursor += ctx.measureText(wordWithSpace).width;
            });
          } else {
            if (t.strokeWidth > 0) {
              ctx.lineWidth = t.strokeWidth;
              ctx.strokeStyle = t.strokeColor;
              ctx.lineJoin = 'round';
              ctx.strokeText(displayText, 0, 0);
            }
            ctx.fillStyle = t.color;
            ctx.fillText(displayText, 0, 0);
          }
        }

        if (clip.id === selectedClipId) {
          ctx.strokeStyle = '#00d4e5';
          ctx.lineWidth = 2;
          ctx.setLineDash([6, 4]);
          const fw = clip.type === 'text' || clip.type === 'caption' || clip.type === 'sticker' ? 320 : previewWidth * 0.92;
          const fh = clip.type === 'text' || clip.type === 'caption' || clip.type === 'sticker' ? 90 : previewHeight * 0.92;
          ctx.strokeRect(-fw / 2, -fh / 2, fw, fh);
          ctx.setLineDash([]);
        }

        ctx.restore();
      }
    }

    for (const [cid, el] of clipMediaRef.current.entries()) {
      if (!activeClipIds.has(cid) && !el.paused) {
        el.pause();
      }
    }

    if (showSafeZones) {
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
  }, [clips, tracks, currentTime, isPlaying, aspectRatio, selectedClipId, showSafeZones, masterMuted, mediaAssets, renderTick]);

  const handleCanvasMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!selectedClipId) return;
    const clip = clips.find((c) => c.id === selectedClipId);
    if (!clip) return;
    setDraggingCanvas(true);
    dragStartRef.current = {
      mx: e.clientX,
      my: e.clientY,
      cx: clip.transform.x,
      cy: clip.transform.y,
    };
  };

  useEffect(() => {
    if (!draggingCanvas) return;
    const handleMove = (e: MouseEvent) => {
      if (!dragStartRef.current || !selectedClipId || !canvasRef.current) return;
      const rect = canvasRef.current.getBoundingClientRect();
      const dxPct = ((e.clientX - dragStartRef.current.mx) / rect.width) * 100;
      const dyPct = ((e.clientY - dragStartRef.current.my) / rect.height) * 100;
      updateClip(selectedClipId, (c) => ({
        ...c,
        transform: {
          ...c.transform,
          x: Math.round((dragStartRef.current!.cx + dxPct) * 10) / 10,
          y: Math.round((dragStartRef.current!.cy + dyPct) * 10) / 10,
        },
      }));
    };
    const handleUp = () => setDraggingCanvas(false);
    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);
    return () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
    };
  }, [draggingCanvas, selectedClipId, updateClip]);

  return (
    <section
      style={{
        flex: 1,
        display: 'flex',
        flexDirection: 'column',
        background: '#0b0c0f',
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
          background: '#111317',
          fontSize: 11,
          color: '#8f98a8',
        }}
      >
        <span>Önizleme ({aspectRatio.width}×{aspectRatio.height})</span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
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
            {masterMuted ? <VolumeX size={13} /> : <Volume2 size={13} />}
          </button>
        </div>
      </div>

      <div
        style={{
          flex: 1,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 16,
          minHeight: 0,
          position: 'relative',
        }}
      >
        <canvas
          ref={canvasRef}
          onMouseDown={handleCanvasMouseDown}
          className="checkerboard-bg"
          style={{
            maxWidth: '100%',
            maxHeight: '100%',
            aspectRatio: `${aspectRatio.width} / ${aspectRatio.height}`,
            borderRadius: 6,
            boxShadow: '0 10px 40px rgba(0,0,0,0.65)',
            border: '1px solid #242834',
            cursor: selectedClipId ? (draggingCanvas ? 'grabbing' : 'grab') : 'default',
          }}
        />
        {clips.length === 0 && (
          <div
            style={{
              position: 'absolute',
              pointerEvents: 'none',
              textAlign: 'center',
              color: '#6e7787',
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
      </div>

      <div
        style={{
          height: 40,
          borderTop: '1px solid #1b1e26',
          background: '#111317',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0 14px',
        }}
      >
        <div style={{ fontFamily: 'monospace', fontSize: 12, color: '#00d4e5', fontWeight: 600, minWidth: 140 }}>
          {formatTimecode(currentTime, fps)}{' '}
          <span style={{ color: '#616a7a' }}>/ {formatTimecode(totalDuration, fps)}</span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button className="btn-icon" title="Başa Sar" onClick={() => setCurrentTime(0)}>
            <SkipBack size={15} />
          </button>
          <button
            onClick={togglePlay}
            title="Oynat / Duraklat (Space)"
            style={{
              width: 30,
              height: 30,
              borderRadius: '50%',
              border: 'none',
              background: '#eef0f4',
              color: '#0e1015',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
            }}
          >
            {isPlaying ? <Pause size={15} fill="#0e1015" /> : <Play size={15} fill="#0e1015" style={{ marginLeft: 2 }} />}
          </button>
          <button className="btn-icon" title="Sona Git" onClick={() => setCurrentTime(totalDuration)}>
            <SkipForward size={15} />
          </button>
        </div>

        <div style={{ minWidth: 140, display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 6 }}>
          <span style={{ fontSize: 11, color: '#7a8394' }}>{aspectRatio.ratioText}</span>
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
