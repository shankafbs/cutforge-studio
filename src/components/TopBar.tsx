import React, { useEffect, useState } from 'react';
import {
  Captions,
  Download,
  FolderOpen,
  History,
  Loader2,
  Maximize2,
  Minus,
  Redo2,
  Save,
  Scissors,
  Settings,
  Sparkles,
  Undo2,
  X,
  FilePlus2,
} from 'lucide-react';
import { useEditorStore } from '../store/editorStore';
import { ASPECT_RATIOS } from '../utils/presets';
import { StartupBehavior } from '../types/editor';
import { APP_THEMES, applyAppTheme, getStoredThemeId, isValidThemeId, ThemeId } from '../utils/themes';
import { SettingsModal } from './SettingsModal';

export const TopBar: React.FC = () => {
  const projectName = useEditorStore((s) => s.projectName);
  const setProjectName = useEditorStore((s) => s.setProjectName);
  const aspectRatio = useEditorStore((s) => s.aspectRatio);
  const setAspectRatio = useEditorStore((s) => s.setAspectRatio);
  const historyPast = useEditorStore((s) => s.historyPast);
  const historyFuture = useEditorStore((s) => s.historyFuture);
  const undo = useEditorStore((s) => s.undo);
  const redo = useEditorStore((s) => s.redo);
  const showExportModal = useEditorStore((s) => s.showExportModal);
  const setShowExportModal = useEditorStore((s) => s.setShowExportModal);
  const bgExport = useEditorStore((s) => s.bgExport);
  const bgCaption = useEditorStore((s) => s.bgCaption);
  const captionModalMinimized = useEditorStore((s) => s.captionModalMinimized);
  const restoreExportModal = useEditorStore((s) => s.restoreExportModal);
  const restoreCaptionModal = useEditorStore((s) => s.restoreCaptionModal);
  const serializeProject = useEditorStore((s) => s.serializeProject);
  const loadSerializedProject = useEditorStore((s) => s.loadSerializedProject);
  const setLastProjectFilePath = useEditorStore((s) => s.setLastProjectFilePath);
  const resetProject = useEditorStore((s) => s.resetProject);
  const notify = useEditorStore((s) => s.notify);

  const [startupPref, setStartupPref] = useState<StartupBehavior>('ask');
  const [currentTheme, setCurrentTheme] = useState<ThemeId>(() => getStoredThemeId());
  const [showSettings, setShowSettings] = useState(false);
  const [appVersion, setAppVersion] = useState<string>('1.8.6');

  useEffect(() => {
    window.cutforge?.getPreferences?.().then((p) => {
      if (p?.startupBehavior) setStartupPref(p.startupBehavior);
      if (p?.theme && isValidThemeId(p.theme)) {
        setCurrentTheme(p.theme);
        applyAppTheme(p.theme, true);
      }
    }).catch(() => {});
    window.cutforge?.getAppInfo?.().then((info) => {
      if (info?.version) setAppVersion(info.version);
    }).catch(() => {});
  }, []);

  useEffect(() => {
    const onOpenSettings = () => setShowSettings(true);
    window.addEventListener('cutforge:open-settings', onOpenSettings);
    return () => window.removeEventListener('cutforge:open-settings', onOpenSettings);
  }, []);

  const handleSelectTheme = async (next: ThemeId) => {
    setCurrentTheme(next);
    const meta = applyAppTheme(next, true);
    await window.cutforge?.setPreferences?.({ theme: next }).catch(() => {});
    notify(`Tema uygulandı: ${meta.name}`, 'success');
  };

  const handleChangeStartupPref = async (next: StartupBehavior) => {
    setStartupPref(next);
    await window.cutforge?.setPreferences?.({ startupBehavior: next }).catch(() => {});
    notify(
      next === 'auto_resume'
        ? 'Açılış ayarı: Her zaman son projeden otomatik devam et'
        : 'Açılış ayarı: Son projeye devam etmeyi sor',
      'info'
    );
  };

  const cycleStartupPref = async () => {
    const next: StartupBehavior = startupPref === 'ask' ? 'auto_resume' : 'ask';
    await handleChangeStartupPref(next);
  };

  const handleSaveProject = async () => {
    const json = serializeProject();
    if (window.cutforge) {
      const state = useEditorStore.getState();
      const filePath = state.lastProjectFilePath || (await window.cutforge.saveProjectDialog(projectName));
      if (!filePath) return;
      await window.cutforge.saveProjectFile(filePath, json);
      setLastProjectFilePath(filePath);
      await window.cutforge.saveAutoSession?.(json, {
        projectName: state.projectName,
        clipCount: state.clips.length,
        assetCount: state.mediaAssets.length,
        projectFilePath: filePath,
      });
      notify('Proje kaydedildi (.cforge)', 'success');
    } else {
      const blob = new Blob([json], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${projectName}.cforge`;
      a.click();
      notify('Proje indirildi (.cforge)', 'success');
    }
  };

  const handleOpenProject = async () => {
    if (window.cutforge) {
      const filePath = await window.cutforge.openProjectDialog();
      if (!filePath) return;
      try {
        const content = await window.cutforge.readProjectFile(filePath);
        loadSerializedProject(content);
        setLastProjectFilePath(filePath);
        notify('Proje açıldı!', 'success');
      } catch {
        notify('Proje dosyası okunamadı.', 'error');
      }
    } else {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.cforge,.json';
      input.onchange = async () => {
        const file = input.files?.[0];
        if (!file) return;
        const text = await file.text();
        loadSerializedProject(text);
        notify('Proje açıldı!', 'success');
      };
      input.click();
    }
  };

  const activeThemeMeta = APP_THEMES.find((t) => t.id === currentTheme) || APP_THEMES[0];

  return (
    <>
      <header
        className="drag-region"
        style={{
          position: 'relative',
          zIndex: 4000,
          height: 44,
          background: 'var(--bg-topbar)',
          borderBottom: '1px solid var(--border-subtle)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0 10px',
          gap: 12,
          flexShrink: 0,
        }}
      >
        {/* Left: Brand & Project Actions */}
        <div className="no-drag" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 7,
              padding: '4px 8px',
              borderRadius: 'var(--radius-ctrl)',
              background: 'var(--brand-bg)',
              border: '1px solid var(--brand-border)',
            }}
          >
            <Scissors size={15} color="var(--accent)" />
            <span style={{ fontWeight: 800, fontSize: 13, letterSpacing: '-0.2px', color: 'var(--text-primary)' }}>
              CutForge
            </span>
            <span className="badge-free-pro">
              <Sparkles size={9} /> FREE PRO
            </span>
            <span
              title={`CutForge Studio v${appVersion}`}
              style={{
                fontSize: 9.5,
                fontWeight: 700,
                fontFamily: 'monospace',
                color: 'var(--text-secondary)',
                padding: '1px 5px',
                borderRadius: 4,
                background: 'var(--bg-hover)',
                border: '1px solid var(--border-subtle)',
                letterSpacing: '0.2px',
                lineHeight: '13px',
              }}
            >
              v{appVersion}
            </span>
          </div>

          <div style={{ width: 1, height: 18, background: 'var(--border-subtle)', margin: '0 2px' }} />

          <button
            className="btn-icon"
            title="Yeni Proje"
            onClick={() => {
              resetProject();
              setLastProjectFilePath(null);
            }}
          >
            <FilePlus2 size={15} />
          </button>
          <button className="btn-icon" title="Proje Aç (.cforge)" onClick={handleOpenProject}>
            <FolderOpen size={15} />
          </button>
          <button className="btn-icon" title="Projeyi Kaydet (Ctrl+S)" onClick={handleSaveProject}>
            <Save size={15} />
          </button>

          <div style={{ width: 1, height: 18, background: 'var(--border-subtle)', margin: '0 2px' }} />

          <button className="btn-icon" title="Geri Al (Ctrl+Z)" disabled={historyPast.length === 0} onClick={undo}>
            <Undo2 size={15} />
          </button>
          <button className="btn-icon" title="Yinele (Ctrl+Y)" disabled={historyFuture.length === 0} onClick={redo}>
            <Redo2 size={15} />
          </button>
        </div>

        {/* Center: Editable Project Title + Aspect Ratio */}
        <div className="no-drag" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <input
            value={projectName}
            onChange={(e) => setProjectName(e.target.value)}
            style={{
              background: 'transparent',
              border: '1px solid transparent',
              borderRadius: 'var(--radius-ctrl)',
              color: 'var(--text-primary)',
              fontWeight: 600,
              fontSize: 13,
              textAlign: 'center',
              padding: '3px 10px',
              width: 190,
              outline: 'none',
            }}
            onFocus={(e) => (e.currentTarget.style.borderColor = 'var(--border-strong)')}
            onBlur={(e) => (e.currentTarget.style.borderColor = 'transparent')}
          />

          <select
            value={aspectRatio.id}
            onChange={(e) => {
              const found = ASPECT_RATIOS.find((a) => a.id === e.target.value);
              if (found) setAspectRatio(found);
            }}
            title="Tuval Oranı"
            style={{
              background: 'var(--bg-panel-elevated)',
              border: '1px solid var(--border-strong)',
              borderRadius: 'var(--radius-ctrl)',
              color: 'var(--text-primary)',
              fontSize: 11,
              fontWeight: 600,
              padding: '4px 8px',
              cursor: 'pointer',
              outline: 'none',
            }}
          >
            {ASPECT_RATIOS.map((ar) => (
              <option key={ar.id} value={ar.id}>
                {ar.label}
              </option>
            ))}
          </select>
        </div>

        {/* Right: Background Task Pills + Settings/Themes + Export Button + Window Controls */}
        <div className="no-drag" style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
          {bgCaption.status === 'running' && captionModalMinimized && (
            <button
              type="button"
              className="btn-secondary"
              title="Arka planda çalışan altyazı işlemini görüntüle"
              onClick={restoreCaptionModal}
              style={{
                padding: '4px 9px',
                fontSize: 10.5,
                borderColor: 'rgba(255, 214, 10, 0.55)',
                color: '#ffe066',
                background: 'rgba(255, 214, 10, 0.14)',
                gap: 5,
              }}
            >
              <Loader2 size={11} className="spin" />
              <Captions size={11} />
              <span>Altyazı %{Math.round(bgCaption.percent)}</span>
            </button>
          )}

          {bgExport.status === 'running' && !showExportModal && (
            <button
              type="button"
              className="btn-secondary"
              title="Arka planda çalışan dışa aktarma penceresini görüntüle"
              onClick={restoreExportModal}
              style={{
                padding: '4px 9px',
                fontSize: 10.5,
                borderColor: 'var(--accent-border)',
                color: 'var(--accent)',
                background: 'var(--accent-soft)',
                gap: 5,
              }}
            >
              <Loader2 size={11} className="spin" />
              <span>Render %{Math.round(bgExport.percent)}</span>
            </button>
          )}

          {window.cutforge && (
            <button
              type="button"
              className="btn-secondary"
              onClick={cycleStartupPref}
              title="Açılışta son projeyi otomatik aç veya sor (değiştirmek için tıklayın)"
              style={{
                padding: '4px 8px',
                fontSize: 10.5,
                borderColor: startupPref === 'auto_resume' ? 'var(--accent-border)' : undefined,
                color: startupPref === 'auto_resume' ? 'var(--accent)' : 'var(--text-secondary)',
              }}
            >
              <History size={12} />
              {startupPref === 'auto_resume' ? 'Açılış: Oto Devam' : 'Açılış: Sor'}
            </button>
          )}

          <button
            type="button"
            className="btn-secondary"
            onClick={() => setShowSettings(true)}
            title={`Ayarlar & Temalar (Aktif: ${activeThemeMeta.name})`}
            style={{
              padding: '4px 9px',
              fontSize: 10.5,
              gap: 5,
              borderColor: showSettings ? 'var(--accent)' : undefined,
              color: showSettings ? 'var(--accent)' : 'var(--text-primary)',
            }}
          >
            <Settings size={13} />
            <span>Ayarlar</span>
          </button>

          <button
            className="btn-primary"
            onClick={() => (bgExport.status === 'running' ? restoreExportModal() : setShowExportModal(true))}
          >
            <Download size={14} />
            {bgExport.status === 'running' ? `Dışa Aktar (%${Math.round(bgExport.percent)})` : 'Dışa Aktar'}
          </button>

          {window.cutforge && (
            <div style={{ display: 'flex', alignItems: 'center', marginLeft: 4 }}>
              <button
                className="btn-icon"
                title="Küçült"
                onClick={() => window.cutforge?.windowControl('minimize')}
              >
                <Minus size={14} />
              </button>
              <button
                className="btn-icon"
                title="Ekranı Kapla"
                onClick={() => window.cutforge?.windowControl('maximize')}
              >
                <Maximize2 size={13} />
              </button>
              <button
                className="btn-icon"
                title="Kapat"
                onClick={() => window.cutforge?.windowControl('close')}
                style={{ color: '#e57373' }}
              >
                <X size={15} />
              </button>
            </div>
          )}
        </div>
      </header>

      {showSettings && (
        <SettingsModal
          currentTheme={currentTheme}
          onSelectTheme={handleSelectTheme}
          startupBehavior={startupPref}
          onChangeStartupBehavior={handleChangeStartupPref}
          appVersion={appVersion}
          onClose={() => setShowSettings(false)}
        />
      )}
    </>
  );
};
