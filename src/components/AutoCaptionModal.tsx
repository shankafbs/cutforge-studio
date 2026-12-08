import React, { useEffect, useState } from 'react';
import { Captions, Check, FileUp, Loader2, Sparkles, X } from 'lucide-react';
import { useEditorStore } from '../store/editorStore';
import { SUBTITLE_STYLE_PRESETS } from '../utils/presets';
import { SpeechProgressEvent } from '../types/electron';

type CaptionEngineMode = 'whisper_base' | 'whisper_small' | 'whisper_turbo' | 'groq' | 'openai' | 'gemini';

function parseClientSubtitleFile(raw: string): { start: number; end: number; text: string }[] {
  const clean = raw
    .replace(/^\uFEFF/, '')
    .replace(/\r/g, '')
    .replace(/^WEBVTT[^\n]*\n+/i, '')
    .trim();
  if (!clean) return [];
  const parseTs = (ts: string) => {
    const trimmed = ts.trim().split(/\s+/)[0] || '';
    const full = trimmed.match(/(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})/);
    if (full) {
      return Number(full[1]) * 3600 + Number(full[2]) * 60 + Number(full[3]) + Number(full[4].padEnd(3, '0')) / 1000;
    }
    const short = trimmed.match(/(\d{1,2}):(\d{2})[,.](\d{1,3})/);
    if (short) {
      return Number(short[1]) * 60 + Number(short[2]) + Number(short[3].padEnd(3, '0')) / 1000;
    }
    return 0;
  };
  const blocks = clean.split(/\n\s*\n/);
  const out: { start: number; end: number; text: string }[] = [];
  for (const b of blocks) {
    const lines = b.split('\n').map((l) => l.trim()).filter(Boolean);
    const tsIdx = lines.findIndex((l) => l.includes('-->'));
    if (tsIdx === -1) continue;
    const [sStr, eStr] = lines[tsIdx].split('-->');
    const text = lines
      .slice(tsIdx + 1)
      .join(' ')
      .replace(/<[^>]+>/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!text) continue;
    const start = parseTs(sStr);
    const end = Math.max(start + 0.35, parseTs(eStr));
    out.push({ start, end, text });
  }
  return out;
}

export const AutoCaptionModal: React.FC = () => {
  const captionModalClipId = useEditorStore((s) => s.captionModalClipId);
  const setCaptionModalClipId = useEditorStore((s) => s.setCaptionModalClipId);
  const clips = useEditorStore((s) => s.clips);
  const mediaAssets = useEditorStore((s) => s.mediaAssets);
  const aiSettings = useEditorStore((s) => s.aiSettings);
  const updateAISettings = useEditorStore((s) => s.updateAISettings);
  const addCaptionsBatch = useEditorStore((s) => s.addCaptionsBatch);
  const notify = useEditorStore((s) => s.notify);

  const [selectedPresetId, setSelectedPresetId] = useState<string>('cinema_yellow');
  const [customColor, setCustomColor] = useState<string>('#ffd60a');
  const [customFontSize, setCustomFontSize] = useState<number>(48);
  const [customOpacity, setCustomOpacity] = useState<number>(100);
  const [language, setLanguage] = useState<string>('tr');
  const [engineMode, setEngineMode] = useState<CaptionEngineMode>('whisper_turbo');
  const [status, setStatus] = useState<{
    whisperAvailable: boolean;
    baseModelDownloaded: boolean;
    smallModelDownloaded: boolean;
    turboModelDownloaded?: boolean;
  } | null>(null);
  const [selectedSourceClipId, setSelectedSourceClipId] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<SpeechProgressEvent | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);

  const audioCapableClips = clips.filter(
    (c) => (c.type === 'video' || c.type === 'audio') && Boolean(c.assetId)
  );
  const effectiveClipId = selectedSourceClipId || captionModalClipId;
  const clip = effectiveClipId ? clips.find((c) => c.id === effectiveClipId) || null : null;
  const asset = clip?.assetId ? mediaAssets.find((a) => a.id === clip.assetId) || null : null;
  const preset = SUBTITLE_STYLE_PRESETS.find((p) => p.id === selectedPresetId) || SUBTITLE_STYLE_PRESETS[0];

  useEffect(() => {
    if (!captionModalClipId) return;
    setErrorText(null);
    setProgress(null);

    // If user clicked a muted video clip, check if there is an overlapping unmuted audio clip on the timeline!
    const clicked = clips.find((c) => c.id === captionModalClipId);
    if (clicked && clicked.type === 'video' && clicked.audio.muted) {
      const overlappingAudio = clips.find(
        (c) =>
          c.type === 'audio' &&
          !c.audio.muted &&
          c.assetId &&
          c.startTime < clicked.startTime + clicked.duration &&
          c.startTime + c.duration > clicked.startTime
      );
      setSelectedSourceClipId(overlappingAudio ? overlappingAudio.id : captionModalClipId);
    } else {
      setSelectedSourceClipId(captionModalClipId);
    }

    if (window.cutforge?.getSpeechStatus) {
      window.cutforge
        .getSpeechStatus()
        .then((st) => {
          setStatus(st);
          if (!st.whisperAvailable) {
            if (aiSettings.groqApiKey?.trim()) setEngineMode('groq');
            else if (aiSettings.geminiApiKey?.trim()) setEngineMode('gemini');
          } else if (st.turboModelDownloaded) {
            setEngineMode('whisper_turbo');
          } else if (st.smallModelDownloaded) {
            setEngineMode('whisper_small');
          } else if (st.baseModelDownloaded) {
            setEngineMode('whisper_base');
          } else {
            setEngineMode('whisper_turbo');
          }
        })
        .catch(() => {});
    }
  }, [captionModalClipId, aiSettings.geminiApiKey, aiSettings.groqApiKey]);

  useEffect(() => {
    if (!captionModalClipId || !window.cutforge?.onSpeechProgress) return;
    return window.cutforge.onSpeechProgress((ev) => setProgress(ev));
  }, [captionModalClipId]);

  if (!captionModalClipId || !clip) return null;

  const handleSelectPreset = (id: string) => {
    setSelectedPresetId(id);
    const p = SUBTITLE_STYLE_PRESETS.find((x) => x.id === id);
    if (p) {
      if (p.settings.color) setCustomColor(p.settings.color);
      if (p.settings.fontSize) setCustomFontSize(p.settings.fontSize);
      setCustomOpacity(Math.round((p.opacity ?? 1) * 100));
    }
  };

  const applySegmentsToTimeline = (segments: { start: number; end: number; text: string }[], label: string) => {
    addCaptionsBatch(
      segments,
      {
        ...preset.settings,
        color: customColor,
        fontSize: customFontSize,
      },
      {
        opacity: customOpacity / 100,
        yPercent: preset.yPercent,
      }
    );
    notify(`${segments.length} Türkçe altyazı (${label}) başarıyla eklendi!`, 'success');
    setCaptionModalClipId(null);
  };

  const handleImportSubtitleFile = async () => {
    try {
      let raw = '';
      let fileName = 'altyazi.srt';
      if (window.cutforge?.openSubtitleDialog) {
        const picked = await window.cutforge.openSubtitleDialog();
        if (!picked) return;
        raw = picked.content;
        fileName = picked.name;
      } else {
        const file = await new Promise<File | null>((resolve) => {
          const inp = document.createElement('input');
          inp.type = 'file';
          inp.accept = '.srt,.vtt';
          inp.onchange = () => resolve(inp.files?.[0] || null);
          inp.click();
        });
        if (!file) return;
        fileName = file.name;
        raw = await file.text();
      }
      const parsed = parseClientSubtitleFile(raw);
      if (parsed.length === 0) {
        setErrorText('Seçilen .SRT / .VTT dosyasında geçerli zaman damgalı altyazı bulunamadı.');
        return;
      }
      const shifted = parsed.map((s) => ({
        start: clip.startTime + s.start,
        end: clip.startTime + s.end,
        text: s.text,
      }));
      applySegmentsToTimeline(shifted, fileName);
    } catch (err) {
      setErrorText(`Altyazı dosyası okunamadı: ${String(err)}`);
    }
  };

  const handleGenerate = async (overrideEngine?: CaptionEngineMode) => {
    const activeEngine = overrideEngine || engineMode;
    if (overrideEngine) setEngineMode(overrideEngine);

    if (!asset?.filePath) {
      setErrorText('Bu klipte çözümlenecek ses/video dosyası bulunamadı.');
      return;
    }
    if (!window.cutforge?.transcribeClip) {
      setErrorText('Otomatik konuşma algılama yalnızca masaüstü (Electron) uygulamasında çalışır.');
      return;
    }
    if (activeEngine === 'gemini' && !aiSettings.geminiApiKey?.trim()) {
      setErrorText('Gemini bulut modu için aşağıya veya AI sekmesine Gemini API anahtarı girin.');
      return;
    }
    if (activeEngine === 'groq' && !aiSettings.groqApiKey?.trim()) {
      setErrorText('Groq Whisper (ücretsiz ultra hızlı) için aşağıya Groq API anahtarı girin (console.groq.com).');
      return;
    }
    if (activeEngine === 'openai' && !aiSettings.openaiApiKey?.trim()) {
      setErrorText('OpenAI Whisper için aşağıya OpenAI API anahtarı girin.');
      return;
    }

    setRunning(true);
    setErrorText(null);
    setProgress({ stage: 'extracting', percent: 5, message: 'Başlatılıyor...' });

    try {
      const provider =
        activeEngine === 'gemini'
          ? 'gemini'
          : activeEngine === 'groq'
          ? 'groq'
          : activeEngine === 'openai'
          ? 'openai'
          : 'whisper';
      const model =
        activeEngine === 'whisper_turbo' ? 'turbo' : activeEngine === 'whisper_small' ? 'small' : 'base';

      const res = await window.cutforge.transcribeClip({
        filePath: asset.filePath,
        sourceStart: clip.sourceStart,
        clipDuration: clip.duration,
        clipStartTime: clip.startTime,
        speed: clip.speed,
        language,
        model,
        provider,
        geminiApiKey: aiSettings.geminiApiKey,
        geminiModel: aiSettings.geminiModel,
        groqApiKey: aiSettings.groqApiKey,
        openaiApiKey: aiSettings.openaiApiKey,
      });

      if (!res.segments || res.segments.length === 0) {
        setErrorText(
          res.diagnostic ||
            'Videoda algılanabilir konuşma bulunamadı. Sesin kapalı olmadığından ve konuşma içerdiğinden emin olun.'
        );
        setRunning(false);
        return;
      }

      applySegmentsToTimeline(res.segments, res.engine);
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : String(err));
    } finally {
      setRunning(false);
    }
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(6, 8, 12, 0.78)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 3200,
      }}
    >
      <div
        style={{
          width: 540,
          maxWidth: '94vw',
          maxHeight: '90vh',
          background: '#14171f',
          border: '1px solid #2b3242',
          borderRadius: 14,
          boxShadow: '0 24px 64px rgba(0, 0, 0, 0.78)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: '13px 16px',
            borderBottom: '1px solid #222734',
            background: '#181c26',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <div
              style={{
                width: 30,
                height: 30,
                borderRadius: 8,
                background: 'linear-gradient(135deg, #ffd60a, #00d4e5)',
                color: '#081116',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Captions size={17} />
            </div>
            <div>
              <div style={{ fontSize: 14, fontWeight: 700, color: '#eef1f6' }}>
                Otomatik Altyazı Oluştur (Türkçe AI)
              </div>
              <div style={{ fontSize: 11, color: '#8d96a8' }}>
                Klip: {clip.name} • {clip.duration.toFixed(1)} sn
              </div>
            </div>
          </div>
          <button
            type="button"
            className="btn-icon"
            disabled={running}
            onClick={() => setCaptionModalClipId(null)}
          >
            <X size={15} />
          </button>
        </div>

        {/* Body */}
        <div style={{ padding: 16, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 14 }}>
          {/* Popular Cinema & Social Subtitle Presets */}
          <div>
            <div style={{ fontSize: 11.5, fontWeight: 700, color: '#d4dae6', marginBottom: 7 }}>
              Popüler Altyazı Stili Seçin
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 7 }}>
              {SUBTITLE_STYLE_PRESETS.map((sp) => {
                const active = selectedPresetId === sp.id;
                return (
                  <button
                    key={sp.id}
                    type="button"
                    disabled={running}
                    onClick={() => handleSelectPreset(sp.id)}
                    style={{
                      background: sp.swatchBg,
                      border: active ? '2px solid #00d4e5' : '1px solid #2b3140',
                      borderRadius: 9,
                      padding: '10px 8px',
                      cursor: 'pointer',
                      textAlign: 'center',
                      position: 'relative',
                    }}
                  >
                    {active && (
                      <span
                        style={{
                          position: 'absolute',
                          top: 5,
                          right: 5,
                          width: 16,
                          height: 16,
                          borderRadius: '50%',
                          background: '#00d4e5',
                          color: '#071318',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <Check size={10} />
                      </span>
                    )}
                    <div
                      style={{
                        fontSize: 13,
                        fontWeight: 800,
                        color: sp.swatchColor,
                        textShadow: '0 1px 4px rgba(0,0,0,0.9)',
                        marginBottom: 3,
                      }}
                    >
                      Örnek Altyazı
                    </div>
                    <div style={{ fontSize: 10.5, fontWeight: 700, color: '#e2e6ee' }}>{sp.name}</div>
                    <div style={{ fontSize: 9.5, color: '#8f98a8', marginTop: 1 }}>{sp.description}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Color, Size, Opacity Quick Controls */}
          <div
            className="panel-card"
            style={{ display: 'grid', gridTemplateColumns: '88px 1fr 1fr', gap: 12, alignItems: 'center' }}
          >
            <div>
              <label style={{ fontSize: 10.5, color: '#9aa2b1', display: 'block', marginBottom: 4 }}>Altyazı Rengi</label>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <input
                  type="color"
                  value={customColor}
                  disabled={running}
                  onChange={(e) => setCustomColor(e.target.value)}
                  style={{ width: 36, height: 26, border: 'none', background: 'transparent', cursor: 'pointer' }}
                />
                <span style={{ fontSize: 10, fontFamily: 'monospace', color: '#c4ccd9' }}>{customColor}</span>
              </div>
            </div>
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5, marginBottom: 4 }}>
                <span style={{ color: '#9aa2b1' }}>Yazı Boyutu</span>
                <span style={{ color: '#00d4e5', fontFamily: 'monospace', fontWeight: 700 }}>{customFontSize}px</span>
              </div>
              <input
                type="range"
                min={24}
                max={96}
                value={customFontSize}
                disabled={running}
                onChange={(e) => setCustomFontSize(Number(e.target.value))}
                style={{ width: '100%' }}
              />
            </div>
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5, marginBottom: 4 }}>
                <span style={{ color: '#9aa2b1' }}>Opaklık</span>
                <span style={{ color: '#00d4e5', fontFamily: 'monospace', fontWeight: 700 }}>{customOpacity}%</span>
              </div>
              <input
                type="range"
                min={20}
                max={100}
                value={customOpacity}
                disabled={running}
                onChange={(e) => setCustomOpacity(Number(e.target.value))}
                style={{ width: '100%' }}
              />
            </div>
          </div>

          {/* Audio Source Clip Selector (helpful when speech is on a separate audio track!) */}
          {audioCapableClips.length > 1 && (
            <div>
              <label style={{ fontSize: 11, color: '#9aa2b1', display: 'block', marginBottom: 4 }}>
                Konuşmanın Alınacağı Ses / Video Klibi
              </label>
              <select
                className="input-dark"
                value={clip.id}
                disabled={running}
                onChange={(e) => {
                  setSelectedSourceClipId(e.target.value);
                  setErrorText(null);
                }}
              >
                {audioCapableClips.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.type === 'audio' ? '🎵 Ses: ' : '🎬 Video: '}
                    {c.name} ({c.startTime.toFixed(1)}s – {(c.startTime + c.duration).toFixed(1)}s)
                    {c.audio.muted ? ' [Sessiz]' : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Language & AI Engine */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.6fr', gap: 10 }}>
            <div>
              <label style={{ fontSize: 11, color: '#9aa2b1', display: 'block', marginBottom: 4 }}>Konuşma Dili</label>
              <select
                className="input-dark"
                value={language}
                disabled={running}
                onChange={(e) => setLanguage(e.target.value)}
              >
                <option value="tr">Türkçe (Önerilen)</option>
                <option value="auto">Otomatik Algıla</option>
                <option value="en">İngilizce</option>
                <option value="de">Almanca</option>
                <option value="fr">Fransızca</option>
                <option value="ar">Arapça</option>
              </select>
            </div>
            <div>
              <label style={{ fontSize: 11, color: '#9aa2b1', display: 'block', marginBottom: 4 }}>Konuşma Algılama Motoru</label>
              <select
                className="input-dark"
                value={engineMode}
                disabled={running}
                onChange={(e) => {
                  setEngineMode(e.target.value as CaptionEngineMode);
                  setErrorText(null);
                }}
              >
                <option value="whisper_turbo">
                  ★ Whisper Large-v3-Turbo — En Doğru Türkçe (Çevrimdışı) {status?.turboModelDownloaded ? '(✓ Hazır)' : '(547 MB)'}
                </option>
                <option value="whisper_small">
                  Whisper Small — Stüdyo Türkçe (Çevrimdışı) {status?.smallModelDownloaded ? '(✓ Hazır)' : '(466 MB)'}
                </option>
                <option value="whisper_base">
                  Whisper Base — Hafif & Hızlı (Çevrimdışı) {status?.baseModelDownloaded ? '(✓ Hazır)' : '(141 MB)'}
                </option>
                <option value="groq">
                  ⚡ Groq Whisper Large-v3-Turbo — Ücretsiz Bulut (~2 sn) {aiSettings.groqApiKey ? '(✓ API Bağlı)' : '(Ücretsiz Anahtar)'}
                </option>
                <option value="openai">
                  OpenAI Whisper-1 — Bulut API {aiSettings.openaiApiKey ? '(✓ API Bağlı)' : '(API Gerekir)'}
                </option>
                <option value="gemini">
                  Gemini AI Bulut — Çok Dilli {aiSettings.geminiApiKey ? '(✓ API Bağlı)' : '(API Gerekir)'}
                </option>
              </select>
            </div>
          </div>

          {/* Inline Cloud API Key Input when Groq / OpenAI / Gemini selected */}
          {engineMode === 'groq' && (
            <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              <label style={{ fontSize: 10.5, color: '#bfeff4', fontWeight: 600 }}>
                Groq API Anahtarı (console.groq.com adresinden ücretsiz alınır — saniyeler içinde Türkçe çözer)
              </label>
              <input
                type="password"
                className="input-dark"
                placeholder="gsk_..."
                value={aiSettings.groqApiKey || ''}
                disabled={running}
                onChange={(e) => updateAISettings({ groqApiKey: e.target.value })}
              />
            </div>
          )}
          {engineMode === 'openai' && (
            <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              <label style={{ fontSize: 10.5, color: '#bfeff4', fontWeight: 600 }}>OpenAI API Anahtarı</label>
              <input
                type="password"
                className="input-dark"
                placeholder="sk-..."
                value={aiSettings.openaiApiKey || ''}
                disabled={running}
                onChange={(e) => updateAISettings({ openaiApiKey: e.target.value })}
              />
            </div>
          )}
          {engineMode === 'gemini' && (
            <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              <label style={{ fontSize: 10.5, color: '#bfeff4', fontWeight: 600 }}>Google Gemini API Anahtarı</label>
              <input
                type="password"
                className="input-dark"
                placeholder="AIza..."
                value={aiSettings.geminiApiKey || ''}
                disabled={running}
                onChange={(e) => updateAISettings({ geminiApiKey: e.target.value })}
              />
            </div>
          )}

          {/* Progress Bar */}
          {progress && (
            <div
              style={{
                background: '#0f1219',
                border: '1px solid #253042',
                borderRadius: 9,
                padding: '10px 12px',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginBottom: 6 }}>
                <span style={{ color: '#bfeff4', display: 'flex', alignItems: 'center', gap: 6 }}>
                  {running && <Loader2 size={13} className="spin" />}
                  {progress.message}
                </span>
                <span style={{ color: '#00d4e5', fontFamily: 'monospace', fontWeight: 700 }}>{progress.percent}%</span>
              </div>
              <div style={{ height: 6, background: '#1d2433', borderRadius: 99, overflow: 'hidden' }}>
                <div
                  style={{
                    width: `${progress.percent}%`,
                    height: '100%',
                    background: 'linear-gradient(90deg, #00d4e5, #ffd60a)',
                    transition: 'width 0.2s ease',
                  }}
                />
              </div>
            </div>
          )}

          {errorText && (
            <div
              style={{
                background: '#33161d',
                border: '1px solid #ef4444',
                borderRadius: 8,
                padding: '9px 11px',
                fontSize: 11.5,
                color: '#fecaca',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div>{errorText}</div>
              {(engineMode === 'whisper_base' || engineMode === 'whisper_small') && !running && (
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{
                      fontSize: 11,
                      padding: '5px 10px',
                      borderColor: '#ffd60a',
                      color: '#ffd60a',
                      background: 'rgba(255, 214, 10, 0.12)',
                    }}
                    onClick={() => handleGenerate('whisper_turbo')}
                  >
                    <Sparkles size={12} /> Whisper Large-v3-Turbo ile Dene
                  </button>
                  {engineMode === 'whisper_base' && (
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ fontSize: 11, padding: '5px 10px' }}
                      onClick={() => handleGenerate('whisper_small')}
                    >
                      Whisper Small ile Dene
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div
          style={{
            padding: '12px 16px',
            borderTop: '1px solid #222734',
            background: '#181c26',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
          }}
        >
          <button
            type="button"
            className="btn-secondary"
            disabled={running}
            onClick={handleImportSubtitleFile}
            title="Hazır .SRT veya .VTT altyazı dosyasını seçili stille zaman çizelgesine ekle"
            style={{ fontSize: 11, padding: '6px 10px' }}
          >
            <FileUp size={13} /> .SRT / .VTT İçe Aktar
          </button>
          <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
            <button
              type="button"
              className="btn-secondary"
              disabled={running}
              onClick={() => setCaptionModalClipId(null)}
            >
              İptal
            </button>
            <button
              type="button"
              className="btn-primary"
              disabled={running}
              onClick={() => handleGenerate()}
              style={{ minWidth: 165 }}
            >
              {running ? <Loader2 size={14} className="spin" /> : <Sparkles size={14} />}
              {running ? 'Algılanıyor...' : 'Altyazı Oluştur'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
