import React, { useEffect, useRef, useState } from 'react';
import { Captions, Check, FileUp, FolderOpen, Layers, Loader2, Sparkles, X } from 'lucide-react';
import { useEditorStore } from '../store/editorStore';
import { MediaAsset, TimelineClip, TimelineTrack } from '../types/editor';
import { SUBTITLE_STYLE_PRESETS } from '../utils/presets';
import { SpeechProgressEvent } from '../types/electron';
import { createId } from '../utils/format';

type CaptionEngineMode = 'whisper_base' | 'whisper_small' | 'whisper_turbo' | 'groq' | 'openai' | 'gemini';
type CaptionScopeMode = 'all' | 'videos_only' | 'single';

export function resolveClipFilePath(
  targetClip: TimelineClip | null,
  assets: MediaAsset[]
): { filePath: string | null; asset: MediaAsset | null } {
  if (!targetClip) return { filePath: null, asset: null };
  // Tier 1: exact assetId match
  const byId = targetClip.assetId ? assets.find((a) => a.id === targetClip.assetId) || null : null;
  if (byId?.filePath) return { filePath: byId.filePath, asset: byId };

  // Tier 2: persisted sourceFilePath directly on the timeline clip (survives removing item from left media bin!)
  if (targetClip.sourceFilePath) return { filePath: targetClip.sourceFilePath, asset: byId };

  // Tier 3: match by filename in mediaAssets (survives deleting & re-importing same file!)
  const cleanName = targetClip.name.replace(/ \(Ses\)$/, '').trim();
  const byName =
    assets.find((a) => a.filePath && (a.name === targetClip.name || a.name === cleanName)) || null;
  if (byName?.filePath) return { filePath: byName.filePath, asset: byName };

  // Tier 4: extract ?path= from local media server URL
  const candidateUrl = byId?.url || byName?.url || '';
  if (candidateUrl) {
    try {
      const u = new URL(candidateUrl);
      const qp = u.searchParams.get('path');
      if (qp) return { filePath: qp, asset: byId || byName };
    } catch {
      // ignore invalid URL
    }
  }

  return { filePath: null, asset: byId };
}

/**
 * Collects all audible, unmuted, enabled timeline clips in chronological order for 1-click full-timeline captioning.
 */
export function collectBatchCaptionTargets(
  clips: TimelineClip[],
  tracks: TimelineTrack[],
  mediaAssets: MediaAsset[],
  scope: 'all' | 'videos_only'
): Array<{ clip: TimelineClip; filePath: string }> {
  const trackMap = new Map(tracks.map((t) => [t.id, t]));
  const eligible = clips
    .filter((c) => {
      if (c.disabled || c.frozen) return false;
      if (scope === 'videos_only' && c.type !== 'video') return false;
      if (scope === 'all' && c.type !== 'video' && c.type !== 'audio') return false;
      if (c.audio?.muted) return false;
      const tr = trackMap.get(c.trackId);
      if (tr?.muted) return false;
      return Boolean(c.assetId || c.sourceFilePath);
    })
    .sort((a, b) => a.startTime - b.startTime);

  const out: Array<{ clip: TimelineClip; filePath: string }> = [];
  for (const c of eligible) {
    const resolved = resolveClipFilePath(c, mediaAssets);
    if (resolved.filePath) {
      out.push({ clip: c, filePath: resolved.filePath });
    }
  }
  return out;
}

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
  const tracks = useEditorStore((s) => s.tracks);
  const mediaAssets = useEditorStore((s) => s.mediaAssets);
  const aiSettings = useEditorStore((s) => s.aiSettings);
  const updateAISettings = useEditorStore((s) => s.updateAISettings);
  const addMediaAssets = useEditorStore((s) => s.addMediaAssets);
  const updateClip = useEditorStore((s) => s.updateClip);
  const addCaptionsBatch = useEditorStore((s) => s.addCaptionsBatch);
  const notify = useEditorStore((s) => s.notify);

  const [selectedPresetId, setSelectedPresetId] = useState<string>('cinema_yellow');
  const [customColor, setCustomColor] = useState<string>('#ffd60a');
  const [customFontSize, setCustomFontSize] = useState<number>(48);
  const [customOpacity, setCustomOpacity] = useState<number>(100);
  const [language, setLanguage] = useState<string>('tr');
  const [engineMode, setEngineMode] = useState<CaptionEngineMode>('whisper_turbo');
  const [scopeMode, setScopeMode] = useState<CaptionScopeMode>('all');
  const [status, setStatus] = useState<{
    whisperAvailable: boolean;
    baseModelDownloaded: boolean;
    smallModelDownloaded: boolean;
    turboModelDownloaded?: boolean;
  } | null>(null);
  const [selectedSourceClipId, setSelectedSourceClipId] = useState<string | null>(null);
  const [manualFilePath, setManualFilePath] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<SpeechProgressEvent | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);

  const cancelBatchRef = useRef(false);
  const batchCtxRef = useRef<{ idx: number; total: number; clipName: string } | null>(null);

  const audioCapableClips = clips
    .filter((c) => (c.type === 'video' || c.type === 'audio') && Boolean(c.assetId || c.sourceFilePath))
    .sort((a, b) => a.startTime - b.startTime);

  const allBatchTargets = collectBatchCaptionTargets(clips, tracks, mediaAssets, 'all');
  const videoBatchTargets = collectBatchCaptionTargets(clips, tracks, mediaAssets, 'videos_only');

  const isGlobalOpen = captionModalClipId === '__ALL_TIMELINE__';
  const fallbackClip = audioCapableClips[0] || null;
  const effectiveClipId =
    selectedSourceClipId || (!isGlobalOpen ? captionModalClipId : null) || fallbackClip?.id || null;
  const clip = effectiveClipId ? clips.find((c) => c.id === effectiveClipId) || fallbackClip : fallbackClip;
  const resolved = resolveClipFilePath(clip, mediaAssets);
  const resolvedFilePath = manualFilePath || resolved.filePath;
  const preset = SUBTITLE_STYLE_PRESETS.find((p) => p.id === selectedPresetId) || SUBTITLE_STYLE_PRESETS[0];

  // Initialize modal state ONLY when opening (never re-run on API key typing!)
  useEffect(() => {
    if (!captionModalClipId) return;
    setErrorText(null);
    setProgress(null);
    setManualFilePath(null);
    cancelBatchRef.current = false;
    batchCtxRef.current = null;

    const stNow = useEditorStore.getState();
    const allTargetsNow = collectBatchCaptionTargets(stNow.clips, stNow.tracks, stNow.mediaAssets, 'all');

    if (captionModalClipId === '__ALL_TIMELINE__') {
      setScopeMode('all');
      const firstMedia = stNow.clips
        .filter((c) => c.type === 'video' || c.type === 'audio')
        .sort((a, b) => a.startTime - b.startTime)[0];
      setSelectedSourceClipId(allTargetsNow[0]?.clip.id || firstMedia?.id || null);
    } else {
      const clicked = stNow.clips.find((c) => c.id === captionModalClipId);
      // If multiple audible clips exist on timeline, still default to 'all' when clicking a muted clip or let user pick;
      // when right-clicking a specific clip, pre-select it while showing the 1-click "Tüm Zaman Çizelgesi" chip!
      if (clicked && clicked.type === 'video' && clicked.audio.muted) {
        const overlappingAudio = stNow.clips.find(
          (c) =>
            c.type === 'audio' &&
            !c.audio.muted &&
            Boolean(resolveClipFilePath(c, stNow.mediaAssets).filePath) &&
            c.startTime < clicked.startTime + clicked.duration &&
            c.startTime + c.duration > clicked.startTime
        );
        setSelectedSourceClipId(overlappingAudio ? overlappingAudio.id : captionModalClipId);
        setScopeMode(allTargetsNow.length > 1 ? 'all' : 'single');
      } else {
        setSelectedSourceClipId(captionModalClipId);
        setScopeMode(allTargetsNow.length > 1 ? 'all' : 'single');
      }
    }

    if (window.cutforge?.getSpeechStatus) {
      window.cutforge
        .getSpeechStatus()
        .then((st) => {
          setStatus(st);
          const keys = useEditorStore.getState().aiSettings;
          if (keys.groqApiKey?.trim()) {
            setEngineMode('groq');
          } else if (!st.whisperAvailable) {
            if (keys.geminiApiKey?.trim()) setEngineMode('gemini');
            else if (keys.openaiApiKey?.trim()) setEngineMode('openai');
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
  }, [captionModalClipId]);

  useEffect(() => {
    if (!captionModalClipId || !window.cutforge?.onSpeechProgress) return;
    return window.cutforge.onSpeechProgress((ev) => {
      const ctx = batchCtxRef.current;
      if (ctx && ctx.total > 1) {
        const overallPct = Math.min(99, Math.round(((ctx.idx + ev.percent / 100) / ctx.total) * 100));
        setProgress({
          stage: ev.stage,
          percent: overallPct,
          message: `[${ctx.idx + 1}/${ctx.total}] ${ctx.clipName} — ${ev.message}`,
        });
      } else {
        setProgress(ev);
      }
    });
  }, [captionModalClipId]);

  if (!captionModalClipId) return null;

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
      const baseOffset = scopeMode === 'single' && clip ? clip.startTime : 0;
      const shifted = parsed.map((s) => ({
        start: baseOffset + s.start,
        end: baseOffset + s.end,
        text: s.text,
      }));
      applySegmentsToTimeline(shifted, fileName);
    } catch (err) {
      setErrorText(`Altyazı dosyası okunamadı: ${String(err)}`);
    }
  };

  const handleRelinkAndGenerate = async () => {
    if (!window.cutforge?.openMediaDialog || !clip) return;
    const paths = await window.cutforge.openMediaDialog();
    if (!paths || paths.length === 0) return;
    const pickedPath = paths[0];
    setManualFilePath(pickedPath);
    setErrorText(null);
    try {
      const info = await window.cutforge.probeMedia(pickedPath);
      const newAsset: MediaAsset = { id: createId('media'), ...info };
      addMediaAssets([newAsset]);
      updateClip(clip.id, (c) => ({ ...c, assetId: newAsset.id, sourceFilePath: pickedPath }), false);
    } catch {
      updateClip(clip.id, (c) => ({ ...c, sourceFilePath: pickedPath }), false);
    }
    setScopeMode('single');
    await handleGenerate(undefined, pickedPath, 'single');
  };

  const handleGenerate = async (
    overrideEngine?: CaptionEngineMode,
    overrideFilePath?: string,
    overrideScope?: CaptionScopeMode
  ) => {
    const activeEngine = overrideEngine || engineMode;
    const activeScope = overrideScope || scopeMode;
    if (overrideEngine) setEngineMode(overrideEngine);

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

    // Build chronological queue of clips to transcribe
    let queue: Array<{ clip: TimelineClip; filePath: string }> = [];
    if (activeScope === 'all' || activeScope === 'videos_only') {
      queue = collectBatchCaptionTargets(clips, tracks, mediaAssets, activeScope);
      if (queue.length === 0) {
        if (clip && (overrideFilePath || resolvedFilePath)) {
          queue = [{ clip, filePath: (overrideFilePath || resolvedFilePath)! }];
        } else {
          setErrorText(
            audioCapableClips.length > 0
              ? 'Zaman çizelgesindeki kliplerin sesi kapalı veya dosya bağlantısı eksik. Sesi açık bir klip seçin veya aşağıdan dosyayı yeniden bağlayın.'
              : 'Zaman çizelgesinde altyazı çıkarılacak video veya ses klibi bulunmuyor.'
          );
          return;
        }
      }
    } else {
      const targetFilePath = overrideFilePath || resolvedFilePath;
      if (!clip || !targetFilePath) {
        setErrorText(
          clip
            ? `"${clip.name}" dosyasının disk yolu bulunamadı (sol medya kitaplığından silinmiş veya taşınmış olabilir). Aşağıdaki "Dosyayı Seç ve Devam Et" butonuyla dosyayı gösterin.`
            : 'Altyazı oluşturulacak klip bulunamadı.'
        );
        return;
      }
      queue = [{ clip, filePath: targetFilePath }];
    }

    setRunning(true);
    setErrorText(null);
    cancelBatchRef.current = false;
    setProgress({
      stage: 'extracting',
      percent: 3,
      message:
        queue.length > 1
          ? `Tüm zaman çizelgesi taranıyor (${queue.length} klip sırayla işlenecek)...`
          : 'Başlatılıyor...',
    });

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

    const combinedSegments: { start: number; end: number; text: string }[] = [];
    let lastEngineName = provider;
    let lastDiagnostic = '';
    let clipsWithSpeech = 0;

    try {
      for (let i = 0; i < queue.length; i++) {
        if (cancelBatchRef.current) break;
        const item = queue[i];
        batchCtxRef.current = { idx: i, total: queue.length, clipName: item.clip.name };
        setProgress({
          stage: 'extracting',
          percent: Math.max(4, Math.round((i / queue.length) * 100)),
          message:
            queue.length > 1
              ? `[${i + 1}/${queue.length}] ${item.clip.name} inceleniyor... (${combinedSegments.length} altyazı bulundu)`
              : `${item.clip.name} inceleniyor...`,
        });

        try {
          const res = await window.cutforge.transcribeClip({
            filePath: item.filePath,
            sourceStart: item.clip.sourceStart,
            clipDuration: item.clip.duration,
            clipStartTime: item.clip.startTime,
            speed: item.clip.speed,
            language,
            model,
            provider,
            geminiApiKey: aiSettings.geminiApiKey,
            geminiModel: aiSettings.geminiModel,
            groqApiKey: aiSettings.groqApiKey,
            openaiApiKey: aiSettings.openaiApiKey,
          });
          lastEngineName = res.engine || lastEngineName;
          if (res.diagnostic) lastDiagnostic = res.diagnostic;
          if (res.segments && res.segments.length > 0) {
            combinedSegments.push(...res.segments);
            clipsWithSpeech += 1;
          }
        } catch (clipErr) {
          // If single clip mode or fatal auth/engine error, stop immediately; otherwise skip broken clip and continue batch
          const msg = clipErr instanceof Error ? clipErr.message : String(clipErr);
          if (queue.length === 1 || /API|401|403|anahtar|motoru bulunamadı/i.test(msg)) {
            throw clipErr;
          }
          lastDiagnostic = `${item.clip.name}: ${msg}`;
        }
      }

      batchCtxRef.current = null;
      combinedSegments.sort((a, b) => a.start - b.start);

      if (combinedSegments.length === 0) {
        setErrorText(
          lastDiagnostic ||
            `${queue.length} klip tarandı ancak algılanabilir konuşma bulunamadı. Sesin kapalı olmadığından ve konuşma içerdiğinden emin olun.`
        );
        return;
      }

      const summaryLabel =
        queue.length > 1
          ? `${clipsWithSpeech}/${queue.length} klip • ${lastEngineName}`
          : lastEngineName;
      applySegmentsToTimeline(combinedSegments, summaryLabel);
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : String(err));
    } finally {
      batchCtxRef.current = null;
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
                {scopeMode === 'all'
                  ? `Tüm Zaman Çizelgesi • ${allBatchTargets.length} sesli klip sırayla taranacak`
                  : scopeMode === 'videos_only'
                  ? `Tüm Videolar • ${videoBatchTargets.length} video klibi sırayla taranacak`
                  : clip
                  ? `Tek Klip: ${clip.name} • ${clip.duration.toFixed(1)} sn`
                  : 'Zaman çizelgesi taranacak'}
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

          {/* Scope Switcher: Whole Timeline (All Audible Clips) vs Videos Only vs Single Clip */}
          <div>
            <div style={{ fontSize: 11, fontWeight: 700, color: '#d4dae6', marginBottom: 6, display: 'flex', alignItems: 'center', gap: 5 }}>
              <Layers size={12} color="#00d4e5" /> Taranacak Kapsam (Klip Seçmeniz Gerekmez)
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1.25fr 1fr 0.85fr', gap: 6 }}>
              {(
                [
                  {
                    id: 'all' as const,
                    label: `⚡ Tüm Çizelge (${allBatchTargets.length})`,
                    hint: 'Tüm sesli video & sesler',
                  },
                  {
                    id: 'videos_only' as const,
                    label: `🎬 Sadece Videolar (${videoBatchTargets.length})`,
                    hint: 'Arka plan müziğini atlar',
                  },
                  {
                    id: 'single' as const,
                    label: '🎯 Tek Klip',
                    hint: 'Seçili klibi tara',
                  },
                ]
              ).map((sc) => {
                const active = scopeMode === sc.id;
                return (
                  <button
                    key={sc.id}
                    type="button"
                    disabled={running}
                    onClick={() => {
                      setScopeMode(sc.id);
                      setErrorText(null);
                    }}
                    style={{
                      padding: '7px 8px',
                      borderRadius: 8,
                      border: active ? '1.5px solid #00d4e5' : '1px solid #2b3140',
                      background: active ? 'rgba(0, 212, 229, 0.14)' : '#181c24',
                      color: active ? '#e9feff' : '#9aa2b1',
                      textAlign: 'left',
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ fontSize: 11, fontWeight: 700 }}>{sc.label}</div>
                    <div style={{ fontSize: 9.5, color: active ? '#8ae9f2' : '#6f7889', marginTop: 1 }}>{sc.hint}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Single Clip Selector (shown when Tek Klip mode is active) */}
          {scopeMode === 'single' && audioCapableClips.length > 0 && clip && (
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
                  setManualFilePath(null);
                  setErrorText(null);
                }}
              >
                {audioCapableClips.map((c) => {
                  const hasPath = Boolean(resolveClipFilePath(c, mediaAssets).filePath);
                  return (
                    <option key={c.id} value={c.id}>
                      {c.type === 'audio' ? '🎵 Ses: ' : '🎬 Video: '}
                      {c.name} ({c.startTime.toFixed(1)}s – {(c.startTime + c.duration).toFixed(1)}s)
                      {c.audio.muted ? ' [Sessiz]' : ''}
                      {!hasPath ? ' [Dosya Bağlantısı Eksik]' : ''}
                    </option>
                  );
                })}
              </select>
            </div>
          )}

          {/* Immediate 1-Click Relink Notice if Clip's Source File Path is Missing */}
          {clip &&
            ((scopeMode === 'single' && !resolvedFilePath) ||
              (scopeMode !== 'single' && allBatchTargets.length === 0 && !resolvedFilePath)) && (
              <div
                style={{
                  background: 'rgba(245, 158, 11, 0.12)',
                  border: '1px solid rgba(245, 158, 11, 0.5)',
                  borderRadius: 9,
                  padding: '9px 11px',
                  fontSize: 11,
                  color: '#fde68a',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                }}
              >
                <span>
                  <strong>{clip.name}</strong> dosyasının konumu medya kitaplığından silindiği için bulunamıyor. Dosyayı tekrar gösterin:
                </span>
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={running}
                  onClick={handleRelinkAndGenerate}
                  style={{
                    flexShrink: 0,
                    fontSize: 11,
                    padding: '5px 10px',
                    borderColor: '#f59e0b',
                    color: '#fde68a',
                    background: 'rgba(245, 158, 11, 0.2)',
                  }}
                >
                  <FolderOpen size={13} /> Dosyayı Seç ve Devam Et
                </button>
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
                <option value="groq">
                  ⚡ Groq Whisper Large-v3-Turbo — Ücretsiz Bulut (~2 sn) {aiSettings.groqApiKey?.trim() ? '(✓ API Kayıtlı)' : '(Ücretsiz Anahtar)'}
                </option>
                <option value="whisper_turbo">
                  ★ Whisper Large-v3-Turbo — En Doğru Türkçe (Çevrimdışı) {status?.turboModelDownloaded ? '(✓ Hazır)' : '(547 MB)'}
                </option>
                <option value="whisper_small">
                  Whisper Small — Stüdyo Türkçe (Çevrimdışı) {status?.smallModelDownloaded ? '(✓ Hazır)' : '(466 MB)'}
                </option>
                <option value="whisper_base">
                  Whisper Base — Hafif & Hızlı (Çevrimdışı) {status?.baseModelDownloaded ? '(✓ Hazır)' : '(141 MB)'}
                </option>
                <option value="openai">
                  OpenAI Whisper-1 — Bulut API {aiSettings.openaiApiKey?.trim() ? '(✓ API Kayıtlı)' : '(API Gerekir)'}
                </option>
                <option value="gemini">
                  Gemini AI Bulut — Çok Dilli {aiSettings.geminiApiKey?.trim() ? '(✓ API Kayıtlı)' : '(API Gerekir)'}
                </option>
              </select>
            </div>
          </div>

          {/* Inline Cloud API Key Input when Groq / OpenAI / Gemini selected */}
          {engineMode === 'groq' && (
            <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                <label style={{ fontSize: 10.5, color: '#bfeff4', fontWeight: 600 }}>
                  Groq API Anahtarı (console.groq.com — 2 saniyede Türkçe çözer)
                </label>
                {aiSettings.groqApiKey?.trim() && (
                  <span style={{ fontSize: 10, color: '#34d399', fontWeight: 700 }}>✓ Yerel Kayıtlı</span>
                )}
              </div>
              <input
                type="password"
                className="input-dark"
                placeholder="gsk_..."
                value={aiSettings.groqApiKey || ''}
                disabled={running}
                onChange={(e) => updateAISettings({ groqApiKey: e.target.value.trim() })}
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
                onChange={(e) => updateAISettings({ openaiApiKey: e.target.value.trim() })}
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
                onChange={(e) => updateAISettings({ geminiApiKey: e.target.value.trim() })}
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
              {!running && (
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {(!resolvedFilePath || errorText.includes('diskte bulunamadı')) && (
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{
                        fontSize: 11,
                        padding: '5px 10px',
                        borderColor: '#00d4e5',
                        color: '#67e8f9',
                        background: 'rgba(0, 212, 229, 0.14)',
                      }}
                      onClick={handleRelinkAndGenerate}
                    >
                      <FolderOpen size={12} /> Dosyayı Seç ve Devam Et
                    </button>
                  )}
                  {(engineMode === 'whisper_base' || engineMode === 'whisper_small') && resolvedFilePath && (
                    <>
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
                    </>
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
            {running ? (
              <button
                type="button"
                className="btn-secondary"
                style={{ color: '#ff6b7a' }}
                onClick={() => {
                  cancelBatchRef.current = true;
                }}
              >
                Durdur
              </button>
            ) : (
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setCaptionModalClipId(null)}
              >
                İptal
              </button>
            )}
            <button
              type="button"
              className="btn-primary"
              disabled={running}
              onClick={() => handleGenerate()}
              style={{ minWidth: 180 }}
            >
              {running ? <Loader2 size={14} className="spin" /> : <Sparkles size={14} />}
              {running
                ? 'Algılanıyor...'
                : scopeMode === 'all' && allBatchTargets.length > 1
                ? `Tümünü Tara (${allBatchTargets.length} Klip)`
                : scopeMode === 'videos_only' && videoBatchTargets.length > 1
                ? `Videoları Tara (${videoBatchTargets.length} Klip)`
                : 'Altyazı Oluştur'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
