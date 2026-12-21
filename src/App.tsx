import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Captions,
  CheckCircle2,
  Download,
  FilePlus2,
  FolderOpen,
  History,
  Loader2,
  LogOut,
  Maximize2,
  Save,
  Undo2,
  X,
} from 'lucide-react';
import { TopBar } from './components/TopBar';
import { LeftSidebar } from './components/LeftSidebar';
import { VideoPreview } from './components/VideoPreview';
import { InspectorPanel } from './components/InspectorPanel';
import { Timeline } from './components/Timeline';
import { ExportModal } from './components/ExportModal';
import { AutoCaptionModal } from './components/AutoCaptionModal';
import { useEditorStore } from './store/editorStore';
import { createId } from './utils/format';
import { cacheCubeLutFromText, getCachedCubeLut } from './utils/cubeLut';
import { MediaAsset } from './types/editor';
import { AutoSessionMeta } from './types/electron';

export const App: React.FC = () => {
  const toasts = useEditorStore((s) => s.toasts);
  const dismissToast = useEditorStore((s) => s.dismissToast);
  const showExportModal = useEditorStore((s) => s.showExportModal);
  const bgExport = useEditorStore((s) => s.bgExport);
  const bgCaption = useEditorStore((s) => s.bgCaption);
  const captionModalMinimized = useEditorStore((s) => s.captionModalMinimized);
  const restoreExportModal = useEditorStore((s) => s.restoreExportModal);
  const resetBgExport = useEditorStore((s) => s.resetBgExport);
  const restoreCaptionModal = useEditorStore((s) => s.restoreCaptionModal);
  const resetBgCaption = useEditorStore((s) => s.resetBgCaption);
  const undo = useEditorStore((s) => s.undo);
  const clips = useEditorStore((s) => s.clips);
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);

  // Session auto-resume & close-confirmation modal state
  const [resumePrompt, setResumePrompt] = useState<{ meta: AutoSessionMeta; content: string } | null>(null);
  const [alwaysResumeChecked, setAlwaysResumeChecked] = useState(false);
  const [showCloseModal, setShowCloseModal] = useState(false);

  // Load persisted custom .ttf/.otf fonts into document.fonts on startup
  useEffect(() => {
    if (!window.cutforge?.listCustomFonts) return;
    window.cutforge
      .listCustomFonts()
      .then(async (fonts) => {
        if (!fonts || fonts.length === 0) return;
        for (const f of fonts) {
          try {
            const face = new FontFace(f.family, `url("${f.url}")`);
            const loaded = await face.load();
            document.fonts.add(loaded);
          } catch {
            // ignore broken font file
          }
        }
        useEditorStore.getState().setCustomFonts(fonts);
      })
      .catch(() => {});
  }, []);

  // Hydrate .cube LUT cache automatically when clips referencing disk .cube files are loaded
  useEffect(() => {
    if (!window.cutforge?.readLutFile) return;
    const missingPaths = new Set<string>();
    for (const c of clips) {
      const fp = c.lut?.filePath;
      if (fp && !getCachedCubeLut(fp)) {
        missingPaths.add(fp);
      }
    }
    if (missingPaths.size === 0) return;
    for (const fp of missingPaths) {
      window.cutforge
        .readLutFile(fp)
        .then((res) => {
          if (res?.content) {
            cacheCubeLutFromText(fp, res.content);
            // Trigger a lightweight preview redraw
            const st = useEditorStore.getState();
            st.setCurrentTime(st.currentTime);
          }
        })
        .catch(() => {});
    }
  }, [clips]);

  // On app startup: load preferences & last saved session (auto-resume or ask)
  useEffect(() => {
    if (!window.cutforge?.loadLastSession || !window.cutforge?.getPreferences) return;
    let cancelled = false;

    Promise.all([window.cutforge.getPreferences(), window.cutforge.loadLastSession()])
      .then(([prefs, session]) => {
        if (cancelled || !session) return;
        const hasWork = (session.meta.clipCount || 0) > 0 || (session.meta.assetCount || 0) > 0;
        if (!hasWork) return;

        if (prefs?.startupBehavior === 'auto_resume') {
          const st = useEditorStore.getState();
          st.loadSerializedProject(session.content);
          if (session.meta.projectFilePath) st.setLastProjectFilePath(session.meta.projectFilePath);
          st.notify(`"${session.meta.projectName}" projesine kaldığınız yerden devam edildi!`, 'success');
        } else if (prefs?.startupBehavior !== 'new') {
          setResumePrompt(session);
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, []);

  // Periodic background auto-save every 25s when project has content
  useEffect(() => {
    if (!window.cutforge?.saveAutoSession) return;
    const timer = window.setInterval(() => {
      const st = useEditorStore.getState();
      if (st.clips.length === 0 && st.mediaAssets.length === 0) return;
      const json = st.serializeProject();
      window.cutforge
        ?.saveAutoSession(json, {
          projectName: st.projectName,
          clipCount: st.clips.length,
          assetCount: st.mediaAssets.length,
          projectFilePath: st.lastProjectFilePath,
        })
        .catch(() => {});
    }, 25000);
    return () => window.clearInterval(timer);
  }, []);

  // Intercept window close request from Electron main process
  useEffect(() => {
    if (!window.cutforge?.onRequestClose) return;
    return window.cutforge.onRequestClose(() => {
      const st = useEditorStore.getState();
      const hasActiveBgJob = st.bgExport.status === 'running' || st.bgCaption.status === 'running';
      if (st.clips.length === 0 && st.mediaAssets.length === 0 && !hasActiveBgJob) {
        window.cutforge?.confirmClose();
        return;
      }
      st.setIsPlaying(false);
      setShowCloseModal(true);
    });
  }, []);

  const persistAutoSessionNow = async (overridePath?: string | null) => {
    if (!window.cutforge?.saveAutoSession) return;
    const st = useEditorStore.getState();
    const json = st.serializeProject();
    await window.cutforge.saveAutoSession(json, {
      projectName: st.projectName,
      clipCount: st.clips.length,
      assetCount: st.mediaAssets.length,
      projectFilePath: overridePath ?? st.lastProjectFilePath,
    });
  };

  const handleCloseSaveAndExit = async () => {
    if (!window.cutforge) return;
    const st = useEditorStore.getState();
    const json = st.serializeProject();
    const targetPath = st.lastProjectFilePath || (await window.cutforge.saveProjectDialog(st.projectName));
    if (!targetPath) return; // User canceled save dialog
    await window.cutforge.saveProjectFile(targetPath, json);
    st.setLastProjectFilePath(targetPath);
    await persistAutoSessionNow(targetPath);
    await window.cutforge.confirmClose();
  };

  const handleCloseRememberAndExit = async () => {
    await persistAutoSessionNow();
    await window.cutforge?.confirmClose();
  };

  const handleCloseDiscardAndExit = async () => {
    await window.cutforge?.clearLastSession?.();
    await window.cutforge?.confirmClose();
  };

  // Global CapCut-style keyboard shortcuts (including Ctrl+S & layout-safe Ctrl+Z/Y)
  useEffect(() => {
    const onKeyDown = async (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }

      const state = useEditorStore.getState();

      if (e.code === 'Space') {
        e.preventDefault();
        state.togglePlay();
      } else if ((e.ctrlKey || e.metaKey) && (e.code === 'KeyS' || e.key.toLowerCase() === 's')) {
        e.preventDefault();
        if (e.shiftKey) {
          window.dispatchEvent(new CustomEvent('cutforge:capture-frame', { detail: { mode: 'save' } }));
          return;
        }
        const json = state.serializeProject();
        if (window.cutforge) {
          const filePath = state.lastProjectFilePath || (await window.cutforge.saveProjectDialog(state.projectName));
          if (filePath) {
            await window.cutforge.saveProjectFile(filePath, json);
            state.setLastProjectFilePath(filePath);
            await persistAutoSessionNow(filePath);
            state.notify('Proje kaydedildi (.cforge)', 'success');
          }
        }
      } else if ((e.ctrlKey || e.metaKey) && (e.code === 'KeyZ' || e.key.toLowerCase() === 'z')) {
        e.preventDefault();
        if (e.shiftKey) state.redo();
        else state.undo();
      } else if ((e.ctrlKey || e.metaKey) && (e.code === 'KeyY' || e.key.toLowerCase() === 'y')) {
        e.preventDefault();
        state.redo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        state.splitClipAtPlayhead();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        state.duplicateClip();
      } else if ((e.ctrlKey || e.metaKey) && (e.code === 'KeyC' || e.key.toLowerCase() === 'c')) {
        if (e.shiftKey) {
          e.preventDefault();
          window.dispatchEvent(new CustomEvent('cutforge:capture-frame', { detail: { mode: 'copy' } }));
        } else if (state.selectedClipIds.length > 0) {
          e.preventDefault();
          state.copyClips();
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'x') {
        if (state.selectedClipIds.length > 0) {
          e.preventDefault();
          state.cutClips();
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') {
        if (state.clipboardClips.length > 0) {
          e.preventDefault();
          state.pasteClips();
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        state.selectAllClips();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'g') {
        e.preventDefault();
        state.mergeClips();
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (state.selectedClipIds.length > 0) {
          e.preventDefault();
          state.deleteClips(undefined, e.shiftKey ? true : undefined);
        }
      } else if (e.key.toLowerCase() === 'q') {
        e.preventDefault();
        state.trimStartToPlayhead();
      } else if (e.key.toLowerCase() === 'w') {
        e.preventDefault();
        state.trimEndToPlayhead();
      } else if (e.key.toLowerCase() === 'r') {
        if (state.selectedClipId) {
          e.preventDefault();
          state.toggleClipReverse();
        }
      } else if (e.key.toLowerCase() === 'h') {
        if (state.selectedClipId) {
          e.preventDefault();
          state.toggleClipFlipH();
        }
      } else if (e.key.toLowerCase() === 'm') {
        if (e.shiftKey) {
          e.preventDefault();
          state.addMarker();
        } else if (state.selectedClipId) {
          e.preventDefault();
          state.toggleClipMute();
        }
      } else if (e.key.toLowerCase() === 'v') {
        state.setToolMode('select');
      } else if (e.key.toLowerCase() === 'b') {
        state.setToolMode('blade');
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        state.setIsPlaying(false);
        state.setCurrentTime(Math.max(0, state.currentTime - (e.shiftKey ? 1 : 1 / state.fps)));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        state.setIsPlaying(false);
        state.setCurrentTime(state.currentTime + (e.shiftKey ? 1 : 1 / state.fps));
      }
    };

    window.addEventListener('keydown', onKeyDown);
    const clearDrag = () => setIsDraggingFiles(false);
    window.addEventListener('drop', clearDrag, true);
    window.addEventListener('dragend', clearDrag, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('drop', clearDrag, true);
      window.removeEventListener('dragend', clearDrag, true);
    };
  }, []);

  // Global Drag & Drop from Windows Explorer
  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingFiles(false);
    const files = Array.from(e.dataTransfer.files || []);
    if (files.length === 0) return;

    const state = useEditorStore.getState();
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
          state.notify(`Dosya okunamadı (${file.name}): ${err instanceof Error ? err.message : String(err)}`, 'error');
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

    if (loaded.length > 0) {
      const wasEmpty = useEditorStore.getState().clips.length === 0;
      state.addMediaAssets(loaded);
      if (wasEmpty) {
        let cursor = 0;
        for (const asset of loaded) {
          useEditorStore.getState().addAssetToTimeline(asset, cursor);
          cursor += asset.type === 'image' ? 5 : Math.max(0.5, asset.duration || 5);
        }
        state.notify(`${loaded.length} dosya içe aktarıldı ve zaman çizelgesine eklendi!`, 'success');
      } else {
        state.notify(`${loaded.length} dosya medya kütüphanesine eklendi! (Doğrudan zaman çizelgesine bırakarak anında yerleştirebilirsiniz)`, 'success');
      }
      for (const asset of loaded) {
        if (asset.type === 'video' && window.cutforge?.extractFilmstrip) {
          window.cutforge.extractFilmstrip(asset.filePath, asset.duration, 8).then((thumbs) => {
            if (thumbs.length > 0) {
              useEditorStore.getState().updateMediaAssetThumbnails(asset.id, thumbs);
            }
          });
        }
      }
    }
  };

  return (
    <div
      className="app-shell"
      onDragOver={(e) => {
        const isExternalFiles = Array.from(e.dataTransfer.types || []).includes('Files');
        if (!isExternalFiles) return;
        e.preventDefault();
        if (!isDraggingFiles) setIsDraggingFiles(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDraggingFiles(false);
      }}
      onDrop={handleDrop}
    >
      <TopBar />
      <div className="workspace-top">
        <LeftSidebar />
        <VideoPreview />
        <InspectorPanel />
      </div>
      <Timeline />
      <ExportModal />
      <AutoCaptionModal />

      {/* Startup Resume Last Project Modal */}
      {resumePrompt && (
        <div
          style={{
            position: 'fixed',
            top: 44,
            left: 0,
            right: 0,
            bottom: 0,
            background: 'rgba(6, 8, 12, 0.78)',
            backdropFilter: 'blur(6px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 3300,
          }}
        >
          <div
            style={{
              width: 430,
              maxWidth: '92vw',
              background: 'var(--bg-timeline-header)',
              border: '1px solid #2b3244',
              borderRadius: 14,
              padding: 18,
              boxShadow: '0 24px 64px rgba(0,0,0,0.78)',
              display: 'flex',
              flexDirection: 'column',
              gap: 13,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 9,
                  background: 'var(--accent-soft)',
                  border: '1px solid var(--accent-border)',
                  color: 'var(--accent)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <History size={18} />
              </div>
              <div>
                <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-primary)' }}>Kaldığın Yerden Devam Et</div>
                <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>Son çalıştığın proje hazır</div>
              </div>
            </div>

            <div
              style={{
                background: '#10131a',
                border: '1px solid var(--border-subtle)',
                borderRadius: 9,
                padding: '10px 12px',
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
              }}
            >
              <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--accent)' }}>{resumePrompt.meta.projectName}</div>
              <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                {resumePrompt.meta.clipCount} klip • {resumePrompt.meta.assetCount} medya dosyası
              </div>
              <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                Son kayıt: {new Date(resumePrompt.meta.savedAt).toLocaleString('tr-TR')}
              </div>
            </div>

            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                fontSize: 11.5,
                color: 'var(--text-secondary)',
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={alwaysResumeChecked}
                onChange={(e) => setAlwaysResumeChecked(e.target.checked)}
              />
              Her zaman son projeden otomatik olarak başlat
            </label>

            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className="btn-primary"
                style={{ flex: 1, padding: '8px 12px' }}
                onClick={async () => {
                  const st = useEditorStore.getState();
                  st.loadSerializedProject(resumePrompt.content);
                  if (resumePrompt.meta.projectFilePath) {
                    st.setLastProjectFilePath(resumePrompt.meta.projectFilePath);
                  }
                  if (alwaysResumeChecked) {
                    await window.cutforge?.setPreferences?.({ startupBehavior: 'auto_resume' });
                  }
                  st.notify(`"${resumePrompt.meta.projectName}" yüklendi!`, 'success');
                  setResumePrompt(null);
                }}
              >
                <History size={14} /> Kaldığım Yerden Devam Et
              </button>
              <button
                type="button"
                className="btn-secondary"
                style={{ padding: '8px 12px' }}
                onClick={() => setResumePrompt(null)}
              >
                <FilePlus2 size={14} /> Yeni Proje
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Close Confirmation Save Modal */}
      {showCloseModal && (
        <div
          style={{
            position: 'fixed',
            top: 44,
            left: 0,
            right: 0,
            bottom: 0,
            background: 'rgba(6, 8, 12, 0.8)',
            backdropFilter: 'blur(6px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 3400,
          }}
        >
          <div
            style={{
              width: 440,
              maxWidth: '92vw',
              background: 'var(--bg-timeline-header)',
              border: '1px solid #2c3345',
              borderRadius: 14,
              padding: 18,
              boxShadow: '0 24px 64px rgba(0,0,0,0.82)',
              display: 'flex',
              flexDirection: 'column',
              gap: 13,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                <Save size={18} color="var(--accent)" />
                <span style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-primary)' }}>Projeyi Kaydetmek İster misin?</span>
              </div>
              <button type="button" className="btn-icon" onClick={() => setShowCloseModal(false)}>
                <X size={14} />
              </button>
            </div>
            {(bgExport.status === 'running' || bgCaption.status === 'running') && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 8,
                  padding: '9px 11px',
                  borderRadius: 8,
                  background: 'rgba(245, 158, 11, 0.14)',
                  border: '1px solid rgba(245, 158, 11, 0.48)',
                  color: '#fde68a',
                  fontSize: 11.5,
                  lineHeight: 1.45,
                }}
              >
                <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
                <span>
                  Şu anda arka planda aktif bir{' '}
                  <strong>
                    {bgExport.status === 'running' && bgCaption.status === 'running'
                      ? 'Dışa Aktarma ve Altyazı Oluşturma'
                      : bgExport.status === 'running'
                      ? `Dışa Aktarma (%${Math.round(bgExport.percent)})`
                      : `Altyazı Oluşturma (%${Math.round(bgCaption.percent)})`}
                  </strong>{' '}
                  işlemi devam ediyor. Kapatırsanız işlem iptal edilir (pencereyi simge durumuna küçültmek için üstteki{' '}
                  <strong>−</strong> butonunu kullanın).
                </span>
              </div>
            )}
            <p style={{ margin: 0, fontSize: 12, color: '#a5aebd', lineHeight: 1.5 }}>
              Uygulamayı kapatmadan önce <strong>{useEditorStore.getState().projectName}</strong> projesini kaydedebilir veya bir sonraki açılışta kaldığın yerden devam etmek üzere oturumu hatırlatabilirsin.
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
              <button
                type="button"
                className="btn-primary"
                style={{ width: '100%', padding: '9px 12px', justifyContent: 'center' }}
                onClick={handleCloseSaveAndExit}
              >
                <Save size={14} /> Dosyaya Kaydet ve Çık (.cforge + Kaldığın Yer)
              </button>
              <button
                type="button"
                className="btn-secondary"
                style={{
                  width: '100%',
                  padding: '8px 12px',
                  justifyContent: 'center',
                  borderColor: 'var(--accent-border)',
                  color: 'var(--accent)',
                }}
                onClick={handleCloseRememberAndExit}
              >
                <History size={14} /> Kaldığım Yeri Hatırla ve Çık (Hızlı)
              </button>
              <div style={{ display: 'flex', gap: 7 }}>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ flex: 1, padding: '7px 10px', justifyContent: 'center', color: '#ff7b8a' }}
                  onClick={handleCloseDiscardAndExit}
                >
                  <LogOut size={13} /> Kaydetmeden Çık
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ flex: 1, padding: '7px 10px', justifyContent: 'center' }}
                  onClick={() => setShowCloseModal(false)}
                >
                  İptal
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Drag & Drop Overlay */}
      {isDraggingFiles && (
        <div
          onDragLeave={() => setIsDraggingFiles(false)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'var(--accent-soft)',
            border: '3px dashed var(--accent)',
            zIndex: 1500,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            pointerEvents: 'none',
          }}
        >
          <div
            style={{
              background: 'var(--bg-topbar)',
              border: '1px solid var(--accent)',
              padding: '16px 28px',
              borderRadius: 12,
              fontSize: 15,
              fontWeight: 700,
              color: 'var(--accent)',
              boxShadow: '0 12px 36px rgba(0,0,0,0.65)',
            }}
          >
            Medya Dosyalarını Buraya Bırakın (Video / Ses / Görsel)
          </div>
        </div>
      )}

      {/* Floating Background Tasks Dock (Export + Auto-Caption running/completed in background) */}
      {((!showExportModal &&
        (bgExport.status === 'running' ||
          ((bgExport.status === 'done' || bgExport.status === 'error') && bgExport.minimized))) ||
        (bgCaption.status === 'running' && captionModalMinimized) ||
        ((bgCaption.status === 'done' || bgCaption.status === 'error') && bgCaption.minimized)) && (
        <div
          style={{
            position: 'fixed',
            bottom: toasts.length > 0 ? 74 : 18,
            right: 18,
            width: 330,
            maxWidth: 'calc(100vw - 36px)',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            zIndex: 2100,
          }}
        >
          {/* Background Export Card */}
          {!showExportModal &&
            (bgExport.status === 'running' ||
              ((bgExport.status === 'done' || bgExport.status === 'error') && bgExport.minimized)) && (
              <div
                style={{
                  background: 'var(--bg-timeline-header)',
                  border:
                    bgExport.status === 'done'
                      ? '1px solid rgba(46, 196, 182, 0.65)'
                      : bgExport.status === 'error'
                      ? '1px solid rgba(255, 77, 109, 0.65)'
                      : '1px solid var(--accent-border)',
                  borderRadius: 11,
                  padding: '10px 12px',
                  boxShadow: '0 14px 36px rgba(0,0,0,0.65)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 7,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
                    {bgExport.status === 'running' ? (
                      <Loader2 size={14} color="var(--accent)" className="spin" />
                    ) : bgExport.status === 'done' ? (
                      <CheckCircle2 size={14} color="#2ec4b6" />
                    ) : (
                      <Download size={14} color="#ff6b7a" />
                    )}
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
                      {bgExport.status === 'running'
                        ? `Arka Planda Dışa Aktarılıyor (${Math.round(bgExport.percent)}%)`
                        : bgExport.status === 'done'
                        ? `Dışa Aktarma Hazır${bgExport.completedMeta ? ` • ${bgExport.completedMeta}` : ''}`
                        : 'Dışa Aktarma Hatası'}
                    </span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                    <button
                      type="button"
                      className="btn-icon"
                      title="Pencereyi Aç"
                      onClick={restoreExportModal}
                      style={{ width: 22, height: 22 }}
                    >
                      <Maximize2 size={11} />
                    </button>
                    {bgExport.status !== 'running' && (
                      <button
                        type="button"
                        className="btn-icon"
                        title="Kapat"
                        onClick={resetBgExport}
                        style={{ width: 22, height: 22 }}
                      >
                        <X size={12} />
                      </button>
                    )}
                  </div>
                </div>

                <div
                  style={{
                    fontSize: 10.5,
                    color: '#9aa4b5',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {bgExport.statusText || bgExport.fileName}
                </div>

                {bgExport.status === 'running' && (
                  <>
                    <div style={{ height: 5, background: '#0e1118', borderRadius: 999, overflow: 'hidden' }}>
                      <div
                        style={{
                          width: `${Math.min(100, bgExport.percent)}%`,
                          height: '100%',
                          background: 'linear-gradient(90deg, var(--accent), #9b5de5)',
                          transition: 'width 0.2s ease',
                        }}
                      />
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
                      <button
                        type="button"
                        className="btn-secondary"
                        style={{ padding: '3px 8px', fontSize: 10.5, color: '#ff7b8a' }}
                        onClick={() => window.cutforge?.cancelExport()}
                      >
                        İptal Et
                      </button>
                      <button
                        type="button"
                        className="btn-secondary"
                        style={{ padding: '3px 8px', fontSize: 10.5, color: '#67e8f9', borderColor: 'var(--accent-border)' }}
                        onClick={restoreExportModal}
                      >
                        Göster
                      </button>
                    </div>
                  </>
                )}

                {bgExport.status === 'done' && bgExport.outputPath && (
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ padding: '4px 9px', fontSize: 10.5, color: '#6fffe9', borderColor: 'rgba(46,196,182,0.5)' }}
                      onClick={() => window.cutforge?.openPathInExplorer(bgExport.outputPath!)}
                    >
                      <FolderOpen size={11} /> Klasörde Göster
                    </button>
                  </div>
                )}
              </div>
            )}

          {/* Background Auto-Caption Card */}
          {((bgCaption.status === 'running' && captionModalMinimized) ||
            ((bgCaption.status === 'done' || bgCaption.status === 'error') && bgCaption.minimized)) && (
            <div
              style={{
                background: 'var(--bg-timeline-header)',
                border:
                  bgCaption.status === 'done'
                    ? '1px solid rgba(46, 196, 182, 0.65)'
                    : bgCaption.status === 'error'
                    ? '1px solid rgba(255, 77, 109, 0.65)'
                    : '1px solid rgba(255, 214, 10, 0.55)',
                borderRadius: 11,
                padding: '10px 12px',
                boxShadow: '0 14px 36px rgba(0,0,0,0.65)',
                display: 'flex',
                flexDirection: 'column',
                gap: 7,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
                  {bgCaption.status === 'running' ? (
                    <Loader2 size={14} color="#ffd60a" className="spin" />
                  ) : bgCaption.status === 'done' ? (
                    <CheckCircle2 size={14} color="#2ec4b6" />
                  ) : (
                    <Captions size={14} color="#ff6b7a" />
                  )}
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
                    {bgCaption.status === 'running'
                      ? `Arka Planda Altyazı Oluşturuluyor (${Math.round(bgCaption.percent)}%)`
                      : bgCaption.status === 'done'
                      ? `${bgCaption.addedCount} Temiz Altyazı Eklendi`
                      : 'Altyazı Oluşturulamadı'}
                  </span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                  {bgCaption.status !== 'done' && (
                    <button
                      type="button"
                      className="btn-icon"
                      title="Pencereyi Aç"
                      onClick={restoreCaptionModal}
                      style={{ width: 22, height: 22 }}
                    >
                      <Maximize2 size={11} />
                    </button>
                  )}
                  {bgCaption.status !== 'running' && (
                    <button
                      type="button"
                      className="btn-icon"
                      title="Kapat"
                      onClick={resetBgCaption}
                      style={{ width: 22, height: 22 }}
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>
              </div>

              <div
                style={{
                  fontSize: 10.5,
                  color: '#9aa4b5',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {bgCaption.message}
              </div>

              {bgCaption.status === 'running' && (
                <>
                  <div style={{ height: 5, background: '#0e1118', borderRadius: 999, overflow: 'hidden' }}>
                    <div
                      style={{
                        width: `${Math.min(100, bgCaption.percent)}%`,
                        height: '100%',
                        background: 'linear-gradient(90deg, #ffd60a, var(--accent))',
                        transition: 'width 0.2s ease',
                      }}
                    />
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ padding: '3px 8px', fontSize: 10.5, color: '#ff7b8a' }}
                      onClick={() => {
                        window.cutforge?.cancelTranscribe?.().catch(() => {});
                        resetBgCaption();
                      }}
                    >
                      Durdur
                    </button>
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ padding: '3px 8px', fontSize: 10.5, color: '#ffe066', borderColor: 'rgba(255,214,10,0.45)' }}
                      onClick={restoreCaptionModal}
                    >
                      Göster
                    </button>
                  </div>
                </>
              )}

              {bgCaption.status === 'done' && (
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ padding: '4px 9px', fontSize: 10.5, color: '#ffe066', borderColor: 'rgba(255,214,10,0.45)' }}
                    onClick={() => {
                      undo();
                      resetBgCaption();
                    }}
                  >
                    <Undo2 size={11} /> Geri Al
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ padding: '4px 9px', fontSize: 10.5 }}
                    onClick={resetBgCaption}
                  >
                    Tamam
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Toast Notifications */}
      <div
        style={{
          position: 'fixed',
          bottom: 18,
          right: 18,
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
          zIndex: 2000,
          pointerEvents: 'none',
        }}
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            onClick={() => dismissToast(t.id)}
            style={{
              pointerEvents: 'auto',
              padding: '9px 14px',
              borderRadius: 8,
              fontSize: 12,
              fontWeight: 600,
              cursor: 'pointer',
              background:
                t.type === 'success'
                  ? '#112d2a'
                  : t.type === 'error'
                  ? '#36161d'
                  : 'var(--toast-info-bg)',
              border:
                t.type === 'success'
                  ? '1px solid #2ec4b6'
                  : t.type === 'error'
                  ? '1px solid #ff4d6d'
                  : '1px solid var(--accent)',
              color: t.type === 'info' ? 'var(--text-primary)' : '#eef0f4',
              boxShadow: '0 8px 24px rgba(0,0,0,0.45)',
            }}
          >
            {t.text}
          </div>
        ))}
      </div>
    </div>
  );
};

export default App;
