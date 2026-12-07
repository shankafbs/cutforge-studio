import React from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Diamond,
  FlipHorizontal2,
  FlipVertical2,
  Gauge,
  Layers,
  Music,
  RotateCcw,
  Scissors,
  Sliders,
  Sparkles,
  Trash2,
  Type,
  Video,
  X,
} from 'lucide-react';
import { useEditorStore } from '../store/editorStore';
import { CanvasBackgroundMode, InspectorTab, MaskShape, TextEntranceAnimation, TextExitAnimation } from '../types/editor';
import {
  CANVAS_GRADIENTS,
  DEFAULT_ADJUSTMENTS,
  DEFAULT_MASK,
  DEFAULT_TRANSFORM,
  FONT_OPTIONS,
  MOTION_KEYFRAME_PRESETS,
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
      <span style={{ color: '#9aa2b1' }}>{label}</span>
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
          <Layers size={13} color="#00d4e5" /> Tuval Arka Planı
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
              borderColor: backgroundMode === m.id ? '#00d4e5' : undefined,
              color: backgroundMode === m.id ? '#00d4e5' : undefined,
              background: backgroundMode === m.id ? 'rgba(0,212,229,0.14)' : undefined,
            }}
            onClick={() => setBackgroundMode(m.id)}
          >
            {m.label}
          </button>
        ))}
      </div>
      {backgroundMode === 'color' && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span style={{ fontSize: 11, color: '#9aa2b1' }}>Arka Plan Rengi</span>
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
                border: backgroundGradient === g.id ? '2px solid #00d4e5' : '1px solid #323846',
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
  const selectedClipId = useEditorStore((s) => s.selectedClipId);
  const inspectorTab = useEditorStore((s) => s.inspectorTab);
  const setInspectorTab = useEditorStore((s) => s.setInspectorTab);
  const setCurrentTime = useEditorStore((s) => s.setCurrentTime);
  const updateClip = useEditorStore((s) => s.updateClip);
  const addOrUpdateKeyframe = useEditorStore((s) => s.addOrUpdateKeyframe);
  const removeKeyframe = useEditorStore((s) => s.removeKeyframe);
  const clearKeyframes = useEditorStore((s) => s.clearKeyframes);
  const applyMotionPreset = useEditorStore((s) => s.applyMotionPreset);

  const clip = clips.find((c) => c.id === selectedClipId) || null;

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
        background: '#14161a',
        borderLeft: '1px solid #222630',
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
          borderBottom: '1px solid #222630',
          background: '#111317',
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
                  background: active ? 'rgba(0,212,229,0.14)' : 'transparent',
                  color: active ? '#00d4e5' : '#8f98a8',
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
            <div style={{ textAlign: 'center', color: '#6e7787', marginTop: 26, padding: '0 12px' }}>
              <Sliders size={24} style={{ margin: '0 auto 8px', opacity: 0.45 }} />
              <div style={{ fontWeight: 600, color: '#9aa2b1', marginBottom: 4 }}>Özellik Denetçisi</div>
              <div style={{ fontSize: 11, lineHeight: 1.5 }}>
                Dönüştürme, anahtar kare (keyframe), maske, geçiş, hız, ses, metin animasyonu ve renk ayarları için zaman çizelgesinden bir klip seçin.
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
              <span style={{ fontSize: 10, color: '#00d4e5', textTransform: 'uppercase', fontWeight: 700 }}>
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
                        style={{ padding: '3px 7px', fontSize: 10, color: '#00d4e5', borderColor: 'rgba(0,212,229,0.45)' }}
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
                    max={350}
                    suffix="%"
                    onChange={(v) =>
                      updateClip(clip.id, (c) => ({ ...c, transform: { ...c.transform, scale: v / 100 } }))
                    }
                  />
                  <SliderRow
                    label="Konum X"
                    value={clip.transform.x}
                    min={-100}
                    max={100}
                    step={0.5}
                    suffix="%"
                    onChange={(v) => updateClip(clip.id, (c) => ({ ...c, transform: { ...c.transform, x: v } }))}
                  />
                  <SliderRow
                    label="Konum Y"
                    value={clip.transform.y}
                    min={-100}
                    max={100}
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
                        borderColor: clip.transform.flipH ? '#00d4e5' : undefined,
                        color: clip.transform.flipH ? '#00d4e5' : undefined,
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
                        borderColor: clip.transform.flipV ? '#00d4e5' : undefined,
                        color: clip.transform.flipV ? '#00d4e5' : undefined,
                      }}
                      onClick={() =>
                        updateClip(clip.id, (c) => ({ ...c, transform: { ...c.transform, flipV: !c.transform.flipV } }), true)
                      }
                    >
                      <FlipVertical2 size={13} /> Dikey
                    </button>
                  </div>

                  <div>
                    <label style={{ fontSize: 11, color: '#9aa2b1', display: 'block', marginBottom: 4 }}>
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

                {/* KEYFRAMES & KEN BURNS MOTION PRESETS */}
                <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span style={{ fontWeight: 700, fontSize: 12, display: 'flex', alignItems: 'center', gap: 5 }}>
                      <Sparkles size={13} color="#00d4e5" /> Anahtar Kare & Hareket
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
                            background: 'rgba(0,212,229,0.14)',
                            border: '1px solid rgba(0,212,229,0.4)',
                            fontSize: 10,
                            color: '#00d4e5',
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
                          borderColor: clip.transitionIn ? '#00d4e5' : undefined,
                          color: clip.transitionIn ? '#00d4e5' : undefined,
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
                      <Scissors size={13} color="#00d4e5" /> Maske & Sinema Çerçevesi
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
                            borderColor: mask.shape === opt.id ? '#00d4e5' : undefined,
                            color: mask.shape === opt.id ? '#00d4e5' : undefined,
                            background: mask.shape === opt.id ? 'rgba(0,212,229,0.14)' : undefined,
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

            {/* TEXT & ANIMATIONS TAB */}
            {inspectorTab === 'text' && clip.text && (
              <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ fontWeight: 700, fontSize: 12 }}>Metin & Yazı Animasyonları</div>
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

                <div>
                  <label style={{ fontSize: 11, color: '#9aa2b1', display: 'block', marginBottom: 4 }}>Yazı Tipi</label>
                  <select
                    className="input-dark"
                    value={clip.text.fontFamily}
                    onChange={(e) =>
                      updateClip(clip.id, (c) => ({
                        ...c,
                        text: c.text ? { ...c.text, fontFamily: e.target.value } : undefined,
                      }))
                    }
                  >
                    {FONT_OPTIONS.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.label}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Alignment + Weight */}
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
                          borderColor: active ? '#00d4e5' : undefined,
                          color: active ? '#00d4e5' : undefined,
                        }}
                        onClick={() =>
                          updateClip(clip.id, (c) => ({ ...c, text: c.text ? { ...c.text, align: al.id } : undefined }))
                        }
                      >
                        <Icon size={13} />
                      </button>
                    );
                  })}
                </div>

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

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
                  <div>
                    <label style={{ fontSize: 10, color: '#8f98a8', display: 'block', marginBottom: 3 }}>Metin</label>
                    <input
                      type="color"
                      value={clip.text.color}
                      onChange={(e) =>
                        updateClip(clip.id, (c) => ({ ...c, text: c.text ? { ...c.text, color: e.target.value } : undefined }))
                      }
                      style={{ width: '100%', height: 26, border: 'none', background: 'transparent', cursor: 'pointer' }}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: 10, color: '#8f98a8', display: 'block', marginBottom: 3 }}>Kontur</label>
                    <input
                      type="color"
                      value={clip.text.strokeColor}
                      onChange={(e) =>
                        updateClip(clip.id, (c) => ({
                          ...c,
                          text: c.text ? { ...c.text, strokeColor: e.target.value } : undefined,
                        }))
                      }
                      style={{ width: '100%', height: 26, border: 'none', background: 'transparent', cursor: 'pointer' }}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: 10, color: '#8f98a8', display: 'block', marginBottom: 3 }}>Kutu</label>
                    <input
                      type="color"
                      value={clip.text.backgroundColor}
                      onChange={(e) =>
                        updateClip(clip.id, (c) => ({
                          ...c,
                          text: c.text ? { ...c.text, backgroundColor: e.target.value } : undefined,
                        }))
                      }
                      style={{ width: '100%', height: 26, border: 'none', background: 'transparent', cursor: 'pointer' }}
                    />
                  </div>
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

                <div>
                  <label style={{ fontSize: 11, color: '#9aa2b1', display: 'block', marginBottom: 4 }}>Giriş Animasyonu</label>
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
                    <option value="pop">Pop (Büyüyerek Patlama)</option>
                    <option value="slideUp">Aşağıdan Yukarı Kaydır</option>
                    <option value="slideDown">Yukarıdan Aşağı Kaydır</option>
                    <option value="slideLeft">Sağdan Sola Kaydır</option>
                    <option value="slideRight">Soldan Sağa Kaydır</option>
                    <option value="zoomIn">Yakınlaşarak Gir (Zoom In)</option>
                    <option value="cinematic">Sinematik Fragman Açılışı</option>
                    <option value="glitch">Aksiyon Glitch Başlık</option>
                    <option value="typewriter">Daktilo (Harf Harf)</option>
                    <option value="karaoke">Viral Karaoke (Kelime Vurgulu)</option>
                    <option value="bounce">Zıplama (Bounce)</option>
                  </select>
                </div>

                <div>
                  <label style={{ fontSize: 11, color: '#9aa2b1', display: 'block', marginBottom: 4 }}>Çıkış Animasyonu</label>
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
                    <option value="slideDown">Aşağı Kayarak Çık</option>
                    <option value="zoomOut">Uzaklaşarak Çık (Zoom Out)</option>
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
                    <span style={{ fontSize: 11, color: '#9aa2b1' }}>Karaoke Vurgu Rengi</span>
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
            )}

            {/* AUDIO TAB */}
            {inspectorTab === 'audio' && (
              <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
                <div style={{ fontWeight: 700, fontSize: 12 }}>Ses Ayarları</div>
                <SliderRow
                  label="Ses Düzeyi"
                  value={clip.audio.volume * 100}
                  min={0}
                  max={200}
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
                <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer' }}>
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
                        borderColor: Math.abs(clip.speed - sp) < 0.01 ? '#00d4e5' : undefined,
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

            {/* ADJUSTMENTS TAB */}
            {inspectorTab === 'adjust' && (
              <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span style={{ fontWeight: 700, fontSize: 12 }}>Renk & Işık Ayarları</span>
                  <button
                    className="btn-icon"
                    title="Ayarları Sıfırla"
                    onClick={() => updateClip(clip.id, (c) => ({ ...c, adjustments: { ...DEFAULT_ADJUSTMENTS } }), true)}
                  >
                    <RotateCcw size={13} />
                  </button>
                </div>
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
                  label="Pozlama"
                  value={clip.adjustments.exposure}
                  min={-100}
                  max={100}
                  onChange={(v) => updateClip(clip.id, (c) => ({ ...c, adjustments: { ...c.adjustments, exposure: v } }))}
                />
                <SliderRow
                  label="Sıcaklık"
                  value={clip.adjustments.temperature}
                  min={-100}
                  max={100}
                  onChange={(v) => updateClip(clip.id, (c) => ({ ...c, adjustments: { ...c.adjustments, temperature: v } }))}
                />
                <SliderRow
                  label="Ton (Hue)"
                  value={clip.adjustments.hue}
                  min={-180}
                  max={180}
                  suffix="°"
                  onChange={(v) => updateClip(clip.id, (c) => ({ ...c, adjustments: { ...c.adjustments, hue: v } }))}
                />
                <SliderRow
                  label="Bulanıklık"
                  value={clip.adjustments.blur}
                  min={0}
                  max={25}
                  suffix="px"
                  onChange={(v) => updateClip(clip.id, (c) => ({ ...c, adjustments: { ...c.adjustments, blur: v } }))}
                />
                <SliderRow
                  label="Vinyet"
                  value={clip.adjustments.vignette}
                  min={0}
                  max={100}
                  suffix="%"
                  onChange={(v) => updateClip(clip.id, (c) => ({ ...c, adjustments: { ...c.adjustments, vignette: v } }))}
                />
              </div>
            )}
          </>
        )}
      </div>
    </aside>
  );
};
