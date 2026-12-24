import React, { useEffect, useRef, useState } from 'react';
import { Captions, Check, FileUp, FolderOpen, Layers, Loader2, Minimize2, Sparkles, X } from 'lucide-react';
import { useEditorStore } from '../store/editorStore';
import { MediaAsset, TimelineClip, TimelineTrack } from '../types/editor';
import { SUBTITLE_STYLE_PRESETS } from '../utils/presets';
import { SpeechProgressEvent } from '../types/electron';
import { createId } from '../utils/format';

type CaptionEngineMode = 'whisper_base' | 'whisper_small' | 'whisper_turbo' | 'groq' | 'deepgram' | 'openai' | 'gemini';
type CaptionScopeMode = 'videos_only' | 'audio_only' | 'all' | 'missing_only' | 'single';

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
  scope: 'all' | 'videos_only' | 'audio_only',
  allowedTrackIds?: Set<string> | null
): Array<{ clip: TimelineClip; filePath: string }> {
  const trackMap = new Map(tracks.map((t) => [t.id, t]));
  const eligible = clips
    .filter((c) => {
      if (c.disabled || c.frozen) return false;
      if (allowedTrackIds && allowedTrackIds.size > 0) {
        if (!allowedTrackIds.has(c.trackId)) return false;
        if (c.type !== 'video' && c.type !== 'audio') return false;
      } else {
        if (scope === 'videos_only' && c.type !== 'video') return false;
        if (scope === 'audio_only' && c.type !== 'audio') return false;
        if (scope === 'all' && c.type !== 'video' && c.type !== 'audio') return false;
      }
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

/**
 * Finds audible, unmuted, enabled video/audio clips that currently have NO overlapping caption on the timeline.
 * Used by the 1-click "Eksikleri Tamamla" / "Eksik Altyazıları Bul & Oluştur" flow.
 */
export function collectMissingCaptionTargets(
  clips: TimelineClip[],
  tracks: TimelineTrack[],
  mediaAssets: MediaAsset[],
  scope: 'all' | 'videos_only' | 'audio_only' = 'videos_only',
  allowedTrackIds?: Set<string> | null
): Array<{ clip: TimelineClip; filePath: string }> {
  const captionClips = clips.filter((c) => c.type === 'caption' && !c.disabled);
  const candidates = collectBatchCaptionTargets(clips, tracks, mediaAssets, scope, allowedTrackIds);
  return candidates.filter(({ clip }) => {
    const clipStart = clip.startTime;
    const clipEnd = clip.startTime + clip.duration;
    const hasOverlappingCaption = captionClips.some(
      (cap) => cap.startTime < clipEnd - 0.1 && cap.startTime + cap.duration > clipStart + 0.1
    );
    return !hasOverlappingCaption;
  });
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
  const captionModalMinimized = useEditorStore((s) => s.captionModalMinimized);
  const setCaptionModalClipId = useEditorStore((s) => s.setCaptionModalClipId);
  const minimizeCaptionToBackground = useEditorStore((s) => s.minimizeCaptionToBackground);
  const setBgCaption = useEditorStore((s) => s.setBgCaption);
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
  const [engineMode, setEngineMode] = useState<CaptionEngineMode>('whisper_base');
  const [scopeMode, setScopeMode] = useState<CaptionScopeMode>('videos_only');
  const [selectedTrackIds, setSelectedTrackIds] = useState<string[] | null>(null);
  const [replaceOldCaptions, setReplaceOldCaptions] = useState<boolean>(true);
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
  const runningRef = useRef(false);
  const batchCtxRef = useRef<{ idx: number; total: number; clipName: string } | null>(null);

  const audioCapableClips = clips
    .filter((c) => (c.type === 'video' || c.type === 'audio') && Boolean(c.assetId || c.sourceFilePath))
    .sort((a, b) => a.startTime - b.startTime);

  const existingCaptionCount = clips.filter((c) => c.type === 'caption').length;
  const videoBatchTargets = collectBatchCaptionTargets(clips, tracks, mediaAssets, 'videos_only');
  const audioBatchTargets = collectBatchCaptionTargets(clips, tracks, mediaAssets, 'audio_only');
  const allBatchTargets = collectBatchCaptionTargets(clips, tracks, mediaAssets, 'all');
  const missingScopeBase: 'videos_only' | 'audio_only' | 'all' =
    videoBatchTargets.length > 0 ? 'videos_only' : audioBatchTargets.length > 0 ? 'audio_only' : 'all';
  const missingBatchTargets = collectMissingCaptionTargets(clips, tracks, mediaAssets, missingScopeBase);

  // Audible tracks available for fine-grained track inclusion (e.g. include Video + Dialogue Audio, exclude BGM Track 2!)
  const audibleTracks = tracks
    .filter((tr) => (tr.type === 'video' || tr.type === 'audio') && !tr.muted)
    .map((tr) => {
      const count = allBatchTargets.filter((t) => t.clip.trackId === tr.id).length;
      return { track: tr, count };
    })
    .filter((x) => x.count > 0);

  const customTrackSet = selectedTrackIds && selectedTrackIds.length > 0 ? new Set(selectedTrackIds) : null;
  const activeBatchTargets =
    scopeMode === 'single'
      ? []
      : scopeMode === 'missing_only'
      ? collectMissingCaptionTargets(clips, tracks, mediaAssets, missingScopeBase, customTrackSet)
      : collectBatchCaptionTargets(clips, tracks, mediaAssets, scopeMode, customTrackSet);

  const isGlobalOpen =
    captionModalClipId === '__ALL_TIMELINE__' || captionModalClipId === '__MISSING_CAPTIONS__';
  const fallbackClip = audioCapableClips[0] || null;
  const effectiveClipId =
    selectedSourceClipId || (!isGlobalOpen ? captionModalClipId : null) || fallbackClip?.id || null;
  const clip = effectiveClipId ? clips.find((c) => c.id === effectiveClipId) || fallbackClip : fallbackClip;
  const resolved = resolveClipFilePath(clip, mediaAssets);
  const resolvedFilePath = manualFilePath || resolved.filePath;
  const preset = SUBTITLE_STYLE_PRESETS.find((p) => p.id === selectedPresetId) || SUBTITLE_STYLE_PRESETS[0];

  // Initialize modal state ONLY when opening fresh (NEVER reset while a background caption job is running!)
  useEffect(() => {
    if (!captionModalClipId || runningRef.current) return;
    setErrorText(null);
    setProgress(null);
    setManualFilePath(null);
    setSelectedTrackIds(null);
    cancelBatchRef.current = false;
    batchCtxRef.current = null;

    const stNow = useEditorStore.getState();
    const videosNow = collectBatchCaptionTargets(stNow.clips, stNow.tracks, stNow.mediaAssets, 'videos_only');
    const audiosNow = collectBatchCaptionTargets(stNow.clips, stNow.tracks, stNow.mediaAssets, 'audio_only');
    const allNow = collectBatchCaptionTargets(stNow.clips, stNow.tracks, stNow.mediaAssets, 'all');

    // Smart default: prefer 'videos_only' when unmuted videos exist so background music on audio tracks
    // is NEVER accidentally transcribed into hallucinated lyrics/phrases!
    const smartDefaultScope: CaptionScopeMode =
      videosNow.length > 0 ? 'videos_only' : audiosNow.length > 0 ? 'audio_only' : allNow.length > 0 ? 'all' : 'single';

    if (captionModalClipId === '__MISSING_CAPTIONS__') {
      setScopeMode('missing_only');
      setReplaceOldCaptions(false);
      const missBase: 'videos_only' | 'audio_only' | 'all' =
        videosNow.length > 0 ? 'videos_only' : audiosNow.length > 0 ? 'audio_only' : 'all';
      const missingNow = collectMissingCaptionTargets(stNow.clips, stNow.tracks, stNow.mediaAssets, missBase);
      const firstMedia = stNow.clips
        .filter((c) => c.type === 'video' || c.type === 'audio')
        .sort((a, b) => a.startTime - b.startTime)[0];
      setSelectedSourceClipId(missingNow[0]?.clip.id || videosNow[0]?.clip.id || audiosNow[0]?.clip.id || firstMedia?.id || null);
    } else if (captionModalClipId === '__ALL_TIMELINE__') {
      setScopeMode(smartDefaultScope);
      setReplaceOldCaptions(true);
      const firstMedia = stNow.clips
        .filter((c) => c.type === 'video' || c.type === 'audio')
        .sort((a, b) => a.startTime - b.startTime)[0];
      setSelectedSourceClipId(videosNow[0]?.clip.id || audiosNow[0]?.clip.id || firstMedia?.id || null);
    } else {
      const clicked = stNow.clips.find((c) => c.id === captionModalClipId);
      if (clicked && clicked.type === 'audio') {
        setSelectedSourceClipId(captionModalClipId);
        setScopeMode(audiosNow.length > 1 ? 'audio_only' : 'single');
      } else if (clicked && clicked.type === 'video' && clicked.audio.muted) {
        const overlappingAudio = stNow.clips.find(
          (c) =>
            c.type === 'audio' &&
            !c.audio.muted &&
            Boolean(resolveClipFilePath(c, stNow.mediaAssets).filePath) &&
            c.startTime < clicked.startTime + clicked.duration &&
            c.startTime + c.duration > clicked.startTime
        );
        setSelectedSourceClipId(overlappingAudio ? overlappingAudio.id : captionModalClipId);
        setScopeMode(audiosNow.length > 0 ? 'audio_only' : 'single');
      } else {
        setSelectedSourceClipId(captionModalClipId);
        setScopeMode(videosNow.length > 1 ? 'videos_only' : smartDefaultScope);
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
          } else if (keys.geminiApiKey?.trim()) {
            setEngineMode('gemini');
          } else if (!st.whisperAvailable) {
            if (keys.openaiApiKey?.trim()) setEngineMode('openai');
          } else if (st.turboModelDownloaded) {
            setEngineMode('whisper_turbo');
          } else if (st.smallModelDownloaded) {
            setEngineMode('whisper_small');
          } else if (st.baseModelDownloaded) {
            setEngineMode('whisper_base');
          } else {
            // Default fresh offline users to Whisper Small for substantially better Turkish accuracy than Base
            setEngineMode('whisper_small');
          }
        })
        .catch(() => {});
    }
  }, [captionModalClipId]);

  // Keep speech progress subscription alive even when minimized to background!
  useEffect(() => {
    if (!window.cutforge?.onSpeechProgress) return;
    return window.cutforge.onSpeechProgress((ev) => {
      const ctx = batchCtxRef.current;
      const nextEv: SpeechProgressEvent =
        ctx && ctx.total > 1
          ? {
              stage: ev.stage,
              percent: Math.min(99, Math.round(((ctx.idx + ev.percent / 100) / ctx.total) * 100)),
              message: `[${ctx.idx + 1}/${ctx.total}] ${ctx.clipName} — ${ev.message}`,
            }
          : ev;
      setProgress(nextEv);
      if (runningRef.current) {
        useEditorStore.getState().setBgCaption({
          percent: nextEv.percent,
          stage: nextEv.stage,
          message: nextEv.message,
        });
      }
    });
  }, []);

  if (!captionModalClipId || captionModalMinimized) return null;

  const handleSelectPreset = (id: string) => {
    setSelectedPresetId(id);
    const p = SUBTITLE_STYLE_PRESETS.find((x) => x.id === id);
    if (p) {
      if (p.settings.color) setCustomColor(p.settings.color);
      if (p.settings.fontSize) setCustomFontSize(p.settings.fontSize);
      setCustomOpacity(Math.round((p.opacity ?? 1) * 100));
    }
  };

  const applySegmentsToTimeline = (
    segments: { start: number; end: number; text: string }[],
    label: string,
    forceAppend = false
  ) => {
    const shouldReplace = !forceAppend && scopeMode !== 'missing_only' && replaceOldCaptions;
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
        replaceExisting: shouldReplace,
      }
    );
    const stNow = useEditorStore.getState();
    const wasMinimized = stNow.captionModalMinimized || stNow.bgCaption.minimized;
    stNow.setBgCaption({
      status: 'done',
      minimized: wasMinimized,
      percent: 100,
      stage: 'done',
      addedCount: segments.length,
      engineLabel: label,
      error: null,
      message: `${segments.length} temiz Türkçe altyazı eklendi (${label})`,
    });
    notify(`${segments.length} temiz Türkçe altyazı (${label}) eklendi! (Geri almak için Ctrl+Z)`, 'success');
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

  const handleCancelJob = () => {
    cancelBatchRef.current = true;
    window.cutforge?.cancelTranscribe?.().catch(() => {});
    setBgCaption({
      status: 'canceled',
      minimized: false,
      message: 'Altyazı oluşturma durduruldu.',
      error: null,
    });
  };

  const handleCloseOrMinimize = () => {
    if (running) {
      minimizeCaptionToBackground();
      notify('Altyazı oluşturma arka planda devam ediyor! Düzenlemeye devam edebilir veya pencereyi küçültebilirsiniz.', 'info');
    } else {
      setCaptionModalClipId(null);
    }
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
    if (activeEngine === 'deepgram' && !aiSettings.deepgramApiKey?.trim()) {
      setErrorText('Deepgram Nova-3 için ücretsiz Deepgram API anahtarı girin (console.deepgram.com).');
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
    if (
      activeScope === 'all' ||
      activeScope === 'videos_only' ||
      activeScope === 'audio_only' ||
      activeScope === 'missing_only'
    ) {
      const trackFilter = !overrideScope && selectedTrackIds && selectedTrackIds.length > 0 ? new Set(selectedTrackIds) : null;
      queue =
        activeScope === 'missing_only'
          ? collectMissingCaptionTargets(clips, tracks, mediaAssets, missingScopeBase, trackFilter)
          : collectBatchCaptionTargets(clips, tracks, mediaAssets, activeScope, trackFilter);
      if (queue.length === 0) {
        if (activeScope === 'missing_only') {
          setErrorText('Harika! Zaman çizelgesindeki tüm sesli kliplerde zaten altyazı mevcut, eksik klip bulunamadı.');
          return;
        }
        if (clip && (overrideFilePath || resolvedFilePath)) {
          queue = [{ clip, filePath: (overrideFilePath || resolvedFilePath)! }];
        } else {
          setErrorText(
            audioCapableClips.length > 0
              ? 'Seçilen kapsamdaki kliplerin sesi kapalı veya dosya bağlantısı eksik. Farklı bir kapsam seçin veya aşağıdan dosyayı yeniden bağlayın.'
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

    runningRef.current = true;
    setRunning(true);
    setErrorText(null);
    cancelBatchRef.current = false;
    const initMsg =
      queue.length > 1
        ? `${queue.length} klip bağımsız olarak taranıyor (Clipchamp modu)...`
        : 'Başlatılıyor...';
    setProgress({
      stage: 'extracting',
      percent: 4,
      message: initMsg,
    });
    setBgCaption({
      status: 'running',
      minimized: false,
      percent: 4,
      stage: 'extracting',
      message: initMsg,
      addedCount: 0,
      engineLabel: null,
      error: null,
    });

    const provider =
      activeEngine === 'deepgram'
        ? 'deepgram'
        : activeEngine === 'gemini'
        ? 'gemini'
        : activeEngine === 'groq'
        ? 'groq'
        : activeEngine === 'openai'
        ? 'openai'
        : 'whisper';
    const model =
      activeEngine === 'whisper_turbo' ? 'turbo' : activeEngine === 'whisper_small' ? 'small' : 'base';

    try {
      // Clipchamp-style Independent Per-Clip + 28s Chunked Transcription (zero cross-clip drop-off!)
      if (activeScope !== 'single' && window.cutforge?.transcribeTimeline) {
        batchCtxRef.current = null;
        const res = await window.cutforge.transcribeTimeline({
          clips: queue.map((item) => ({
            filePath: item.filePath,
            name: item.clip.name,
            sourceStart: item.clip.sourceStart,
            clipDuration: item.clip.duration,
            clipStartTime: item.clip.startTime,
            speed: item.clip.speed,
            volume: item.clip.audio?.volume ?? 1,
            reversed: Boolean(item.clip.reversed),
          })),
          language,
          model,
          provider,
          geminiApiKey: aiSettings.geminiApiKey,
          geminiModel: aiSettings.geminiModel,
          groqApiKey: aiSettings.groqApiKey,
          deepgramApiKey: aiSettings.deepgramApiKey,
          openaiApiKey: aiSettings.openaiApiKey,
        });

        if (cancelBatchRef.current) return;

        if (!res.segments || res.segments.length === 0) {
          const diag =
            res.diagnostic ||
            `${queue.length} klip tarandı ancak anlaşılır konuşma bulunamadı. Konuşma ayrı bir ses katmanındaysa "Sadece Ses Katmanı" seçeneğini deneyin.`;
          setErrorText(diag);
          useEditorStore.getState().setBgCaption({
            status: 'error',
            error: diag,
            message: 'Anlaşılır konuşma bulunamadı.',
          });
          if (useEditorStore.getState().captionModalMinimized) {
            notify('Altyazı oluşturma: Anlaşılır konuşma bulunamadı (detay için tıklayın).', 'error');
          }
          return;
        }

        const summaryLabel =
          queue.length > 1 ? `Klip bazlı • ${res.engine}` : res.engine;
        applySegmentsToTimeline(res.segments, summaryLabel);
        if (res.diagnostic) {
          notify(res.diagnostic, 'info');
        }
        return;
      }

      // Single-clip mode (or fallback if transcribeTimeline unavailable)
      const combinedSegments: { start: number; end: number; text: string }[] = [];
      let lastEngineName = provider;
      let lastDiagnostic = '';
      let clipsWithSpeech = 0;

      for (let i = 0; i < queue.length; i++) {
        if (cancelBatchRef.current) break;
        const item = queue[i];
        batchCtxRef.current = { idx: i, total: queue.length, clipName: item.clip.name };
        const stepPct = Math.max(4, Math.round((i / queue.length) * 100));
        const stepMsg =
          queue.length > 1
            ? `[${i + 1}/${queue.length}] ${item.clip.name} inceleniyor... (${combinedSegments.length} altyazı bulundu)`
            : `${item.clip.name} inceleniyor...`;
        setProgress({
          stage: 'extracting',
          percent: stepPct,
          message: stepMsg,
        });
        useEditorStore.getState().setBgCaption({
          percent: stepPct,
          stage: 'extracting',
          message: stepMsg,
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
            deepgramApiKey: aiSettings.deepgramApiKey,
            openaiApiKey: aiSettings.openaiApiKey,
          });
          lastEngineName = res.engine || lastEngineName;
          if (res.diagnostic) lastDiagnostic = res.diagnostic;
          if (res.segments && res.segments.length > 0) {
            combinedSegments.push(...res.segments);
            clipsWithSpeech += 1;
          }
        } catch (clipErr) {
          const msg = clipErr instanceof Error ? clipErr.message : String(clipErr);
          if (queue.length === 1 || /API|401|403|anahtar|motoru bulunamadı|iptal/i.test(msg)) {
            throw clipErr;
          }
          lastDiagnostic = `${item.clip.name}: ${msg}`;
        }
      }

      if (cancelBatchRef.current) return;

      batchCtxRef.current = null;
      combinedSegments.sort((a, b) => a.start - b.start);

      if (combinedSegments.length === 0) {
        const diag =
          lastDiagnostic ||
          `${queue.length} klip tarandı ancak algılanabilir konuşma bulunamadı. Sesin kapalı olmadığından ve konuşma içerdiğinden emin olun.`;
        setErrorText(diag);
        useEditorStore.getState().setBgCaption({
          status: 'error',
          error: diag,
          message: 'Konuşma algılanamadı.',
        });
        return;
      }

      const summaryLabel =
        queue.length > 1
          ? `${clipsWithSpeech}/${queue.length} klip • ${lastEngineName}`
          : lastEngineName;
      applySegmentsToTimeline(combinedSegments, summaryLabel);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const wasCanceled = cancelBatchRef.current || /iptal/i.test(msg);
      if (wasCanceled) {
        useEditorStore.getState().setBgCaption({
          status: 'canceled',
          minimized: false,
          message: 'Altyazı oluşturma iptal edildi.',
          error: null,
        });
        notify('Altyazı oluşturma iptal edildi.', 'info');
      } else {
        setErrorText(msg);
        useEditorStore.getState().setBgCaption({
          status: 'error',
          error: msg,
          message: msg,
        });
        if (useEditorStore.getState().captionModalMinimized) {
          notify(`Altyazı oluşturma hatası: ${msg}`, 'error');
        }
      }
    } finally {
      batchCtxRef.current = null;
      runningRef.current = false;
      setRunning(false);
    }
  };

  const toggleTrackChip = (trackId: string) => {
    setErrorText(null);
    const currentSet = new Set(
      selectedTrackIds ??
        audibleTracks
          .filter((x) =>
            scopeMode === 'videos_only'
              ? x.track.type === 'video'
              : scopeMode === 'audio_only'
              ? x.track.type === 'audio'
              : true
          )
          .map((x) => x.track.id)
    );
    if (currentSet.has(trackId)) {
      if (currentSet.size <= 1) return; // keep at least 1 track selected
      currentSet.delete(trackId);
    } else {
      currentSet.add(trackId);
    }
    setSelectedTrackIds(Array.from(currentSet));
  };

  return (
    <div
      style={{
        position: 'fixed',
        top: 44,
        left: 0,
        right: 0,
        bottom: 0,
        background: 'rgba(6, 8, 12, 0.74)',
        backdropFilter: 'blur(5px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 3200,
      }}
    >
      <div
        style={{
          width: 575,
          maxWidth: '94vw',
          maxHeight: 'calc(100vh - 68px)',
          background: 'var(--bg-timeline-header)',
          border: '1px solid var(--border-strong)',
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
            background: 'var(--bg-panel-elevated)',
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
                background: 'linear-gradient(135deg, #ffd60a, var(--accent))',
                color: '#081116',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Captions size={17} />
            </div>
            <div>
              <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-primary)' }}>
                Otomatik Altyazı Oluştur (Türkçe AI)
              </div>
              <div style={{ fontSize: 11, color: '#8d96a8' }}>
                {scopeMode === 'single'
                  ? clip
                    ? `Tek Klip: ${clip.name} • ${clip.duration.toFixed(1)} sn`
                    : 'Tek klip taranacak'
                  : scopeMode === 'missing_only'
                  ? `Eksikleri Tamamla • Altyazısı olmayan ${activeBatchTargets.length} klip taranacak (mevcutlar korunur)`
                  : customTrackSet
                  ? `Özel Katman Seçimi • ${activeBatchTargets.length} klip tek geçişte taranacak`
                  : scopeMode === 'videos_only'
                  ? `Sadece Videolar • ${videoBatchTargets.length} video klibi tek geçişte taranacak (müzik hariç)`
                  : scopeMode === 'audio_only'
                  ? `Sadece Ses Katmanı • ${audioBatchTargets.length} ses klibi tek geçişte taranacak`
                  : `Tüm Sesler • ${allBatchTargets.length} klip tek ses akışında taranacak`}
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {running && (
              <button
                type="button"
                className="btn-secondary"
                title="Pencereyi kapatıp altyazı oluşturmayı arka planda sürdür"
                style={{
                  padding: '4px 10px',
                  fontSize: 11,
                  borderColor: 'rgba(255, 214, 10, 0.45)',
                  color: '#ffe066',
                  background: 'rgba(255, 214, 10, 0.1)',
                }}
                onClick={handleCloseOrMinimize}
              >
                <Minimize2 size={12} /> Arka Plana Al
              </button>
            )}
            <button
              type="button"
              className="btn-icon"
              title={running ? 'Arka Plana Al (İşlem devam eder)' : 'Kapat'}
              onClick={handleCloseOrMinimize}
            >
              <X size={15} />
            </button>
          </div>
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
                      border: active ? '2px solid var(--accent)' : '1px solid var(--border-strong)',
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
                          background: 'var(--accent)',
                          color: 'var(--accent-text)',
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
                    <div style={{ fontSize: 9.5, color: 'var(--text-secondary)', marginTop: 1 }}>{sp.description}</div>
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
              <label style={{ fontSize: 10.5, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>Altyazı Rengi</label>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <input
                  type="color"
                  value={customColor}
                  disabled={running}
                  onChange={(e) => setCustomColor(e.target.value)}
                  style={{ width: 36, height: 26, border: 'none', background: 'transparent', cursor: 'pointer' }}
                />
                <span style={{ fontSize: 10, fontFamily: 'monospace', color: 'var(--text-secondary)' }}>{customColor}</span>
              </div>
            </div>
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5, marginBottom: 4 }}>
                <span style={{ color: 'var(--text-secondary)' }}>Yazı Boyutu</span>
                <span style={{ color: 'var(--accent)', fontFamily: 'monospace', fontWeight: 700 }}>{customFontSize}px</span>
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
                <span style={{ color: 'var(--text-secondary)' }}>Opaklık</span>
                <span style={{ color: 'var(--accent)', fontFamily: 'monospace', fontWeight: 700 }}>{customOpacity}%</span>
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

          {/* Scope Switcher: Videos Only (default, skips BGM) vs Audio Track vs All vs Single Clip */}
          <div>
            <div style={{ fontSize: 11, fontWeight: 700, color: '#d4dae6', marginBottom: 6, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                <Layers size={12} color="var(--accent)" /> Taranacak Kapsam (Klip Bazlı • Üst Üste Binmez)
              </span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 6 }}>
              {(
                [
                  {
                    id: 'videos_only' as const,
                    label: `🎬 Sadece Videolar (${videoBatchTargets.length})`,
                    hint: 'Önerilen — arka plan müziğini atlar',
                  },
                  {
                    id: 'audio_only' as const,
                    label: `🎵 Sadece Ses Katmanı (${audioBatchTargets.length})`,
                    hint: 'Konuşma ayrı ses dosyasındaysa',
                  },
                  {
                    id: 'all' as const,
                    label: `⚡ Tüm Sesler (${allBatchTargets.length})`,
                    hint: 'Video + ses tek akışta birleştirilir',
                  },
                  {
                    id: 'single' as const,
                    label: '🎯 Tek Klip',
                    hint: 'Yalnızca seçili klibi tara',
                  },
                  {
                    id: 'missing_only' as const,
                    label: `🧩 Eksik Altyazıları Bul & Oluştur (${missingBatchTargets.length})`,
                    hint: 'Mevcut altyazılara dokunmadan yalnızca boş kalan klipleri tarar',
                    fullRow: true,
                  },
                ]
              ).map((sc) => {
                const active = scopeMode === sc.id;
                const isMissing = sc.id === 'missing_only';
                return (
                  <button
                    key={sc.id}
                    type="button"
                    disabled={running}
                    onClick={() => {
                      setScopeMode(sc.id);
                      if (sc.id === 'missing_only') {
                        setReplaceOldCaptions(false);
                      }
                      setSelectedTrackIds(null);
                      setErrorText(null);
                    }}
                    style={{
                      gridColumn: 'fullRow' in sc && sc.fullRow ? '1 / -1' : undefined,
                      padding: '7px 9px',
                      borderRadius: 8,
                      border: active
                        ? isMissing
                          ? '1.5px solid #10b981'
                          : '1.5px solid var(--accent)'
                        : isMissing && missingBatchTargets.length > 0 && existingCaptionCount > 0
                        ? '1px solid rgba(16, 185, 129, 0.5)'
                        : '1px solid var(--border-strong)',
                      background: active
                        ? isMissing
                          ? 'rgba(16, 185, 129, 0.16)'
                          : 'var(--accent-soft)'
                        : isMissing && missingBatchTargets.length > 0 && existingCaptionCount > 0
                        ? 'rgba(16, 185, 129, 0.07)'
                        : 'var(--bg-panel-elevated)',
                      color: active ? (isMissing ? '#d1fae5' : '#e9feff') : 'var(--text-secondary)',
                      textAlign: 'left',
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ fontSize: 11, fontWeight: 700 }}>{sc.label}</div>
                    <div
                      style={{
                        fontSize: 9.5,
                        color: active ? (isMissing ? '#6ee7b7' : '#8ae9f2') : '#6f7889',
                        marginTop: 1,
                      }}
                    >
                      {sc.hint}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Per-track include/exclude chips (e.g. include Ana Video + Dialogue track, exclude BGM track!) */}
            {scopeMode !== 'single' && audibleTracks.length >= 2 && (
              <div
                style={{
                  marginTop: 7,
                  padding: '7px 9px',
                  borderRadius: 8,
                  background: '#11141c',
                  border: '1px solid #242a38',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 5,
                }}
              >
                <div style={{ fontSize: 10, color: 'var(--text-secondary)', fontWeight: 600 }}>
                  Katman Filtresi (müzik katmanının tikini kaldırıp sadece konuşma katmanlarını seçebilirsiniz):
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                  {audibleTracks.map(({ track, count }) => {
                    const checked = selectedTrackIds
                      ? selectedTrackIds.includes(track.id)
                      : scopeMode === 'videos_only'
                      ? track.type === 'video'
                      : scopeMode === 'audio_only'
                      ? track.type === 'audio'
                      : scopeMode === 'missing_only'
                      ? missingScopeBase === 'videos_only'
                        ? track.type === 'video'
                        : missingScopeBase === 'audio_only'
                        ? track.type === 'audio'
                        : true
                      : true;
                    return (
                      <button
                        key={track.id}
                        type="button"
                        disabled={running}
                        onClick={() => toggleTrackChip(track.id)}
                        style={{
                          padding: '3px 8px',
                          borderRadius: 999,
                          fontSize: 10.5,
                          fontWeight: 600,
                          border: checked ? '1px solid var(--accent-border)' : '1px solid var(--border-strong)',
                          background: checked ? 'var(--accent-soft)' : '#181c25',
                          color: checked ? '#dffcff' : 'var(--text-secondary)',
                          cursor: running ? 'not-allowed' : 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 5,
                        }}
                      >
                        <span>{checked ? '✓' : '○'}</span>
                        <span>{track.name}</span>
                        <span style={{ opacity: 0.7 }}>({count})</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Clean replace-existing captions option (prevents stacking old + new captions!) */}
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 7,
                marginTop: 7,
                fontSize: 11,
                color: scopeMode === 'missing_only' ? '#6ee7b7' : 'var(--text-secondary)',
                cursor: scopeMode === 'missing_only' ? 'default' : 'pointer',
                userSelect: 'none',
              }}
            >
              <input
                type="checkbox"
                checked={scopeMode === 'missing_only' ? false : replaceOldCaptions}
                disabled={running || scopeMode === 'missing_only'}
                onChange={(e) => setReplaceOldCaptions(e.target.checked)}
                style={{ accentColor: 'var(--accent)' }}
              />
              <span>
                {scopeMode === 'missing_only'
                  ? `Mevcut ${existingCaptionCount} altyazı korunur — yalnızca eksik kliplerin altyazıları eklenir`
                  : `Önceki otomatik altyazıları temizle (üst üste binmeyi önler)${
                      existingCaptionCount > 0 ? ` — mevcut ${existingCaptionCount} altyazı` : ''
                    }`}
              </span>
            </label>
          </div>

          {/* Single Clip Selector (shown when Tek Klip mode is active) */}
          {scopeMode === 'single' && audioCapableClips.length > 0 && clip && (
            <div>
              <label style={{ fontSize: 11, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>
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
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.65fr', gap: 10 }}>
            <div>
              <label style={{ fontSize: 11, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>Konuşma Dili</label>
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
              <label style={{ fontSize: 11, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>Konuşma Algılama Motoru</label>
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
                  ⚡ Groq Whisper Large-v3-Turbo (~2–3 sn • Önerilen) {aiSettings.groqApiKey?.trim() ? '(✓ Hazır)' : '(Ücretsiz API)'}
                </option>
                <option value="deepgram">
                  🚀 Deepgram Nova-3 (~1–2 sn • Türkçe Çok Güçlü / 429 Yok) {aiSettings.deepgramApiKey?.trim() ? '(✓ Hazır)' : '($200 Ücretsiz Kredi)'}
                </option>
                <option value="whisper_base">
                  Whisper Base + Silero VAD (~15 sn • Hızlı Çevrimdışı) {status?.baseModelDownloaded ? '(✓ Hazır)' : '(141 MB)'}
                </option>
                <option value="whisper_small">
                  Whisper Small + Silero VAD (~45 sn • Dengeli Çevrimdışı) {status?.smallModelDownloaded ? '(✓ Hazır)' : '(466 MB)'}
                </option>
                <option value="whisper_turbo">
                  Whisper Large-v3-Turbo + Silero VAD (Yüksek Kalite) {status?.turboModelDownloaded ? '(✓ Hazır)' : '(547 MB)'}
                </option>
                <option value="openai">
                  OpenAI Whisper-1 (~3–5 sn • Bulut API) {aiSettings.openaiApiKey?.trim() ? '(✓ Hazır)' : '(API Gerekir)'}
                </option>
                <option value="gemini">
                  Gemini AI Bulut — Çok Dilli {aiSettings.geminiApiKey?.trim() ? '(✓ Hazır)' : '(API Gerekir)'}
                </option>
              </select>
            </div>
          </div>

          {/* Inline Cloud API Key Input when Groq / Deepgram / OpenAI / Gemini selected */}
          {engineMode === 'deepgram' && (
            <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                <label style={{ fontSize: 10.5, color: '#bfeff4', fontWeight: 600 }}>
                  Deepgram API Anahtarı (console.deepgram.com — Nova-3 Türkçe, toplu taramada hız limitine takılmaz)
                </label>
                {aiSettings.deepgramApiKey?.trim() && (
                  <span style={{ fontSize: 10, color: '#34d399', fontWeight: 700 }}>✓ Yerel Kayıtlı</span>
                )}
              </div>
              <input
                type="password"
                className="input-dark"
                placeholder="Deepgram API anahtarınız..."
                value={aiSettings.deepgramApiKey || ''}
                disabled={running}
                onChange={(e) => updateAISettings({ deepgramApiKey: e.target.value.trim() })}
              />
            </div>
          )}
          {engineMode === 'groq' && (
            <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                <label style={{ fontSize: 10.5, color: '#bfeff4', fontWeight: 600 }}>
                  Groq API Anahtarı (console.groq.com — tüm zaman çizelgesini 2–3 saniyede çözer)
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
                <span style={{ color: 'var(--accent)', fontFamily: 'monospace', fontWeight: 700 }}>{progress.percent}%</span>
              </div>
              <div style={{ height: 6, background: '#1d2433', borderRadius: 99, overflow: 'hidden' }}>
                <div
                  style={{
                    width: `${progress.percent}%`,
                    height: '100%',
                    background: 'linear-gradient(90deg, var(--accent), #ffd60a)',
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
                        borderColor: 'var(--accent)',
                        color: '#67e8f9',
                        background: 'var(--accent-soft)',
                      }}
                      onClick={handleRelinkAndGenerate}
                    >
                      <FolderOpen size={12} /> Dosyayı Seç ve Devam Et
                    </button>
                  )}
                  {scopeMode === 'videos_only' && audioBatchTargets.length > 0 && (
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{
                        fontSize: 11,
                        padding: '5px 10px',
                        borderColor: 'var(--accent)',
                        color: '#67e8f9',
                        background: 'var(--accent-soft)',
                      }}
                      onClick={() => {
                        setScopeMode('audio_only');
                        handleGenerate(undefined, undefined, 'audio_only');
                      }}
                    >
                      🎵 Sadece Ses Katmanını Dene ({audioBatchTargets.length})
                    </button>
                  )}
                  {engineMode !== 'groq' && aiSettings.groqApiKey?.trim() && (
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
                      onClick={() => handleGenerate('groq')}
                    >
                      <Sparkles size={12} /> ⚡ Groq (~2 sn) ile Dene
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
            background: 'var(--bg-panel-elevated)',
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
              <>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ color: '#ff6b7a' }}
                  onClick={handleCancelJob}
                >
                  Durdur
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{
                    borderColor: 'rgba(255, 214, 10, 0.5)',
                    color: '#ffe066',
                    background: 'rgba(255, 214, 10, 0.12)',
                  }}
                  onClick={handleCloseOrMinimize}
                >
                  <Minimize2 size={13} /> Arka Plana Al
                </button>
              </>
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
              style={{ minWidth: 175 }}
            >
              {running ? <Loader2 size={14} className="spin" /> : <Sparkles size={14} />}
              {running
                ? `Algılanıyor${progress ? ` (%${Math.round(progress.percent)})` : '...'}`
                : scopeMode !== 'single' && customTrackSet && activeBatchTargets.length > 0
                ? `Seçili Katmanları Tara (${activeBatchTargets.length} Klip)`
                : scopeMode === 'videos_only' && videoBatchTargets.length > 1
                ? `Videoları Tara (${videoBatchTargets.length} Klip)`
                : scopeMode === 'audio_only' && audioBatchTargets.length > 1
                ? `Sesleri Tara (${audioBatchTargets.length} Klip)`
                : scopeMode === 'all' && allBatchTargets.length > 1
                ? `Tümünü Tara (${allBatchTargets.length} Klip)`
                : 'Altyazı Oluştur'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
