import React, { useEffect, useState } from 'react';
import {
  Bot,
  Captions,
  Eraser,
  Mic,
  Scissors,
  Send,
  Settings2,
  Sparkles,
  Volume2,
  Wand2,
} from 'lucide-react';
import { useEditorStore } from '../store/editorStore';
import { createId } from '../utils/format';

type AISubTab = 'captions' | 'silence' | 'bg' | 'tts' | 'assistant';

export const AIPanel: React.FC = () => {
  const [subTab, setSubTab] = useState<AISubTab>('captions');

  const clips = useEditorStore((s) => s.clips);
  const mediaAssets = useEditorStore((s) => s.mediaAssets);
  const selectedClipId = useEditorStore((s) => s.selectedClipId);
  const aiSettings = useEditorStore((s) => s.aiSettings);

  const updateAISettings = useEditorStore((s) => s.updateAISettings);
  const addCaptionsBatch = useEditorStore((s) => s.addCaptionsBatch);
  const applySilenceCutToClip = useEditorStore((s) => s.applySilenceCutToClip);
  const updateClip = useEditorStore((s) => s.updateClip);
  const addMediaAssets = useEditorStore((s) => s.addMediaAssets);
  const addAssetToTimeline = useEditorStore((s) => s.addAssetToTimeline);
  const notify = useEditorStore((s) => s.notify);

  const selectedClip = clips.find((c) => c.id === selectedClipId) || null;
  const selectedAsset = selectedClip?.assetId
    ? mediaAssets.find((a) => a.id === selectedClip.assetId) || null
    : null;

  // Silence Remover state
  const [noiseDb, setNoiseDb] = useState(-35);
  const [minSilenceSec, setMinSilenceSec] = useState(0.45);
  const [silenceLoading, setSilenceLoading] = useState(false);

  // Auto Captions state
  const [captionScript, setCaptionScript] = useState('');
  const [captionWordsPerLine, setCaptionWordsPerLine] = useState(4);
  const [captionStyle, setCaptionStyle] = useState<'karaoke' | 'cinema' | 'box'>('karaoke');
  const [dictating, setDictating] = useState(false);

  // TTS state
  const [ttsText, setTtsText] = useState('Merhaba! CutForge Studio ile profesyonel videolarınızı ücretsiz oluşturun.');
  const [ttsVoices, setTtsVoices] = useState<string[]>([]);
  const [ttsVoice, setTtsVoice] = useState('');
  const [ttsRate, setTtsRate] = useState(0);
  const [ttsLoading, setTtsLoading] = useState(false);

  // AI Assistant state
  const [showApiConfig, setShowApiConfig] = useState(false);
  const [prompt, setPrompt] = useState('');
  const [aiResponse, setAiResponse] = useState('');
  const [aiLoading, setAiLoading] = useState(false);

  useEffect(() => {
    if (window.cutforge) {
      window.cutforge.listVoices().then((voices) => {
        setTtsVoices(voices);
        if (voices.length > 0 && !ttsVoice) setTtsVoice(voices[0]);
      }).catch(() => {});
    }
  }, []);

  // 1. Smart Silence Cut (FFmpeg silencedetect)
  const handleRunSilenceCut = async () => {
    if (!selectedClip || !selectedAsset) {
      notify('Önce zaman çizelgesinden ses içeren bir video veya ses klibi seçin.', 'info');
      return;
    }
    if (!window.cutforge) {
      notify('Sessizlik analizi masaüstü (Electron) modunda FFmpeg ile çalışır.', 'error');
      return;
    }
    setSilenceLoading(true);
    try {
      const intervals = await window.cutforge.detectSilence(selectedAsset.filePath, noiseDb, minSilenceSec);
      if (intervals.length === 0) {
        notify('Bu eşik değerinde sessizlik tespit edilmedi. Eşik (dB) değerini yükseltmeyi deneyin.', 'info');
      } else {
        applySilenceCutToClip(selectedClip.id, intervals);
      }
    } catch (err) {
      notify(`Sessizlik analizi hatası: ${String(err)}`, 'error');
    } finally {
      setSilenceLoading(false);
    }
  };

  // 2. Auto Captions generator (Timed Karaoke chunks)
  const handleGenerateCaptions = () => {
    const raw = captionScript.trim();
    if (!raw) {
      notify('Altyazıya dönüştürmek için metin girin veya dikte edin.', 'info');
      return;
    }

    const baseStart = selectedClip ? selectedClip.startTime : useEditorStore.getState().currentTime;
    const totalDur = selectedClip ? selectedClip.duration : Math.max(4, raw.split(/\s+/).length * 0.45);

    const words = raw.split(/\s+/).filter(Boolean);
    const chunks: string[] = [];
    for (let i = 0; i < words.length; i += captionWordsPerLine) {
      chunks.push(words.slice(i, i + captionWordsPerLine).join(' '));
    }

    const chunkDur = totalDur / Math.max(1, chunks.length);
    const items = chunks.map((text, idx) => ({
      start: baseStart + idx * chunkDur,
      end: baseStart + (idx + 1) * chunkDur,
      text,
    }));

    const styleMap = {
      karaoke: {
        color: '#ffffff',
        karaokeHighlightColor: '#ffe600',
        animation: 'karaoke' as const,
        strokeWidth: 7,
        backgroundOpacity: 0,
      },
      cinema: {
        color: '#ffd166',
        animation: 'fade' as const,
        strokeWidth: 4,
        backgroundOpacity: 0,
      },
      box: {
        color: '#ffffff',
        animation: 'pop' as const,
        strokeWidth: 0,
        backgroundColor: '#000000',
        backgroundOpacity: 0.78,
      },
    };

    addCaptionsBatch(items, styleMap[captionStyle]);
    notify(`${items.length} adet senkronize altyazı klibi eklendi!`, 'success');
  };

  const handleVoiceDictate = () => {
    const SpeechRec = (window as unknown as { SpeechRecognition?: new () => any; webkitSpeechRecognition?: new () => any }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => any }).webkitSpeechRecognition;
    if (!SpeechRec) {
      notify('Tarayıcı ses tanıma bu ortamda desteklenmiyor. Metni yapıştırabilir veya AI Asistanı kullanabilirsiniz.', 'info');
      return;
    }
    const rec = new SpeechRec();
    rec.lang = 'tr-TR';
    rec.continuous = false;
    rec.interimResults = false;
    setDictating(true);
    rec.onresult = (ev: any) => {
      const transcript = ev.results?.[0]?.[0]?.transcript || '';
      if (transcript) {
        setCaptionScript((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
      setDictating(false);
    };
    rec.onerror = () => {
      setDictating(false);
      notify('Mikrofon erişimi veya ses tanıma başarısız oldu.', 'error');
    };
    rec.onend = () => setDictating(false);
    rec.start();
  };

  const handleImportSRT = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.srt,.vtt';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      const raw = await file.text();
      const blocks = raw.replace(/\r/g, '').trim().split(/\n\s*\n/);
      const parseTs = (ts: string) => {
        const m = ts.trim().match(/(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})/);
        if (!m) return 0;
        return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4].padEnd(3, '0')) / 1000;
      };
      const items: { start: number; end: number; text: string }[] = [];
      for (const b of blocks) {
        const lines = b.split('\n').map((l) => l.trim()).filter(Boolean);
        const tsIdx = lines.findIndex((l) => l.includes('-->'));
        if (tsIdx === -1) continue;
        const [sStr, eStr] = lines[tsIdx].split('-->');
        const text = lines.slice(tsIdx + 1).join(' ').replace(/<[^>]+>/g, '').trim();
        if (text) {
          items.push({ start: parseTs(sStr), end: Math.max(parseTs(sStr) + 0.4, parseTs(eStr)), text });
        }
      }
      if (items.length === 0) {
        notify('Geçerli SRT/VTT altyazı satırı bulunamadı.', 'error');
        return;
      }
      addCaptionsBatch(items, {
        color: '#ffffff',
        karaokeHighlightColor: '#ffe600',
        animation: captionStyle === 'karaoke' ? 'karaoke' : captionStyle === 'cinema' ? 'fade' : 'pop',
      });
      notify(`${items.length} altyazı satırı (.srt/.vtt) içe aktarıldı!`, 'success');
    };
    input.click();
  };

  // 3. Offline TTS (Windows SAPI -> WAV -> Timeline)
  const handleGenerateTTS = async () => {
    const text = ttsText.trim();
    if (!text) return;
    if (!window.cutforge) {
      notify('Ses dosyası üretimi masaüstü (Electron) modunda çalışır.', 'error');
      return;
    }
    setTtsLoading(true);
    try {
      const probed = await window.cutforge.generateTTS(text, ttsVoice, ttsRate);
      const asset = {
        id: createId('tts'),
        ...probed,
      };
      addMediaAssets([asset]);
      addAssetToTimeline(asset, useEditorStore.getState().currentTime);
      notify('Seslendirme oluşturuldu ve zaman çizelgesine eklendi!', 'success');
    } catch (err) {
      notify(`Seslendirme oluşturulamadı: ${String(err)}`, 'error');
    } finally {
      setTtsLoading(false);
    }
  };

  // 4. AI Assistant (Gemini API or Local Ollama)
  const handleAskAI = async (customPrompt?: string) => {
    const userMsg = (customPrompt ?? prompt).trim();
    if (!userMsg) return;
    setAiLoading(true);
    setAiResponse('');

    const systemContext =
      'Sen CutForge Studio video düzenleyici içindeki Türkçe video kurgu ve içerik asistanısın. Kısa, vurucu ve doğrudan kullanılabilir yanıtlar ver.';

    try {
      if (aiSettings.provider === 'gemini') {
        if (!aiSettings.geminiApiKey.trim()) {
          setShowApiConfig(true);
          notify('Gemini API anahtarınızı girin veya Yerel Ollama seçeneğine geçin.', 'info');
          setAiLoading(false);
          return;
        }
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
          aiSettings.geminiModel || 'gemini-2.5-flash'
        )}:generateContent?key=${encodeURIComponent(aiSettings.geminiApiKey.trim())}`;

        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: `${systemContext}\n\nİstek: ${userMsg}` }] }],
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error?.message || `HTTP ${res.status}`);
        const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || 'Yanıt alınamadı.';
        setAiResponse(text);
      } else {
        const res = await fetch(`${aiSettings.ollamaUrl.replace(/\/$/, '')}/api/generate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: aiSettings.ollamaModel || 'llama3.2',
            prompt: `${systemContext}\n\nİstek: ${userMsg}`,
            stream: false,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
        setAiResponse(data.response || 'Yanıt alınamadı.');
      }
    } catch (err) {
      notify(`AI bağlantı hatası: ${String(err)}`, 'error');
    } finally {
      setAiLoading(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, height: '100%' }}>
      {/* Sub-navigation pills */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 4 }}>
        {[
          { id: 'captions', label: 'Altyazı', icon: Captions },
          { id: 'silence', label: 'Sessizlik', icon: Scissors },
          { id: 'bg', label: 'Arka Plan', icon: Eraser },
          { id: 'tts', label: 'Seslendir', icon: Volume2 },
          { id: 'assistant', label: 'Asistan', icon: Bot },
        ].map((item) => {
          const Icon = item.icon;
          const active = subTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setSubTab(item.id as AISubTab)}
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 3,
                padding: '6px 2px',
                borderRadius: 7,
                border: active ? '1px solid var(--accent)' : '1px solid var(--border-subtle)',
                background: active ? 'var(--accent-soft)' : 'var(--bg-panel-elevated)',
                color: active ? 'var(--accent)' : 'var(--text-secondary)',
                cursor: 'pointer',
                fontSize: 10,
                fontWeight: 600,
              }}
            >
              <Icon size={14} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* 1. AUTO CAPTIONS (1-Click Turkish Speech-to-Text + Manual/SRT) */}
      {subTab === 'captions' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
          <div
            className="panel-card"
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
              background: 'linear-gradient(145deg, var(--accent-soft), rgba(255,214,10,0.08))',
              border: '1px solid var(--accent-border)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontWeight: 700, fontSize: 12, display: 'flex', alignItems: 'center', gap: 5, color: '#eef2f8' }}>
                <Captions size={14} color="#ffd60a" /> Videodan Otomatik Türkçe Altyazı
              </span>
              <span className="badge-free-pro">WHISPER AI</span>
            </div>
            <p style={{ color: '#b7c2d4', fontSize: 11, lineHeight: 1.45, margin: 0 }}>
              Videodaki konuşmayı tek tıkla otomatik Türkçe olarak algılar; <strong>Sinema Sarısı</strong>, <strong>Sinema Beyazı</strong> veya <strong>Viral Karaoke</strong> stilleriyle zaman çizelgesine ekler.
            </p>
            <button
              type="button"
              className="btn-primary"
              style={{ width: '100%', padding: '8px 10px', fontSize: 11.5 }}
              onClick={() => {
                const st = useEditorStore.getState();
                const hasMedia = st.clips.some((c) => c.type === 'video' || c.type === 'audio');
                if (!hasMedia) {
                  notify('Önce zaman çizelgesine konuşma içeren bir video veya ses ekleyin.', 'info');
                  return;
                }
                st.setCaptionModalClipId('__ALL_TIMELINE__');
              }}
            >
              <Sparkles size={14} /> Tüm Zaman Çizelgesi İçin Altyazı Oluştur
            </button>
          </div>

          <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontWeight: 700, fontSize: 11.5, display: 'flex', alignItems: 'center', gap: 5 }}>
                <Captions size={13} color="var(--accent)" /> Manuel Metin / .SRT Altyazı
              </span>
              <button className="btn-secondary" style={{ padding: '3px 8px', fontSize: 11 }} onClick={handleVoiceDictate}>
                <Mic size={12} color={dictating ? '#ff4d6d' : 'var(--accent)'} />
                {dictating ? 'Dinliyor...' : 'Dikte Et'}
              </button>
            </div>
            <textarea
              className="input-dark"
              rows={3}
              placeholder="İsterseniz metni buraya yapıştırıp klibe dağıtabilir veya .SRT dosyası yükleyebilirsiniz..."
              value={captionScript}
              onChange={(e) => setCaptionScript(e.target.value)}
              style={{ resize: 'vertical', fontFamily: 'inherit' }}
            />
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <div style={{ flex: 1 }}>
              <label style={{ fontSize: 10, color: 'var(--text-secondary)', display: 'block', marginBottom: 3 }}>
                Satır Başı Kelime ({captionWordsPerLine})
              </label>
              <input
                type="range"
                min={2}
                max={8}
                value={captionWordsPerLine}
                onChange={(e) => setCaptionWordsPerLine(Number(e.target.value))}
                style={{ width: '100%' }}
              />
            </div>
            <div style={{ flex: 1 }}>
              <label style={{ fontSize: 10, color: 'var(--text-secondary)', display: 'block', marginBottom: 3 }}>Stil</label>
              <select
                className="input-dark"
                value={captionStyle}
                onChange={(e) => setCaptionStyle(e.target.value as 'karaoke' | 'cinema' | 'box')}
              >
                <option value="karaoke">Viral Karaoke</option>
                <option value="cinema">Sinema Sarısı</option>
                <option value="box">Kutu Altyazı</option>
              </select>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button className="btn-ai" style={{ flex: 1 }} onClick={handleGenerateCaptions}>
              <Sparkles size={14} /> Altyazı Oluştur
            </button>
            <button className="btn-secondary" style={{ fontSize: 11 }} onClick={handleImportSRT}>
              .SRT İçe Aktar
            </button>
          </div>
          </div>
        </div>
      )}

      {/* 2. SMART SILENCE REMOVER */}
      {subTab === 'silence' && (
        <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ fontWeight: 700, fontSize: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
            <Scissors size={14} color="var(--accent)" /> Akıllı Sessizlik Kesici (FFmpeg)
          </div>
          <p style={{ color: 'var(--text-secondary)', fontSize: 11, lineHeight: 1.45 }}>
            Konuşma aralarındaki boşlukları ve nefes duraklamalarını otomatik analiz edip tek tıkla keser. YouTube ve Reels kurgusunu 10 kat hızlandırır!
          </p>

          <div style={{ fontSize: 11, padding: '6px 8px', borderRadius: 6, background: 'var(--bg-topbar)', border: '1px solid #252a34' }}>
            Seçili Klip:{' '}
            <strong style={{ color: selectedClip ? 'var(--accent)' : '#ff6b6b' }}>
              {selectedClip ? selectedClip.name : 'Seçili klip yok'}
            </strong>
          </div>

          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginBottom: 4 }}>
              <span style={{ color: 'var(--text-secondary)' }}>Sessizlik Eşiği</span>
              <span style={{ color: 'var(--accent)', fontWeight: 600 }}>{noiseDb} dB</span>
            </div>
            <input
              type="range"
              min={-55}
              max={-15}
              value={noiseDb}
              onChange={(e) => setNoiseDb(Number(e.target.value))}
              style={{ width: '100%' }}
            />
          </div>

          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginBottom: 4 }}>
              <span style={{ color: 'var(--text-secondary)' }}>Min. Sessizlik Süresi</span>
              <span style={{ color: 'var(--accent)', fontWeight: 600 }}>{minSilenceSec.toFixed(2)} sn</span>
            </div>
            <input
              type="range"
              min={0.2}
              max={2.0}
              step={0.05}
              value={minSilenceSec}
              onChange={(e) => setMinSilenceSec(Number(e.target.value))}
              style={{ width: '100%' }}
            />
          </div>

          <button className="btn-ai" disabled={silenceLoading || !selectedClip} onClick={handleRunSilenceCut}>
            <Wand2 size={14} />
            {silenceLoading ? 'Ses Analiz Ediliyor...' : 'Sessizlikleri Otomatik Kes'}
          </button>
        </div>
      )}

      {/* 3. AI BACKGROUND REMOVAL & CHROMA KEY */}
      {subTab === 'bg' && (
        <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ fontWeight: 700, fontSize: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
            <Eraser size={14} color="var(--accent)" /> Arka Plan Silme & Green Screen
          </div>
          {!selectedClip || (selectedClip.type !== 'video' && selectedClip.type !== 'image') ? (
            <p style={{ color: 'var(--text-secondary)', fontSize: 11 }}>
              Arka plan kaldırmak için zaman çizelgesinden bir video veya görsel klibi seçin.
            </p>
          ) : (
            <>
              <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer' }}>
                <span>AI Otomatik Arka Plan Silme</span>
                <input
                  type="checkbox"
                  checked={selectedClip.aiBackground.enabled}
                  onChange={(e) =>
                    updateClip(selectedClip.id, (c) => ({
                      ...c,
                      aiBackground: { ...c.aiBackground, enabled: e.target.checked },
                    }))
                  }
                />
              </label>

              {selectedClip.aiBackground.enabled && (
                <>
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginBottom: 3 }}>
                      <span style={{ color: 'var(--text-secondary)' }}>Hassasiyet</span>
                      <span>{selectedClip.aiBackground.threshold}%</span>
                    </div>
                    <input
                      type="range"
                      min={5}
                      max={100}
                      value={selectedClip.aiBackground.threshold}
                      onChange={(e) =>
                        updateClip(selectedClip.id, (c) => ({
                          ...c,
                          aiBackground: { ...c.aiBackground, threshold: Number(e.target.value) },
                        }))
                      }
                      style={{ width: '100%' }}
                    />
                  </div>
                  <select
                    className="input-dark"
                    value={selectedClip.aiBackground.mode}
                    onChange={(e) =>
                      updateClip(selectedClip.id, (c) => ({
                        ...c,
                        aiBackground: { ...c.aiBackground, mode: e.target.value as 'remove' | 'blur' | 'color' },
                      }))
                    }
                  >
                    <option value="remove">Şeffaf Yap (Arka Planı Kaldır)</option>
                    <option value="blur">Arka Planı Bulanıklaştır (Portre)</option>
                    <option value="color">Düz Renk ile Değiştir</option>
                  </select>
                </>
              )}

              <div style={{ height: 1, background: 'var(--border-subtle)' }} />

              <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer' }}>
                <span>Chroma Key (Yeşil Perde)</span>
                <input
                  type="checkbox"
                  checked={selectedClip.chromaKey.enabled}
                  onChange={(e) =>
                    updateClip(selectedClip.id, (c) => ({
                      ...c,
                      chromaKey: { ...c.chromaKey, enabled: e.target.checked },
                    }))
                  }
                />
              </label>

              {selectedClip.chromaKey.enabled && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span style={{ color: 'var(--text-secondary)' }}>Anahtar Renk</span>
                    <input
                      type="color"
                      value={selectedClip.chromaKey.color}
                      onChange={(e) =>
                        updateClip(selectedClip.id, (c) => ({
                          ...c,
                          chromaKey: { ...c.chromaKey, color: e.target.value },
                        }))
                      }
                    />
                  </div>
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11 }}>
                      <span style={{ color: 'var(--text-secondary)' }}>Benzerlik</span>
                      <span>{selectedClip.chromaKey.similarity}%</span>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={100}
                      value={selectedClip.chromaKey.similarity}
                      onChange={(e) =>
                        updateClip(selectedClip.id, (c) => ({
                          ...c,
                          chromaKey: { ...c.chromaKey, similarity: Number(e.target.value) },
                        }))
                      }
                      style={{ width: '100%' }}
                    />
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* 4. OFFLINE TTS */}
      {subTab === 'tts' && (
        <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
          <div style={{ fontWeight: 700, fontSize: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
            <Volume2 size={14} color="var(--accent)" /> Metinden Sese (Çevrimdışı TTS)
          </div>
          <textarea
            className="input-dark"
            rows={4}
            value={ttsText}
            onChange={(e) => setTtsText(e.target.value)}
            placeholder="Seslendirilecek metni yazın..."
          />
          {ttsVoices.length > 0 && (
            <div>
              <label style={{ fontSize: 10, color: 'var(--text-secondary)', display: 'block', marginBottom: 3 }}>Ses Seçimi</label>
              <select className="input-dark" value={ttsVoice} onChange={(e) => setTtsVoice(e.target.value)}>
                {ttsVoices.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginBottom: 3 }}>
              <span style={{ color: 'var(--text-secondary)' }}>Konuşma Hızı</span>
              <span>{ttsRate >= 0 ? `+${ttsRate}` : ttsRate}</span>
            </div>
            <input
              type="range"
              min={-5}
              max={5}
              value={ttsRate}
              onChange={(e) => setTtsRate(Number(e.target.value))}
              style={{ width: '100%' }}
            />
          </div>
          <button className="btn-ai" disabled={ttsLoading} onClick={handleGenerateTTS}>
            <Volume2 size={14} />
            {ttsLoading ? 'Ses Üretiliyor...' : 'Seslendir ve Zaman Çizelgesine Ekle'}
          </button>
        </div>
      )}

      {/* 5. AI ASSISTANT (GEMINI / OLLAMA) */}
      {subTab === 'assistant' && (
        <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 8, flex: 1, minHeight: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontWeight: 700, fontSize: 12, display: 'flex', alignItems: 'center', gap: 5 }}>
              <Bot size={14} color="#9b5de5" /> AI Kurgu Asistanı
            </span>
            <button
              className="btn-icon"
              title="API / Ollama Ayarları"
              onClick={() => setShowApiConfig(!showApiConfig)}
            >
              <Settings2 size={14} />
            </button>
          </div>

          {showApiConfig && (
            <div
              style={{
                padding: 8,
                borderRadius: 7,
                background: 'var(--bg-topbar)',
                border: '1px solid #2a303d',
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
              }}
            >
              <select
                className="input-dark"
                value={aiSettings.provider}
                onChange={(e) => updateAISettings({ provider: e.target.value as 'gemini' | 'ollama' })}
              >
                <option value="gemini">Google Gemini API (Ücretsiz Katman)</option>
                <option value="ollama">Yerel Ollama (100% Çevrimdışı)</option>
              </select>
              {aiSettings.provider === 'gemini' ? (
                <>
                  <input
                    className="input-dark"
                    type="password"
                    placeholder="Gemini API Anahtarı (AIza...)"
                    value={aiSettings.geminiApiKey}
                    onChange={(e) => updateAISettings({ geminiApiKey: e.target.value })}
                  />
                  <input
                    className="input-dark"
                    placeholder="Model (ör. gemini-2.5-flash)"
                    value={aiSettings.geminiModel}
                    onChange={(e) => updateAISettings({ geminiModel: e.target.value })}
                  />
                </>
              ) : (
                <>
                  <input
                    className="input-dark"
                    placeholder="Ollama URL (http://localhost:11434)"
                    value={aiSettings.ollamaUrl}
                    onChange={(e) => updateAISettings({ ollamaUrl: e.target.value })}
                  />
                  <input
                    className="input-dark"
                    placeholder="Model (ör. llama3.2, qwen2.5)"
                    value={aiSettings.ollamaModel}
                    onChange={(e) => updateAISettings({ ollamaModel: e.target.value })}
                  />
                </>
              )}
            </div>
          )}

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
            {[
              '30 saniyelik viral Reels senaryosu yaz',
              'YouTube için 5 çarpıcı başlık öner',
              'Video girişi için dikkat çekici 3 hook yaz',
            ].map((q) => (
              <button
                key={q}
                className="btn-secondary"
                style={{ fontSize: 10, padding: '4px 7px' }}
                onClick={() => {
                  setPrompt(q);
                  handleAskAI(q);
                }}
              >
                {q}
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', gap: 6 }}>
            <input
              className="input-dark"
              placeholder="AI asistana sor..."
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleAskAI()}
            />
            <button className="btn-ai" disabled={aiLoading} onClick={() => handleAskAI()}>
              <Send size={13} />
            </button>
          </div>

          {aiLoading && <div style={{ color: 'var(--accent)', fontSize: 11 }}>Yapay zeka düşünüyor...</div>}

          {aiResponse && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flex: 1, minHeight: 0 }}>
              <div
                style={{
                  flex: 1,
                  overflowY: 'auto',
                  background: 'var(--bg-input)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 6,
                  padding: 8,
                  fontSize: 11,
                  lineHeight: 1.5,
                  whiteSpace: 'pre-wrap',
                }}
              >
                {aiResponse}
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  className="btn-secondary"
                  style={{ flex: 1, fontSize: 11 }}
                  onClick={() => {
                    setCaptionScript(aiResponse);
                    setSubTab('captions');
                  }}
                >
                  Altyazıya Aktar
                </button>
                <button
                  className="btn-secondary"
                  style={{ flex: 1, fontSize: 11 }}
                  onClick={() => {
                    setTtsText(aiResponse);
                    setSubTab('tts');
                  }}
                >
                  Seslendirmeye Aktar
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
