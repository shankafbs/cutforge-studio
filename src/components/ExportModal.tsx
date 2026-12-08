import React, { useEffect, useState } from 'react';
import { CheckCircle2, Cpu, Download, Film, FolderOpen, Sparkles, X, Zap } from 'lucide-react';
import { useEditorStore } from '../store/editorStore';
import { ExportPlatformPreset, ExportSettings } from '../types/editor';
import { HardwareEncoderInfo } from '../types/electron';
import { ASPECT_RATIOS, EXPORT_PLATFORM_PRESETS } from '../utils/presets';

export const ExportModal: React.FC = () => {
  const showExportModal = useEditorStore((s) => s.showExportModal);
  const setShowExportModal = useEditorStore((s) => s.setShowExportModal);
  const projectName = useEditorStore((s) => s.projectName);
  const aspectRatio = useEditorStore((s) => s.aspectRatio);
  const setAspectRatio = useEditorStore((s) => s.setAspectRatio);
  const mediaAssets = useEditorStore((s) => s.mediaAssets);
  const tracks = useEditorStore((s) => s.tracks);
  const clips = useEditorStore((s) => s.clips);
  const getTotalDuration = useEditorStore((s) => s.getTotalDuration);
  const notify = useEditorStore((s) => s.notify);

  const [selectedPresetId, setSelectedPresetId] = useState<string>('instagram_reels');
  const [format, setFormat] = useState<ExportSettings['format']>('mp4');
  const [resolution, setResolution] = useState<ExportSettings['resolution']>('1080p');
  const [customWidth, setCustomWidth] = useState<number>(1080);
  const [customHeight, setCustomHeight] = useState<number>(1920);
  const [fps, setFps] = useState<ExportSettings['fps']>(60);
  const [quality, setQuality] = useState<ExportSettings['quality']>('ultra');
  const [codec, setCodec] = useState<ExportSettings['codec']>('libx264');
  const [audioBitrate, setAudioBitrate] = useState<ExportSettings['audioBitrate']>('320k');
  const [includeAudio, setIncludeAudio] = useState(true);
  const [useHardwareAccel, setUseHardwareAccel] = useState(true);
  const [hwInfo, setHwInfo] = useState<HardwareEncoderInfo | null>(null);

  const [exporting, setExporting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusText, setStatusText] = useState('');
  const [completedPath, setCompletedPath] = useState<string | null>(null);
  const [completedMeta, setCompletedMeta] = useState<string | null>(null);

  // Auto-pick best matching platform preset & probe GPU hardware encoders when opening modal
  useEffect(() => {
    if (!showExportModal) return;
    const match =
      EXPORT_PLATFORM_PRESETS.find((p) => p.aspectRatioId === aspectRatio.id) ||
      EXPORT_PLATFORM_PRESETS[0];
    applyPreset(match, false);
    if (window.cutforge?.getHardwareEncoders) {
      window.cutforge
        .getHardwareEncoders()
        .then((info) => setHwInfo(info))
        .catch(() => {});
    }
  }, [showExportModal]);

  useEffect(() => {
    if (!window.cutforge) return;
    const unsub = window.cutforge.onExportProgress((ev) => {
      setProgress(ev.percent);
      setStatusText(ev.status);
    });
    return unsub;
  }, []);

  const applyPreset = (preset: ExportPlatformPreset, syncCanvas = true) => {
    setSelectedPresetId(preset.id);
    setFormat(preset.format);
    setResolution(preset.resolution);
    setCustomWidth(preset.width);
    setCustomHeight(preset.height);
    setFps(preset.fps);
    setQuality(preset.quality);
    setCodec(preset.codec);
    setAudioBitrate(preset.audioBitrate);
    if (syncCanvas) {
      const ar = ASPECT_RATIOS.find((a) => a.id === preset.aspectRatioId);
      if (ar && ar.id !== aspectRatio.id) {
        setAspectRatio(ar);
      }
    }
  };

  if (!showExportModal) return null;

  const totalDur = getTotalDuration();
  const activePreset = EXPORT_PLATFORM_PRESETS.find((p) => p.id === selectedPresetId);

  // Recalculate dimensions when user manually switches resolution while keeping current orientation
  const handleResolutionChange = (nextRes: ExportSettings['resolution']) => {
    setResolution(nextRes);
    const shortEdge = nextRes === '4k' ? 2160 : nextRes === '2k' ? 1440 : 1080;
    const isLandscape = customWidth >= customHeight;
    if (isLandscape) {
      const h = shortEdge;
      const w = Math.round((shortEdge * customWidth) / Math.max(1, customHeight));
      setCustomWidth(w - (w % 2));
      setCustomHeight(h);
    } else {
      const w = shortEdge;
      const h = Math.round((shortEdge * customHeight) / Math.max(1, customWidth));
      setCustomWidth(w);
      setCustomHeight(h - (h % 2));
    }
  };

  const qualityMbpsMult = quality === 'master' ? 1.45 : quality === 'ultra' ? 1.0 : 0.72;
  const baseMbps = activePreset ? activePreset.estMbps : resolution === '4k' ? 45 : resolution === '2k' ? 26 : 18;
  const estSizeMb = Math.max(0.5, ((baseMbps * qualityMbpsMult * (fps / 60 + 0.35)) * Math.max(1, totalDur)) / 8);

  const handleStartExport = async () => {
    if (clips.length === 0) {
      notify('Dışa aktarmak için zaman çizelgesinde en az bir klip olmalı.', 'info');
      return;
    }
    if (!window.cutforge) {
      notify('FFmpeg ile video dışa aktarma masaüstü (Electron) uygulamasında çalışır.', 'error');
      return;
    }

    const presetSlug = activePreset ? `_${activePreset.id}` : '';
    const outputPath = await window.cutforge.saveExportDialog(`${projectName || 'video'}${presetSlug}`, format);
    if (!outputPath) return;

    setExporting(true);
    setProgress(2);
    setStatusText(
      useHardwareAccel && hwInfo && hwInfo.vendor !== 'cpu'
        ? `⚡ ${hwInfo.label} başlatılıyor...`
        : 'Hızlı Çoklu Çekirdek FFmpeg motoru başlatılıyor...'
    );
    setCompletedPath(null);
    setCompletedMeta(null);

    try {
      const state = useEditorStore.getState();
      const result = await window.cutforge.exportVideo({
        project: {
          projectName,
          aspectRatio: {
            ...aspectRatio,
            width: customWidth,
            height: customHeight,
          },
          backgroundMode: state.backgroundMode,
          backgroundColor: state.backgroundColor,
          backgroundGradient: state.backgroundGradient,
          fps,
          mediaAssets,
          tracks,
          clips,
          totalDuration: totalDur,
        },
        settings: {
          outputPath,
          platformPresetId: selectedPresetId,
          format,
          resolution,
          customWidth,
          customHeight,
          fps,
          quality,
          codec,
          audioBitrate,
          includeAudio,
          useHardwareAccel,
        },
      });

      if (result.success && result.outputPath) {
        setProgress(100);
        const metaTxt = [
          result.elapsedSec ? `${result.elapsedSec} sn` : null,
          result.encoderUsed ? result.encoderUsed : null,
        ]
          .filter(Boolean)
          .join(' • ');
        setCompletedMeta(metaTxt || null);
        setStatusText(
          metaTxt
            ? `Dışa aktarma tamamlandı (${metaTxt})! Kalite kayıpsız Pro çıktı hazır.`
            : 'Dışa aktarma tamamlandı! Platforma yüklemeye hazır Pro kalite.'
        );
        setCompletedPath(result.outputPath);
        notify(`Video başarıyla dışa aktarıldı!${metaTxt ? ` (${metaTxt})` : ''}`, 'success');
      } else {
        notify(`Dışa aktarma hatası: ${result.error || 'Bilinmeyen hata'}`, 'error');
        setStatusText(`Hata: ${result.error || 'Bilinmeyen hata'}`);
      }
    } catch (err) {
      notify(`Dışa aktarma hatası: ${String(err)}`, 'error');
      setStatusText(String(err));
    } finally {
      setExporting(false);
    }
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(0, 0, 0, 0.76)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 1000,
      }}
    >
      <div
        style={{
          width: 650,
          maxWidth: '94vw',
          maxHeight: '92vh',
          background: '#151820',
          border: '1px solid #2c3242',
          borderRadius: 14,
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          boxShadow: '0 28px 70px rgba(0,0,0,0.72)',
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: '13px 18px',
            borderBottom: '1px solid #232836',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            background: '#11141b',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <Download size={17} color="#00d4e5" />
            <span style={{ fontWeight: 700, fontSize: 15 }}>Pro Dışa Aktar</span>
            <span className="badge-free-pro">
              <Sparkles size={9} /> FİLİGRANSIZ • BT.709 • 4K 60FPS
            </span>
          </div>
          <button
            className="btn-icon"
            disabled={exporting}
            onClick={() => setShowExportModal(false)}
          >
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        <div style={{ padding: 16, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 14 }}>
          {/* Platform Presets Grid */}
          <div>
            <div style={{ fontSize: 11, fontWeight: 700, color: '#9aa2b1', marginBottom: 8, letterSpacing: '0.3px' }}>
              PLATFORM UYUMLU HAZIR AYARLAR (YÜKSEK KALİTE)
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
              {EXPORT_PLATFORM_PRESETS.map((preset) => {
                const isSelected = selectedPresetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    disabled={exporting}
                    onClick={() => applyPreset(preset, true)}
                    style={{
                      textAlign: 'left',
                      padding: '9px 10px',
                      borderRadius: 9,
                      border: isSelected ? `1.5px solid ${preset.accentColor}` : '1px solid #272d3a',
                      background: isSelected
                        ? `linear-gradient(135deg, ${preset.accentColor}22, #181c26)`
                        : '#1a1e27',
                      cursor: exporting ? 'not-allowed' : 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 4,
                      transition: 'all 0.12s',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 4 }}>
                      <span style={{ fontWeight: 700, fontSize: 12, color: '#f1f4f9' }}>{preset.name}</span>
                      <span
                        style={{
                          fontSize: 9,
                          fontWeight: 800,
                          padding: '1px 5px',
                          borderRadius: 4,
                          background: `${preset.accentColor}28`,
                          color: preset.accentColor,
                          border: `1px solid ${preset.accentColor}55`,
                        }}
                      >
                        {preset.badge}
                      </span>
                    </div>
                    <div style={{ fontSize: 10, color: '#8f98a8', lineHeight: 1.3 }}>{preset.subtitle}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Fine-tune Pro Settings (No low-quality options) */}
          <div className="panel-card" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
            <div>
              <label style={{ fontSize: 11, color: '#9aa2b1', display: 'block', marginBottom: 4 }}>Çözünürlük</label>
              <select
                className="input-dark"
                value={resolution}
                disabled={exporting}
                onChange={(e) => handleResolutionChange(e.target.value as ExportSettings['resolution'])}
              >
                <option value="1080p">1080p Full HD (Pro)</option>
                <option value="2k">2K QHD (1440p Pro)</option>
                <option value="4k">4K Ultra HD (2160p Pro)</option>
              </select>
            </div>

            <div>
              <label style={{ fontSize: 11, color: '#9aa2b1', display: 'block', marginBottom: 4 }}>Kare Hızı (FPS)</label>
              <select
                className="input-dark"
                value={fps}
                disabled={exporting}
                onChange={(e) => setFps(Number(e.target.value) as 24 | 30 | 60)}
              >
                <option value={24}>24 FPS (Sinema)</option>
                <option value={30}>30 FPS (Akış / Feed)</option>
                <option value={60}>60 FPS (Akıcı Reels / 4K)</option>
              </select>
            </div>

            <div>
              <label style={{ fontSize: 11, color: '#9aa2b1', display: 'block', marginBottom: 4 }}>Kalite Profili</label>
              <select
                className="input-dark"
                value={quality}
                disabled={exporting}
                onChange={(e) => setQuality(e.target.value as ExportSettings['quality'])}
              >
                <option value="high">Yüksek Kalite (CRF 17)</option>
                <option value="ultra">Stüdyo Ultra (CRF 14 • Önerilen)</option>
                <option value="master">Master Kayıpsıza Yakın (CRF 11)</option>
              </select>
            </div>

            <div>
              <label style={{ fontSize: 11, color: '#9aa2b1', display: 'block', marginBottom: 4 }}>Format</label>
              <select
                className="input-dark"
                value={format}
                disabled={exporting}
                onChange={(e) => setFormat(e.target.value as ExportSettings['format'])}
              >
                <option value="mp4">MP4 (Reels / TikTok / YouTube)</option>
                <option value="mov">MOV (Apple / Sinema Master)</option>
              </select>
            </div>

            <div>
              <label style={{ fontSize: 11, color: '#9aa2b1', display: 'block', marginBottom: 4 }}>Video Kodek</label>
              <select
                className="input-dark"
                value={codec}
                disabled={exporting}
                onChange={(e) => setCodec(e.target.value as ExportSettings['codec'])}
              >
                <option value="libx264">H.264 High (En Uyumlu / Net)</option>
                <option value="libx265">H.265 HEVC (4K Pro / Verimli)</option>
              </select>
            </div>

            <div>
              <label style={{ fontSize: 11, color: '#9aa2b1', display: 'block', marginBottom: 4 }}>Ses Kalitesi</label>
              <select
                className="input-dark"
                value={audioBitrate}
                disabled={exporting || !includeAudio}
                onChange={(e) => setAudioBitrate(e.target.value as '256k' | '320k')}
              >
                <option value="320k">AAC 320 kbps • 48 kHz (Stüdyo)</option>
                <option value="256k">AAC 256 kbps • 48 kHz (Yüksek)</option>
              </select>
            </div>
          </div>

          {/* GPU Hardware Acceleration Bar */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '9px 12px',
              borderRadius: 9,
              background:
                hwInfo && hwInfo.vendor !== 'cpu' && useHardwareAccel
                  ? 'linear-gradient(90deg, rgba(16, 185, 129, 0.14), rgba(0, 212, 229, 0.12))'
                  : '#141822',
              border:
                hwInfo && hwInfo.vendor !== 'cpu' && useHardwareAccel
                  ? '1px solid rgba(16, 185, 129, 0.45)'
                  : '1px solid #262c3b',
              gap: 10,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {hwInfo && hwInfo.vendor !== 'cpu' ? (
                <Zap size={15} color="#34d399" />
              ) : (
                <Cpu size={15} color="#00d4e5" />
              )}
              <div>
                <div style={{ fontSize: 11.5, fontWeight: 700, color: '#eef1f6' }}>
                  {hwInfo
                    ? hwInfo.vendor !== 'cpu'
                      ? `GPU Hızlandırma: ${hwInfo.label}`
                      : 'Hızlandırılmış Çoklu Çekirdek CPU Motoru'
                    : 'Donanım Hızlandırıcı Taranıyor...'}
                </div>
                <div style={{ fontSize: 10, color: '#8e98aa' }}>
                  {hwInfo && hwInfo.vendor !== 'cpu'
                    ? 'Kalite kaybı olmadan 5-15 kat daha hızlı dışa aktarma (uyumsuzlukta otomatik CPU yedekli).'
                    : 'Tüm işlemci çekirdekleri + akıllı filtre optimizasyonu aktif (kalite kaybı yok).'}
                </div>
              </div>
            </div>
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                fontSize: 11,
                fontWeight: 600,
                color: '#d8e0ec',
                cursor: 'pointer',
                flexShrink: 0,
              }}
            >
              <input
                type="checkbox"
                checked={useHardwareAccel}
                disabled={exporting}
                onChange={(e) => setUseHardwareAccel(e.target.checked)}
              />
              <span>GPU Hızlandır</span>
            </label>
          </div>

          {/* Technical Output Summary Bar */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '9px 12px',
              borderRadius: 8,
              background: '#11141b',
              border: '1px solid #242a38',
              fontSize: 11,
              color: '#a9b2c2',
              flexWrap: 'wrap',
              gap: 8,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Film size={14} color="#00d4e5" />
              <span>
                Çıktı: <strong style={{ color: '#eef0f4' }}>{customWidth}×{customHeight}</strong> •{' '}
                <strong style={{ color: '#eef0f4' }}>{fps} FPS</strong> •{' '}
                <strong style={{ color: '#00d4e5' }}>{codec === 'libx265' ? 'HEVC' : 'H.264 High'}</strong> • BT.709
              </span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={includeAudio}
                  disabled={exporting}
                  onChange={(e) => setIncludeAudio(e.target.checked)}
                />
                <span>Ses Dahil</span>
              </label>
              <span>
                Süre: <strong style={{ color: '#eef0f4' }}>{totalDur.toFixed(1)}s</strong>
              </span>
              <span>
                ~<strong style={{ color: '#eef0f4' }}>{estSizeMb.toFixed(1)} MB</strong>
              </span>
            </div>
          </div>

          {/* Progress Area */}
          {(exporting || progress > 0) && (
            <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11 }}>
                <span style={{ color: '#c4cbd6' }}>{statusText}</span>
                <span style={{ color: '#00d4e5', fontWeight: 700 }}>{Math.round(progress)}%</span>
              </div>
              <div style={{ height: 7, background: '#111317', borderRadius: 999, overflow: 'hidden' }}>
                <div
                  style={{
                    width: `${Math.min(100, progress)}%`,
                    height: '100%',
                    background: 'linear-gradient(90deg, #00d4e5, #9b5de5)',
                    transition: 'width 0.2s ease',
                  }}
                />
              </div>
            </div>
          )}

          {completedPath && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '9px 12px',
                borderRadius: 8,
                background: 'rgba(46, 196, 182, 0.14)',
                border: '1px solid rgba(46, 196, 182, 0.4)',
              }}
            >
              <span style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#6fffe9', fontWeight: 600 }}>
                <CheckCircle2 size={15} /> Video Hazır!{completedMeta ? ` (${completedMeta})` : ''}
              </span>
              <button
                className="btn-secondary"
                style={{ padding: '4px 10px', fontSize: 11 }}
                onClick={() => window.cutforge?.openPathInExplorer(completedPath)}
              >
                <FolderOpen size={13} /> Klasörde Göster
              </button>
            </div>
          )}
        </div>

        {/* Footer */}
        <div
          style={{
            padding: '12px 18px',
            borderTop: '1px solid #232836',
            display: 'flex',
            justifyContent: 'flex-end',
            gap: 8,
            background: '#11141b',
          }}
        >
          {exporting ? (
            <button
              className="btn-secondary"
              style={{ color: '#ff6b7a' }}
              onClick={() => window.cutforge?.cancelExport()}
            >
              İptal Et
            </button>
          ) : (
            <button className="btn-secondary" onClick={() => setShowExportModal(false)}>
              Kapat
            </button>
          )}
          <button className="btn-primary" disabled={exporting} onClick={handleStartExport}>
            <Download size={14} />
            {exporting ? 'Render Ediliyor...' : 'Yüksek Kalitede Dışa Aktar'}
          </button>
        </div>
      </div>
    </div>
  );
};
