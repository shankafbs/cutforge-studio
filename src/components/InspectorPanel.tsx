import React, { useEffect, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Crop,
  Diamond,
  FlipHorizontal2,
  FlipVertical2,
  FolderUp,
  Gauge,
  Keyboard,
  Layers,
  Loader2,
  Music,
  Palette,
  RotateCcw,
  Scissors,
  Sliders,
  Sparkles,
  Trash2,
  Type,
  Video,
  Wand2,
  X,
} from 'lucide-react';
import { useEditorStore } from '../store/editorStore';
import { BUILTIN_CUBE_LUTS, cacheCubeLutFromText } from '../utils/cubeLut';
import {
  analyzePixelBufferColorStats,
  ClipColorStats,
  ColorDifferenceReport,
  computeColorDifference,
  computeColorMatchAdjustments,
} from '../utils/colorMatch';
import {
  CanvasBackgroundMode,
  InspectorTab,
  MaskShape,
  TextEntranceAnimation,
  TextExitAnimation,
  TextLoopAnimation,
  VoiceEffectPreset,
} from '../types/editor';
import {
  CANVAS_GRADIENTS,
  DEFAULT_ADJUSTMENTS,
  DEFAULT_MASK,
  DEFAULT_TRANSFORM,
  FONT_OPTIONS,
  MOTION_KEYFRAME_PRESETS,
  SUBTITLE_STYLE_PRESETS,
  TEXT_EFFECT_PRESETS,
} from '../utils/presets';

interface SliderRowProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  suffix?: string;
  onChange: (val: number) => void;
}

const SliderRow: React.FC<SliderRowProps> = ({
  label,
  value,
  min,
  max,
  step = 1,
  suffix = '',
  onChange,
}) => (
  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11 }}>
      <span style={{ color: 'var(--text-secondary)' }}>{label}</span>
      <span style={{ color: '#e2e6ee', fontFamily: 'monospace', fontSize: 11 }}>
        {Number.isInteger(step) ? Math.round(value) : value.toFixed(2)}
        {suffix}
      </span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      style={{ width: '100%' }}
    />
  </div>
);

const CanvasBackgroundCard: React.FC = () => {
  const backgroundMode = useEditorStore((s) => s.backgroundMode);
  const backgroundColor = useEditorStore((s) => s.backgroundColor);
  const backgroundGradient = useEditorStore((s) => s.backgroundGradient);
  const setBackgroundMode = useEditorStore((s) => s.setBackgroundMode);
  const setBackgroundColor = useEditorStore((s) => s.setBackgroundColor);
  const setBackgroundGradient = useEditorStore((s) => s.setBackgroundGradient);

  const modes: { id: CanvasBackgroundMode; label: string }[] = [
    { id: 'black', label: 'Siyah' },
    { id: 'blur', label: 'Bulanık Dolgu' },
    { id: 'color', label: 'Renk' },
    { id: 'gradient', label: 'Gradient' },
  ];

  return (
    <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span style={{ fontWeight: 700, fontSize: 12, display: 'flex', alignItems: 'center', gap: 5 }}>
          <Layers size={13} color="var(--accent)" /> Tuval Arka Planı
        </span>
        {backgroundMode === 'blur' && <span className="badge-free-pro">REELS PRO</span>}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 4 }}>
        {modes.map((m) => (
          <button
            key={m.id}
            type="button"
            className="btn-secondary"
            style={{
              padding: '5px 4px',
              fontSize: 10.5,
              borderColor: backgroundMode === m.id ? 'var(--accent)' : undefined,
              color: backgroundMode === m.id ? 'var(--accent)' : undefined,
              background: backgroundMode === m.id ? 'var(--accent-soft)' : undefined,
            }}
            onClick={() => setBackgroundMode(m.id)}
          >
            {m.label}
          </button>
        ))}
      </div>
      {backgroundMode === 'color' && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span style={{ fontSize: 11, color: 'var(--text-secondary)' }}>Arka Plan Rengi</span>
          <input
            type="color"
            value={backgroundColor}
            onChange={(e) => setBackgroundColor(e.target.value)}
            style={{ width: 56, height: 24, border: 'none', background: 'transparent', cursor: 'pointer' }}
          />
        </div>
      )}
      {backgroundMode === 'gradient' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 5 }}>
          {CANVAS_GRADIENTS.map((g) => (
            <button
              key={g.id}
              type="button"
              title={g.label}
              onClick={() => setBackgroundGradient(g.id)}
              style={{
                height: 24,
                borderRadius: 6,
                background: g.css,
                border: backgroundGradient === g.id ? '2px solid var(--accent)' : '1px solid var(--border-strong)',
                cursor: 'pointer',
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
};

export const InspectorPanel: React.FC = () => {
  const clips = useEditorStore((s) => s.clips);
  const mediaAssets = useEditorStore((s) => s.mediaAssets);
  const customFonts = useEditorStore((s) => s.customFonts);
  const addCustomFont = useEditorStore((s) => s.addCustomFont);
  const notify = useEditorStore((s) => s.notify);
  const selectedClipId = useEditorStore((s) => s.selectedClipId);
  const inspectorTab = useEditorStore((s) => s.inspectorTab);
  const setInspectorTab = useEditorStore((s) => s.setInspectorTab);
  const setCurrentTime = useEditorStore((s) => s.setCurrentTime);
  const updateClip = useEditorStore((s) => s.updateClip);
  const addOrUpdateKeyframe = useEditorStore((s) => s.addOrUpdateKeyframe);
  const removeKeyframe = useEditorStore((s) => s.removeKeyframe);
  const clearKeyframes = useEditorStore((s) => s.clearKeyframes);
  const applyMotionPreset = useEditorStore((s) => s.applyMotionPreset);
  const applyColorMatchBatch = useEditorStore((s) => s.applyColorMatchBatch);

  const clip = clips.find((c) => c.id === selectedClipId) || null;
  const crop = clip?.crop || { top: 0, bottom: 0, left: 0, right: 0 };

  // Auto Scene Color Matching state
  const visualTimelineClips = clips
    .filter((c) => (c.type === 'video' || c.type === 'image') && !c.disabled)
    .sort((a, b) => a.startTime - b.startTime);
  const [colorMatchRefId, setColorMatchRefId] = useState<string>('');
  const [colorMatchStrength, setColorMatchStrength] = useState<number>(85);
  const [colorMatchBusy, setColorMatchBusy] = useState<boolean>(false);
  const [colorMatchResult, setColorMatchResult] = useState<{
    refHex: string;
    targetHex: string;
    report: ColorDifferenceReport;
    matchedCount: number;
  } | null>(null);

  useEffect(() => {
    if (visualTimelineClips.length === 0) return;
    const stillValid = visualTimelineClips.some((c) => c.id === colorMatchRefId);
    if (!stillValid) {
      // Default to previous visual clip before selected clip, or first visual clip
      const idx = clip ? visualTimelineClips.findIndex((c) => c.id === clip.id) : -1;
      const fallback = idx > 0 ? visualTimelineClips[idx - 1] : visualTimelineClips[0];
      if (fallback) setColorMatchRefId(fallback.id);
    }
  }, [clip?.id, visualTimelineClips.length]);

  const sampleClipColorInBrowser = async (url: string, isImage: boolean, seekSec: number): Promise<ClipColorStats> => {
    const canvas = document.createElement('canvas');
    canvas.width = 96;
    canvas.height = 54;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Canvas oluşturulamadı');
    if (isImage) {
      await new Promise<void>((resolve, reject) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          ctx.drawImage(img, 0, 0, 96, 54);
          resolve();
        };
        img.onerror = () => reject(new Error('Görsel okunamadı'));
        img.src = url;
      });
    } else {
      await new Promise<void>((resolve, reject) => {
        const vid = document.createElement('video');
        vid.crossOrigin = 'anonymous';
        vid.muted = true;
        vid.preload = 'auto';
        const cleanup = () => {
          vid.src = '';
        };
        vid.onloadeddata = () => {
          const target = Math.min(Math.max(0.05, seekSec), Math.max(0.05, (vid.duration || 1) - 0.05));
          vid.currentTime = target;
        };
        vid.onseeked = () => {
          ctx.drawImage(vid, 0, 0, 96, 54);
          cleanup();
          resolve();
        };
        vid.onerror = () => {
          cleanup();
          reject(new Error('Video karesi okunamadı'));
        };
        vid.src = url;
      });
    }
    const imgData = ctx.getImageData(0, 0, 96, 54);
    return analyzePixelBufferColorStats(new Uint8Array(imgData.data.buffer), 4);
  };

  const analyzeTimelineClipColor = async (targetClip: (typeof clips)[number]): Promise<ClipColorStats> => {
    const asset = targetClip.assetId ? mediaAssets.find((a) => a.id === targetClip.assetId) : null;
    const filePath = asset?.filePath || targetClip.sourceFilePath;
    const isImage = targetClip.type === 'image';
    if (window.cutforge?.analyzeClipColor && filePath) {
      return window.cutforge.analyzeClipColor({
        filePath,
        sourceStart: targetClip.sourceStart || 0,
        duration: Math.max(0.25, targetClip.duration * (targetClip.speed || 1)),
        isImage,
      });
    }
    if (asset?.url) {
      return sampleClipColorInBrowser(
        asset.url,
        isImage,
        (targetClip.sourceStart || 0) + Math.min(1, targetClip.duration * 0.5)
      );
    }
    throw new Error(`"${targetClip.name}" için kaynak dosya bulunamadı.`);
  };

  const handleMatchSingleClipColor = async () => {
    if (!clip || (clip.type !== 'video' && clip.type !== 'image')) return;
    const refClip = visualTimelineClips.find((c) => c.id === colorMatchRefId);
    if (!refClip) {
      notify('Lütfen önce bir referans sahne seçin.', 'info');
      return;
    }
    if (refClip.id === clip.id) {
      notify('Referans sahne ile hedef sahne aynı! Farklı bir referans sahne seçin.', 'info');
      return;
    }
    setColorMatchBusy(true);
    try {
      const [refStats, srcStats] = await Promise.all([
        analyzeTimelineClipColor(refClip),
        analyzeTimelineClipColor(clip),
      ]);
      const report = computeColorDifference(srcStats, refStats);
      const matchedAdj = computeColorMatchAdjustments(srcStats, refStats, colorMatchStrength);
      applyColorMatchBatch(
        [{ clipId: clip.id, adjustments: matchedAdj }],
        `"${clip.name}" sahnesi "${refClip.name}" referansına eşitlendi! (Algılanan fark: %${report.diffPercent})`
      );
      setColorMatchResult({
        refHex: refStats.dominantHex,
        targetHex: srcStats.dominantHex,
        report,
        matchedCount: 1,
      });
    } catch (err) {
      notify(`Renk eşitleme hatası: ${String(err)}`, 'error');
    } finally {
      setColorMatchBusy(false);
    }
  };

  const handleMatchAllScenesColor = async () => {
    if (visualTimelineClips.length < 2) {
      notify('Otomatik sahne renk eşitleme için zaman çizelgesinde en az 2 video/görsel klip olmalıdır.', 'info');
      return;
    }
    const refClip =
      visualTimelineClips.find((c) => c.id === colorMatchRefId) ||
      (clip && (clip.type === 'video' || clip.type === 'image') ? clip : visualTimelineClips[0]);
    if (!refClip) return;

    setColorMatchBusy(true);
    try {
      const refStats = await analyzeTimelineClipColor(refClip);
      const targets = visualTimelineClips.filter((c) => c.id !== refClip.id);
      const updates: Array<{ clipId: string; adjustments: Partial<typeof DEFAULT_ADJUSTMENTS> }> = [];
      let maxReport: ColorDifferenceReport | null = null;
      let maxTargetHex = refStats.dominantHex;

      for (const tc of targets) {
        try {
          const st = await analyzeTimelineClipColor(tc);
          const rep = computeColorDifference(st, refStats);
          if (!maxReport || rep.diffPercent > maxReport.diffPercent) {
            maxReport = rep;
            maxTargetHex = st.dominantHex;
          }
          const adj = computeColorMatchAdjustments(st, refStats, colorMatchStrength);
          updates.push({ clipId: tc.id, adjustments: adj });
        } catch {
          // Skip unreadable clip cleanly
        }
      }

      if (updates.length === 0) {
        notify('Eşitlenecek okunabilir sahne bulunamadı.', 'info');
        return;
      }

      applyColorMatchBatch(
        updates,
        `${updates.length} sahnedeki renk farkları "${refClip.name}" referansına göre otomatik eşitlendi! (Ctrl+Z ile geri alabilirsiniz)`
      );
      if (maxReport) {
        setColorMatchResult({
          refHex: refStats.dominantHex,
          targetHex: maxTargetHex,
          report: maxReport,
          matchedCount: updates.length,
        });
      }
    } catch (err) {
      notify(`Toplu renk eşitleme hatası: ${String(err)}`, 'error');
    } finally {
      setColorMatchBusy(false);
    }
  };

  const applyCropAspectPreset = (targetRatio: number) => {
    if (!clip) return;
    const asset = clip.assetId ? mediaAssets.find((a) => a.id === clip.assetId) : null;
    const natW = asset?.width || 1920;
    const natH = asset?.height || 1080;
    const srcRatio = natW / Math.max(1, natH);
    let top = 0;
    let bottom = 0;
    let left = 0;
    let right = 0;
    if (srcRatio > targetRatio + 0.01) {
      // Source is wider -> crop left & right symmetrically
      const keepFrac = targetRatio / srcRatio;
      const sidePct = Math.min(45, Math.max(0, Math.round(((1 - keepFrac) / 2) * 1000) / 10));
      left = sidePct;
      right = sidePct;
    } else if (srcRatio < targetRatio - 0.01) {
      // Source is taller -> crop top & bottom symmetrically
      const keepFrac = srcRatio / targetRatio;
      const vertPct = Math.min(45, Math.max(0, Math.round(((1 - keepFrac) / 2) * 1000) / 10));
      top = vertPct;
      bottom = vertPct;
    }
    updateClip(clip.id, (c) => ({ ...c, crop: { top, bottom, left, right } }), true);
  };

  const handleImportCustomFont = async () => {
    if (!clip || !clip.text) return;
    if (!window.cutforge?.openFontDialog) {
      notify('Özel font yükleme masaüstü (Electron) uygulamasında çalışır.', 'info');
      return;
    }
    try {
      const meta = await window.cutforge.openFontDialog();
      if (!meta) return;
      try {
        const face = new FontFace(meta.family, `url("${meta.url}")`);
        const loaded = await face.load();
        document.fonts.add(loaded);
      } catch {
        // ignore preview font load error; FFmpeg still uses filePath
      }
      addCustomFont(meta);
      updateClip(
        clip.id,
        (c) => ({
          ...c,
          text: c.text ? { ...c.text, fontFamily: meta.family, fontFilePath: meta.filePath } : undefined,
        }),
        true
      );
      notify(`"${meta.name}" yazı tipi yüklendi ve uygulandı!`, 'success');
    } catch (err) {
      notify(`Font yüklenemedi: ${String(err)}`, 'error');
    }
  };

  const handleImportCustomLut = async () => {
    if (!clip) return;
    if (!window.cutforge?.openLutDialog) {
      notify('.cube LUT içe aktarma masaüstü (Electron) uygulamasında çalışır.', 'info');
      return;
    }
    try {
      const picked = await window.cutforge.openLutDialog();
      if (!picked) return;
      const parsed = cacheCubeLutFromText(picked.filePath, picked.content);
      if (!parsed) {
        notify('Seçilen .cube dosyası geçerli bir 3D/1D LUT tablosu içermiyor.', 'error');
        return;
      }
      updateClip(
        clip.id,
        (c) => ({
          ...c,
          lut: { name: picked.name || parsed.title, filePath: picked.filePath, intensity: c.lut?.intensity ?? 85 },
        }),
        true
      );
      notify(`"${picked.name || parsed.title}" LUT profili uygulandı!`, 'success');
    } catch (err) {
      notify(`LUT yüklenemedi: ${String(err)}`, 'error');
    }
  };

  const handleApplyBuiltInLut = async (presetId: string) => {
    if (!clip) return;
    if (!window.cutforge?.materializeBuiltInLut) {
      notify('Yerleşik .cube LUT motoru masaüstü uygulamasında çalışır.', 'info');
      return;
    }
    try {
      const res = await window.cutforge.materializeBuiltInLut(presetId);
      cacheCubeLutFromText(res.filePath, res.content);
      updateClip(
        clip.id,
        (c) => ({
          ...c,
          lut: { name: res.name, filePath: res.filePath, intensity: c.lut?.intensity ?? 80 },
        }),
        true
      );
      notify(`"${res.name}" (.cube LUT) uygulandı!`, 'success');
    } catch (err) {
      notify(`LUT uygulanamadı: ${String(err)}`, 'error');
    }
  };

  const tabs: { id: InspectorTab; label: string; icon: React.FC<{ size?: number }>; visible: boolean }[] = [
    { id: 'video', label: 'Video', icon: Video, visible: !clip || clip.type !== 'audio' },
    { id: 'text', label: 'Metin', icon: Type, visible: Boolean(clip && (clip.type === 'text' || clip.type === 'caption' || clip.type === 'sticker')) },
    { id: 'audio', label: 'Ses', icon: Music, visible: !clip || clip.type === 'video' || clip.type === 'audio' },
    { id: 'speed', label: 'Hız', icon: Gauge, visible: !clip || clip.type === 'video' || clip.type === 'audio' },
    { id: 'adjust', label: 'Ayarla', icon: Sliders, visible: !clip || clip.type === 'video' || clip.type === 'image' },
  ];

  const mask = clip?.mask || DEFAULT_MASK;
  const keyframes = clip?.keyframes || [];

  return (
    <aside
      style={{
        width: 316,
        display: 'flex',
        flexDirection: 'column',
        background: 'var(--bg-panel)',
        borderLeft: '1px solid var(--border-subtle)',
        flexShrink: 0,
        minHeight: 0,
      }}
    >
      {/* Inspector Tabs */}
      <div
        style={{
          display: 'flex',
          gap: 2,
          padding: '6px 8px',
          borderBottom: '1px solid var(--border-subtle)',
          background: 'var(--bg-topbar)',
        }}
      >
        {tabs
          .filter((t) => t.visible)
          .map((tab) => {
            const Icon = tab.icon;
            const active = inspectorTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setInspectorTab(tab.id)}
                style={{
                  flex: 1,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 4,
                  padding: '6px 4px',
                  borderRadius: 6,
                  border: 'none',
                  background: active ? 'var(--accent-soft)' : 'transparent',
                  color: active ? 'var(--accent)' : 'var(--text-secondary)',
                  fontWeight: 600,
                  fontSize: 11,
                  cursor: 'pointer',
                }}
              >
                <Icon size={13} />
                <span>{tab.label}</span>
              </button>
            );
          })}
      </div>

      {/* Inspector Body */}
      <div style={{ flex: 1, overflowY: 'auto', padding: 11, display: 'flex', flexDirection: 'column', gap: 11 }}>
        {!clip ? (
          <>
            <CanvasBackgroundCard />
            <div style={{ textAlign: 'center', color: 'var(--text-muted)', marginTop: 14, padding: '0 10px' }}>
              <Sliders size={22} style={{ margin: '0 auto 6px', opacity: 0.45 }} />
              <div style={{ fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 4 }}>Özellik Denetçisi</div>
              <div style={{ fontSize: 11, lineHeight: 1.45 }}>
                Dönüştürme, anahtar kare (keyframe), kırpma, maske, geçiş, hız, ses, metin animasyonu ve renk/LUT ayarları için zaman çizelgesinden bir klip seçin.
              </div>
            </div>

            {/* Compact Keyboard Shortcuts Card */}
            <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 7, marginTop: 4 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: 11, color: '#c4ccda' }}>
                <Keyboard size={13} color="var(--accent)" />
                <span>Klavye Kısayolları</span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                {[
                  { key: 'Space', label: 'Oynat / Duraklat' },
                  { key: 'Ctrl + B', label: 'Klibi İmleçten Böl' },
                  { key: 'Q / W', label: 'Sol / Sağ Kırp' },
                  { key: 'Ctrl + Z / Y', label: 'Geri Al / Yinele' },
                  { key: 'Shift + M', label: 'Sahne İşareti Ekle' },
                  { key: '← / →', label: 'Kare Kare İlerle' },
                  { key: 'Ctrl + S', label: 'Projeyi Kaydet' },
                  { key: 'Delete', label: 'Seçili Klibi Sil' },
                ].map((item) => (
                  <div
                    key={item.key}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      fontSize: 10.5,
                      color: '#8f99ab',
                    }}
                  >
                    <span>{item.label}</span>
                    <kbd
                      style={{
                        fontFamily: 'monospace',
                        fontSize: 9.5,
                        fontWeight: 700,
                        color: '#d4dce8',
                        background: '#11141a',
                        border: '1px solid var(--border-strong)',
                        borderRadius: 4,
                        padding: '1px 5px',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {item.key}
                    </kbd>
                  </div>
                ))}
              </div>
            </div>
          </>
        ) : (
          <>
            {/* Clip Title Badge */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '6px 9px',
                borderRadius: 7,
                background: '#1b1e26',
                border: '1px solid #292f3c',
              }}
            >
              <span
                style={{
                  fontWeight: 700,
                  fontSize: 12,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {clip.name}
              </span>
              <span style={{ fontSize: 10, color: 'var(--accent)', textTransform: 'uppercase', fontWeight: 700 }}>
                {clip.type}
              </span>
            </div>

            {/* VIDEO / TRANSFORM / KEYFRAMES / MASKS / TRANSITIONS TAB */}
            {inspectorTab === 'video' && clip.type !== 'audio' && (
              <>
                <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span style={{ fontWeight: 700, fontSize: 12 }}>Temel Dönüştürme</span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                      <button
                        className="btn-secondary"
                        style={{ padding: '3px 7px', fontSize: 10, color: 'var(--accent)', borderColor: 'var(--accent-border)' }}
                        title="Oynatma çubuğunun bulunduğu ana anahtar kare (Keyframe) ekle"
                        onClick={() => addOrUpdateKeyframe(clip.id)}
                      >
                        <Diamond size={11} /> Keyframe
                      </button>
                      <button
                        className="btn-icon"
                        title="Varsayılana Sıfırla"
                        onClick={() => updateClip(clip.id, (c) => ({ ...c, transform: { ...DEFAULT_TRANSFORM } }), true)}
                      >
                        <RotateCcw size={13} />
                      </button>
                    </div>
                  </div>

                  <SliderRow
                    label="Ölçek (Zoom)"
                    value={clip.transform.scale * 100}
                    min={10}
                    max={500}
                    suffix="%"
                    onChange={(v) =>
                      updateClip(clip.id, (c) => ({ ...c, transform: { ...c.transform, scale: v / 100 } }))
                    }
                  />
                  <SliderRow
                    label="Konum X"
                    value={clip.transform.x}
                    min={-200}
                    max={200}
                    step={0.5}
                    suffix="%"
                    onChange={(v) => updateClip(clip.id, (c) => ({ ...c, transform: { ...c.transform, x: v } }))}
                  />
                  <SliderRow
                    label="Konum Y"
                    value={clip.transform.y}
                    min={-200}
                    max={200}
                    step={0.5}
                    suffix="%"
                    onChange={(v) => updateClip(clip.id, (c) => ({ ...c, transform: { ...c.transform, y: v } }))}
                  />
                  <SliderRow
                    label="Döndürme"
                    value={clip.transform.rotation}
                    min={-180}
                    max={180}
                    suffix="°"
                    onChange={(v) => updateClip(clip.id, (c) => ({ ...c, transform: { ...c.transform, rotation: v } }))}
                  />
                  <SliderRow
                    label="Opaklık"
                    value={clip.transform.opacity * 100}
                    min={0}
                    max={100}
                    suffix="%"
                    onChange={(v) =>
                      updateClip(clip.id, (c) => ({ ...c, transform: { ...c.transform, opacity: v / 100 } }))
                    }
                  />

                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      className="btn-secondary"
                      style={{
                        flex: 1,
                        borderColor: clip.transform.flipH ? 'var(--accent)' : undefined,
                        color: clip.transform.flipH ? 'var(--accent)' : undefined,
                      }}
                      onClick={() =>
                        updateClip(clip.id, (c) => ({ ...c, transform: { ...c.transform, flipH: !c.transform.flipH } }), true)
                      }
                    >
                      <FlipHorizontal2 size={13} /> Ayna
                    </button>
                    <button
                      className="btn-secondary"
                      style={{
                        flex: 1,
                        borderColor: clip.transform.flipV ? 'var(--accent)' : undefined,
                        color: clip.transform.flipV ? 'var(--accent)' : undefined,
                      }}
                      onClick={() =>
                        updateClip(clip.id, (c) => ({ ...c, transform: { ...c.transform, flipV: !c.transform.flipV } }), true)
                      }
                    >
                      <FlipVertical2 size={13} /> Dikey
                    </button>
                  </div>

                  <div>
                    <label style={{ fontSize: 11, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>
                      Karışım Modu (Blend)
                    </label>
                    <select
                      className="input-dark"
                      value={clip.transform.blendMode}
                      onChange={(e) =>
                        updateClip(clip.id, (c) => ({
                          ...c,
                          transform: { ...c.transform, blendMode: e.target.value as GlobalCompositeOperation },
                        }))
                      }
                    >
                      <option value="source-over">Normal</option>
                      <option value="screen">Ekran (Screen)</option>
                      <option value="multiply">Çarpma (Multiply)</option>
                      <option value="overlay">Kaplama (Overlay)</option>
                      <option value="lighten">Aydınlat</option>
                      <option value="darken">Karart</option>
                    </select>
                  </div>
                </div>

                {/* PRECISION CROP (ÜST / ALT / SOL / SAĞ %) */}
                {(clip.type === 'video' || clip.type === 'image') && (
                  <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <span style={{ fontWeight: 700, fontSize: 12, display: 'flex', alignItems: 'center', gap: 5 }}>
                        <Crop size={13} color="var(--accent)" /> Kırpma (Crop)
                      </span>
                      {(crop.top > 0 || crop.bottom > 0 || crop.left > 0 || crop.right > 0) && (
                        <button
                          type="button"
                          className="btn-icon"
                          title="Kırpmayı Sıfırla"
                          onClick={() => updateClip(clip.id, (c) => ({ ...c, crop: { top: 0, bottom: 0, left: 0, right: 0 } }), true)}
                        >
                          <RotateCcw size={13} />
                        </button>
                      )}
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 4 }}>
                      {[
                        { label: '16:9', ratio: 16 / 9 },
                        { label: '9:16', ratio: 9 / 16 },
                        { label: '1:1', ratio: 1 },
                        { label: '4:5', ratio: 4 / 5 },
                        { label: '2.35', ratio: 2.35 },
                      ].map((p) => (
                        <button
                          key={p.label}
                          type="button"
                          className="btn-secondary"
                          style={{ padding: '4px 0', fontSize: 10, justifyContent: 'center' }}
                          title={`Klibi ${p.label} oranına simetrik kırp`}
                          onClick={() => applyCropAspectPreset(p.ratio)}
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>

                    <SliderRow
                      label="Üstten Kırp"
                      value={crop.top}
                      min={0}
                      max={45}
                      step={0.5}
                      suffix="%"
                      onChange={(v) => updateClip(clip.id, (c) => ({ ...c, crop: { ...crop, top: v } }))}
                    />
                    <SliderRow
                      label="Alttan Kırp"
                      value={crop.bottom}
                      min={0}
                      max={45}
                      step={0.5}
                      suffix="%"
                      onChange={(v) => updateClip(clip.id, (c) => ({ ...c, crop: { ...crop, bottom: v } }))}
                    />
                    <SliderRow
                      label="Soldan Kırp"
                      value={crop.left}
                      min={0}
                      max={45}
                      step={0.5}
                      suffix="%"
                      onChange={(v) => updateClip(clip.id, (c) => ({ ...c, crop: { ...crop, left: v } }))}
                    />
                    <SliderRow
                      label="Sağdan Kırp"
                      value={crop.right}
                      min={0}
                      max={45}
                      step={0.5}
                      suffix="%"
                      onChange={(v) => updateClip(clip.id, (c) => ({ ...c, crop: { ...crop, right: v } }))}
                    />
                  </div>
                )}

                {/* KEYFRAMES & KEN BURNS MOTION PRESETS */}
                <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span style={{ fontWeight: 700, fontSize: 12, display: 'flex', alignItems: 'center', gap: 5 }}>
                      <Sparkles size={13} color="var(--accent)" /> Anahtar Kare & Hareket
                    </span>
                    {keyframes.length > 0 && (
                      <button
                        className="btn-icon"
                        style={{ width: 22, height: 22, color: '#ff7b8a' }}
                        title="Tüm Anahtar Kareleri Temizle"
                        onClick={() => clearKeyframes(clip.id)}
                      >
                        <Trash2 size={12} />
                      </button>
                    )}
                  </div>

                  {keyframes.length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                      {keyframes.map((kf) => (
                        <div
                          key={kf.id}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                            padding: '2px 6px',
                            borderRadius: 5,
                            background: 'var(--accent-soft)',
                            border: '1px solid var(--accent-border)',
                            fontSize: 10,
                            color: 'var(--accent)',
                          }}
                        >
                          <button
                            type="button"
                            onClick={() => setCurrentTime(clip.startTime + kf.time)}
                            style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', fontSize: 10, fontFamily: 'monospace' }}
                          >
                            ◆ {kf.time.toFixed(1)}s ({Math.round(kf.scale * 100)}%)
                          </button>
                          <button
                            type="button"
                            onClick={() => removeKeyframe(clip.id, kf.id)}
                            style={{ background: 'none', border: 'none', color: '#ff7b8a', cursor: 'pointer', padding: 0, display: 'flex' }}
                          >
                            <X size={10} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 5 }}>
                    {MOTION_KEYFRAME_PRESETS.map((mp) => (
                      <button
                        key={mp.id}
                        type="button"
                        className="btn-secondary"
                        title={mp.description}
                        style={{ padding: '5px 6px', fontSize: 10, justifyContent: 'flex-start' }}
                        onClick={() => applyMotionPreset(clip.id, mp.id)}
                      >
                        {mp.name}
                      </button>
                    ))}
                  </div>
                </div>

                {/* QUICK IN/OUT TRANSITIONS EDITOR */}
                {(clip.type === 'video' || clip.type === 'image') && (
                  <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div style={{ fontWeight: 700, fontSize: 12 }}>Sahne Geçişleri (Fade In / Out)</div>
                    <div style={{ display: 'flex', gap: 5 }}>
                      <button
                        type="button"
                        className="btn-secondary"
                        style={{
                          flex: 1,
                          fontSize: 10.5,
                          padding: '5px 6px',
                          borderColor: clip.transitionIn ? 'var(--accent)' : undefined,
                          color: clip.transitionIn ? 'var(--accent)' : undefined,
                        }}
                        onClick={() =>
                          updateClip(
                            clip.id,
                            (c) => ({
                              ...c,
                              transitionIn: c.transitionIn ? null : { id: 'fade', name: 'Fade In / Fade Out', duration: 0.7 },
                            }),
                            true
                          )
                        }
                      >
                        {clip.transitionIn ? `Giriş: ${clip.transitionIn.name.slice(0, 10)}` : '+ Fade In'}
                      </button>
                      <button
                        type="button"
                        className="btn-secondary"
                        style={{
                          flex: 1,
                          fontSize: 10.5,
                          padding: '5px 6px',
                          borderColor: clip.transitionOut ? '#9b5de5' : undefined,
                          color: clip.transitionOut ? '#d6b4ff' : undefined,
                        }}
                        onClick={() =>
                          updateClip(
                            clip.id,
                            (c) => ({
                              ...c,
                              transitionOut: c.transitionOut ? null : { id: 'fade', name: 'Fade In / Fade Out', duration: 0.7 },
                            }),
                            true
                          )
                        }
                      >
                        {clip.transitionOut ? `Çıkış: ${clip.transitionOut.name.slice(0, 10)}` : '+ Fade Out'}
                      </button>
                    </div>
                    {clip.transitionIn && (
                      <SliderRow
                        label="Giriş Geçiş Süresi"
                        value={clip.transitionIn.duration}
                        min={0.2}
                        max={3}
                        step={0.05}
                        suffix=" sn"
                        onChange={(v) =>
                          updateClip(clip.id, (c) => ({
                            ...c,
                            transitionIn: c.transitionIn ? { ...c.transitionIn, duration: v } : null,
                          }))
                        }
                      />
                    )}
                    {clip.transitionOut && (
                      <SliderRow
                        label="Çıkış Geçiş Süresi"
                        value={clip.transitionOut.duration}
                        min={0.2}
                        max={3}
                        step={0.05}
                        suffix=" sn"
                        onChange={(v) =>
                          updateClip(clip.id, (c) => ({
                            ...c,
                            transitionOut: c.transitionOut ? { ...c.transitionOut, duration: v } : null,
                          }))
                        }
                      />
                    )}
                  </div>
                )}

                {/* SHAPE MASKING (OpenCut & CapCut Pro) */}
                {(clip.type === 'video' || clip.type === 'image') && (
                  <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div style={{ fontWeight: 700, fontSize: 12, display: 'flex', alignItems: 'center', gap: 5 }}>
                      <Scissors size={13} color="var(--accent)" /> Maske & Sinema Çerçevesi
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 4 }}>
                      {(
                        [
                          { id: 'none', label: 'Yok' },
                          { id: 'letterbox', label: '2.35:1 Bar' },
                          { id: 'circle', label: 'Daire' },
                          { id: 'rect', label: 'Kutu' },
                          { id: 'splitH', label: 'Yatay Böl' },
                          { id: 'splitV', label: 'Dikey Böl' },
                        ] as { id: MaskShape; label: string }[]
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          className="btn-secondary"
                          style={{
                            padding: '4px 3px',
                            fontSize: 10,
                            borderColor: mask.shape === opt.id ? 'var(--accent)' : undefined,
                            color: mask.shape === opt.id ? 'var(--accent)' : undefined,
                            background: mask.shape === opt.id ? 'var(--accent-soft)' : undefined,
                          }}
                          onClick={() =>
                            updateClip(clip.id, (c) => ({ ...c, mask: { ...DEFAULT_MASK, ...c.mask, shape: opt.id } }), true)
                          }
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                    {(mask.shape === 'circle' || mask.shape === 'rect') && (
                      <SliderRow
                        label="Maske Boyutu"
                        value={mask.scale}
                        min={25}
                        max={100}
                        suffix="%"
                        onChange={(v) =>
                          updateClip(clip.id, (c) => ({ ...c, mask: { ...DEFAULT_MASK, ...c.mask, scale: v } }))
                        }
                      />
                    )}
                    {mask.shape === 'rect' && (
                      <SliderRow
                        label="Köşe Yuvarlaklığı"
                        value={mask.roundness}
                        min={0}
                        max={100}
                        suffix="%"
                        onChange={(v) =>
                          updateClip(clip.id, (c) => ({ ...c, mask: { ...DEFAULT_MASK, ...c.mask, roundness: v } }))
                        }
                      />
                    )}
                  </div>
                )}

                <CanvasBackgroundCard />
              </>
            )}

            {/* TEXT & CAPCUT PRO EFFECTS TAB */}
            {inspectorTab === 'text' && clip.text && (
              <>
                <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                    <span style={{ fontWeight: 700, fontSize: 12 }}>
                      {clip.type === 'caption' ? 'Altyazı Stili & Opaklık' : 'Metin & Opaklık'}
                    </span>
                    {clip.type === 'caption' ? (
                      <button
                        type="button"
                        className="btn-secondary"
                        style={{ padding: '3px 7px', fontSize: 10, color: 'var(--accent)', borderColor: 'var(--accent-border)' }}
                        title="Bu altyazının renk, boyut, opaklık ve efektlerini tüm altyazılara uygular"
                        onClick={() => useEditorStore.getState().applyTextStyleToAllCaptions(clip.id)}
                      >
                        Tüm Altyazılara Uygula
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="btn-secondary"
                        style={{ padding: '3px 8px', fontSize: 10, color: 'var(--accent)', borderColor: 'var(--accent-border)' }}
                        title="Aynı zaman aralığında hemen altına yeni bağımsız metin katmanı ekle (farklı renk/font verilebilir)"
                        onClick={() =>
                          useEditorStore.getState().addTextClip(
                            {
                              content: 'Alt Metin',
                              color: clip.text?.color === '#ffd60a' ? '#ffffff' : '#ffd60a',
                              fontSize: Math.max(24, Math.round((clip.text?.fontSize || 48) * 0.85)),
                            },
                            clip.startTime,
                            clip.duration,
                            'Alt Metin',
                            { yPercent: Math.min(44, (clip.transform.y || 0) + 12) }
                          )
                        }
                      >
                        + Altına Metin Ekle
                      </button>
                    )}
                  </div>

                  <textarea
                    className="input-dark"
                    rows={3}
                    value={clip.text.content}
                    onChange={(e) =>
                      updateClip(clip.id, (c) => ({
                        ...c,
                        name: e.target.value.slice(0, 22) || c.name,
                        text: c.text ? { ...c.text, content: e.target.value } : undefined,
                      }))
                    }
                  />

                  {/* Popular Cinema & Social Subtitle Presets */}
                  <div>
                    <div style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 5 }}>
                      Popüler Altyazı Stilleri (Tek Tık)
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 4 }}>
                      {SUBTITLE_STYLE_PRESETS.map((sp) => (
                        <button
                          key={sp.id}
                          type="button"
                          title={sp.description}
                          onClick={() =>
                            updateClip(
                              clip.id,
                              (c) => ({
                                ...c,
                                transform: { ...c.transform, opacity: sp.opacity },
                                text: c.text ? { ...c.text, ...sp.settings } : undefined,
                              }),
                              true
                            )
                          }
                          style={{
                            background: sp.swatchBg,
                            border: clip.text?.effectPreset === sp.settings.effectPreset ? '1.5px solid var(--accent)' : '1px solid #2c3240',
                            borderRadius: 6,
                            padding: '5px 3px',
                            cursor: 'pointer',
                            color: sp.swatchColor,
                            fontSize: 9.5,
                            fontWeight: 700,
                            textAlign: 'center',
                          }}
                        >
                          {sp.name}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Prominent Text / Caption Opacity Slider */}
                  <SliderRow
                    label="Yazı Opaklığı"
                    value={clip.transform.opacity * 100}
                    min={0}
                    max={100}
                    suffix="%"
                    onChange={(v) =>
                      updateClip(clip.id, (c) => ({ ...c, transform: { ...c.transform, opacity: v / 100 } }))
                    }
                  />

                  <SliderRow
                    label="Yazı Boyutu"
                    value={clip.text.fontSize}
                    min={18}
                    max={180}
                    suffix="px"
                    onChange={(v) =>
                      updateClip(clip.id, (c) => ({ ...c, text: c.text ? { ...c.text, fontSize: v } : undefined }))
                    }
                  />

                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
                      <label style={{ fontSize: 11, color: 'var(--text-secondary)' }}>Yazı Tipi</label>
                      <button
                        type="button"
                        className="btn-secondary"
                        style={{
                          padding: '2px 7px',
                          fontSize: 10,
                          color: 'var(--accent)',
                          borderColor: 'var(--accent-border)',
                        }}
                        title="Bilgisayarınızdan özel .TTF veya .OTF yazı tipi yükleyin (dışa aktarmada birebir kullanılır)"
                        onClick={handleImportCustomFont}
                      >
                        <FolderUp size={10} /> + Özel Font (.ttf)
                      </button>
                    </div>
                    <select
                      className="input-dark"
                      value={clip.text.fontFamily}
                      onChange={(e) => {
                        const val = e.target.value;
                        const custom = customFonts.find((cf) => cf.family === val);
                        updateClip(
                          clip.id,
                          (c) => ({
                            ...c,
                            text: c.text
                              ? {
                                  ...c.text,
                                  fontFamily: val,
                                  fontFilePath: custom ? custom.filePath : undefined,
                                }
                              : undefined,
                          }),
                          true
                        );
                      }}
                    >
                      {customFonts.length > 0 && (
                        <optgroup label="Özel Fontlarım (.ttf / .otf)">
                          {customFonts.map((cf) => (
                            <option key={cf.id} value={cf.family}>
                              ★ {cf.name}
                            </option>
                          ))}
                        </optgroup>
                      )}
                      <optgroup label="Standart Yazı Tipleri">
                        {FONT_OPTIONS.map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.label}
                          </option>
                        ))}
                      </optgroup>
                    </select>
                  </div>

                  {/* Alignment + Bold / Italic / Uppercase */}
                  <div style={{ display: 'flex', gap: 4 }}>
                    {(
                      [
                        { id: 'left', icon: AlignLeft },
                        { id: 'center', icon: AlignCenter },
                        { id: 'right', icon: AlignRight },
                      ] as const
                    ).map((al) => {
                      const Icon = al.icon;
                      const active = clip.text?.align === al.id;
                      return (
                        <button
                          key={al.id}
                          type="button"
                          className="btn-secondary"
                          style={{
                            flex: 1,
                            padding: '5px 0',
                            borderColor: active ? 'var(--accent)' : undefined,
                            color: active ? 'var(--accent)' : undefined,
                          }}
                          onClick={() =>
                            updateClip(clip.id, (c) => ({ ...c, text: c.text ? { ...c.text, align: al.id } : undefined }))
                          }
                        >
                          <Icon size={13} />
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      className="btn-secondary"
                      title="Kalın (Bold)"
                      style={{
                        width: 30,
                        padding: '5px 0',
                        fontWeight: 900,
                        borderColor: clip.text.fontWeight !== 'normal' ? 'var(--accent)' : undefined,
                        color: clip.text.fontWeight !== 'normal' ? 'var(--accent)' : undefined,
                      }}
                      onClick={() =>
                        updateClip(clip.id, (c) => ({
                          ...c,
                          text: c.text ? { ...c.text, fontWeight: c.text.fontWeight === 'normal' ? 'bold' : 'normal' } : undefined,
                        }))
                      }
                    >
                      B
                    </button>
                    <button
                      type="button"
                      className="btn-secondary"
                      title="İtalik"
                      style={{
                        width: 30,
                        padding: '5px 0',
                        fontStyle: 'italic',
                        borderColor: clip.text.italic ? 'var(--accent)' : undefined,
                        color: clip.text.italic ? 'var(--accent)' : undefined,
                      }}
                      onClick={() =>
                        updateClip(clip.id, (c) => ({
                          ...c,
                          text: c.text ? { ...c.text, italic: !c.text.italic } : undefined,
                        }))
                      }
                    >
                      I
                    </button>
                    <button
                      type="button"
                      className="btn-secondary"
                      title="TÜMÜ BÜYÜK HARF (Türkçe)"
                      style={{
                        width: 32,
                        padding: '5px 0',
                        fontSize: 10,
                        fontWeight: 700,
                        borderColor: clip.text.uppercase ? 'var(--accent)' : undefined,
                        color: clip.text.uppercase ? 'var(--accent)' : undefined,
                      }}
                      onClick={() =>
                        updateClip(clip.id, (c) => ({
                          ...c,
                          text: c.text ? { ...c.text, uppercase: !c.text.uppercase } : undefined,
                        }))
                      }
                    >
                      AA
                    </button>
                  </div>

                  <SliderRow
                    label="Harf Aralığı"
                    value={clip.text.letterSpacing || 0}
                    min={0}
                    max={24}
                    suffix="px"
                    onChange={(v) =>
                      updateClip(clip.id, (c) => ({ ...c, text: c.text ? { ...c.text, letterSpacing: v } : undefined }))
                    }
                  />

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 5 }}>
                    <div>
                      <label style={{ fontSize: 10, color: 'var(--text-secondary)', display: 'block', marginBottom: 3 }}>Metin</label>
                      <input
                        type="color"
                        value={clip.text.color}
                        onChange={(e) =>
                          updateClip(clip.id, (c) => ({
                            ...c,
                            text: c.text ? { ...c.text, color: e.target.value, gradientColors: null } : undefined,
                          }))
                        }
                        style={{ width: '100%', height: 24, border: 'none', background: 'transparent', cursor: 'pointer' }}
                      />
                    </div>
                    <div>
                      <label style={{ fontSize: 10, color: 'var(--text-secondary)', display: 'block', marginBottom: 3 }}>Kontur</label>
                      <input
                        type="color"
                        value={clip.text.strokeColor}
                        onChange={(e) =>
                          updateClip(clip.id, (c) => ({
                            ...c,
                            text: c.text ? { ...c.text, strokeColor: e.target.value } : undefined,
                          }))
                        }
                        style={{ width: '100%', height: 24, border: 'none', background: 'transparent', cursor: 'pointer' }}
                      />
                    </div>
                    <div>
                      <label style={{ fontSize: 10, color: 'var(--text-secondary)', display: 'block', marginBottom: 3 }}>Parlama</label>
                      <input
                        type="color"
                        value={clip.text.glowColor || '#00f5d4'}
                        onChange={(e) =>
                          updateClip(clip.id, (c) => ({
                            ...c,
                            text: c.text
                              ? { ...c.text, glowColor: e.target.value, glowIntensity: Math.max(12, c.text.glowIntensity || 0) }
                              : undefined,
                          }))
                        }
                        style={{ width: '100%', height: 24, border: 'none', background: 'transparent', cursor: 'pointer' }}
                      />
                    </div>
                    <div>
                      <label style={{ fontSize: 10, color: 'var(--text-secondary)', display: 'block', marginBottom: 3 }}>Kutu</label>
                      <input
                        type="color"
                        value={clip.text.backgroundColor}
                        onChange={(e) =>
                          updateClip(clip.id, (c) => ({
                            ...c,
                            text: c.text ? { ...c.text, backgroundColor: e.target.value } : undefined,
                          }))
                        }
                        style={{ width: '100%', height: 24, border: 'none', background: 'transparent', cursor: 'pointer' }}
                      />
                    </div>
                  </div>
                </div>

                {/* CapCut Pro Text Effects Grid */}
                <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span style={{ fontWeight: 700, fontSize: 12, display: 'flex', alignItems: 'center', gap: 5 }}>
                      <Sparkles size={13} color="var(--accent)" /> CapCut Pro Yazı Efektleri
                    </span>
                    <span className="badge-free-pro">PRO</span>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 5 }}>
                    {TEXT_EFFECT_PRESETS.map((ef) => {
                      const active = (clip.text?.effectPreset || 'none') === ef.id;
                      return (
                        <button
                          key={ef.id}
                          type="button"
                          onClick={() =>
                            updateClip(
                              clip.id,
                              (c) => ({
                                ...c,
                                text: c.text ? { ...c.text, ...ef.settings } : undefined,
                              }),
                              true
                            )
                          }
                          style={{
                            background: ef.previewBg,
                            border: active ? '1.5px solid var(--accent)' : '1px solid #2c3344',
                            borderRadius: 7,
                            padding: '6px 4px',
                            cursor: 'pointer',
                            textAlign: 'center',
                            position: 'relative',
                          }}
                        >
                          <div
                            style={{
                              fontSize: 13,
                              fontWeight: 900,
                              color: ef.previewColor,
                              textShadow:
                                ef.id.startsWith('neon') || ef.id === 'fire_glow'
                                  ? `0 0 8px ${ef.previewColor}`
                                  : '0 1px 3px rgba(0,0,0,0.85)',
                            }}
                          >
                            Aa
                          </div>
                          <div style={{ fontSize: 9.5, color: '#d8dee9', marginTop: 2, fontWeight: 600 }}>{ef.name}</div>
                        </button>
                      );
                    })}
                  </div>

                  <SliderRow
                    label="Kontur Kalınlığı"
                    value={clip.text.strokeWidth}
                    min={0}
                    max={18}
                    suffix="px"
                    onChange={(v) =>
                      updateClip(clip.id, (c) => ({ ...c, text: c.text ? { ...c.text, strokeWidth: v } : undefined }))
                    }
                  />
                  <SliderRow
                    label="Neon Parlama (Glow)"
                    value={clip.text.glowIntensity || 0}
                    min={0}
                    max={40}
                    suffix="px"
                    onChange={(v) =>
                      updateClip(clip.id, (c) => ({
                        ...c,
                        text: c.text ? { ...c.text, glowIntensity: v, glowColor: c.text.glowColor || '#00f5d4' } : undefined,
                      }))
                    }
                  />
                  <SliderRow
                    label="Gölge Bulanıklığı"
                    value={clip.text.shadowBlur || 0}
                    min={0}
                    max={32}
                    suffix="px"
                    onChange={(v) =>
                      updateClip(clip.id, (c) => ({ ...c, text: c.text ? { ...c.text, shadowBlur: v } : undefined }))
                    }
                  />
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                    <SliderRow
                      label="Gölge X"
                      value={clip.text.shadowOffsetX || 0}
                      min={-16}
                      max={16}
                      suffix="px"
                      onChange={(v) =>
                        updateClip(clip.id, (c) => ({ ...c, text: c.text ? { ...c.text, shadowOffsetX: v } : undefined }))
                      }
                    />
                    <SliderRow
                      label="Gölge Y"
                      value={clip.text.shadowOffsetY || 0}
                      min={-16}
                      max={16}
                      suffix="px"
                      onChange={(v) =>
                        updateClip(clip.id, (c) => ({ ...c, text: c.text ? { ...c.text, shadowOffsetY: v } : undefined }))
                      }
                    />
                  </div>
                  <SliderRow
                    label="Kutu Arka Plan Opaklığı"
                    value={clip.text.backgroundOpacity * 100}
                    min={0}
                    max={100}
                    suffix="%"
                    onChange={(v) =>
                      updateClip(clip.id, (c) => ({
                        ...c,
                        text: c.text ? { ...c.text, backgroundOpacity: v / 100 } : undefined,
                      }))
                    }
                  />
                  {clip.text.backgroundOpacity > 0 && (
                    <SliderRow
                      label="Kutu Köşe Yuvarlaklığı"
                      value={clip.text.boxRadius ?? 10}
                      min={0}
                      max={28}
                      suffix="px"
                      onChange={(v) =>
                        updateClip(clip.id, (c) => ({ ...c, text: c.text ? { ...c.text, boxRadius: v } : undefined }))
                      }
                    />
                  )}
                </div>

                {/* Animations Card — 20 Entrance + 16 Exit + 6 Loop CapCut Pro */}
                <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span style={{ fontWeight: 700, fontSize: 12 }}>CapCut Pro Yazı Animasyonları</span>
                    <span style={{ fontSize: 9.5, color: 'var(--accent)', fontWeight: 700 }}>42 EFEKT</span>
                  </div>
                  <div>
                    <label style={{ fontSize: 11, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>Giriş Animasyonu (In)</label>
                    <select
                      className="input-dark"
                      value={clip.text.animation}
                      onChange={(e) =>
                        updateClip(clip.id, (c) => ({
                          ...c,
                          text: c.text ? { ...c.text, animation: e.target.value as TextEntranceAnimation } : undefined,
                        }))
                      }
                    >
                      <option value="none">Yok</option>
                      <option value="fade">Fade In (Yumuşak Belirme)</option>
                      <option value="wipeRight">Soldan Sağa Silinerek Açıl (Wipe)</option>
                      <option value="wipeLeft">Sağdan Sola Silinerek Açıl (Wipe)</option>
                      <option value="flyInLeft">Soldan Uçarak Gir (Fly In)</option>
                      <option value="flyInRight">Sağdan Uçarak Gir (Fly In)</option>
                      <option value="pop">Pop (Büyüyerek Patlama)</option>
                      <option value="elasticPop">Elastik Yaylı Patlama (Elastic Pop)</option>
                      <option value="slideUp">Aşağıdan Yukarı Kaydır</option>
                      <option value="slideDown">Yukarıdan Aşağı Kaydır</option>
                      <option value="slideLeft">Sağdan Sola Kaydır</option>
                      <option value="slideRight">Soldan Sağa Kaydır</option>
                      <option value="zoomIn">Yakınlaşarak Gir (Zoom In)</option>
                      <option value="blurIn">Bulanıklıktan Netleş (Blur In)</option>
                      <option value="spinIn">Dönerek Gir (Spin In)</option>
                      <option value="cinematic">Sinematik Fragman Açılışı</option>
                      <option value="glitch">Aksiyon Glitch Başlık</option>
                      <option value="typewriter">Daktilo (Harf Harf Yaz)</option>
                      <option value="karaoke">Viral Karaoke (Kelime Vurgulu)</option>
                      <option value="bounce">Zıplama (Bounce)</option>
                    </select>
                  </div>

                  <div>
                    <label style={{ fontSize: 11, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>Çıkış Animasyonu (Out)</label>
                    <select
                      className="input-dark"
                      value={clip.text.exitAnimation || 'none'}
                      onChange={(e) =>
                        updateClip(clip.id, (c) => ({
                          ...c,
                          text: c.text ? { ...c.text, exitAnimation: e.target.value as TextExitAnimation } : undefined,
                        }))
                      }
                    >
                      <option value="none">Yok</option>
                      <option value="fade">Fade Out (Yumuşak Kaybolma)</option>
                      <option value="wipeRight">Silinerek Kaybol (Soldan Sağa)</option>
                      <option value="wipeLeft">Silinerek Kaybol (Sağdan Sola)</option>
                      <option value="wipeUp">Yukarı Silinerek Kaybol</option>
                      <option value="flyOutUp">Yukarı Uçarak Kaybol (Fly Out)</option>
                      <option value="flyOutRight">Sağa Uçarak Kaybol (Fly Out)</option>
                      <option value="flyOutLeft">Sola Uçarak Kaybol (Fly Out)</option>
                      <option value="typewriterErase">Harf Harf Silinerek Kaybol</option>
                      <option value="blurOut">Bulanıklaşarak Kaybol (Blur Out)</option>
                      <option value="spinOut">Dönerek Kaybol (Spin Out)</option>
                      <option value="dropOut">Yerçekimiyle Düşerek Çık (Drop Out)</option>
                      <option value="zoomBurstOut">Patlayarak Büyüyüp Kaybol (Burst)</option>
                      <option value="glitchOut">Glitch Bozulmayla Kaybol</option>
                      <option value="slideDown">Aşağı Kayarak Çık</option>
                      <option value="zoomOut">Küçülerek Çık (Zoom Out)</option>
                    </select>
                  </div>

                  <div>
                    <label style={{ fontSize: 11, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>Sürekli Döngü (Loop)</label>
                    <select
                      className="input-dark"
                      value={clip.text.loopAnimation || 'none'}
                      onChange={(e) =>
                        updateClip(clip.id, (c) => ({
                          ...c,
                          text: c.text ? { ...c.text, loopAnimation: e.target.value as TextLoopAnimation } : undefined,
                        }))
                      }
                    >
                      <option value="none">Yok</option>
                      <option value="pulse">Nabız / Büyüyüp Küçülme (Pulse)</option>
                      <option value="float">Havada Süzülme (Float)</option>
                      <option value="wave">Yumuşak Dalga (Wave)</option>
                      <option value="shake">Enerjik Titreşim (Shake)</option>
                      <option value="flicker">Neon Titrek Işık (Flicker)</option>
                      <option value="rainbow">Gökkuşağı Renk Akışı (Rainbow)</option>
                    </select>
                  </div>

                  <SliderRow
                    label="Animasyon Süresi"
                    value={clip.text.transitionDuration || 0.4}
                    min={0.15}
                    max={1.5}
                    step={0.05}
                    suffix=" sn"
                    onChange={(v) =>
                      updateClip(clip.id, (c) => ({
                        ...c,
                        text: c.text ? { ...c.text, transitionDuration: v } : undefined,
                      }))
                    }
                  />

                  {clip.text.animation === 'karaoke' && (
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <span style={{ fontSize: 11, color: 'var(--text-secondary)' }}>Karaoke Vurgu Rengi</span>
                      <input
                        type="color"
                        value={clip.text.karaokeHighlightColor || '#ffe600'}
                        onChange={(e) =>
                          updateClip(clip.id, (c) => ({
                            ...c,
                            text: c.text ? { ...c.text, karaokeHighlightColor: e.target.value } : undefined,
                          }))
                        }
                      />
                    </div>
                  )}
                </div>
              </>
            )}

            {/* AUDIO STUDIO TAB (CapCut Pro Voice Changer, Speed/Pitch, 3-Band EQ, Pan, Normalize, 300% Boost) */}
            {inspectorTab === 'audio' && (
              <>
                <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span style={{ fontWeight: 700, fontSize: 12 }}>Ses Düzeyi & Solma</span>
                    <button
                      className="btn-icon"
                      title="Tüm Ses Ayarlarını Sıfırla"
                      onClick={() =>
                        updateClip(
                          clip.id,
                          (c) => ({
                            ...c,
                            audio: {
                              volume: 1,
                              muted: false,
                              fadeIn: 0,
                              fadeOut: 0,
                              noiseReduction: false,
                              pitch: 1,
                              pitchSemitones: 0,
                              preservesPitch: true,
                              voiceEffect: 'none',
                              eqBass: 0,
                              eqMid: 0,
                              eqTreble: 0,
                              pan: 0,
                              autoNormalize: false,
                            },
                          }),
                          true
                        )
                      }
                    >
                      <RotateCcw size={13} />
                    </button>
                  </div>
                  <SliderRow
                    label="Ses Düzeyi (Yükseltme %300)"
                    value={clip.audio.volume * 100}
                    min={0}
                    max={300}
                    suffix="%"
                    onChange={(v) =>
                      updateClip(clip.id, (c) => ({ ...c, audio: { ...c.audio, volume: v / 100 } }))
                    }
                  />
                  <SliderRow
                    label="Giriş Solma (Audio Fade In)"
                    value={clip.audio.fadeIn}
                    min={0}
                    max={5}
                    step={0.1}
                    suffix=" sn"
                    onChange={(v) => updateClip(clip.id, (c) => ({ ...c, audio: { ...c.audio, fadeIn: v } }))}
                  />
                  <SliderRow
                    label="Çıkış Solma (Audio Fade Out)"
                    value={clip.audio.fadeOut}
                    min={0}
                    max={5}
                    step={0.1}
                    suffix=" sn"
                    onChange={(v) => updateClip(clip.id, (c) => ({ ...c, audio: { ...c.audio, fadeOut: v } }))}
                  />
                  <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer' }}>
                    <span>Sesi Kapat (Mute)</span>
                    <input
                      type="checkbox"
                      checked={clip.audio.muted}
                      onChange={(e) =>
                        updateClip(clip.id, (c) => ({ ...c, audio: { ...c.audio, muted: e.target.checked } }), true)
                      }
                    />
                  </label>
                </div>

                {/* Speed, Pitch Shift & Reverse */}
                <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
                  <div style={{ fontWeight: 700, fontSize: 12 }}>Ses Hızı, Tonu & Ters Çevirme</div>
                  <SliderRow
                    label="Hızlandırma / Yavaşlatma"
                    value={clip.speed}
                    min={0.25}
                    max={4}
                    step={0.05}
                    suffix="x"
                    onChange={(v) =>
                      updateClip(clip.id, (c) => {
                        const ratio = c.speed / v;
                        return { ...c, speed: v, duration: Math.max(0.2, c.duration * ratio) };
                      })
                    }
                  />
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 3 }}>
                    {[0.5, 0.75, 1, 1.25, 1.5, 2].map((sp) => (
                      <button
                        key={sp}
                        type="button"
                        className="btn-secondary"
                        style={{
                          padding: '3px 0',
                          fontSize: 10,
                          borderColor: Math.abs(clip.speed - sp) < 0.01 ? 'var(--accent)' : undefined,
                          color: Math.abs(clip.speed - sp) < 0.01 ? 'var(--accent)' : undefined,
                        }}
                        onClick={() =>
                          updateClip(
                            clip.id,
                            (c) => ({ ...c, speed: sp, duration: Math.max(0.2, (c.duration * c.speed) / sp) }),
                            true
                          )
                        }
                      >
                        {sp}x
                      </button>
                    ))}
                  </div>
                  <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer', fontSize: 11 }}>
                    <span>Hız Değişince Ses Tonunu Koru</span>
                    <input
                      type="checkbox"
                      checked={clip.audio.preservesPitch !== false}
                      onChange={(e) =>
                        updateClip(
                          clip.id,
                          (c) => ({ ...c, audio: { ...c.audio, preservesPitch: e.target.checked } }),
                          true
                        )
                      }
                    />
                  </label>
                  <SliderRow
                    label="Ses Tonu (Pitch Shift)"
                    value={clip.audio.pitchSemitones || 0}
                    min={-12}
                    max={12}
                    step={1}
                    suffix=" ton"
                    onChange={(v) =>
                      updateClip(clip.id, (c) => ({
                        ...c,
                        audio: { ...c.audio, pitchSemitones: v, pitch: Number(Math.pow(2, v / 12).toFixed(3)) },
                      }))
                    }
                  />
                  <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer', fontSize: 11 }}>
                    <span>Sesi / Klibi Ters Çevir (Reverse)</span>
                    <input
                      type="checkbox"
                      checked={clip.reversed}
                      onChange={(e) => updateClip(clip.id, (c) => ({ ...c, reversed: e.target.checked }), true)}
                    />
                  </label>
                </div>

                {/* CapCut Pro Voice Changer (10 Presets) */}
                <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span style={{ fontWeight: 700, fontSize: 12 }}>Ses Değiştirici (Voice Changer)</span>
                    <span style={{ fontSize: 9.5, color: '#a855f7', fontWeight: 700 }}>10 EFEKT</span>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 5 }}>
                    {(
                      [
                        { id: 'none', label: 'Doğal Ses' },
                        { id: 'deep', label: 'Kalın / Bas Ses' },
                        { id: 'chipmunk', label: 'Sincap (İnce)' },
                        { id: 'helium', label: 'Helyum Balon' },
                        { id: 'robot', label: 'Robot / Siber' },
                        { id: 'megaphone', label: 'Megafon / Telefon' },
                        { id: 'echo', label: 'Yankı / Stadyum' },
                        { id: 'demon', label: 'Korku / Şeytan' },
                        { id: 'radio', label: 'Eski Radyo' },
                        { id: 'podcast', label: 'Podcast Sıcak Vokal' },
                      ] as { id: VoiceEffectPreset; label: string }[]
                    ).map((vp) => {
                      const active = (clip.audio.voiceEffect || 'none') === vp.id;
                      return (
                        <button
                          key={vp.id}
                          type="button"
                          onClick={() =>
                            updateClip(
                              clip.id,
                              (c) => ({ ...c, audio: { ...c.audio, voiceEffect: vp.id } }),
                              true
                            )
                          }
                          style={{
                            padding: '6px 7px',
                            borderRadius: 7,
                            border: active ? '1.5px solid var(--accent)' : '1px solid var(--border-subtle)',
                            background: active ? 'var(--accent-soft)' : '#171a22',
                            color: active ? '#e9feff' : '#b7c0d0',
                            fontSize: 10.5,
                            fontWeight: active ? 700 : 600,
                            cursor: 'pointer',
                            textAlign: 'left',
                          }}
                        >
                          {vp.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 3-Band EQ, Stereo Pan, Normalize & Noise Reduction */}
                <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
                  <div style={{ fontWeight: 700, fontSize: 12 }}>3-Bant Ekolayzır, Pan & Temizleme</div>
                  <SliderRow
                    label="Bas (Low 110Hz)"
                    value={clip.audio.eqBass || 0}
                    min={-12}
                    max={12}
                    step={0.5}
                    suffix=" dB"
                    onChange={(v) => updateClip(clip.id, (c) => ({ ...c, audio: { ...c.audio, eqBass: v } }))}
                  />
                  <SliderRow
                    label="Orta Vokal (Mid 1kHz)"
                    value={clip.audio.eqMid || 0}
                    min={-12}
                    max={12}
                    step={0.5}
                    suffix=" dB"
                    onChange={(v) => updateClip(clip.id, (c) => ({ ...c, audio: { ...c.audio, eqMid: v } }))}
                  />
                  <SliderRow
                    label="Tiz Parlaklık (Treble 6.5kHz)"
                    value={clip.audio.eqTreble || 0}
                    min={-12}
                    max={12}
                    step={0.5}
                    suffix=" dB"
                    onChange={(v) => updateClip(clip.id, (c) => ({ ...c, audio: { ...c.audio, eqTreble: v } }))}
                  />
                  <SliderRow
                    label="Stereo Pan (Sol ↔ Sağ)"
                    value={Math.round((clip.audio.pan || 0) * 100)}
                    min={-100}
                    max={100}
                    suffix="%"
                    onChange={(v) => updateClip(clip.id, (c) => ({ ...c, audio: { ...c.audio, pan: v / 100 } }))}
                  />
                  <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer', fontSize: 11 }}>
                    <span>Otomatik Ses Dengeleme (Normalize)</span>
                    <input
                      type="checkbox"
                      checked={Boolean(clip.audio.autoNormalize)}
                      onChange={(e) =>
                        updateClip(
                          clip.id,
                          (c) => ({ ...c, audio: { ...c.audio, autoNormalize: e.target.checked } }),
                          true
                        )
                      }
                    />
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer', fontSize: 11 }}>
                    <span>FFmpeg Gürültü Azaltma (afftdn)</span>
                    <input
                      type="checkbox"
                      checked={clip.audio.noiseReduction}
                      onChange={(e) =>
                        updateClip(
                          clip.id,
                          (c) => ({ ...c, audio: { ...c.audio, noiseReduction: e.target.checked } }),
                          true
                        )
                      }
                    />
                  </label>
                </div>
              </>
            )}

            {/* SPEED TAB */}
            {inspectorTab === 'speed' && (
              <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
                <div style={{ fontWeight: 700, fontSize: 12 }}>Hız & Zaman Kontrolü</div>
                <SliderRow
                  label="Oynatma Hızı"
                  value={clip.speed}
                  min={0.25}
                  max={4}
                  step={0.05}
                  suffix="x"
                  onChange={(v) =>
                    updateClip(clip.id, (c) => {
                      const ratio = c.speed / v;
                      return {
                        ...c,
                        speed: v,
                        duration: Math.max(0.2, c.duration * ratio),
                      };
                    })
                  }
                />
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 4 }}>
                  {[0.5, 1, 1.5, 2].map((sp) => (
                    <button
                      key={sp}
                      className="btn-secondary"
                      style={{
                        padding: '4px 0',
                        borderColor: Math.abs(clip.speed - sp) < 0.01 ? 'var(--accent)' : undefined,
                      }}
                      onClick={() =>
                        updateClip(
                          clip.id,
                          (c) => ({ ...c, speed: sp, duration: Math.max(0.2, (c.duration * c.speed) / sp) }),
                          true
                        )
                      }
                    >
                      {sp}x
                    </button>
                  ))}
                </div>
                <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer' }}>
                  <span>Ses Tonunu Koru (Preserves Pitch)</span>
                  <input
                    type="checkbox"
                    checked={clip.audio.preservesPitch !== false}
                    onChange={(e) =>
                      updateClip(
                        clip.id,
                        (c) => ({ ...c, audio: { ...c.audio, preservesPitch: e.target.checked } }),
                        true
                      )
                    }
                  />
                </label>
                <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer' }}>
                  <span>Ters Oynat (Reverse)</span>
                  <input
                    type="checkbox"
                    checked={clip.reversed}
                    onChange={(e) => updateClip(clip.id, (c) => ({ ...c, reversed: e.target.checked }), true)}
                  />
                </label>
                <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer' }}>
                  <span>Kareyi Dondur (Freeze Frame)</span>
                  <input
                    type="checkbox"
                    checked={clip.frozen}
                    onChange={(e) => updateClip(clip.id, (c) => ({ ...c, frozen: e.target.checked }), true)}
                  />
                </label>
              </div>
            )}

            {/* ADVANCED VIDEO VISUAL & COLOR ADJUSTMENTS TAB */}
            {inspectorTab === 'adjust' && (
              <>
                {/* AUTO SCENE COLOR MATCHING CARD */}
                <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                    <span style={{ fontWeight: 700, fontSize: 12, display: 'flex', alignItems: 'center', gap: 5 }}>
                      <Wand2 size={13} color="var(--accent)" /> Otomatik Sahne Renk Eşitleme
                    </span>
                    <span className="badge-free-pro">PRO</span>
                  </div>
                  <div style={{ fontSize: 10, color: '#8f99ab', lineHeight: 1.38 }}>
                    Sahneler arasındaki ışık, kontrast, doygunluk ve beyaz dengesi (sıcak/soğuk) farklarını otomatik algılar ve referans sahneye eşitler.
                  </div>

                  <div>
                    <label style={{ fontSize: 10.5, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>
                      Referans Sahne (Hedef Renk Tonu)
                    </label>
                    <select
                      className="input-dark"
                      style={{ fontSize: 11 }}
                      value={colorMatchRefId}
                      onChange={(e) => setColorMatchRefId(e.target.value)}
                      disabled={visualTimelineClips.length < 2 || colorMatchBusy}
                    >
                      {visualTimelineClips.length === 0 ? (
                        <option value="">Zaman çizelgesinde sahne yok</option>
                      ) : (
                        visualTimelineClips.map((vc, i) => (
                          <option key={vc.id} value={vc.id}>
                            #{i + 1} • {vc.name} ({vc.startTime.toFixed(1)}s){vc.id === clip.id ? ' [Seçili]' : ''}
                          </option>
                        ))
                      )}
                    </select>
                  </div>

                  <SliderRow
                    label="Eşitleme Gücü"
                    value={colorMatchStrength}
                    min={10}
                    max={100}
                    suffix="%"
                    onChange={setColorMatchStrength}
                  />

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                    <button
                      type="button"
                      className="btn-primary"
                      style={{ padding: '6px 6px', fontSize: 10.5 }}
                      disabled={colorMatchBusy || visualTimelineClips.length < 2 || colorMatchRefId === clip.id}
                      title="Seçili klibin renk tonunu seçilen referans sahneye otomatik eşitler"
                      onClick={handleMatchSingleClipColor}
                    >
                      {colorMatchBusy ? <Loader2 size={12} className="spin" /> : <Wand2 size={12} />}
                      <span>Bu Sahneyi Eşitle</span>
                    </button>
                    <button
                      type="button"
                      className="btn-ai"
                      style={{ padding: '6px 6px', fontSize: 10.5 }}
                      disabled={colorMatchBusy || visualTimelineClips.length < 2}
                      title="Zaman çizelgesindeki tüm video/görsel sahneleri tek tıkla referans sahneye eşitler"
                      onClick={handleMatchAllScenesColor}
                    >
                      {colorMatchBusy ? <Loader2 size={12} className="spin" /> : <Sparkles size={12} />}
                      <span>Tüm Sahneleri Eşitle</span>
                    </button>
                  </div>

                  {colorMatchResult && (
                    <div
                      style={{
                        background: 'var(--accent-soft)',
                        border: '1px solid var(--accent-border)',
                        borderRadius: 7,
                        padding: '6px 8px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 5,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 10.5 }}>
                        <span style={{ color: '#c8f8ff', fontWeight: 700 }}>
                          Algılanan Fark: %{colorMatchResult.report.diffPercent}
                        </span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                          <span
                            title={`Kaynak ton: ${colorMatchResult.targetHex}`}
                            style={{
                              width: 14,
                              height: 14,
                              borderRadius: 4,
                              background: colorMatchResult.targetHex,
                              border: '1px solid rgba(255,255,255,0.35)',
                            }}
                          />
                          <span style={{ fontSize: 10, color: 'var(--text-secondary)' }}>→</span>
                          <span
                            title={`Referans ton: ${colorMatchResult.refHex}`}
                            style={{
                              width: 14,
                              height: 14,
                              borderRadius: 4,
                              background: colorMatchResult.refHex,
                              border: '1px solid var(--accent-border)',
                            }}
                          />
                        </div>
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                        {colorMatchResult.report.summaryTags.map((tag) => (
                          <span
                            key={tag}
                            style={{
                              fontSize: 9.5,
                              padding: '1px 6px',
                              borderRadius: 99,
                              background: '#171c26',
                              border: '1px solid #2b3547',
                              color: '#b9c6db',
                            }}
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* CINEMATIC .CUBE 3D LUT CARD */}
                <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                    <span style={{ fontWeight: 700, fontSize: 12, display: 'flex', alignItems: 'center', gap: 5 }}>
                      <Palette size={13} color="var(--accent)" /> Sinematik LUT (.cube)
                    </span>
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{
                        padding: '3px 8px',
                        fontSize: 10,
                        color: 'var(--accent)',
                        borderColor: 'var(--accent-border)',
                      }}
                      title="Bilgisayarınızdan herhangi bir .cube 3D/1D LUT renk profilini yükleyin"
                      onClick={handleImportCustomLut}
                    >
                      <FolderUp size={10} /> .cube Yükle
                    </button>
                  </div>

                  {/* Active LUT badge + intensity slider */}
                  {clip.lut && (
                    <div
                      style={{
                        background: 'var(--accent-soft)',
                        border: '1px solid var(--accent-border)',
                        borderRadius: 7,
                        padding: '7px 9px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 6,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                        <span
                          style={{
                            fontSize: 11,
                            fontWeight: 700,
                            color: '#e5fbff',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          Aktif: {clip.lut.name}
                        </span>
                        <button
                          type="button"
                          className="btn-icon"
                          title="LUT Profilini Kaldır"
                          style={{ width: 20, height: 20, color: '#ff7b8a' }}
                          onClick={() => updateClip(clip.id, (c) => ({ ...c, lut: null }), true)}
                        >
                          <X size={12} />
                        </button>
                      </div>
                      <SliderRow
                        label="LUT Yoğunluğu"
                        value={clip.lut.intensity}
                        min={0}
                        max={100}
                        suffix="%"
                        onChange={(v) =>
                          updateClip(clip.id, (c) => ({
                            ...c,
                            lut: c.lut ? { ...c.lut, intensity: v } : null,
                          }))
                        }
                      />
                    </div>
                  )}

                  {/* 6 Built-in Real .cube LUT Swatches */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 5 }}>
                    {BUILTIN_CUBE_LUTS.map((lp) => {
                      const active = clip.lut?.name === lp.name;
                      return (
                        <button
                          key={lp.id}
                          type="button"
                          title={lp.description}
                          onClick={() => handleApplyBuiltInLut(lp.id)}
                          style={{
                            padding: '6px 5px',
                            borderRadius: 7,
                            border: active ? '1.5px solid var(--accent)' : '1px solid var(--border-strong)',
                            background: '#171b24',
                            cursor: 'pointer',
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            gap: 4,
                            color: active ? '#e9feff' : '#c0c8d6',
                          }}
                        >
                          <div
                            style={{
                              width: '100%',
                              height: 16,
                              borderRadius: 4,
                              background: lp.swatch,
                            }}
                          />
                          <span style={{ fontSize: 9.5, fontWeight: 700, whiteSpace: 'nowrap' }}>{lp.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span style={{ fontWeight: 700, fontSize: 12 }}>Işık, Opaklık & Renk</span>
                    <button
                      className="btn-icon"
                      title="Tüm Görsel Ayarları Sıfırla"
                      onClick={() =>
                        updateClip(
                          clip.id,
                          (c) => ({
                            ...c,
                            transform: { ...c.transform, opacity: 1 },
                            adjustments: { ...DEFAULT_ADJUSTMENTS },
                            lut: null,
                          }),
                          true
                        )
                      }
                    >
                      <RotateCcw size={13} />
                    </button>
                  </div>
                  <SliderRow
                    label="Opaklık"
                    value={clip.transform.opacity * 100}
                    min={0}
                    max={100}
                    suffix="%"
                    onChange={(v) =>
                      updateClip(clip.id, (c) => ({ ...c, transform: { ...c.transform, opacity: v / 100 } }))
                    }
                  />
                  <SliderRow
                    label="Parlaklık"
                    value={clip.adjustments.brightness}
                    min={-100}
                    max={100}
                    onChange={(v) => updateClip(clip.id, (c) => ({ ...c, adjustments: { ...c.adjustments, brightness: v } }))}
                  />
                  <SliderRow
                    label="Kontrast"
                    value={clip.adjustments.contrast}
                    min={-100}
                    max={100}
                    onChange={(v) => updateClip(clip.id, (c) => ({ ...c, adjustments: { ...c.adjustments, contrast: v } }))}
                  />
                  <SliderRow
                    label="Doygunluk"
                    value={clip.adjustments.saturation}
                    min={-100}
                    max={100}
                    onChange={(v) => updateClip(clip.id, (c) => ({ ...c, adjustments: { ...c.adjustments, saturation: v } }))}
                  />
                  <SliderRow
                    label="Pozlama (Exposure)"
                    value={clip.adjustments.exposure}
                    min={-100}
                    max={100}
                    onChange={(v) => updateClip(clip.id, (c) => ({ ...c, adjustments: { ...c.adjustments, exposure: v } }))}
                  />
                  <SliderRow
                    label="Parlak Alanlar (Highlights)"
                    value={clip.adjustments.highlights || 0}
                    min={-100}
                    max={100}
                    onChange={(v) => updateClip(clip.id, (c) => ({ ...c, adjustments: { ...c.adjustments, highlights: v } }))}
                  />
                  <SliderRow
                    label="Gölgeler (Shadows)"
                    value={clip.adjustments.shadows || 0}
                    min={-100}
                    max={100}
                    onChange={(v) => updateClip(clip.id, (c) => ({ ...c, adjustments: { ...c.adjustments, shadows: v } }))}
                  />
                  <SliderRow
                    label="Sıcaklık (Temp)"
                    value={clip.adjustments.temperature}
                    min={-100}
                    max={100}
                    onChange={(v) => updateClip(clip.id, (c) => ({ ...c, adjustments: { ...c.adjustments, temperature: v } }))}
                  />
                  <SliderRow
                    label="Tonlama (Tint)"
                    value={clip.adjustments.tint || 0}
                    min={-100}
                    max={100}
                    onChange={(v) => updateClip(clip.id, (c) => ({ ...c, adjustments: { ...c.adjustments, tint: v } }))}
                  />
                  <SliderRow
                    label="Renk Tonu (Hue)"
                    value={clip.adjustments.hue}
                    min={-180}
                    max={180}
                    suffix="°"
                    onChange={(v) => updateClip(clip.id, (c) => ({ ...c, adjustments: { ...c.adjustments, hue: v } }))}
                  />
                </div>

                <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ fontWeight: 700, fontSize: 12, display: 'flex', alignItems: 'center', gap: 5 }}>
                    <Sparkles size={13} color="var(--accent)" /> Gelişmiş Sinema Efektleri
                  </div>
                  <SliderRow
                    label="Vinyet (Vignette)"
                    value={clip.adjustments.vignette}
                    min={0}
                    max={100}
                    suffix="%"
                    onChange={(v) => updateClip(clip.id, (c) => ({ ...c, adjustments: { ...c.adjustments, vignette: v } }))}
                  />
                  <SliderRow
                    label="Keskinlik (Sharpen)"
                    value={clip.adjustments.sharpen}
                    min={0}
                    max={100}
                    suffix="%"
                    onChange={(v) => updateClip(clip.id, (c) => ({ ...c, adjustments: { ...c.adjustments, sharpen: v } }))}
                  />
                  <SliderRow
                    label="Mat Sinema (Fade)"
                    value={clip.adjustments.fade || 0}
                    min={0}
                    max={100}
                    suffix="%"
                    onChange={(v) => updateClip(clip.id, (c) => ({ ...c, adjustments: { ...c.adjustments, fade: v } }))}
                  />
                  <SliderRow
                    label="Film Greni (Grain)"
                    value={clip.adjustments.grain || 0}
                    min={0}
                    max={100}
                    suffix="%"
                    onChange={(v) => updateClip(clip.id, (c) => ({ ...c, adjustments: { ...c.adjustments, grain: v } }))}
                  />
                  <SliderRow
                    label="Bulanıklık (Blur)"
                    value={clip.adjustments.blur}
                    min={0}
                    max={25}
                    suffix="px"
                    onChange={(v) => updateClip(clip.id, (c) => ({ ...c, adjustments: { ...c.adjustments, blur: v } }))}
                  />
                </div>
              </>
            )}
          </>
        )}
      </div>
    </aside>
  );
};
