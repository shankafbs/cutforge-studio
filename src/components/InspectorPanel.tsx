import React from 'react';
import {
  FlipHorizontal2,
  FlipVertical2,
  Gauge,
  Music,
  RotateCcw,
  Sliders,
  Type,
  Video,
} from 'lucide-react';
import { useEditorStore } from '../store/editorStore';
import { InspectorTab } from '../types/editor';
import { DEFAULT_ADJUSTMENTS, DEFAULT_TRANSFORM } from '../utils/presets';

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

export const InspectorPanel: React.FC = () => {
  const clips = useEditorStore((s) => s.clips);
  const selectedClipId = useEditorStore((s) => s.selectedClipId);
  const inspectorTab = useEditorStore((s) => s.inspectorTab);
  const setInspectorTab = useEditorStore((s) => s.setInspectorTab);
  const updateClip = useEditorStore((s) => s.updateClip);

  const clip = clips.find((c) => c.id === selectedClipId) || null;

  const tabs: { id: InspectorTab; label: string; icon: React.FC<{ size?: number }>; visible: boolean }[] = [
    { id: 'video', label: 'Video', icon: Video, visible: !clip || clip.type !== 'audio' },
    { id: 'text', label: 'Metin', icon: Type, visible: Boolean(clip && (clip.type === 'text' || clip.type === 'caption' || clip.type === 'sticker')) },
    { id: 'audio', label: 'Ses', icon: Music, visible: !clip || clip.type === 'video' || clip.type === 'audio' },
    { id: 'speed', label: 'Hız', icon: Gauge, visible: !clip || clip.type === 'video' || clip.type === 'audio' },
    { id: 'adjust', label: 'Ayarla', icon: Sliders, visible: !clip || clip.type === 'video' || clip.type === 'image' },
  ];

  return (
    <aside
      style={{
        width: 310,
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
      <div style={{ flex: 1, overflowY: 'auto', padding: 12, display: 'flex', flexDirection: 'column', gap: 12 }}>
        {!clip ? (
          <div style={{ textAlign: 'center', color: '#6e7787', marginTop: 48, padding: '0 12px' }}>
            <Sliders size={26} style={{ margin: '0 auto 10px', opacity: 0.45 }} />
            <div style={{ fontWeight: 600, color: '#9aa2b1', marginBottom: 4 }}>Özellik Denetçisi</div>
            <div style={{ fontSize: 11, lineHeight: 1.5 }}>
              Dönüştürme, hız, ses, metin stili ve renk ayarlarını düzenlemek için zaman çizelgesinden bir klip seçin.
            </div>
          </div>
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

            {/* VIDEO / TRANSFORM TAB */}
            {inspectorTab === 'video' && clip.type !== 'audio' && (
              <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span style={{ fontWeight: 700, fontSize: 12 }}>Temel Dönüştürme</span>
                  <button
                    className="btn-icon"
                    title="Varsayılana Sıfırla"
                    onClick={() => updateClip(clip.id, (c) => ({ ...c, transform: { ...DEFAULT_TRANSFORM } }), true)}
                  >
                    <RotateCcw size={13} />
                  </button>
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
                    <FlipHorizontal2 size={13} /> Yatay Çevir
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
                    <FlipVertical2 size={13} /> Dikey Çevir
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
            )}

            {/* TEXT TAB */}
            {inspectorTab === 'text' && clip.text && (
              <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ fontWeight: 700, fontSize: 12 }}>Metin & Altyazı Stili</div>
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

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  <div>
                    <label style={{ fontSize: 10, color: '#8f98a8', display: 'block', marginBottom: 3 }}>Metin Rengi</label>
                    <input
                      type="color"
                      value={clip.text.color}
                      onChange={(e) =>
                        updateClip(clip.id, (c) => ({ ...c, text: c.text ? { ...c.text, color: e.target.value } : undefined }))
                      }
                      style={{ width: '100%', height: 28, border: 'none', background: 'transparent', cursor: 'pointer' }}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: 10, color: '#8f98a8', display: 'block', marginBottom: 3 }}>Kontur Rengi</label>
                    <input
                      type="color"
                      value={clip.text.strokeColor}
                      onChange={(e) =>
                        updateClip(clip.id, (c) => ({
                          ...c,
                          text: c.text ? { ...c.text, strokeColor: e.target.value } : undefined,
                        }))
                      }
                      style={{ width: '100%', height: 28, border: 'none', background: 'transparent', cursor: 'pointer' }}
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
                  <label style={{ fontSize: 11, color: '#9aa2b1', display: 'block', marginBottom: 4 }}>Animasyon</label>
                  <select
                    className="input-dark"
                    value={clip.text.animation}
                    onChange={(e) =>
                      updateClip(clip.id, (c) => ({
                        ...c,
                        text: c.text ? { ...c.text, animation: e.target.value as any } : undefined,
                      }))
                    }
                  >
                    <option value="none">Yok</option>
                    <option value="karaoke">Viral Karaoke (Kelime Vurgulu)</option>
                    <option value="pop">Pop (Büyüyerek)</option>
                    <option value="fade">Yumuşak Belirme</option>
                    <option value="slideUp">Aşağıdan Kaydır</option>
                    <option value="typewriter">Daktilo</option>
                    <option value="bounce">Zıplama</option>
                  </select>
                </div>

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
                  label="Giriş Solma (Fade In)"
                  value={clip.audio.fadeIn}
                  min={0}
                  max={5}
                  step={0.1}
                  suffix=" sn"
                  onChange={(v) => updateClip(clip.id, (c) => ({ ...c, audio: { ...c.audio, fadeIn: v } }))}
                />
                <SliderRow
                  label="Çıkış Solma (Fade Out)"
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
