import React, { useEffect, useState } from 'react';
import { TopBar } from './components/TopBar';
import { LeftSidebar } from './components/LeftSidebar';
import { VideoPreview } from './components/VideoPreview';
import { InspectorPanel } from './components/InspectorPanel';
import { Timeline } from './components/Timeline';
import { ExportModal } from './components/ExportModal';
import { useEditorStore } from './store/editorStore';
import { createId } from './utils/format';
import { MediaAsset } from './types/editor';

export const App: React.FC = () => {
  const toasts = useEditorStore((s) => s.toasts);
  const dismissToast = useEditorStore((s) => s.dismissToast);
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);

  // Global CapCut-style keyboard shortcuts (including Ctrl+S)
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
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        const json = state.serializeProject();
        if (window.cutforge) {
          const filePath = await window.cutforge.saveProjectDialog(state.projectName);
          if (filePath) {
            await window.cutforge.saveProjectFile(filePath, json);
            state.notify('Proje kaydedildi (.cforge)', 'success');
          }
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) state.redo();
        else state.undo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        state.redo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        state.splitClipAtPlayhead();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        state.duplicateClip();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') {
        if (state.selectedClipIds.length > 0) {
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
    return () => window.removeEventListener('keydown', onKeyDown);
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
        } catch {
          state.notify(`Dosya okunamadı: ${file.name}`, 'error');
        }
      } else {
        const url = URL.createObjectURL(file);
        const type = file.type.startsWith('video') ? 'video' : file.type.startsWith('audio') ? 'audio' : 'image';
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
        state.notify(`${loaded.length} dosya medya kütüphanesine eklendi!`, 'success');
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

      {/* Drag & Drop Overlay */}
      {isDraggingFiles && (
        <div
          onDragLeave={() => setIsDraggingFiles(false)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 212, 229, 0.12)',
            border: '3px dashed #00d4e5',
            zIndex: 1500,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            pointerEvents: 'none',
          }}
        >
          <div
            style={{
              background: '#111317',
              border: '1px solid #00d4e5',
              padding: '16px 28px',
              borderRadius: 12,
              fontSize: 15,
              fontWeight: 700,
              color: '#00d4e5',
              boxShadow: '0 12px 36px rgba(0,0,0,0.65)',
            }}
          >
            Medya Dosyalarını Buraya Bırakın (Video / Ses / Görsel)
          </div>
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
                  : '#1b202b',
              border:
                t.type === 'success'
                  ? '1px solid #2ec4b6'
                  : t.type === 'error'
                  ? '1px solid #ff4d6d'
                  : '1px solid #00d4e5',
              color: '#eef0f4',
              boxShadow: '0 8px 24px rgba(0,0,0,0.5)',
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
