import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckSquare,
  Download,
  Film,
  Image as ImageIcon,
  Music,
  Pause,
  Play,
  Plus,
  Search,
  Shuffle,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Smile,
  Sparkles,
  Square,
  Trash2,
  Type,
  Upload,
  Volume2,
  Wand2,
  X,
} from 'lucide-react';
import { useEditorStore } from '../store/editorStore';
import { LeftTab, MediaAsset } from '../types/editor';
import {
  EFFECT_PRESETS,
  FILTER_PRESETS,
  SCENE_LOOK_PRESETS,
  STICKER_PRESETS,
  TEXT_STYLE_PRESETS,
  TRANSITION_PRESETS,
} from '../utils/presets';
import { SFX_CATEGORIES, SFX_LIBRARY, SfxCategory, SfxPreset, synthesizeSfxWav } from '../utils/sfxEngine';
import { createId, formatFileSize, formatShortTime } from '../utils/format';
import { findDuplicateMediaMap } from '../utils/mediaLibrary';
import { AIPanel } from './AIPanel';

const NAV_ITEMS: { id: LeftTab; label: string; icon: React.FC<{ size?: number }> }[] = [
  { id: 'media', label: 'Medya', icon: Film },
  { id: 'audio', label: 'Ses / SFX', icon: Music },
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
  const setInspectorTab = useEditorStore((s) => s.setInspectorTab);
  const mediaAssets = useEditorStore((s) => s.mediaAssets);
  const addMediaAssets = useEditorStore((s) => s.addMediaAssets);
  const removeMediaAsset = useEditorStore((s) => s.removeMediaAsset);
  const removeMediaAssets = useEditorStore((s) => s.removeMediaAssets);
  const addAssetToTimeline = useEditorStore((s) => s.addAssetToTimeline);
  const addAssetsToTimeline = useEditorStore((s) => s.addAssetsToTimeline);
  const addTextClip = useEditorStore((s) => s.addTextClip);
  const addStickerClip = useEditorStore((s) => s.addStickerClip);
  const applyTransitionToAllClips = useEditorStore((s) => s.applyTransitionToAllClips);
  const exportCaptionsAsSRT = useEditorStore((s) => s.exportCaptionsAsSRT);
  const selectedClipId = useEditorStore((s) => s.selectedClipId);
  const clips = useEditorStore((s) => s.clips);
  const updateClip = useEditorStore((s) => s.updateClip);
  const addClipEffect = useEditorStore((s) => s.addClipEffect);
  const removeClipEffect = useEditorStore((s) => s.removeClipEffect);
  const applyScenePreset = useEditorStore((s) => s.applyScenePreset);
  const resetSceneLook = useEditorStore((s) => s.resetSceneLook);
  const notify = useEditorStore((s) => s.notify);

  const selectedClip = clips.find((c) => c.id === selectedClipId) || null;

  // Media Library category filter, search, multi-select & context menu state
  const [mediaFilter, setMediaFilter] = useState<'all' | 'video' | 'audio' | 'image'>('all');
  const [mediaSearch, setMediaSearch] = useState('');
  const [selectedMediaIds, setSelectedMediaIds] = useState<string[]>([]);
  const [lastClickedMediaId, setLastClickedMediaId] = useState<string | null>(null);
  const [mediaContextMenu, setMediaContextMenu] = useState<{
    x: number;
    y: number;
    asset: MediaAsset;
  } | null>(null);

  const duplicateMap = useMemo(() => findDuplicateMediaMap(mediaAssets), [mediaAssets]);
  const selectedMediaSet = useMemo(() => new Set(selectedMediaIds), [selectedMediaIds]);

  // Prune stale selections when assets are removed
  useEffect(() => {
    const validIds = new Set(mediaAssets.map((a) => a.id));
    setSelectedMediaIds((prev) => {
      const next = prev.filter((id) => validIds.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [mediaAssets]);

  // Dismiss media context menu on outside click or Escape
  useEffect(() => {
    if (!mediaContextMenu) return;
    const onClose = () => setMediaContextMenu(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMediaContextMenu(null);
    };
    window.addEventListener('click', onClose);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('click', onClose);
      window.removeEventListener('keydown', onKey);
    };
  }, [mediaContextMenu]);

  // Audio / SFX Library state
  const [audioSubTab, setAudioSubTab] = useState<'sfx' | 'user'>('sfx');
  const [sfxCategory, setSfxCategory] = useState<SfxCategory>('all');
  const [sfxQuery, setSfxQuery] = useState('');
  const [playingSfxId, setPlayingSfxId] = useState<string | null>(null);
  const [addingSfxId, setAddingSfxId] = useState<string | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const sfxBlobCacheRef = useRef<Map<string, { url: string; waveform: number[]; duration: number; size: number }>>(new Map());

  // Transition & Filter category state
  const [transitionSide, setTransitionSide] = useState<'in' | 'out' | 'both'>('both');
  const [transitionDuration, setTransitionDuration] = useState<number>(0.7);
  const [lastTransitionId, setLastTransitionId] = useState<string>('fade');
  const [transitionCategory, setTransitionCategory] = useState<string>('Tümü');
  const [filterCategory, setFilterCategory] = useState<string>('Tümü');

  const contentScrollRef = useRef<HTMLDivElement | null>(null);
  const prevMediaCountRef = useRef<number>(mediaAssets.length);

  useEffect(() => {
    if (mediaAssets.length > prevMediaCountRef.current && leftTab === 'media' && contentScrollRef.current) {
      contentScrollRef.current.scrollTop = 0;
    }
    prevMediaCountRef.current = mediaAssets.length;
  }, [mediaAssets.length, leftTab]);

  useEffect(() => {
    return () => {
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
        previewAudioRef.current = null;
      }
      for (const item of sfxBlobCacheRef.current.values()) {
        URL.revokeObjectURL(item.url);
      }
      sfxBlobCacheRef.current.clear();
    };
  }, []);

  const getOrBuildSfxPreview = (preset: SfxPreset) => {
    const cached = sfxBlobCacheRef.current.get(preset.id);
    if (cached) return cached;
    const gen = synthesizeSfxWav(preset.id, 44100);
    const copy = new Uint8Array(gen.wavBytes.byteLength);
    copy.set(gen.wavBytes);
    const blob = new Blob([copy.buffer], { type: 'audio/wav' });
    const url = URL.createObjectURL(blob);
    const entry = { url, waveform: gen.waveform, duration: gen.duration, size: copy.byteLength };
    sfxBlobCacheRef.current.set(preset.id, entry);
    return entry;
  };

  const handlePreviewSfx = async (preset: SfxPreset) => {
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current = null;
    }
    if (playingSfxId === preset.id) {
      setPlayingSfxId(null);
      return;
    }
    setPlayingSfxId(preset.id);
    try {
      let playUrl = '';
      if (window.cutforge?.previewSfx) {
        const res = await window.cutforge.previewSfx(preset.id);
        playUrl = res.url;
      } else {
        playUrl = preset.sourceUrl || getOrBuildSfxPreview(preset).url;
      }
      const audio = new Audio(playUrl);
      audio.onended = () => setPlayingSfxId(null);
      audio.onerror = () => {
        const fb = getOrBuildSfxPreview(preset);
        const fbAudio = new Audio(fb.url);
        fbAudio.onended = () => setPlayingSfxId(null);
        previewAudioRef.current = fbAudio;
        fbAudio.play().catch(() => setPlayingSfxId(null));
      };
      previewAudioRef.current = audio;
      await audio.play();
    } catch {
      setPlayingSfxId(null);
    }
  };

  const handleAddSfxToTimeline = async (preset: SfxPreset) => {
    setAddingSfxId(preset.id);
    try {
      const state = useEditorStore.getState();
      const existingAsset = state.mediaAssets.find((a) => a.id === `sfx_${preset.id}`);
      if (existingAsset) {
        addAssetToTimeline(existingAsset, state.currentTime);
        notify(`"${preset.name}" ses katmanına eklendi!`, 'success');
        return;
      }

      let newAsset: MediaAsset;
      if (window.cutforge?.materializeSfx) {
        const probed = await window.cutforge.materializeSfx(preset.id);
        newAsset = { id: `sfx_${preset.id}`, ...probed };
      } else {
        const entry = getOrBuildSfxPreview(preset);
        newAsset = {
          id: `sfx_${preset.id}`,
          name: preset.name,
          type: 'audio',
          filePath: `${preset.id}.wav`,
          url: entry.url,
          duration: entry.duration,
          size: entry.size,
          hasAudio: true,
          waveform: entry.waveform,
        };
      }

      addMediaAssets([newAsset]);
      addAssetToTimeline(newAsset, useEditorStore.getState().currentTime);
      notify(`"${preset.name}" ses katmanına eklendi!`, 'success');
    } catch (err) {
      notify(`Ses efekti eklenemedi: ${String(err)}`, 'error');
    } finally {
      setAddingSfxId(null);
    }
  };

  const handleImportMedia = async () => {
    if (window.cutforge) {
      const paths = await window.cutforge.openMediaDialog();
      if (!paths || paths.length === 0) return;
      const loaded: MediaAsset[] = [];
      for (const p of paths) {
        try {
          const info = await window.cutforge.probeMedia(p);
          loaded.push({ id: createId('media'), ...info });
        } catch {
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
    updateClip(selectedClip.id, (c) => ({ ...c, filterId: filterId === 'none' ? null : filterId }), true);
  };

  const toggleEffectOnSelected = (effectId: string, name: string) => {
    if (!selectedClip) {
      notify('Efekt uygulamak için zaman çizelgesinden bir video veya görsel klip seçin.', 'info');
      return;
    }
    const exists = selectedClip.effects.some((e) => e.id === effectId);
    if (exists) {
      removeClipEffect(selectedClip.id, effectId);
    } else {
      addClipEffect(selectedClip.id, effectId, name);
    }
  };

  const applyTransitionToSelected = (id: string, name: string) => {
    setLastTransitionId(id);
    if (!selectedClip) {
      notify('Geçiş uygulamak için zaman çizelgesinden bir klip seçin veya "Tüm Sahnelere Uygula"ya basın.', 'info');
      return;
    }
    const trObj = { id, name, duration: transitionDuration };
    updateClip(
      selectedClip.id,
      (c) => {
        const next = { ...c };
        if (transitionSide === 'in' || transitionSide === 'both') {
          next.transitionIn = c.transitionIn?.id === id && transitionSide === 'in' ? null : { ...trObj };
        }
        if (transitionSide === 'out' || transitionSide === 'both') {
          next.transitionOut = c.transitionOut?.id === id && transitionSide === 'out' ? null : { ...trObj };
        }
        return next;
      },
      true
    );
    const sideLabel = transitionSide === 'in' ? 'giriş' : transitionSide === 'out' ? 'çıkış' : 'giriş + çıkış';
    notify(`"${name}" (${transitionDuration.toFixed(2)}s • ${sideLabel}) uygulandı!`, 'success');
  };

  const handleDownloadSRT = () => {
    const srt = exportCaptionsAsSRT();
    if (!srt) {
      notify('Dışa aktarılacak metin veya altyazı klibi bulunamadı.', 'info');
      return;
    }
    const blob = new Blob([srt], { type: 'text/plain;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${useEditorStore.getState().projectName || 'altyazi'}.srt`;
    a.click();
    notify('Altyazılar .SRT olarak indirildi!', 'success');
  };

  const filteredSfx = SFX_LIBRARY.filter((item) => {
    if (sfxCategory !== 'all' && item.category !== sfxCategory) return false;
    if (!sfxQuery.trim()) return true;
    const q = sfxQuery.toLowerCase();
    return item.name.toLowerCase().includes(q) || item.tags.toLowerCase().includes(q);
  });

  return (
    <aside
      style={{
        width: 344,
        display: 'flex',
        flexDirection: 'column',
        background: 'var(--bg-panel)',
        borderRight: '1px solid var(--border-subtle)',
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
          borderBottom: '1px solid var(--border-subtle)',
          background: 'var(--bg-topbar)',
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
                  ? `1px solid ${isAI ? '#9b5de5' : 'var(--accent)'}`
                  : '1px solid transparent',
                background: active
                  ? isAI
                    ? 'rgba(155, 93, 229, 0.18)'
                    : 'var(--accent-soft)'
                  : 'transparent',
                color: active ? (isAI ? '#d6b4ff' : 'var(--accent)') : 'var(--text-secondary)',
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
      <div ref={contentScrollRef} style={{ flex: 1, overflowY: 'auto', padding: 10, minHeight: 0 }}>
        {/* MEDIA TAB */}
        {leftTab === 'media' &&
          (() => {
            const videoCount = mediaAssets.filter((a) => a.type === 'video').length;
            const audioCount = mediaAssets.filter((a) => a.type === 'audio').length;
            const imageCount = mediaAssets.filter((a) => a.type === 'image').length;
            const q = mediaSearch.trim().toLocaleLowerCase('tr');
            const filteredAssets = mediaAssets.filter((a) => {
              if (mediaFilter !== 'all' && a.type !== mediaFilter) return false;
              if (q && !a.name.toLocaleLowerCase('tr').includes(q)) return false;
              return true;
            });

            const togglePreviewAudioAsset = (asset: MediaAsset) => {
              if (previewAudioRef.current) {
                previewAudioRef.current.pause();
                previewAudioRef.current = null;
              }
              if (playingSfxId === asset.id) {
                setPlayingSfxId(null);
                return;
              }
              const aud = new Audio(asset.url);
              aud.onended = () => setPlayingSfxId(null);
              aud.play().catch(() => setPlayingSfxId(null));
              previewAudioRef.current = aud;
              setPlayingSfxId(asset.id);
            };

            return (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
                <button className="btn-primary" style={{ width: '100%', padding: '9px 12px' }} onClick={handleImportMedia}>
                  <Upload size={14} /> Medya İçe Aktar (Video / Fotoğraf / Ses)
                </button>

                {/* Category Filter Pills (Tümü / Video / Ses / Görsel) */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 4 }}>
                  {[
                    { id: 'all' as const, label: 'Tümü', count: mediaAssets.length, color: 'var(--accent)', Icon: null },
                    { id: 'video' as const, label: 'Video', count: videoCount, color: 'var(--accent)', Icon: Film },
                    { id: 'audio' as const, label: 'Ses', count: audioCount, color: '#14b89a', Icon: Music },
                    { id: 'image' as const, label: 'Resim', count: imageCount, color: '#a855f7', Icon: ImageIcon },
                  ].map((cat) => {
                    const active = mediaFilter === cat.id;
                    const CatIcon = cat.Icon;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setMediaFilter(cat.id)}
                        style={{
                          padding: '5px 3px',
                          borderRadius: 6,
                          border: active ? `1px solid ${cat.color}` : '1px solid var(--border-subtle)',
                          background: active ? `${cat.color}22` : 'var(--bg-panel)',
                          color: active ? '#ffffff' : 'var(--text-secondary)',
                          fontSize: 10,
                          fontWeight: active ? 700 : 600,
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 3,
                          transition: 'all 0.12s',
                        }}
                      >
                        {CatIcon && <CatIcon size={10} color={active ? cat.color : '#8b94a6'} />}
                        <span>{cat.label}</span>
                        <span
                          style={{
                            fontSize: 9,
                            padding: '0 4px',
                            borderRadius: 99,
                            background: active ? cat.color : '#252a35',
                            color: active ? 'var(--accent-text)' : '#8b94a6',
                            fontWeight: 800,
                          }}
                        >
                          {cat.count}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Quick Media Search */}
                {mediaAssets.length > 0 && (
                  <div style={{ position: 'relative' }}>
                    <Search
                      size={12}
                      style={{
                        position: 'absolute',
                        left: 9,
                        top: '50%',
                        transform: 'translateY(-50%)',
                        color: 'var(--text-muted)',
                        pointerEvents: 'none',
                      }}
                    />
                    <input
                      type="text"
                      value={mediaSearch}
                      onChange={(e) => setMediaSearch(e.target.value)}
                      placeholder="Medya dosyalarında ara..."
                      style={{
                        width: '100%',
                        padding: '5px 8px 5px 26px',
                        fontSize: 11,
                        borderRadius: 6,
                        background: 'var(--bg-topbar)',
                        border: '1px solid var(--border-subtle)',
                        color: '#e8eaed',
                      }}
                    />
                  </div>
                )}

                {/* Bulk Selection & Actions Bar */}
                {mediaAssets.length > 0 && selectedMediaIds.length > 0 && (
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 5,
                      padding: '6px 8px',
                      borderRadius: 8,
                      background: 'var(--accent-soft)',
                      border: '1px solid var(--accent-border)',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                      <span style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--text-primary)' }}>
                        {selectedMediaIds.length} medya seçili
                      </span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                        <button
                          type="button"
                          className="btn-secondary"
                          style={{ padding: '2px 6px', fontSize: 9.5 }}
                          onClick={() => {
                            const allFilteredIds = filteredAssets.map((a) => a.id);
                            const allSelected =
                              allFilteredIds.length > 0 && allFilteredIds.every((id) => selectedMediaSet.has(id));
                            setSelectedMediaIds(allSelected ? [] : allFilteredIds);
                          }}
                        >
                          {filteredAssets.length > 0 && filteredAssets.every((a) => selectedMediaSet.has(a.id))
                            ? 'Seçimi Kaldır'
                            : `Tümünü Seç (${filteredAssets.length})`}
                        </button>
                        <button
                          type="button"
                          className="btn-icon"
                          title="Seçimi Temizle"
                          style={{ width: 20, height: 20 }}
                          onClick={() => setSelectedMediaIds([])}
                        >
                          <X size={12} />
                        </button>
                      </div>
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                      <button
                        type="button"
                        className="btn-primary"
                        title="Seçili medyaları çubuğun olduğu yere peş peşe ekle"
                        style={{ padding: '3px 7px', fontSize: 10 }}
                        onClick={() => {
                          const picked = filteredAssets.filter((a) => selectedMediaSet.has(a.id));
                          const targets = picked.length > 0 ? picked : mediaAssets.filter((a) => selectedMediaSet.has(a.id));
                          if (targets.length === 0) return;
                          addAssetsToTimeline(targets, 'playhead');
                          notify(`${targets.length} medya çubuk konumuna eklendi.`, 'success');
                        }}
                      >
                        <Plus size={11} /> Çubuğa Ekle
                      </button>
                      <button
                        type="button"
                        className="btn-secondary"
                        title="Seçili medyaları zaman çizelgesinin en başına ekle"
                        style={{ padding: '3px 6px', fontSize: 10 }}
                        onClick={() => {
                          const picked = filteredAssets.filter((a) => selectedMediaSet.has(a.id));
                          const targets = picked.length > 0 ? picked : mediaAssets.filter((a) => selectedMediaSet.has(a.id));
                          if (targets.length === 0) return;
                          addAssetsToTimeline(targets, 'start');
                          notify(`${targets.length} medya zaman çizelgesi başına eklendi.`, 'success');
                        }}
                      >
                        <SkipBack size={10} /> Başına
                      </button>
                      <button
                        type="button"
                        className="btn-secondary"
                        title="Seçili medyaları zaman çizelgesinin en sonuna ekle"
                        style={{ padding: '3px 6px', fontSize: 10 }}
                        onClick={() => {
                          const picked = filteredAssets.filter((a) => selectedMediaSet.has(a.id));
                          const targets = picked.length > 0 ? picked : mediaAssets.filter((a) => selectedMediaSet.has(a.id));
                          if (targets.length === 0) return;
                          addAssetsToTimeline(targets, 'end');
                          notify(`${targets.length} medya zaman çizelgesi sonuna eklendi.`, 'success');
                        }}
                      >
                        <SkipForward size={10} /> Sona
                      </button>
                      <button
                        type="button"
                        className="btn-secondary"
                        title="Seçili medyaları kütüphaneden sil"
                        style={{
                          padding: '3px 7px',
                          fontSize: 10,
                          borderColor: 'rgba(239, 68, 68, 0.5)',
                          color: '#fca5a5',
                          background: 'rgba(239, 68, 68, 0.12)',
                          marginLeft: 'auto',
                        }}
                        onClick={() => {
                          const count = selectedMediaIds.length;
                          removeMediaAssets(selectedMediaIds);
                          setSelectedMediaIds([]);
                          notify(`${count} medya kütüphaneden silindi.`, 'info');
                        }}
                      >
                        <Trash2 size={10} /> Sil ({selectedMediaIds.length})
                      </button>
                    </div>
                  </div>
                )}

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
                      background: 'var(--bg-topbar)',
                    }}
                  >
                    <Film size={28} style={{ margin: '0 auto 8px', opacity: 0.6 }} />
                    <div style={{ fontWeight: 600, color: '#bcc4d2', marginBottom: 4 }}>Medya Kitaplığı Boş</div>
                    <div style={{ fontSize: 11 }}>MP4, MOV, MKV, MP3, WAV, PNG, JPG dosyalarını buraya aktarın</div>
                  </div>
                ) : filteredAssets.length === 0 ? (
                  <div
                    style={{
                      border: '1px dashed var(--border-strong)',
                      borderRadius: 8,
                      padding: '20px 12px',
                      textAlign: 'center',
                      color: '#8892a4',
                      background: '#13161d',
                      fontSize: 11,
                    }}
                  >
                    <div style={{ marginBottom: 8 }}>Bu filtrede medya bulunamadı.</div>
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ fontSize: 10.5, padding: '4px 10px' }}
                      onClick={() => {
                        setMediaFilter('all');
                        setMediaSearch('');
                      }}
                    >
                      Tüm Medyayı Göster ({mediaAssets.length})
                    </button>
                  </div>
                ) : (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                    {filteredAssets.map((asset) => {
                      const isPlayingThis = playingSfxId === asset.id;
                      const usageCount = clips.filter((c) => c.assetId === asset.id).length;
                      const isAddedToTimeline = usageCount > 0;
                      const isSelected = selectedMediaSet.has(asset.id);
                      const dupNames = duplicateMap.get(asset.id) || [];
                      const isDuplicate = dupNames.length > 0;
                      const previewBars =
                        asset.type === 'audio'
                          ? asset.waveform && asset.waveform.length > 0
                            ? asset.waveform.filter((_, idx) => idx % Math.max(1, Math.floor((asset.waveform?.length || 1) / 28)) === 0).slice(0, 28)
                            : Array.from({ length: 24 }, (_, idx) => 0.28 + Math.abs(Math.sin(idx * 0.7)) * 0.62)
                          : [];

                      const handleCardClick = (e: React.MouseEvent) => {
                        if (e.shiftKey && lastClickedMediaId) {
                          const fromIdx = filteredAssets.findIndex((a) => a.id === lastClickedMediaId);
                          const toIdx = filteredAssets.findIndex((a) => a.id === asset.id);
                          if (fromIdx >= 0 && toIdx >= 0) {
                            const [lo, hi] = fromIdx < toIdx ? [fromIdx, toIdx] : [toIdx, fromIdx];
                            const rangeIds = filteredAssets.slice(lo, hi + 1).map((a) => a.id);
                            setSelectedMediaIds((prev) => Array.from(new Set([...prev, ...rangeIds])));
                            return;
                          }
                        }
                        if (e.ctrlKey || e.metaKey) {
                          setSelectedMediaIds((prev) =>
                            prev.includes(asset.id) ? prev.filter((id) => id !== asset.id) : [...prev, asset.id]
                          );
                          setLastClickedMediaId(asset.id);
                          return;
                        }
                        setSelectedMediaIds([asset.id]);
                        setLastClickedMediaId(asset.id);
                      };

                      return (
                        <div
                          key={asset.id}
                          draggable
                          onClick={handleCardClick}
                          onContextMenu={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            if (!selectedMediaSet.has(asset.id)) {
                              setSelectedMediaIds([asset.id]);
                              setLastClickedMediaId(asset.id);
                            }
                            setMediaContextMenu({ x: e.clientX, y: e.clientY, asset });
                          }}
                          onDragStart={(e) => {
                            e.dataTransfer.setData('application/x-cutforge-asset', asset.id);
                            if (asset.type === 'audio') {
                              e.dataTransfer.setData('application/x-cutforge-audio-asset', '1');
                            }
                            e.dataTransfer.effectAllowed = 'copy';
                          }}
                          onDoubleClick={() => addAssetToTimeline(asset)}
                          title={[
                            isDuplicate ? `⚠ Birebir aynı medya mevcut: ${dupNames.join(', ')}` : '',
                            isAddedToTimeline
                              ? `Zaman çizelgesine eklendi (${usageCount} klip)`
                              : 'Çift tıklayın: çubuğun olduğu yere ekle • Sağ tık: seçenekler',
                          ]
                            .filter(Boolean)
                            .join(' • ')}
                          style={{
                            background: isSelected
                              ? 'var(--accent-soft)'
                              : isDuplicate
                              ? 'rgba(245, 158, 11, 0.1)'
                              : 'var(--bg-panel-elevated)',
                            border: isSelected
                              ? '2px solid var(--accent)'
                              : isDuplicate
                              ? '1.5px solid #f59e0b'
                              : isAddedToTimeline
                              ? '1.5px solid #10b981'
                              : '1px solid var(--border-subtle)',
                            boxShadow: isSelected
                              ? '0 0 0 1px var(--accent-border)'
                              : isDuplicate
                              ? '0 0 0 1px rgba(245, 158, 11, 0.25)'
                              : isAddedToTimeline
                              ? '0 0 0 1px rgba(16, 185, 129, 0.22)'
                              : 'none',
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
                              background:
                                asset.type === 'audio'
                                  ? 'linear-gradient(180deg, #0c6e5d 0%, #073f36 100%)'
                                  : '#0e1014',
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
                              <>
                                <div
                                  style={{
                                    position: 'absolute',
                                    inset: '14px 4px 2px',
                                    display: 'flex',
                                    alignItems: 'flex-end',
                                    gap: 1.5,
                                    pointerEvents: 'none',
                                  }}
                                >
                                  {previewBars.map((amp, i) => (
                                    <div
                                      key={i}
                                      style={{
                                        flex: 1,
                                        height: `${Math.max(16, Math.round(amp * 100))}%`,
                                        borderRadius: '1px 1px 0 0',
                                        background:
                                          amp >= 0.74
                                            ? 'linear-gradient(to top, #18b891 0%, #2ae0b0 68%, #f59e0b 86%, #ef4444 100%)'
                                            : 'linear-gradient(to top, #14a682 0%, #2be2b2 100%)',
                                      }}
                                    />
                                  ))}
                                </div>
                                <button
                                  type="button"
                                  title={isPlayingThis ? 'Durdur' : 'Ön Dinle'}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    togglePreviewAudioAsset(asset);
                                  }}
                                  style={{
                                    position: 'relative',
                                    zIndex: 3,
                                    width: 28,
                                    height: 28,
                                    borderRadius: '50%',
                                    border: '1px solid rgba(255,255,255,0.45)',
                                    background: isPlayingThis ? 'var(--accent)' : 'rgba(6, 22, 19, 0.72)',
                                    color: isPlayingThis ? '#061316' : '#ffffff',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    cursor: 'pointer',
                                  }}
                                >
                                  {isPlayingThis ? <Pause size={12} /> : <Play size={12} style={{ marginLeft: 1 }} />}
                                </button>
                              </>
                            )}
                            {/* Selection checkbox (effortless mouse-only multi-select) */}
                            <button
                              type="button"
                              title={isSelected ? 'Seçimden çıkar' : 'Toplu işlem için seç'}
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedMediaIds((prev) =>
                                  prev.includes(asset.id) ? prev.filter((id) => id !== asset.id) : [...prev, asset.id]
                                );
                                setLastClickedMediaId(asset.id);
                              }}
                              style={{
                                position: 'absolute',
                                top: 4,
                                left: 4,
                                width: 17,
                                height: 17,
                                borderRadius: 4,
                                border: 'none',
                                padding: 0,
                                background: isSelected ? 'var(--accent)' : 'rgba(0,0,0,0.62)',
                                color: isSelected ? 'var(--accent-text)' : '#d1d5db',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                cursor: 'pointer',
                                zIndex: 5,
                              }}
                            >
                              {isSelected ? <CheckSquare size={12} /> : <Square size={11} />}
                            </button>
                            <span
                              style={{
                                position: 'absolute',
                                top: 4,
                                left: 24,
                                background:
                                  asset.type === 'video'
                                    ? 'var(--accent-border)'
                                    : asset.type === 'audio'
                                    ? 'rgba(20, 184, 154, 0.9)'
                                    : 'rgba(168, 85, 247, 0.88)',
                                color: asset.type === 'image' ? '#ffffff' : '#061418',
                                padding: '1px 4px',
                                borderRadius: 4,
                                fontSize: 8,
                                fontWeight: 800,
                              }}
                            >
                              {asset.type === 'video' ? 'VİDEO' : asset.type === 'audio' ? 'SES' : 'RESİM'}
                            </span>
                            {isDuplicate && (
                              <span
                                title={`Birebir aynı medya: ${dupNames.join(', ')}`}
                                style={{
                                  position: 'absolute',
                                  bottom: 29,
                                  left: 4,
                                  background: '#f59e0b',
                                  color: '#1f1300',
                                  padding: '1px 4px',
                                  borderRadius: 4,
                                  fontSize: 8,
                                  fontWeight: 900,
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 2,
                                  boxShadow: '0 1px 4px rgba(0,0,0,0.65)',
                                  zIndex: 4,
                                  pointerEvents: 'none',
                                }}
                              >
                                <AlertTriangle size={8} /> Aynı
                              </span>
                            )}
                            {isAddedToTimeline && (
                              <span
                                title={`Zaman çizelgesinde aktif (${usageCount} klip)`}
                                style={{
                                  position: 'absolute',
                                  top: 4,
                                  right: 27,
                                  background: '#10b981',
                                  color: '#042f1c',
                                  padding: '1px 5px',
                                  borderRadius: 4,
                                  fontSize: 8.5,
                                  fontWeight: 900,
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 2,
                                  boxShadow: '0 1px 5px rgba(0,0,0,0.65)',
                                  zIndex: 4,
                                  pointerEvents: 'none',
                                }}
                              >
                                ✓ {usageCount > 1 ? `×${usageCount}` : 'Eklendi'}
                              </span>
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
                              title="Zaman Çizelgesine Ekle (Çubuğun Olduğu Yere)"
                              onClick={(e) => {
                                e.stopPropagation();
                                addAssetToTimeline(asset);
                              }}
                              style={{
                                position: 'absolute',
                                bottom: 4,
                                left: 4,
                                width: 22,
                                height: 22,
                                borderRadius: 5,
                                border: 'none',
                                background: 'var(--accent)',
                                color: 'var(--accent-text)',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                cursor: 'pointer',
                                zIndex: 3,
                              }}
                            >
                              <Plus size={14} />
                            </button>
                            <button
                              title="Kitaplıktan Sil"
                              onClick={(e) => {
                                e.stopPropagation();
                                removeMediaAsset(asset.id);
                              }}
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
                                zIndex: 3,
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
                                display: 'flex',
                                alignItems: 'center',
                                gap: 4,
                              }}
                            >
                              {isAddedToTimeline && (
                                <span
                                  style={{
                                    width: 13,
                                    height: 13,
                                    borderRadius: '50%',
                                    background: '#10b981',
                                    color: '#042f1c',
                                    fontSize: 8.5,
                                    fontWeight: 900,
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    flexShrink: 0,
                                  }}
                                >
                                  ✓
                                </span>
                              )}
                              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{asset.name}</span>
                            </div>
                            <div
                              style={{
                                fontSize: 10,
                                color: isDuplicate ? '#fbbf24' : isAddedToTimeline ? '#34d399' : 'var(--text-muted)',
                              }}
                            >
                              {asset.type === 'video' ? 'Video' : asset.type === 'audio' ? 'Ses' : 'Resim'} • {formatFileSize(asset.size)}
                              {isDuplicate ? ' • Kopya' : ''}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })()}

        {/* AUDIO & BUILT-IN PRO SFX LIBRARY TAB */}
        {leftTab === 'audio' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
            {/* Sub-tab Switcher */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4 }}>
              <button
                className="btn-secondary"
                style={{
                  padding: '6px 4px',
                  fontSize: 11,
                  borderColor: audioSubTab === 'sfx' ? 'var(--accent)' : undefined,
                  color: audioSubTab === 'sfx' ? 'var(--accent)' : undefined,
                  background: audioSubTab === 'sfx' ? 'var(--accent-soft)' : undefined,
                }}
                onClick={() => setAudioSubTab('sfx')}
              >
                <Volume2 size={13} /> Gerçek SFX & Müzik ({SFX_LIBRARY.length})
              </button>
              <button
                className="btn-secondary"
                style={{
                  padding: '6px 4px',
                  fontSize: 11,
                  borderColor: audioSubTab === 'user' ? 'var(--accent)' : undefined,
                  color: audioSubTab === 'user' ? 'var(--accent)' : undefined,
                  background: audioSubTab === 'user' ? 'var(--accent-soft)' : undefined,
                }}
                onClick={() => setAudioSubTab('user')}
              >
                <Music size={13} /> Kendi Seslerim
              </button>
            </div>

            {audioSubTab === 'sfx' ? (
              <>
                <div
                  style={{
                    fontSize: 10,
                    color: '#6fffe9',
                    background: 'rgba(16, 185, 129, 0.1)',
                    border: '1px solid rgba(16, 185, 129, 0.28)',
                    borderRadius: 6,
                    padding: '5px 8px',
                    lineHeight: 1.35,
                  }}
                >
                  ✓ <strong>{SFX_LIBRARY.length} Gerçek Stüdyo Kaydı (CC0 Telifsiz)</strong> — Flashback, rüya, araç, kapı, yürüme/koşma, silah, sinematik & müzikler.
                </div>

                {/* Search input */}
                <div style={{ position: 'relative' }}>
                  <Search
                    size={13}
                    color="var(--text-muted)"
                    style={{ position: 'absolute', left: 9, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}
                  />
                  <input
                    className="input-dark"
                    style={{ paddingLeft: 28, fontSize: 11 }}
                    placeholder="Flashback, rüya, araba, yürüme, koşma, kapı, silah, boom, whoosh..."
                    value={sfxQuery}
                    onChange={(e) => setSfxQuery(e.target.value)}
                  />
                </div>

                {/* Category Filter Pills */}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                  {SFX_CATEGORIES.map((cat) => {
                    const active = sfxCategory === cat.id;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setSfxCategory(cat.id)}
                        style={{
                          padding: '3px 8px',
                          borderRadius: 999,
                          border: active ? '1px solid var(--accent)' : '1px solid var(--border-subtle)',
                          background: active ? 'var(--accent-soft)' : '#191d26',
                          color: active ? 'var(--accent)' : 'var(--text-secondary)',
                          fontSize: 10,
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        {cat.label}
                      </button>
                    );
                  })}
                </div>

                {/* SFX Cards List */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {filteredSfx.map((preset) => {
                    const isPlayingThis = playingSfxId === preset.id;
                    const isAdding = addingSfxId === preset.id;
                    return (
                      <div
                        key={preset.id}
                        draggable
                        onDragStart={(e) => {
                          e.dataTransfer.setData('application/x-cutforge-sfx', preset.id);
                          e.dataTransfer.effectAllowed = 'copy';
                        }}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                          padding: '7px 8px',
                          borderRadius: 8,
                          background: isPlayingThis ? 'var(--accent-soft)' : '#1a1e26',
                          border: isPlayingThis ? '1px solid var(--accent)' : '1px solid #272d3a',
                          cursor: 'grab',
                        }}
                      >
                        <button
                          type="button"
                          title={isPlayingThis ? 'Durdur' : 'Önizle / Dinle'}
                          onClick={() => handlePreviewSfx(preset)}
                          style={{
                            width: 28,
                            height: 28,
                            borderRadius: '50%',
                            border: 'none',
                            background: isPlayingThis ? 'var(--accent)' : 'var(--border-subtle)',
                            color: isPlayingThis ? 'var(--accent-text)' : 'var(--text-primary)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            cursor: 'pointer',
                            flexShrink: 0,
                          }}
                        >
                          {isPlayingThis ? <Pause size={12} fill="var(--accent-text)" /> : <Play size={12} fill="var(--text-primary)" style={{ marginLeft: 1 }} />}
                        </button>

                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                            <span
                              style={{
                                fontSize: 11.5,
                                fontWeight: 600,
                                color: 'var(--text-primary)',
                                whiteSpace: 'nowrap',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                              }}
                            >
                              {preset.name}
                            </span>
                            {preset.badge && <span className="badge-free-pro">{preset.badge}</span>}
                          </div>
                          <div style={{ fontSize: 10, color: '#7c8596', fontFamily: 'monospace' }}>
                            {preset.duration.toFixed(1)} sn • 44.1kHz Stereo WAV
                          </div>
                        </div>

                        <button
                          type="button"
                          className="btn-primary"
                          disabled={isAdding}
                          title="Oynatma çubuğu konumuna ses katmanı olarak ekle"
                          style={{ padding: '4px 8px', fontSize: 10.5, flexShrink: 0 }}
                          onClick={() => handleAddSfxToTimeline(preset)}
                        >
                          <Plus size={12} /> {isAdding ? '...' : 'Ekle'}
                        </button>
                      </div>
                    );
                  })}
                  {filteredSfx.length === 0 && (
                    <div className="panel-card" style={{ textAlign: 'center', color: '#7e8798', fontSize: 11, padding: 16 }}>
                      Aramanıza uygun ses efekti bulunamadı.
                    </div>
                  )}
                </div>
              </>
            ) : (
              <>
                <button className="btn-secondary" style={{ width: '100%' }} onClick={handleImportMedia}>
                  <Upload size={14} /> Müzik veya Ses Dosyası İçe Aktar
                </button>
                <div style={{ fontSize: 11, color: 'var(--text-secondary)', fontWeight: 600 }}>İçe Aktarılan Sesler</div>
                {mediaAssets.filter((a) => a.type === 'audio').length === 0 ? (
                  <div className="panel-card" style={{ color: '#7e8798', fontSize: 11, textAlign: 'center', padding: 18 }}>
                    Henüz özel ses dosyası yok. MP3/WAV aktarabilir veya Yapay Zeka → Seslendir sekmesinden çevrimdışı TTS üretebilirsiniz.
                  </div>
                ) : (
                  mediaAssets
                    .filter((a) => a.type === 'audio')
                    .map((asset) => (
                      <div
                        key={asset.id}
                        draggable
                        onDragStart={(e) => {
                          e.dataTransfer.setData('application/x-cutforge-asset', asset.id);
                          e.dataTransfer.setData('application/x-cutforge-audio-asset', '1');
                          e.dataTransfer.effectAllowed = 'copy';
                        }}
                        onDoubleClick={() => addAssetToTimeline(asset)}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          if (!selectedMediaSet.has(asset.id)) {
                            setSelectedMediaIds([asset.id]);
                            setLastClickedMediaId(asset.id);
                          }
                          setMediaContextMenu({ x: e.clientX, y: e.clientY, asset });
                        }}
                        title="Çift tıklayın: çubuk konumuna ekle • Sağ tık: seçenekler"
                        className="panel-card"
                        style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, cursor: 'grab' }}
                      >
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {asset.name}
                          </div>
                          <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>{formatShortTime(asset.duration)}</div>
                        </div>
                        <button className="btn-primary" style={{ padding: '4px 8px' }} onClick={() => addAssetToTimeline(asset)}>
                          <Plus size={13} /> Ekle
                        </button>
                      </div>
                    ))
                )}
              </>
            )}
          </div>
        )}

        {/* TEXT TAB */}
        {leftTab === 'text' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                className="btn-primary"
                style={{ flex: 1 }}
                onClick={() => addTextClip({ content: 'Yeni Başlık' })}
              >
                <Plus size={14} /> Metin Ekle
              </button>
              <button
                className="btn-secondary"
                style={{ fontSize: 11, padding: '6px 9px' }}
                title="Zaman çizelgesindeki metin/altyazıları .SRT olarak indir"
                onClick={handleDownloadSRT}
              >
                <Download size={12} /> .SRT
              </button>
            </div>
            <div style={{ fontSize: 11, color: 'var(--text-secondary)', fontWeight: 600, marginTop: 2 }}>
              Pro Başlık, Alt Bant & Animasyonlu Yazı Şablonları
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              {TEXT_STYLE_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  onClick={() => addTextClip(preset.settings, undefined, 4, preset.name)}
                  style={{
                    background: 'var(--bg-panel-elevated)',
                    border: '1px solid #2b303d',
                    borderRadius: 8,
                    padding: '12px 8px',
                    cursor: 'pointer',
                    textAlign: 'center',
                    position: 'relative',
                    color: 'var(--text-primary)',
                  }}
                >
                  {preset.badge && (
                    <span className="badge-free-pro" style={{ position: 'absolute', top: 5, right: 5 }}>
                      {preset.badge}
                    </span>
                  )}
                  <div
                    style={{
                      fontWeight: 900,
                      fontSize: 14,
                      fontFamily: preset.settings.fontFamily || 'inherit',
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
                  background: 'var(--bg-panel-elevated)',
                  border: '1px solid var(--border-subtle)',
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

        {/* EFFECTS TAB — 10 One-Click Cinematic Scene Presets + 16 Visual Effects */}
        {leftTab === 'effects' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {/* One-Click Cinematic Scene Presets */}
            <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                <span style={{ fontWeight: 800, fontSize: 11.5, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 5 }}>
                  <Sparkles size={13} color="var(--accent)" /> Hazır Sinematik Sahne Efektleri
                </span>
                {selectedClip && (selectedClip.type === 'video' || selectedClip.type === 'image') && (
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ padding: '2px 7px', fontSize: 9.5, color: '#ff8da1' }}
                    title="Seçili klipteki sahne filtresini, renk ayarlarını ve efektleri sıfırla"
                    onClick={() => resetSceneLook(selectedClip.id)}
                  >
                    Sıfırla
                  </button>
                )}
              </div>
              <div style={{ fontSize: 10, color: '#8f99ab', lineHeight: 1.35 }}>
                Tek tıkla komple film atmosferi (filtre + renk tonu + efekt) uygular. Sonrasında sağ panelden ince ayar yapabilirsiniz.
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                {SCENE_LOOK_PRESETS.map((sp) => {
                  const isApplied =
                    selectedClip &&
                    selectedClip.filterId === sp.filterId &&
                    sp.effectIds.every((id) => selectedClip.effects.some((e) => e.id === id));
                  return (
                    <button
                      key={sp.id}
                      type="button"
                      onClick={() => {
                        if (!selectedClip) {
                          notify('Önce zaman çizelgesinden bir video veya görsel klip seçin.', 'info');
                          return;
                        }
                        applyScenePreset(selectedClip.id, sp.id);
                      }}
                      title={`${sp.name}: ${sp.subtitle}`}
                      style={{
                        background: isApplied ? 'var(--accent-soft)' : '#171a22',
                        border: isApplied ? '1.5px solid var(--accent)' : '1px solid var(--border-subtle)',
                        borderRadius: 8,
                        padding: 7,
                        cursor: 'pointer',
                        textAlign: 'left',
                        position: 'relative',
                        color: 'var(--text-primary)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 4,
                      }}
                    >
                      {sp.badge && (
                        <span
                          className="badge-free-pro"
                          style={{ position: 'absolute', top: 5, right: 5, fontSize: 8, padding: '1px 4px' }}
                        >
                          {sp.badge}
                        </span>
                      )}
                      <div
                        style={{
                          height: 28,
                          borderRadius: 5,
                          background: sp.gradient,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: 15,
                          boxShadow: 'inset 0 0 0 1px rgba(255,255,255,0.12)',
                        }}
                      >
                        {sp.icon}
                      </div>
                      <div style={{ fontSize: 10.5, fontWeight: 700, lineHeight: 1.2 }}>{sp.name}</div>
                      <div style={{ fontSize: 9.2, color: '#8a94a6', lineHeight: 1.25 }}>{sp.subtitle}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div
              style={{
                background: 'var(--accent-soft)',
                border: '1px solid var(--accent-soft)',
                borderRadius: 8,
                padding: '6px 9px',
                fontSize: 10,
                lineHeight: 1.38,
                color: '#bfeff4',
              }}
            >
              <strong style={{ color: 'var(--accent)' }}>Tekli Efekt Katmanları ({EFFECT_PRESETS.length}):</strong> Birden fazla efekt birleştirebilirsiniz — tıklayın veya <strong>timeline&apos;daki videonun üzerine sürükleyin</strong>.
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 7 }}>
              {EFFECT_PRESETS.map((ef) => {
                const isActive = selectedClip?.effects.some((e) => e.id === ef.id);
                return (
                  <button
                    key={ef.id}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData(
                        'application/x-cutforge-effect',
                        JSON.stringify({ id: ef.id, name: ef.name })
                      );
                      e.dataTransfer.effectAllowed = 'copy';
                    }}
                    onClick={() => toggleEffectOnSelected(ef.id, ef.name)}
                    title={`${ef.name} — Eklemek/kaldırmak için tıkla veya zaman çizelgesindeki videoya sürükle`}
                    style={{
                      background: isActive ? 'var(--accent-soft)' : 'var(--bg-panel-elevated)',
                      border: isActive ? '1px solid var(--accent)' : '1px solid var(--border-subtle)',
                      borderRadius: 8,
                      padding: 8,
                      cursor: 'grab',
                      textAlign: 'left',
                      position: 'relative',
                      color: 'var(--text-primary)',
                    }}
                  >
                    {isActive && (
                      <span
                        style={{
                          position: 'absolute',
                          top: 6,
                          right: 6,
                          width: 16,
                          height: 16,
                          borderRadius: '50%',
                          background: 'var(--accent)',
                          color: '#061217',
                          fontSize: 10,
                          fontWeight: 900,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        ✓
                      </span>
                    )}
                    {!isActive && ef.badge && (
                      <span
                        className="badge-free-pro"
                        style={{ position: 'absolute', top: 6, right: 6, fontSize: 8, padding: '1px 4px' }}
                      >
                        {ef.badge}
                      </span>
                    )}
                    <div
                      style={{
                        height: 34,
                        borderRadius: 6,
                        background: `linear-gradient(135deg, ${ef.previewColor}55, #12141a)`,
                        border: `1px solid ${ef.previewColor}77`,
                        marginBottom: 5,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: 17,
                      }}
                    >
                      {ef.icon}
                    </div>
                    <div style={{ fontSize: 10.5, fontWeight: 600 }}>{ef.name}</div>
                    <div style={{ fontSize: 9.5, color: 'var(--text-muted)' }}>{ef.category}</div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* TRANSITIONS STUDIO TAB (24 CapCut Pro Transitions — Drag-and-Drop to Seam + Fade In / Fade Out) */}
        {leftTab === 'transitions' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
            <div
              style={{
                background: 'var(--accent-soft)',
                border: '1px solid var(--accent-border)',
                borderRadius: 8,
                padding: '7px 9px',
                fontSize: 10.5,
                lineHeight: 1.4,
                color: '#bfeff4',
              }}
            >
              <strong style={{ color: 'var(--accent)' }}>{TRANSITION_PRESETS.length} CapCut Pro Geçişi:</strong> Kartı{' '}
              <strong>sürükleyip timeline&apos;da 2 videonun arasına</strong> bırakabilir veya klipler arasındaki{' '}
              <strong>◫</strong> ikonuna tıklayabilirsiniz.
            </div>

            <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: '#d4dae4' }}>Tek Klibe Tıklayarak Uygulama</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 4 }}>
                {[
                  { id: 'in', label: 'Giriş (In)' },
                  { id: 'out', label: 'Çıkış (Out)' },
                  { id: 'both', label: 'Giriş + Çıkış' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className="btn-secondary"
                    style={{
                      padding: '5px 4px',
                      fontSize: 10.5,
                      borderColor: transitionSide === opt.id ? 'var(--accent)' : undefined,
                      color: transitionSide === opt.id ? 'var(--accent)' : undefined,
                      background: transitionSide === opt.id ? 'var(--accent-soft)' : undefined,
                    }}
                    onClick={() => setTransitionSide(opt.id as 'in' | 'out' | 'both')}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginBottom: 3 }}>
                  <span style={{ color: 'var(--text-secondary)' }}>Geçiş Süresi</span>
                  <span style={{ color: 'var(--accent)', fontFamily: 'monospace', fontWeight: 700 }}>
                    {transitionDuration.toFixed(2)} sn
                  </span>
                </div>
                <input
                  type="range"
                  min={0.2}
                  max={2.5}
                  step={0.05}
                  value={transitionDuration}
                  onChange={(e) => setTransitionDuration(Number(e.target.value))}
                  style={{ width: '100%' }}
                />
              </div>

              <div style={{ display: 'flex', gap: 5 }}>
                <button
                  type="button"
                  className="btn-primary"
                  style={{ flex: 1, padding: '5px 8px', fontSize: 10.5 }}
                  title="Yan yana duran tüm video/görsel kliplerin arasına gerçek A→B geçişi uygular"
                  onClick={() => {
                    const preset = TRANSITION_PRESETS.find((t) => t.id === lastTransitionId) || TRANSITION_PRESETS[0];
                    useEditorStore
                      .getState()
                      .applyTransitionToAllSeams({ id: preset.id, name: preset.name, duration: transitionDuration, mode: 'seam' });
                  }}
                >
                  Tüm Birleşimlere Uygula
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ padding: '5px 8px', fontSize: 10.5, color: '#ff7b8a' }}
                  onClick={() => applyTransitionToAllClips(null, 'both')}
                >
                  Temizle
                </button>
              </div>
            </div>

            {/* Transition Category Pills */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
              {['Tümü', 'Sinema', 'CapCut Pro', 'Trend', 'Hareket', 'Dinamik', 'Klasik', 'Temel'].map((cat) => {
                const active = transitionCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setTransitionCategory(cat)}
                    style={{
                      padding: '3px 7px',
                      borderRadius: 999,
                      border: active ? '1px solid var(--accent)' : '1px solid var(--border-subtle)',
                      background: active ? 'var(--accent-soft)' : '#191d26',
                      color: active ? 'var(--accent)' : 'var(--text-secondary)',
                      fontSize: 9.5,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 7 }}>
              {TRANSITION_PRESETS.filter(
                (tr) => transitionCategory === 'Tümü' || tr.category === transitionCategory
              ).map((tr) => {
                const activeIn = selectedClip?.transitionIn?.id === tr.id;
                const activeOut = selectedClip?.transitionOut?.id === tr.id;
                const active =
                  (transitionSide === 'in' && activeIn) ||
                  (transitionSide === 'out' && activeOut) ||
                  (transitionSide === 'both' && (activeIn || activeOut));
                return (
                  <button
                    key={tr.id}
                    draggable
                    onDragStart={(e) => {
                      setLastTransitionId(tr.id);
                      e.dataTransfer.setData(
                        'application/x-cutforge-transition',
                        JSON.stringify({ id: tr.id, name: tr.name, duration: transitionDuration })
                      );
                      e.dataTransfer.effectAllowed = 'copy';
                    }}
                    onClick={() => applyTransitionToSelected(tr.id, tr.name)}
                    title={`Tıkla: seçili klibe uygula • Sürükle: timeline'da 2 klip arasına bırak`}
                    style={{
                      background: active ? 'var(--accent-soft)' : 'var(--bg-panel-elevated)',
                      border: active ? '1px solid var(--accent)' : '1px solid var(--border-subtle)',
                      borderRadius: 8,
                      padding: '9px 7px',
                      cursor: 'grab',
                      color: 'var(--text-primary)',
                      textAlign: 'center',
                      position: 'relative',
                    }}
                  >
                    {(activeIn || activeOut) ? (
                      <span
                        style={{
                          position: 'absolute',
                          top: 4,
                          right: 5,
                          fontSize: 8.5,
                          fontWeight: 800,
                          color: 'var(--accent)',
                        }}
                      >
                        {activeIn && activeOut ? 'IN+OUT' : activeIn ? 'IN' : 'OUT'}
                      </span>
                    ) : tr.badge ? (
                      <span
                        className="badge-free-pro"
                        style={{ position: 'absolute', top: 4, right: 4, fontSize: 7.5, padding: '1px 4px' }}
                      >
                        {tr.badge}
                      </span>
                    ) : null}
                    <div style={{ fontSize: 19, marginBottom: 3, color: 'var(--accent)' }}>{tr.icon}</div>
                    <div style={{ fontSize: 10.5, fontWeight: 600 }}>{tr.name}</div>
                    <div style={{ fontSize: 9.5, color: 'var(--text-muted)' }}>{tr.category} • Sürükle</div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* FILTERS TAB (20 Cinematic Filters + Auto Scene Color Match Shortcut) */}
        {leftTab === 'filters' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
            <button
              type="button"
              className="btn-ai"
              style={{ width: '100%', fontSize: 11, padding: '8px 10px' }}
              onClick={() => {
                setInspectorTab('adjust');
                notify('Sağdaki "Ayarla" panelinde Otomatik Sahne Renk Eşitleme açıldı.', 'info');
              }}
            >
              <Wand2 size={13} /> Otomatik Sahne Renk Eşitleme (Sağ Panel →)
            </button>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
              {['Tümü', 'Sinema', 'Retro', 'Estetik', 'Pro', 'Renk', 'Mono'].map((cat) => {
                const active = filterCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setFilterCategory(cat)}
                    style={{
                      padding: '3px 7px',
                      borderRadius: 999,
                      border: active ? '1px solid var(--accent)' : '1px solid var(--border-subtle)',
                      background: active ? 'var(--accent-soft)' : '#191d26',
                      color: active ? 'var(--accent)' : 'var(--text-secondary)',
                      fontSize: 9.5,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              {FILTER_PRESETS.filter(
                (flt) => filterCategory === 'Tümü' || flt.id === 'none' || flt.category === filterCategory
              ).map((flt) => {
                const active = (selectedClip?.filterId || 'none') === flt.id;
                return (
                  <button
                    key={flt.id}
                    onClick={() => applyFilterToSelected(flt.id)}
                    style={{
                      background: active ? 'var(--accent-soft)' : 'var(--bg-panel-elevated)',
                      border: active ? '1px solid var(--accent)' : '1px solid var(--border-subtle)',
                      borderRadius: 8,
                      padding: 8,
                      cursor: 'pointer',
                      color: 'var(--text-primary)',
                      textAlign: 'left',
                    }}
                  >
                    <div
                      style={{
                        height: 40,
                        borderRadius: 6,
                        background: flt.previewGradient,
                        marginBottom: 6,
                      }}
                    />
                    <div style={{ fontSize: 10.5, fontWeight: 600 }}>{flt.name}</div>
                    <div style={{ fontSize: 9.5, color: 'var(--text-muted)' }}>{flt.category}</div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* AI STUDIO TAB */}
        {leftTab === 'ai' && <AIPanel />}
      </div>

      {/* Media Library Right-Click Context Menu */}
      {mediaContextMenu && (() => {
        const menuW = 248;
        const menuH = 265;
        const left = Math.min(window.innerWidth - menuW - 8, Math.max(8, mediaContextMenu.x));
        const top = Math.min(window.innerHeight - menuH - 8, Math.max(8, mediaContextMenu.y));
        const isBulk =
          selectedMediaIds.length > 1 && selectedMediaSet.has(mediaContextMenu.asset.id);
        const targetAssets = isBulk
          ? mediaAssets.filter((a) => selectedMediaSet.has(a.id))
          : [mediaContextMenu.asset];
        const targetIds = targetAssets.map((a) => a.id);
        const countLabel = isBulk ? `${targetAssets.length} Medyayı ` : '';

        const menuItemStyle: React.CSSProperties = {
          width: '100%',
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          padding: '7px 10px',
          border: 'none',
          borderRadius: 6,
          background: 'transparent',
          color: 'var(--text-primary)',
          fontSize: 11.5,
          fontWeight: 500,
          textAlign: 'left',
          cursor: 'pointer',
        };

        return (
          <div
            onClick={(e) => e.stopPropagation()}
            onContextMenu={(e) => e.preventDefault()}
            style={{
              position: 'fixed',
              left,
              top,
              width: menuW,
              zIndex: 5500,
              background: 'var(--bg-panel-elevated)',
              border: '1px solid var(--border-strong)',
              borderRadius: 10,
              boxShadow: '0 18px 44px rgba(0, 0, 0, 0.72)',
              padding: 5,
              display: 'flex',
              flexDirection: 'column',
              gap: 2,
            }}
          >
            <div
              style={{
                padding: '5px 10px 6px',
                fontSize: 10.5,
                fontWeight: 700,
                color: 'var(--text-secondary)',
                borderBottom: '1px solid var(--border-subtle)',
                marginBottom: 2,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {isBulk ? `${targetAssets.length} seçili medya` : mediaContextMenu.asset.name}
            </div>

            <button
              type="button"
              style={menuItemStyle}
              onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--bg-hover)')}
              onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
              onClick={() => {
                addAssetsToTimeline(targetAssets, 'playhead');
                notify(
                  isBulk
                    ? `${targetAssets.length} medya çubuk konumuna eklendi.`
                    : `"${mediaContextMenu.asset.name}" çubuk konumuna eklendi.`,
                  'success'
                );
                setMediaContextMenu(null);
              }}
            >
              <Plus size={13} color="var(--accent)" />
              <span>{countLabel}Timeline'a Ekle (Çubuğun Yerine)</span>
            </button>

            <button
              type="button"
              style={menuItemStyle}
              onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--bg-hover)')}
              onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
              onClick={() => {
                addAssetsToTimeline(targetAssets, 'start');
                notify(
                  isBulk
                    ? `${targetAssets.length} medya zaman çizelgesi başına eklendi.`
                    : `"${mediaContextMenu.asset.name}" zaman çizelgesi başına eklendi.`,
                  'success'
                );
                setMediaContextMenu(null);
              }}
            >
              <SkipBack size={13} color="#34d399" />
              <span>{countLabel}Timeline Başına Ekle</span>
            </button>

            <button
              type="button"
              style={menuItemStyle}
              onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--bg-hover)')}
              onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
              onClick={() => {
                addAssetsToTimeline(targetAssets, 'end');
                notify(
                  isBulk
                    ? `${targetAssets.length} medya zaman çizelgesi sonuna eklendi.`
                    : `"${mediaContextMenu.asset.name}" zaman çizelgesi sonuna eklendi.`,
                  'success'
                );
                setMediaContextMenu(null);
              }}
            >
              <SkipForward size={13} color="#60a5fa" />
              <span>{countLabel}Timeline Sonuna Ekle</span>
            </button>

            <div style={{ height: 1, background: 'var(--border-subtle)', margin: '3px 4px' }} />

            <button
              type="button"
              style={menuItemStyle}
              onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--bg-hover)')}
              onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
              onClick={() => {
                setSelectedMediaIds(mediaAssets.map((a) => a.id));
                setMediaContextMenu(null);
              }}
            >
              <CheckSquare size={13} color="var(--text-secondary)" />
              <span>Tüm Medyayı Seç ({mediaAssets.length})</span>
            </button>

            {selectedMediaIds.length > 0 && (
              <button
                type="button"
                style={menuItemStyle}
                onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--bg-hover)')}
                onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                onClick={() => {
                  setSelectedMediaIds([]);
                  setMediaContextMenu(null);
                }}
              >
                <Square size={13} color="var(--text-secondary)" />
                <span>Seçimi Temizle</span>
              </button>
            )}

            <div style={{ height: 1, background: 'var(--border-subtle)', margin: '3px 4px' }} />

            <button
              type="button"
              style={{ ...menuItemStyle, color: '#fca5a5' }}
              onMouseEnter={(e) => (e.currentTarget.style.background = 'rgba(239, 68, 68, 0.16)')}
              onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
              onClick={() => {
                removeMediaAssets(targetIds);
                setSelectedMediaIds((prev) => prev.filter((id) => !targetIds.includes(id)));
                notify(
                  isBulk
                    ? `${targetAssets.length} medya kütüphaneden silindi.`
                    : `"${mediaContextMenu.asset.name}" kütüphaneden silindi.`,
                  'info'
                );
                setMediaContextMenu(null);
              }}
            >
              <Trash2 size={13} color="#f87171" />
              <span>{countLabel}Kütüphaneden Sil</span>
            </button>
          </div>
        );
      })()}
    </aside>
  );
};
