import React from 'react';
import {
  Film,
  Music,
  Type,
  Smile,
  Sparkles,
  Shuffle,
  SlidersHorizontal,
  Wand2,
  Upload,
  Plus,
  Trash2,
} from 'lucide-react';
import { useEditorStore } from '../store/editorStore';
import { LeftTab, MediaAsset } from '../types/editor';
import {
  EFFECT_PRESETS,
  FILTER_PRESETS,
  STICKER_PRESETS,
  TEXT_STYLE_PRESETS,
  TRANSITION_PRESETS,
} from '../utils/presets';
import { createId, formatFileSize, formatShortTime } from '../utils/format';
import { AIPanel } from './AIPanel';

const NAV_ITEMS: { id: LeftTab; label: string; icon: React.FC<{ size?: number }> }[] = [
  { id: 'media', label: 'Medya', icon: Film },
  { id: 'audio', label: 'Ses', icon: Music },
  { id: 'text', label: 'Metin', icon: Type },
  { id: 'stickers', label: 'Çıkartma', icon: Smile },
  { id: 'effects', label: 'Efektler', icon: Sparkles },
  { id: 'transitions', label: 'Geçişler', icon: Shuffle },
  { id: 'filters', label: 'Filtreler', icon: SlidersHorizontal },
  { id: 'ai', label: 'Yapay Zeka', icon: Wand2 },
];

export const LeftSidebar: React.FC = () => {
  const leftTab = useEditorStore((s) => s.leftTab);
  const setLeftTab = useEditorStore((s) => s.setLeftTab);
  const mediaAssets = useEditorStore((s) => s.mediaAssets);
  const addMediaAssets = useEditorStore((s) => s.addMediaAssets);
  const removeMediaAsset = useEditorStore((s) => s.removeMediaAsset);
  const addAssetToTimeline = useEditorStore((s) => s.addAssetToTimeline);
  const addTextClip = useEditorStore((s) => s.addTextClip);
  const addStickerClip = useEditorStore((s) => s.addStickerClip);
  const selectedClipId = useEditorStore((s) => s.selectedClipId);
  const clips = useEditorStore((s) => s.clips);
  const updateClip = useEditorStore((s) => s.updateClip);
  const notify = useEditorStore((s) => s.notify);

  const selectedClip = clips.find((c) => c.id === selectedClipId) || null;

  const handleImportMedia = async () => {
    if (window.cutforge) {
      const paths = await window.cutforge.openMediaDialog();
      if (!paths || paths.length === 0) return;
      const loaded: MediaAsset[] = [];
      for (const p of paths) {
        try {
          const info = await window.cutforge.probeMedia(p);
          loaded.push({ id: createId('media'), ...info });
        } catch (err) {
          notify(`Medya okunamadı: ${p}`, 'error');
        }
      }
      if (loaded.length > 0) {
        addMediaAssets(loaded);
        notify(`${loaded.length} dosya içe aktarıldı.`, 'success');
        for (const asset of loaded) {
          if (asset.type === 'video' && window.cutforge.extractFilmstrip) {
            window.cutforge.extractFilmstrip(asset.filePath, asset.duration, 8).then((thumbs) => {
              if (thumbs.length > 0) {
                useEditorStore.getState().updateMediaAssetThumbnails(asset.id, thumbs);
              }
            });
          }
        }
      }
    } else {
      // Browser fallback
      const input = document.createElement('input');
      input.type = 'file';
      input.multiple = true;
      input.accept = 'video/*,audio/*,image/*';
      input.onchange = async () => {
        const files = Array.from(input.files || []);
        const loaded: MediaAsset[] = [];
        for (const f of files) {
          const url = URL.createObjectURL(f);
          const type = f.type.startsWith('video') ? 'video' : f.type.startsWith('audio') ? 'audio' : 'image';
          let duration = 5;
          if (type === 'video' || type === 'audio') {
            duration = await new Promise<number>((resolve) => {
              const el = document.createElement(type);
              el.src = url;
              el.onloadedmetadata = () => resolve(Number.isFinite(el.duration) ? el.duration : 5);
              el.onerror = () => resolve(5);
            });
          }
          loaded.push({
            id: createId('media'),
            name: f.name,
            type,
            filePath: f.name,
            url,
            duration,
            size: f.size,
            hasAudio: type !== 'image',
          });
        }
        if (loaded.length > 0) {
          addMediaAssets(loaded);
          notify(`${loaded.length} dosya içe aktarıldı.`, 'success');
        }
      };
      input.click();
    }
  };

  const applyFilterToSelected = (filterId: string) => {
    if (!selectedClip) {
      notify('Filtre uygulamak için zaman çizelgesinden bir klip seçin.', 'info');
      return;
    }
    updateClip(
      selectedClip.id,
      (c) => ({ ...c, filterId: filterId === 'none' ? null : filterId }),
      true
    );
  };

  const toggleEffectOnSelected = (effectId: string, name: string) => {
    if (!selectedClip) {
      notify('Efekt uygulamak için zaman çizelgesinden bir klip seçin.', 'info');
      return;
    }
    updateClip(
      selectedClip.id,
      (c) => {
        const exists = c.effects.some((e) => e.id === effectId);
        return {
          ...c,
          effects: exists
            ? c.effects.filter((e) => e.id !== effectId)
            : [...c.effects, { id: effectId, name, intensity: 75 }],
        };
      },
      true
    );
  };

  const applyTransitionToSelected = (id: string, name: string, duration: number) => {
    if (!selectedClip) {
      notify('Geçiş uygulamak için zaman çizelgesinden bir klip seçin.', 'info');
      return;
    }
    updateClip(
      selectedClip.id,
      (c) => ({
        ...c,
        transitionIn: c.transitionIn?.id === id ? null : { id, name, duration },
      }),
      true
    );
    notify(`"${name}" geçişi uygulandı.`, 'success');
  };

  return (
    <aside
      style={{
        width: 340,
        display: 'flex',
        flexDirection: 'column',
        background: '#14161a',
        borderRight: '1px solid #222630',
        flexShrink: 0,
        minHeight: 0,
      }}
    >
      {/* CapCut-style Horizontal Tab Bar */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(4, 1fr)',
          gap: 2,
          padding: 6,
          borderBottom: '1px solid #222630',
          background: '#111317',
        }}
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = leftTab === item.id;
          const isAI = item.id === 'ai';
          return (
            <button
              key={item.id}
              onClick={() => setLeftTab(item.id)}
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 3,
                padding: '6px 4px',
                borderRadius: 7,
                border: active
                  ? `1px solid ${isAI ? '#9b5de5' : '#00d4e5'}`
                  : '1px solid transparent',
                background: active
                  ? isAI
                    ? 'rgba(155, 93, 229, 0.18)'
                    : 'rgba(0, 212, 229, 0.12)'
                  : 'transparent',
                color: active ? (isAI ? '#d6b4ff' : '#00d4e5') : '#9aa2b1',
                cursor: 'pointer',
                fontSize: 10,
                fontWeight: 600,
                transition: 'all 0.12s',
              }}
            >
              <Icon size={15} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab Content Area */}
      <div style={{ flex: 1, overflowY: 'auto', padding: 10, minHeight: 0 }}>
        {/* MEDIA TAB */}
        {leftTab === 'media' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <button className="btn-primary" style={{ width: '100%', padding: '9px 12px' }} onClick={handleImportMedia}>
              <Upload size={14} /> Medya İçe Aktar (Video / Fotoğraf / Ses)
            </button>

            {mediaAssets.length === 0 ? (
              <div
                onClick={handleImportMedia}
                style={{
                  border: '1.5px dashed #2e3442',
                  borderRadius: 10,
                  padding: '28px 16px',
                  textAlign: 'center',
                  color: '#7d8697',
                  cursor: 'pointer',
                  background: '#111317',
                }}
              >
                <Film size={28} style={{ margin: '0 auto 8px', opacity: 0.6 }} />
                <div style={{ fontWeight: 600, color: '#bcc4d2', marginBottom: 4 }}>Medya Kitaplığı Boş</div>
                <div style={{ fontSize: 11 }}>MP4, MOV, MKV, MP3, WAV, PNG, JPG dosyalarını buraya aktarın</div>
              </div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                {mediaAssets.map((asset) => (
                  <div
                    key={asset.id}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData('application/x-cutforge-asset', asset.id);
                      e.dataTransfer.effectAllowed = 'copy';
                    }}
                    onDoubleClick={() => addAssetToTimeline(asset)}
                    title="Zaman çizelgesine sürükleyin veya çift tıklayın"
                    style={{
                      background: '#1b1e25',
                      border: '1px solid #282d38',
                      borderRadius: 8,
                      overflow: 'hidden',
                      display: 'flex',
                      flexDirection: 'column',
                      cursor: 'grab',
                    }}
                  >
                    <div
                      style={{
                        height: 78,
                        background: '#0e1014',
                        position: 'relative',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        overflow: 'hidden',
                      }}
                    >
                      {asset.type === 'image' ? (
                        <img src={asset.url} alt={asset.name} draggable={false} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                      ) : asset.type === 'video' ? (
                        asset.thumbnailUrl ? (
                          <img src={asset.thumbnailUrl} alt={asset.name} draggable={false} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                        ) : (
                          <video src={asset.url} preload="metadata" muted style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                        )
                      ) : (
                        <Music size={24} color="#00d4e5" />
                      )}
                      <span
                        style={{
                          position: 'absolute',
                          bottom: 4,
                          right: 4,
                          background: 'rgba(0,0,0,0.75)',
                          padding: '1px 5px',
                          borderRadius: 4,
                          fontSize: 10,
                          fontFamily: 'monospace',
                        }}
                      >
                        {formatShortTime(asset.duration)}
                      </span>
                      <button
                        title="Zaman Çizelgesine Ekle"
                        onClick={() => addAssetToTimeline(asset)}
                        style={{
                          position: 'absolute',
                          bottom: 4,
                          left: 4,
                          width: 22,
                          height: 22,
                          borderRadius: 5,
                          border: 'none',
                          background: '#00d4e5',
                          color: '#071318',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          cursor: 'pointer',
                        }}
                      >
                        <Plus size={14} />
                      </button>
                      <button
                        title="Kitaplıktan Sil"
                        onClick={() => removeMediaAsset(asset.id)}
                        style={{
                          position: 'absolute',
                          top: 4,
                          right: 4,
                          width: 20,
                          height: 20,
                          borderRadius: 4,
                          border: 'none',
                          background: 'rgba(0,0,0,0.65)',
                          color: '#ff6b6b',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          cursor: 'pointer',
                        }}
                      >
                        <Trash2 size={11} />
                      </button>
                    </div>
                    <div style={{ padding: '6px 7px' }}>
                      <div
                        title={asset.name}
                        style={{
                          fontSize: 11,
                          fontWeight: 600,
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {asset.name}
                      </div>
                      <div style={{ fontSize: 10, color: '#7a8394' }}>
                        {asset.type.toUpperCase()} • {formatFileSize(asset.size)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* AUDIO TAB */}
        {leftTab === 'audio' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <button className="btn-secondary" style={{ width: '100%' }} onClick={handleImportMedia}>
              <Upload size={14} /> Müzik veya Ses Efekti İçe Aktar
            </button>
            <div style={{ fontSize: 11, color: '#8f98a8', fontWeight: 600 }}>İçe Aktarılan Sesler</div>
            {mediaAssets.filter((a) => a.type === 'audio').length === 0 ? (
              <div className="panel-card" style={{ color: '#7e8798', fontSize: 11, textAlign: 'center', padding: 18 }}>
                Henüz ses dosyası yok. MP3/WAV aktarabilir veya Yapay Zeka → Seslendir sekmesinden çevrimdışı TTS üretebilirsiniz.
              </div>
            ) : (
              mediaAssets
                .filter((a) => a.type === 'audio')
                .map((asset) => (
                  <div
                    key={asset.id}
                    className="panel-card"
                    style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {asset.name}
                      </div>
                      <div style={{ fontSize: 10, color: '#7a8394' }}>{formatShortTime(asset.duration)}</div>
                    </div>
                    <button className="btn-primary" style={{ padding: '4px 8px' }} onClick={() => addAssetToTimeline(asset)}>
                      <Plus size={13} /> Ekle
                    </button>
                  </div>
                ))
            )}
          </div>
        )}

        {/* TEXT TAB */}
        {leftTab === 'text' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <button
              className="btn-primary"
              style={{ width: '100%' }}
              onClick={() => addTextClip({ content: 'Yeni Başlık' })}
            >
              <Plus size={14} /> Varsayılan Metin Ekle
            </button>
            <div style={{ fontSize: 11, color: '#8f98a8', fontWeight: 600, marginTop: 4 }}>
              Ücretsiz Pro Metin & Karaoke Şablonları
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              {TEXT_STYLE_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  onClick={() => addTextClip(preset.settings, undefined, 4, preset.name)}
                  style={{
                    background: '#1b1e25',
                    border: '1px solid #2b303d',
                    borderRadius: 8,
                    padding: '12px 8px',
                    cursor: 'pointer',
                    textAlign: 'center',
                    position: 'relative',
                    color: '#eef0f4',
                  }}
                >
                  {preset.badge && (
                    <span
                      className="badge-free-pro"
                      style={{ position: 'absolute', top: 5, right: 5 }}
                    >
                      {preset.badge}
                    </span>
                  )}
                  <div
                    style={{
                      fontWeight: 900,
                      fontSize: 14,
                      color: preset.settings.color || '#fff',
                      textShadow: `0 0 8px ${preset.settings.shadowColor || '#000'}`,
                      marginBottom: 4,
                    }}
                  >
                    Aa
                  </div>
                  <div style={{ fontSize: 11, color: '#c4cbd6', fontWeight: 600 }}>{preset.name}</div>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* STICKERS TAB */}
        {leftTab === 'stickers' && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8 }}>
            {STICKER_PRESETS.map((st) => (
              <button
                key={st.id}
                onClick={() => addStickerClip(st.emoji, st.name)}
                style={{
                  background: '#1b1e25',
                  border: '1px solid #282d38',
                  borderRadius: 8,
                  padding: '10px 4px',
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 4,
                  color: '#d4dae4',
                }}
              >
                <span style={{ fontSize: 24 }}>{st.emoji}</span>
                <span style={{ fontSize: 10 }}>{st.name}</span>
              </button>
            ))}
          </div>
        )}

        {/* EFFECTS TAB */}
        {leftTab === 'effects' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ fontSize: 11, color: '#8f98a8' }}>
              Seçili klibe efekt eklemek veya kaldırmak için tıklayın (tüm Pro efektler ücretsiz):
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              {EFFECT_PRESETS.map((ef) => {
                const isActive = selectedClip?.effects.some((e) => e.id === ef.id);
                return (
                  <button
                    key={ef.id}
                    onClick={() => toggleEffectOnSelected(ef.id, ef.name)}
                    style={{
                      background: isActive ? 'rgba(0,212,229,0.16)' : '#1b1e25',
                      border: isActive ? '1px solid #00d4e5' : '1px solid #282d38',
                      borderRadius: 8,
                      padding: 10,
                      cursor: 'pointer',
                      textAlign: 'left',
                      position: 'relative',
                      color: '#eef0f4',
                    }}
                  >
                    <div
                      style={{
                        height: 36,
                        borderRadius: 6,
                        background: `linear-gradient(135deg, ${ef.previewColor}55, #12141a)`,
                        border: `1px solid ${ef.previewColor}66`,
                        marginBottom: 6,
                      }}
                    />
                    <div style={{ fontSize: 11, fontWeight: 600 }}>{ef.name}</div>
                    <div style={{ fontSize: 10, color: '#7a8394' }}>{ef.category}</div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* TRANSITIONS TAB */}
        {leftTab === 'transitions' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ fontSize: 11, color: '#8f98a8' }}>
              Seçili klibin girişine animasyonlu geçiş uygular:
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              {TRANSITION_PRESETS.map((tr) => {
                const active = selectedClip?.transitionIn?.id === tr.id;
                return (
                  <button
                    key={tr.id}
                    onClick={() => applyTransitionToSelected(tr.id, tr.name, tr.defaultDuration)}
                    style={{
                      background: active ? 'rgba(0,212,229,0.16)' : '#1b1e25',
                      border: active ? '1px solid #00d4e5' : '1px solid #282d38',
                      borderRadius: 8,
                      padding: '10px 8px',
                      cursor: 'pointer',
                      color: '#eef0f4',
                      textAlign: 'center',
                    }}
                  >
                    <div style={{ fontSize: 20, marginBottom: 4, color: '#00d4e5' }}>{tr.icon}</div>
                    <div style={{ fontSize: 11, fontWeight: 600 }}>{tr.name}</div>
                    <div style={{ fontSize: 10, color: '#7a8394' }}>{tr.defaultDuration} sn</div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* FILTERS TAB */}
        {leftTab === 'filters' && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            {FILTER_PRESETS.map((flt) => {
              const active = (selectedClip?.filterId || 'none') === flt.id;
              return (
                <button
                  key={flt.id}
                  onClick={() => applyFilterToSelected(flt.id)}
                  style={{
                    background: active ? 'rgba(0,212,229,0.16)' : '#1b1e25',
                    border: active ? '1px solid #00d4e5' : '1px solid #282d38',
                    borderRadius: 8,
                    padding: 8,
                    cursor: 'pointer',
                    color: '#eef0f4',
                    textAlign: 'left',
                  }}
                >
                  <div
                    style={{
                      height: 44,
                      borderRadius: 6,
                      background: flt.previewGradient,
                      marginBottom: 6,
                    }}
                  />
                  <div style={{ fontSize: 11, fontWeight: 600 }}>{flt.name}</div>
                  <div style={{ fontSize: 10, color: '#7a8394' }}>{flt.category}</div>
                </button>
              );
            })}
          </div>
        )}

        {/* AI STUDIO TAB */}
        {leftTab === 'ai' && <AIPanel />}
      </div>
    </aside>
  );
};
