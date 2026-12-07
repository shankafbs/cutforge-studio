import React, { useEffect, useState } from 'react';
import { CheckCircle2, Download, FolderOpen, Sparkles, X } from 'lucide-react';
import { useEditorStore } from '../store/editorStore';
import { ExportSettings } from '../types/editor';

export const ExportModal: React.FC = () => {
  const showExportModal = useEditorStore((s) => s.showExportModal);
  const setShowExportModal = useEditorStore((s) => s.setShowExportModal);
  const projectName = useEditorStore((s) => s.projectName);
  const aspectRatio = useEditorStore((s) => s.aspectRatio);
  const mediaAssets = useEditorStore((s) => s.mediaAssets);
  const tracks = useEditorStore((s) => s.tracks);
  const clips = useEditorStore((s) => s.clips);
  const getTotalDuration = useEditorStore((s) => s.getTotalDuration);
  const notify = useEditorStore((s) => s.notify);

  const [format, setFormat] = useState<ExportSettings['format']>('mp4');
  const [resolution, setResolution] = useState<ExportSettings['resolution']>('1080p');
  const [fps, setFps] = useState<ExportSettings['fps']>(30);
  const [quality, setQuality] = useState<ExportSettings['quality']>('high');
  const [codec, setCodec] = useState<ExportSettings['codec']>('libx264');
  const [includeAudio, setIncludeAudio] = useState(true);

  const [exporting, setExporting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusText, setStatusText] = useState('');
  const [completedPath, setCompletedPath] = useState<string | null>(null);

  useEffect(() => {
    if (!window.cutforge) return;
    const unsub = window.cutforge.onExportProgress((ev) => {
      setProgress(ev.percent);
      setStatusText(ev.status);
    });
    return unsub;
  }, []);

  if (!showExportModal) return null;

  const totalDur = getTotalDuration();

  const handleStartExport = async () => {
    if (clips.length === 0) {
      notify('Dışa aktarmak için zaman çizelgesinde en az bir klip olmalı.', 'info');
      return;
    }
    if (!window.cutforge) {
      notify('FFmpeg ile video dışa aktarma masaüstü (Electron) uygulamasında çalışır.', 'error');
      return;
    }

    const outputPath = await window.cutforge.saveExportDialog(projectName || 'video', format);
    if (!outputPath) return;

    setExporting(true);
    setProgress(2);
    setStatusText('FFmpeg render motoru başlatılıyor...');
    setCompletedPath(null);

    try {
      const result = await window.cutforge.exportVideo({
        project: {
          projectName,
          aspectRatio,
          fps,
          mediaAssets,
          tracks,
          clips,
          totalDuration: totalDur,
        },
        settings: {
          outputPath,
          format,
          resolution,
          fps,
          quality,
          codec,
          includeAudio,
        },
      });

      if (result.success && result.outputPath) {
        setProgress(100);
        setStatusText('Dışa aktarma tamamlandı! Filigransız 100% Pro kalite.');
        setCompletedPath(result.outputPath);
        notify('Video başarıyla dışa aktarıldı!', 'success');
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
        background: 'rgba(0, 0, 0, 0.72)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 1000,
      }}
    >
      <div
        style={{
          width: 460,
          background: '#161920',
          border: '1px solid #2b3140',
          borderRadius: 12,
          overflow: 'hidden',
          boxShadow: '0 24px 60px rgba(0,0,0,0.65)',
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: '12px 16px',
            borderBottom: '1px solid #242936',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Download size={16} color="#00d4e5" />
            <span style={{ fontWeight: 700, fontSize: 14 }}>Dışa Aktar</span>
            <span className="badge-free-pro">
              <Sparkles size={9} /> FİLİGRANSIZ 4K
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
        <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div>
              <label style={{ fontSize: 11, color: '#9aa2b1', display: 'block', marginBottom: 4 }}>Çözünürlük</label>
              <select
                className="input-dark"
                value={resolution}
                disabled={exporting}
                onChange={(e) => setResolution(e.target.value as ExportSettings['resolution'])}
              >
                <option value="480p">480p (SD)</option>
                <option value="720p">720p (HD)</option>
                <option value="1080p">1080p (Full HD)</option>
                <option value="2k">2K (QHD Pro)</option>
                <option value="4k">4K (Ultra HD Pro)</option>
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
                <option value={30}>30 FPS (Standart)</option>
                <option value={60}>60 FPS (Akıcı Pro)</option>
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
                <option value="mp4">MP4 (En Uyumlu)</option>
                <option value="mov">MOV (Yüksek Kalite)</option>
                <option value="webm">WebM (Web / Hafif)</option>
                <option value="gif">GIF (Animasyon)</option>
              </select>
            </div>

            <div>
              <label style={{ fontSize: 11, color: '#9aa2b1', display: 'block', marginBottom: 4 }}>Kalite / Bitrate</label>
              <select
                className="input-dark"
                value={quality}
                disabled={exporting}
                onChange={(e) => setQuality(e.target.value as ExportSettings['quality'])}
              >
                <option value="low">Düşük (Küçük Dosya)</option>
                <option value="medium">Orta (Dengeli)</option>
                <option value="high">Yüksek (Önerilen)</option>
                <option value="ultra">Ultra (Kayıpsıza Yakın)</option>
              </select>
            </div>
          </div>

          {(format === 'mp4' || format === 'mov') && (
            <div>
              <label style={{ fontSize: 11, color: '#9aa2b1', display: 'block', marginBottom: 4 }}>Video Kodek</label>
              <select
                className="input-dark"
                value={codec}
                disabled={exporting}
                onChange={(e) => setCodec(e.target.value as ExportSettings['codec'])}
              >
                <option value="libx264">H.264 (En Yüksek Uyumluluk / Hızlı)</option>
                <option value="libx265">H.265 HEVC (Daha Küçük Dosya / 4K Pro)</option>
              </select>
            </div>
          )}

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={includeAudio}
                disabled={exporting || format === 'gif'}
                onChange={(e) => setIncludeAudio(e.target.checked)}
              />
              <span>Sesi Dahil Et (AAC 192 kbps)</span>
            </label>
            <span style={{ fontSize: 11, color: '#8f98a8' }}>
              Süre: <strong style={{ color: '#eef0f4' }}>{totalDur.toFixed(1)} sn</strong>
            </span>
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
                padding: '8px 10px',
                borderRadius: 8,
                background: 'rgba(46, 196, 182, 0.14)',
                border: '1px solid rgba(46, 196, 182, 0.4)',
              }}
            >
              <span style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#6fffe9', fontWeight: 600 }}>
                <CheckCircle2 size={15} /> Video Hazır!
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
            padding: '12px 16px',
            borderTop: '1px solid #242936',
            display: 'flex',
            justifyContent: 'flex-end',
            gap: 8,
            background: '#12141a',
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
            {exporting ? 'İşleniyor...' : 'Dışa Aktarmayı Başlat'}
          </button>
        </div>
      </div>
    </div>
  );
};
