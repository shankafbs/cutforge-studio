import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ArrowLeftToLine,
  ArrowRightToLine,
  Captions,
  Check,
  ChevronRight,
  ClipboardCopy,
  ClipboardPaste,
  Copy,
  Eye,
  EyeOff,
  FlipHorizontal2,
  FlipVertical2,
  FolderSync,
  Gauge,
  Group,
  Layers,
  Maximize2,
  Music,
  Plus,
  RotateCcw,
  RotateCw,
  Scissors,
  Snowflake,
  Sparkles,
  Trash2,
  Ungroup,
  Volume2,
  VolumeX,
  Wand2,
} from 'lucide-react';
import { useEditorStore } from '../store/editorStore';
import { createId } from '../utils/format';

export interface ContextMenuState {
  x: number;
  y: number;
  clipId: string | null;
  trackId: string | null;
  clickTime: number;
}

interface TimelineContextMenuProps {
  menu: ContextMenuState | null;
  onClose: () => void;
}

interface MenuItemProps {
  icon?: React.ReactNode;
  label: string;
  shortcut?: string;
  active?: boolean;
  danger?: boolean;
  disabled?: boolean;
  hasSubmenu?: boolean;
  onClick?: () => void;
  onMouseEnter?: () => void;
}

const MenuItem: React.FC<MenuItemProps> = ({
  icon,
  label,
  shortcut,
  active,
  danger,
  disabled,
  hasSubmenu,
  onClick,
  onMouseEnter,
}) => (
  <button
    type="button"
    disabled={disabled}
    onClick={onClick}
    onMouseEnter={onMouseEnter}
    className={`ctx-menu-item ${danger ? 'danger' : ''} ${active ? 'active' : ''}`}
  >
    <span className="ctx-menu-left">
      <span className="ctx-menu-icon">{icon}</span>
      <span>{label}</span>
    </span>
    <span className="ctx-menu-right">
      {active && <Check size={12} color="var(--accent)" />}
      {shortcut && <span className="ctx-shortcut">{shortcut}</span>}
      {hasSubmenu && <ChevronRight size={12} color="#7e8798" />}
    </span>
  </button>
);

const Divider: React.FC = () => <div style={{ height: 1, background: '#262b38', margin: '4px 6px' }} />;

const SPEED_OPTIONS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4];

export const TimelineContextMenu: React.FC<TimelineContextMenuProps> = ({ menu, onClose }) => {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number }>({ left: 0, top: 0 });
  const [openSubmenu, setOpenSubmenu] = useState<'speed' | 'transform' | null>(null);
  const [submenuFlipLeft, setSubmenuFlipLeft] = useState(false);

  const clips = useEditorStore((s) => s.clips);
  const mediaAssets = useEditorStore((s) => s.mediaAssets);
  const selectedClipIds = useEditorStore((s) => s.selectedClipIds);
  const clipboardClips = useEditorStore((s) => s.clipboardClips);
  const copiedAttributes = useEditorStore((s) => s.copiedAttributes);

  useLayoutEffect(() => {
    if (!menu || !menuRef.current) return;
    const rect = menuRef.current.getBoundingClientRect();
    const pad = 10;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let left = menu.x;
    let top = menu.y;
    if (left + rect.width + pad > vw) left = Math.max(pad, vw - rect.width - pad);
    if (top + rect.height + pad > vh) top = Math.max(pad, vh - rect.height - pad);
    setPos({ left, top });
    setSubmenuFlipLeft(left + rect.width + 170 > vw);
    setOpenSubmenu(null);
  }, [menu]);

  useEffect(() => {
    if (!menu) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [menu, onClose]);

  if (!menu) return null;

  const store = useEditorStore.getState();
  const clip = menu.clipId ? clips.find((c) => c.id === menu.clipId) || null : null;
  const targetIds = clip
    ? selectedClipIds.includes(clip.id)
      ? selectedClipIds
      : [clip.id]
    : [];

  const run = (fn: () => void) => {
    fn();
    onClose();
  };

  const handleReplaceMedia = async () => {
    if (!clip) return;
    onClose();
    if (!window.cutforge) {
      store.notify('Medya değiştirme masaüstü uygulamasında desteklenir.', 'info');
      return;
    }
    const paths = await window.cutforge.openMediaDialog();
    if (!paths || paths.length === 0) return;
    try {
      const info = await window.cutforge.probeMedia(paths[0]);
      const newAsset = { id: createId('media'), ...info };
      store.addMediaAssets([newAsset]);
      store.replaceClipMedia(clip.id, newAsset);
      if (newAsset.type === 'video' && window.cutforge.extractFilmstrip) {
        window.cutforge.extractFilmstrip(newAsset.filePath, newAsset.duration, 8).then((thumbs) => {
          if (thumbs.length > 0) useEditorStore.getState().updateMediaAssetThumbnails(newAsset.id, thumbs);
        });
      }
    } catch {
      store.notify('Yeni medya dosyası okunamadı.', 'error');
    }
  };

  const handleAutoSilenceCut = async () => {
    if (!clip || !clip.assetId) return;
    onClose();
    const asset = mediaAssets.find((a) => a.id === clip.assetId);
    if (!asset || !window.cutforge) {
      store.notify('Sessizlik kesme için masaüstü uygulaması ve sesli medya gerekir.', 'info');
      return;
    }
    store.notify('Sessiz bölümler analiz ediliyor...', 'info');
    try {
      const intervals = await window.cutforge.detectSilence(asset.filePath, -35, 0.45);
      if (intervals.length === 0) {
        store.notify('Bu klipte kesilecek belirgin sessizlik bulunamadı.', 'info');
      } else {
        useEditorStore.getState().applySilenceCutToClip(clip.id, intervals);
      }
    } catch (err) {
      store.notify(`Sessizlik analizi hatası: ${String(err)}`, 'error');
    }
  };

  return (
    <div
      ref={menuRef}
      onContextMenu={(e) => e.preventDefault()}
      style={{
        position: 'fixed',
        left: pos.left,
        top: pos.top,
        width: 248,
        background: 'var(--bg-panel)',
        border: '1px solid var(--border-strong)',
        borderRadius: 10,
        padding: '5px 4px',
        boxShadow: '0 18px 48px rgba(0, 0, 0, 0.72), 0 0 0 1px var(--accent-soft)',
        zIndex: 3000,
        userSelect: 'none',
      }}
    >
      {clip ? (
        <>
          {/* Clip Header Pill */}
          <div
            style={{
              padding: '4px 10px 6px',
              fontSize: 10,
              fontWeight: 700,
              color: 'var(--text-secondary)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              borderBottom: '1px solid #242936',
              marginBottom: 4,
            }}
          >
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 165 }}>
              {targetIds.length > 1 ? `${targetIds.length} Seçili Klip` : clip.name}
            </span>
            <span style={{ color: 'var(--accent)', textTransform: 'uppercase' }}>{clip.type}</span>
          </div>

          {/* Cutting & Trimming */}
          <MenuItem
            icon={<Scissors size={13} />}
            label="Buradan Böl"
            shortcut="Ctrl+B"
            onMouseEnter={() => setOpenSubmenu(null)}
            onClick={() =>
              run(() => {
                const t =
                  store.currentTime > clip.startTime + 0.06 && store.currentTime < clip.startTime + clip.duration - 0.06
                    ? store.currentTime
                    : menu.clickTime;
                store.setCurrentTime(t);
                store.splitClipAtTime(t, clip.id);
              })
            }
          />
          <MenuItem
            icon={<ArrowLeftToLine size={13} />}
            label="Soldakini Sil (Kırp)"
            shortcut="Q"
            onMouseEnter={() => setOpenSubmenu(null)}
            onClick={() =>
              run(() => {
                const t =
                  store.currentTime > clip.startTime + 0.06 && store.currentTime < clip.startTime + clip.duration - 0.06
                    ? store.currentTime
                    : menu.clickTime;
                store.setCurrentTime(t);
                store.trimStartToPlayhead(clip.id);
              })
            }
          />
          <MenuItem
            icon={<ArrowRightToLine size={13} />}
            label="Sağdakini Sil (Kırp)"
            shortcut="W"
            onMouseEnter={() => setOpenSubmenu(null)}
            onClick={() =>
              run(() => {
                const t =
                  store.currentTime > clip.startTime + 0.06 && store.currentTime < clip.startTime + clip.duration - 0.06
                    ? store.currentTime
                    : menu.clickTime;
                store.setCurrentTime(t);
                store.trimEndToPlayhead(clip.id);
              })
            }
          />

          <Divider />

          {/* Clipboard & Delete */}
          <MenuItem
            icon={<ClipboardCopy size={13} />}
            label="Kopyala"
            shortcut="Ctrl+C"
            onMouseEnter={() => setOpenSubmenu(null)}
            onClick={() => run(() => store.copyClips(targetIds))}
          />
          <MenuItem
            icon={<Scissors size={13} />}
            label="Kes"
            shortcut="Ctrl+X"
            onMouseEnter={() => setOpenSubmenu(null)}
            onClick={() => run(() => store.cutClips(targetIds))}
          />
          <MenuItem
            icon={<ClipboardPaste size={13} />}
            label="Yapıştır"
            shortcut="Ctrl+V"
            disabled={clipboardClips.length === 0}
            onMouseEnter={() => setOpenSubmenu(null)}
            onClick={() => run(() => store.pasteClips(menu.clickTime))}
          />
          <MenuItem
            icon={<Copy size={13} />}
            label="Çoğalt"
            shortcut="Ctrl+D"
            onMouseEnter={() => setOpenSubmenu(null)}
            onClick={() => run(() => store.duplicateClip(clip.id))}
          />
          <MenuItem
            icon={<Trash2 size={13} />}
            label="Sil"
            shortcut="Del"
            danger
            onMouseEnter={() => setOpenSubmenu(null)}
            onClick={() => run(() => store.deleteClips(targetIds, false))}
          />
          <MenuItem
            icon={<Trash2 size={13} />}
            label="Sil ve Boşluğu Kapat"
            shortcut="Shift+Del"
            danger
            onMouseEnter={() => setOpenSubmenu(null)}
            onClick={() => run(() => store.deleteClips(targetIds, true))}
          />

          <Divider />

          {/* Video Transform / Mirror / Reverse / Freeze / Speed */}
          {clip.type !== 'audio' && (
            <div style={{ position: 'relative' }} onMouseEnter={() => setOpenSubmenu('transform')}>
              <MenuItem
                icon={<FlipHorizontal2 size={13} />}
                label="Dönüştür / Ayna (Mirror)"
                hasSubmenu
                active={clip.transform.flipH || clip.transform.flipV || clip.transform.rotation !== 0}
              />
              {openSubmenu === 'transform' && (
                <div
                  className="ctx-submenu"
                  style={{
                    left: submenuFlipLeft ? undefined : '100%',
                    right: submenuFlipLeft ? '100%' : undefined,
                  }}
                >
                  <MenuItem
                    icon={<FlipHorizontal2 size={13} />}
                    label="Yatay Aynala (Mirror)"
                    shortcut="H"
                    active={clip.transform.flipH}
                    onClick={() => run(() => store.toggleClipFlipH(targetIds))}
                  />
                  <MenuItem
                    icon={<FlipVertical2 size={13} />}
                    label="Dikey Çevir"
                    active={clip.transform.flipV}
                    onClick={() => run(() => store.toggleClipFlipV(targetIds))}
                  />
                  <MenuItem
                    icon={<RotateCw size={13} />}
                    label="90° Sağa Döndür"
                    onClick={() => run(() => store.rotateClip90(targetIds))}
                  />
                  <MenuItem
                    icon={<Maximize2 size={13} />}
                    label="Tuvale Sığdır / Sıfırla"
                    onClick={() => run(() => store.fitClipToCanvas(clip.id))}
                  />
                </div>
              )}
            </div>
          )}

          {(clip.type === 'video' || clip.type === 'audio') && (
            <>
              <MenuItem
                icon={<RotateCcw size={13} />}
                label="Ters Çevir (Reverse)"
                shortcut="R"
                active={clip.reversed}
                onMouseEnter={() => setOpenSubmenu(null)}
                onClick={() => run(() => store.toggleClipReverse(targetIds))}
              />
              {clip.type === 'video' && (
                <MenuItem
                  icon={<Snowflake size={13} />}
                  label="Kareyi Dondur (Freeze)"
                  active={clip.frozen}
                  onMouseEnter={() => setOpenSubmenu(null)}
                  onClick={() => run(() => store.freezeFrameAtPlayhead(clip.id))}
                />
              )}

              {/* Speed Submenu */}
              <div style={{ position: 'relative' }} onMouseEnter={() => setOpenSubmenu('speed')}>
                <MenuItem
                  icon={<Gauge size={13} />}
                  label={`Hız (${clip.speed.toFixed(2).replace(/\.00$/, '')}x)`}
                  hasSubmenu
                />
                {openSubmenu === 'speed' && (
                  <div
                    className="ctx-submenu"
                    style={{
                      left: submenuFlipLeft ? undefined : '100%',
                      right: submenuFlipLeft ? '100%' : undefined,
                      width: 155,
                    }}
                  >
                    {SPEED_OPTIONS.map((sp) => (
                      <MenuItem
                        key={sp}
                        label={sp === 1 ? '1x (Normal)' : `${sp}x`}
                        active={Math.abs(clip.speed - sp) < 0.01}
                        onClick={() => run(() => store.setClipSpeed(clip.id, sp))}
                      />
                    ))}
                    <Divider />
                    <MenuItem
                      icon={<Gauge size={12} />}
                      label="Özel Hız Paneli..."
                      onClick={() =>
                        run(() => {
                          store.setSelectedClipId(clip.id);
                          store.setInspectorTab('speed');
                        })
                      }
                    />
                  </div>
                )}
              </div>
            </>
          )}

          <Divider />

          {/* Audio & AI Speech Controls */}
          {(clip.type === 'video' || clip.type === 'audio') && (
            <>
              {clip.type === 'video' && (
                <>
                  <MenuItem
                    icon={<Music size={13} />}
                    label="Sesi Ayır (Extract Audio)"
                    onMouseEnter={() => setOpenSubmenu(null)}
                    onClick={() => run(() => store.extractAudioFromClip(clip.id))}
                  />
                  <MenuItem
                    icon={<Volume2 size={13} color="#14b89a" />}
                    label="Sesi Kurtar (Geri Getir + Koru)"
                    onMouseEnter={() => setOpenSubmenu(null)}
                    onClick={() => run(() => store.restoreClipAudio(clip.id))}
                  />
                </>
              )}
              <MenuItem
                icon={clip.audio.muted ? <Volume2 size={13} /> : <VolumeX size={13} />}
                label={clip.audio.muted ? 'Klibin Sesini Aç' : 'Klibi Sessize Al'}
                shortcut="M"
                active={clip.audio.muted}
                onMouseEnter={() => setOpenSubmenu(null)}
                onClick={() => run(() => store.toggleClipMute(targetIds))}
              />
              <MenuItem
                icon={<Captions size={13} color="#ffd60a" />}
                label="Altyazı Oluştur (Türkçe AI)"
                onMouseEnter={() => setOpenSubmenu(null)}
                onClick={() =>
                  run(() => {
                    store.setSelectedClipId(clip.id);
                    store.setCaptionModalClipId(clip.id);
                  })
                }
              />
              <MenuItem
                icon={<Sparkles size={13} />}
                label="Gürültü Azaltma (AI)"
                active={clip.audio.noiseReduction}
                onMouseEnter={() => setOpenSubmenu(null)}
                onClick={() =>
                  run(() =>
                    store.updateClip(
                      clip.id,
                      (c) => ({ ...c, audio: { ...c.audio, noiseReduction: !c.audio.noiseReduction } }),
                      true
                    )
                  )
                }
              />
              <MenuItem
                icon={<Wand2 size={13} />}
                label="Sessizlikleri Kes (AI)"
                onMouseEnter={() => setOpenSubmenu(null)}
                onClick={handleAutoSilenceCut}
              />
              <Divider />
            </>
          )}

          {/* Merge / Group / Replace / Attributes / Disable */}
          <MenuItem
            icon={<Group size={13} />}
            label="Birleştir / Grupla"
            shortcut="Ctrl+G"
            onMouseEnter={() => setOpenSubmenu(null)}
            onClick={() => run(() => store.mergeClips(targetIds))}
          />
          {clip.groupId && (
            <MenuItem
              icon={<Ungroup size={13} />}
              label="Grubu Çöz"
              onMouseEnter={() => setOpenSubmenu(null)}
              onClick={() => run(() => store.ungroupClips(targetIds))}
            />
          )}
          {(clip.type === 'video' || clip.type === 'image' || clip.type === 'audio') && (
            <MenuItem
              icon={<FolderSync size={13} />}
              label="Klibi Değiştir..."
              onMouseEnter={() => setOpenSubmenu(null)}
              onClick={handleReplaceMedia}
            />
          )}
          <MenuItem
            icon={<Layers size={13} />}
            label="Özellikleri Kopyala"
            onMouseEnter={() => setOpenSubmenu(null)}
            onClick={() => run(() => store.copyClipAttributes(clip.id))}
          />
          <MenuItem
            icon={<ClipboardPaste size={13} />}
            label="Özellikleri Yapıştır"
            disabled={!copiedAttributes}
            onMouseEnter={() => setOpenSubmenu(null)}
            onClick={() => run(() => store.pasteClipAttributes(targetIds))}
          />
          <MenuItem
            icon={clip.disabled ? <Eye size={13} /> : <EyeOff size={13} />}
            label={clip.disabled ? 'Klibi Etkinleştir' : 'Klibi Devre Dışı Bırak'}
            onMouseEnter={() => setOpenSubmenu(null)}
            onClick={() => run(() => store.toggleClipDisabled(targetIds))}
          />
        </>
      ) : (
        /* Empty Track / Timeline Area Menu */
        <>
          <div
            style={{
              padding: '4px 10px 6px',
              fontSize: 10,
              fontWeight: 700,
              color: 'var(--text-secondary)',
              borderBottom: '1px solid #242936',
              marginBottom: 4,
            }}
          >
            Zaman Çizelgesi ({menu.clickTime.toFixed(2)}s)
          </div>
          <MenuItem
            icon={<ClipboardPaste size={13} />}
            label="Buraya Yapıştır"
            shortcut="Ctrl+V"
            disabled={clipboardClips.length === 0}
            onClick={() => run(() => store.pasteClips(menu.clickTime))}
          />
          {menu.trackId && (
            <MenuItem
              icon={<ArrowLeftToLine size={13} />}
              label="Boşluğu Kapat"
              onClick={() => run(() => store.closeGapOnTrack(menu.trackId!, menu.clickTime))}
            />
          )}
          <MenuItem
            icon={<Scissors size={13} />}
            label="Oynatma Çubuğunu Buraya Getir"
            onClick={() => run(() => store.setCurrentTime(menu.clickTime))}
          />
          <MenuItem
            icon={<Layers size={13} />}
            label="Tüm Klipleri Seç"
            shortcut="Ctrl+A"
            onClick={() => run(() => store.selectAllClips())}
          />
          <Divider />
          <MenuItem
            icon={<Plus size={13} />}
            label="Yeni Video Katmanı Ekle"
            onClick={() => run(() => store.addTrack('video'))}
          />
          <MenuItem
            icon={<Plus size={13} />}
            label="Yeni Ses Katmanı Ekle"
            onClick={() => run(() => store.addTrack('audio'))}
          />
          <MenuItem
            icon={<Plus size={13} />}
            label="Yeni Metin Katmanı Ekle"
            onClick={() => run(() => store.addTrack('text'))}
          />
        </>
      )}
    </div>
  );
};
