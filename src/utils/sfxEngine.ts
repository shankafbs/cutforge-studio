export type SfxCategory =
  | 'all'
  | 'cinematic'
  | 'weapons'
  | 'vehicles'
  | 'film'
  | 'transitions';

export interface SfxPreset {
  id: string;
  name: string;
  category: Exclude<SfxCategory, 'all'>;
  duration: number;
  tags: string;
  badge?: string;
}

export const SFX_CATEGORIES: { id: SfxCategory; label: string }[] = [
  { id: 'all', label: 'Tümü' },
  { id: 'cinematic', label: 'Sinematik & Fragman' },
  { id: 'weapons', label: 'Silah & Kavga' },
  { id: 'vehicles', label: 'Araç & Motor' },
  { id: 'film', label: 'Film & Dizi' },
  { id: 'transitions', label: 'Geçiş & Sosyal' },
];

export const SFX_LIBRARY: SfxPreset[] = [
  // Sinematik & Fragman
  { id: 'cinematic_boom', name: 'Sinematik Boom (Braam)', category: 'cinematic', duration: 3.4, tags: 'boom braam fragman bass darbe sinema', badge: 'POPÜLER' },
  { id: 'cinematic_ending', name: 'Sinematik Bitiş (Final Hit)', category: 'cinematic', duration: 4.0, tags: 'ending bitis final kapanis fragman', badge: 'PRO' },
  { id: 'trailer_riser', name: 'Fragman Yükseliş (Riser)', category: 'cinematic', duration: 3.6, tags: 'riser yukselis gerilim fragman gecis' },
  { id: 'trailer_tension_drone', name: 'Karanlık Gerilim Drone', category: 'cinematic', duration: 6.0, tags: 'gerilim drone korku dizi atmosfer' },
  { id: 'epic_trailer_music', name: 'Epik Fragman Müziği', category: 'cinematic', duration: 8.0, tags: 'fragman muzik epik davul aksiyon', badge: 'MÜZİK' },
  { id: 'action_trailer_beat', name: 'Aksiyon Fragman Ritmi', category: 'cinematic', duration: 8.0, tags: 'aksiyon ritim davul taiko fragman muzik', badge: 'MÜZİK' },
  { id: 'drama_series_piano', name: 'Dizi Dramatik Piyano & Pad', category: 'cinematic', duration: 8.0, tags: 'dizi dramatik piyano duygusal fon muzik', badge: 'MÜZİK' },
  { id: 'reverse_cymbal', name: 'Ters Zil Yükseliş', category: 'cinematic', duration: 2.2, tags: 'ters zil cymbal gecis yukselis' },

  // Silah & Kavga
  { id: 'pistol_shot', name: 'Tabanca Atışı (9mm)', category: 'weapons', duration: 1.4, tags: 'silah tabanca ates mermi aksiyon', badge: 'POPÜLER' },
  { id: 'shotgun_blast', name: 'Pompalı / Ağır Tüfek', category: 'weapons', duration: 1.9, tags: 'silah pompali tufek agir patlama' },
  { id: 'silenced_gun', name: 'Susturuculu Silah', category: 'weapons', duration: 0.85, tags: 'susturucu silah taktik ajan gizli' },
  { id: 'gun_reload', name: 'Silah Kurma / Şarjör', category: 'weapons', duration: 1.1, tags: 'sarjor silah kurma mekanizma metal' },
  { id: 'knife_slash', name: 'Bıçak Çekme & Kesme', category: 'weapons', duration: 1.0, tags: 'bicak kesme metal kilic aksiyon' },
  { id: 'sword_clash', name: 'Bıçak / Kılıç Çarpışması', category: 'weapons', duration: 1.5, tags: 'kilic bicak carpisma dovus metal' },
  { id: 'heavy_punch', name: 'Ağır Yumruk Darbesi', category: 'weapons', duration: 0.9, tags: 'kavga yumruk darbe dovus vurus', badge: 'POPÜLER' },
  { id: 'fight_slap', name: 'Tokat / Hızlı Kavga Darbesi', category: 'weapons', duration: 0.7, tags: 'tokat kavga darbe hizli vurus' },
  { id: 'big_explosion', name: 'Büyük Film Patlaması', category: 'weapons', duration: 3.4, tags: 'patlama bomba alev aksiyon film' },

  // Araç & Motor
  { id: 'car_ignition', name: 'Araba Motoru Çalıştırma', category: 'vehicles', duration: 2.8, tags: 'araba motor calistirma kontak mars' },
  { id: 'sports_car_rev', name: 'Spor Araba Gazlama (V8)', category: 'vehicles', duration: 3.0, tags: 'araba gaz spor motor egzoz yaris', badge: 'PRO' },
  { id: 'motorcycle_pass', name: 'Motosiklet Hızlı Geçiş', category: 'vehicles', duration: 2.6, tags: 'motor motosiklet gecis hiz doppler' },
  { id: 'tire_screech', name: 'Lastik Kayması / Drift', category: 'vehicles', duration: 2.1, tags: 'lastik drift fren kayma araba' },
  { id: 'car_horn', name: 'Araba Kornası', category: 'vehicles', duration: 1.3, tags: 'korna araba trafik ses' },
  { id: 'police_siren', name: 'Polis / Acil Durum Sireni', category: 'vehicles', duration: 4.0, tags: 'polis siren ambulans aksiyon dizi' },

  // Film, Dizi & Ortam
  { id: 'door_slam', name: 'Sert Kapı Çarpma', category: 'film', duration: 1.1, tags: 'kapi carpma sert film dizi oda' },
  { id: 'creaky_door', name: 'Korku Kapı Gıcırtısı', category: 'film', duration: 2.2, tags: 'kapi gicirti korku gerilim eski' },
  { id: 'door_knock', name: 'Kapı Çalma (3 Vuruş)', category: 'film', duration: 1.4, tags: 'kapi calma tiklatma ev sahne' },
  { id: 'heartbeat_tension', name: 'Gerilim Kalp Atışı', category: 'film', duration: 4.0, tags: 'kalp atisi gerilim dizi korku heyecan' },
  { id: 'ticking_clock', name: 'Gerilim Saat Tik-Tak', category: 'film', duration: 4.0, tags: 'saat tiktak zaman gerilim geri sayim' },
  { id: 'camera_shutter', name: 'Kamera Deklanşörü', category: 'film', duration: 0.65, tags: 'kamera fotograf cekim deklansor' },
  { id: 'crowd_applause', name: 'Alkış & Stadyum Coşkusu', category: 'film', duration: 3.5, tags: 'alkis kalabalik seyirci zafer' },

  // Geçiş & Sosyal Medya
  { id: 'fast_whoosh', name: 'Hızlı Geçiş Whoosh', category: 'transitions', duration: 0.75, tags: 'whoosh gecis hizli ruzgar reels', badge: 'POPÜLER' },
  { id: 'deep_whoosh', name: 'Sinematik Bass Whoosh', category: 'transitions', duration: 1.35, tags: 'whoosh bass sinematik gecis derin' },
  { id: 'glitch_zap', name: 'Dijital Glitch Bozulma', category: 'transitions', duration: 0.9, tags: 'glitch bozulma dijital siber efekt' },
  { id: 'social_pop', name: 'Sosyal Medya Pop / Ding', category: 'transitions', duration: 0.6, tags: 'pop bildirim ding reels tiktok abone' },
];

// Deterministic PRNG so each SFX sounds consistent and rich
function createRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return (s / 0xffffffff) * 2 - 1;
  };
}

function softClip(x: number): number {
  return Math.tanh(x);
}

/**
 * Simple stereo multi-tap feedback reverb for cinematic space & realism
 */
function applyStereoReverb(left: Float32Array, right: Float32Array, sampleRate: number, mix = 0.25, decay = 0.45) {
  const n = left.length;
  const tapsL = [0.029, 0.047, 0.071, 0.113].map((s) => Math.floor(s * sampleRate));
  const tapsR = [0.033, 0.053, 0.079, 0.127].map((s) => Math.floor(s * sampleRate));
  const wetL = new Float32Array(n);
  const wetR = new Float32Array(n);

  for (let i = 0; i < n; i++) {
    let accL = 0;
    let accR = 0;
    for (let k = 0; k < tapsL.length; k++) {
      const dL = tapsL[k];
      const dR = tapsR[k];
      if (i >= dL) accL += (left[i - dL] + wetL[i - dL] * decay) * (0.35 / (k + 1));
      if (i >= dR) accR += (right[i - dR] + wetR[i - dR] * decay) * (0.35 / (k + 1));
    }
    wetL[i] = accL;
    wetR[i] = accR;
  }

  for (let i = 0; i < n; i++) {
    left[i] = left[i] * (1 - mix) + wetL[i] * mix;
    right[i] = right[i] * (1 - mix) + wetR[i] * mix;
  }
}

/**
 * Simple one-pole lowpass / highpass helpers
 */
function lowpassInPlace(buf: Float32Array, sampleRate: number, cutoffHz: number) {
  const rc = 1 / (2 * Math.PI * Math.max(20, cutoffHz));
  const dt = 1 / sampleRate;
  const alpha = dt / (rc + dt);
  let prev = 0;
  for (let i = 0; i < buf.length; i++) {
    prev = prev + alpha * (buf[i] - prev);
    buf[i] = prev;
  }
}

function highpassInPlace(buf: Float32Array, sampleRate: number, cutoffHz: number) {
  const rc = 1 / (2 * Math.PI * Math.max(20, cutoffHz));
  const dt = 1 / sampleRate;
  const alpha = rc / (rc + dt);
  let prevOut = 0;
  let prevIn = 0;
  for (let i = 0; i < buf.length; i++) {
    const out = alpha * (prevOut + buf[i] - prevIn);
    prevIn = buf[i];
    prevOut = out;
    buf[i] = out;
  }
}

export interface GeneratedSfxResult {
  wavBytes: Uint8Array;
  duration: number;
  waveform: number[];
}

/**
 * Synthesizes a cinema-grade 44.1kHz 16-bit Stereo WAV for any SFX preset ID.
 * Pure TypeScript — runs in both Electron Node.js and browser renderer.
 */
export function synthesizeSfxWav(sfxId: string, sampleRate = 44100): GeneratedSfxResult {
  const preset = SFX_LIBRARY.find((p) => p.id === sfxId) || SFX_LIBRARY[0];
  const duration = preset.duration;
  const totalSamples = Math.max(1024, Math.floor(duration * sampleRate));
  const L = new Float32Array(totalSamples);
  const R = new Float32Array(totalSamples);

  let seed = 1337;
  for (let i = 0; i < sfxId.length; i++) seed = (seed * 31 + sfxId.charCodeAt(i)) >>> 0;
  const rand = createRng(seed);

  const addStereo = (i: number, mono: number, pan = 0) => {
    if (i < 0 || i >= totalSamples) return;
    const lg = Math.cos(((pan + 1) * Math.PI) / 4);
    const rg = Math.sin(((pan + 1) * Math.PI) / 4);
    L[i] += mono * lg;
    R[i] += mono * rg;
  };

  switch (preset.id) {
    case 'cinematic_boom': {
      let ph1 = 0;
      let ph2 = 0;
      let lp = 0;
      for (let i = 0; i < totalSamples; i++) {
        const t = i / sampleRate;
        const subFreq = 115 * Math.exp(-t * 3.8) + 34;
        ph1 += (2 * Math.PI * subFreq) / sampleRate;
        ph2 += (2 * Math.PI * (subFreq * 1.502)) / sampleRate;
        const sub = Math.sin(ph1) * Math.exp(-t * 1.15) * 1.2;
        const brass = softClip(Math.sin(ph2) * 2.4 + Math.sin(ph1 * 2) * 1.2) * Math.exp(-t * 1.5) * 0.45;
        const rawN = rand();
        lp = lp * 0.88 + rawN * 0.12;
        const impact = (rawN * Math.exp(-t * 28) * 0.8 + lp * Math.exp(-t * 2.2) * 0.9);
        const s = softClip((sub + brass + impact) * (1 - Math.exp(-t * 160)));
        L[i] = s;
        R[i] = softClip((sub * 0.98 + brass * 1.04 + impact * 0.96) * (1 - Math.exp(-t * 160)));
      }
      applyStereoReverb(L, R, sampleRate, 0.35, 0.55);
      break;
    }

    case 'cinematic_ending': {
      let ph = 0;
      let lp = 0;
      const chord = [55, 82.41, 110, 164.81, 220]; // A power chord braam
      for (let i = 0; i < totalSamples; i++) {
        const t = i / sampleRate;
        const hitEnv = (1 - Math.exp(-t * 200)) * Math.exp(-t * 0.85);
        const f = 140 * Math.exp(-t * 5.2) + 36;
        ph += (2 * Math.PI * f) / sampleRate;
        let brass = 0;
        for (let k = 0; k < chord.length; k++) {
          brass += Math.sin(2 * Math.PI * chord[k] * t + Math.sin(t * 2.5) * 0.3) * (0.28 / (k * 0.35 + 1));
        }
        const n = rand();
        lp = lp * 0.92 + n * 0.08;
        const crack = n * Math.exp(-t * 35) * 0.9 + lp * Math.exp(-t * 1.4) * 0.7;
        const sL = softClip((Math.sin(ph) * 1.1 + softClip(brass * 2.2) * 0.6 + crack) * hitEnv);
        const sR = softClip((Math.sin(ph + 0.04) * 1.1 + softClip(brass * 2.1) * 0.62 + crack * 0.95) * hitEnv);
        L[i] = sL;
        R[i] = sR;
      }
      applyStereoReverb(L, R, sampleRate, 0.42, 0.62);
      break;
    }

    case 'trailer_riser': {
      let ph1 = 0;
      let ph2 = 0;
      let lp = 0;
      for (let i = 0; i < totalSamples; i++) {
        const t = i / sampleRate;
        const p = t / duration;
        const curve = p * p;
        const f1 = 45 + curve * 780;
        const f2 = 68 + curve * 1170;
        ph1 += (2 * Math.PI * f1) / sampleRate;
        ph2 += (2 * Math.PI * f2) / sampleRate;
        const env = Math.pow(p, 1.5) * (t > duration - 0.08 ? Math.max(0, (duration - t) / 0.08) : 1);
        const n = rand();
        const alpha = 0.02 + curve * 0.45;
        lp = lp + alpha * (n - lp);
        const synth = softClip((Math.sin(ph1) + 0.6 * Math.sin(ph2) + 0.3 * Math.sin(ph1 * 3)) * 1.3);
        const pulse = 0.75 + 0.25 * Math.sin(2 * Math.PI * (2 + curve * 14) * t);
        L[i] = (synth * 0.55 + lp * 0.65) * env * pulse;
        R[i] = (synth * 0.52 + lp * 0.7) * env * (0.75 + 0.25 * Math.cos(2 * Math.PI * (2 + curve * 14) * t));
      }
      applyStereoReverb(L, R, sampleRate, 0.28, 0.45);
      break;
    }

    case 'trailer_tension_drone': {
      let lp = 0;
      for (let i = 0; i < totalSamples; i++) {
        const t = i / sampleRate;
        const env = Math.min(1, t / 0.8) * Math.min(1, (duration - t) / 0.8);
        const lfo = 0.65 + 0.35 * Math.sin(2 * Math.PI * 0.45 * t);
        const d1 = Math.sin(2 * Math.PI * 41.2 * t); // E1
        const d2 = Math.sin(2 * Math.PI * 41.6 * t + 0.7); // detuned beat
        const d3 = Math.sin(2 * Math.PI * 61.74 * t) * 0.45; // B1
        const d4 = Math.sin(2 * Math.PI * 123.47 * t + Math.sin(t * 0.9) * 1.4) * 0.25;
        lp = lp * 0.97 + rand() * 0.03;
        L[i] = softClip((d1 * 0.5 + d2 * 0.45 + d3 + d4 * lfo + lp * 0.5) * 0.9) * env;
        R[i] = softClip((d1 * 0.45 + d2 * 0.52 + d3 * 0.95 - d4 * lfo * 0.8 + lp * 0.55) * 0.9) * env;
      }
      applyStereoReverb(L, R, sampleRate, 0.35, 0.5);
      break;
    }

    case 'epic_trailer_music': {
      // 8s Epic trailer percussion + brass ostinato in D minor (120 BPM -> 0.5s beat)
      const beatSec = 0.5;
      const notes = [73.42, 73.42, 87.31, 82.41, 65.41, 65.41, 73.42, 110.0]; // D2, F2, E2, C2, D2, A2
      let lp = 0;
      for (let i = 0; i < totalSamples; i++) {
        const t = i / sampleRate;
        const beatIdx = Math.floor(t / beatSec);
        const beatT = t % beatSec;
        const barIdx = Math.floor(t / (beatSec * 2)) % notes.length;
        const root = notes[barIdx];
        const envMaster = Math.min(1, t / 0.3) * Math.min(1, (duration - t) / 0.6);

        // Taiko war drum on every beat + double hit on beat 3
        const drumFreq = 95 * Math.exp(-beatT * 14) + 42;
        const drum = Math.sin(2 * Math.PI * drumFreq * beatT) * Math.exp(-beatT * 6.5) * (beatIdx % 2 === 0 ? 0.95 : 0.65);
        const snare = beatIdx % 2 === 1 ? rand() * Math.exp(-beatT * 18) * 0.45 : 0;

        // Epic brass chord swell
        const brassEnv = (0.55 + 0.45 * Math.sin(Math.PI * ((t % 1.0) / 1.0))) * (0.7 + 0.3 * (t / duration));
        const b1 = Math.sin(2 * Math.PI * root * t) + 0.5 * Math.sin(2 * Math.PI * root * 2 * t) + 0.35 * Math.sin(2 * Math.PI * root * 1.5 * t);
        const brass = softClip(b1 * 1.4) * 0.38 * brassEnv;

        // Strings ostinato 16th-note pulse
        const pulseT = t % 0.125;
        const str = Math.sin(2 * Math.PI * root * 4 * t) * Math.exp(-pulseT * 12) * 0.16;

        lp = lp * 0.9 + rand() * 0.1;
        const sL = softClip((drum + snare * 0.8 + brass + str + lp * 0.08) * envMaster);
        const sR = softClip((drum * 0.96 + snare * 1.1 + brass * 1.03 - str * 0.7 + lp * 0.08) * envMaster);
        L[i] = sL;
        R[i] = sR;
      }
      applyStereoReverb(L, R, sampleRate, 0.32, 0.52);
      break;
    }

    case 'action_trailer_beat': {
      // High-energy 136 BPM hybrid action trailer pulse
      const stepSec = 60 / 136 / 2; // 8th notes
      const pattern = [1, 0, 1, 1, 0, 1, 0, 1];
      const bassNotes = [55, 55, 65.41, 61.74]; // A1, C2, B1
      for (let i = 0; i < totalSamples; i++) {
        const t = i / sampleRate;
        const stepIdx = Math.floor(t / stepSec);
        const stepT = t % stepSec;
        const envMaster = Math.min(1, t / 0.15) * Math.min(1, (duration - t) / 0.45);
        const hit = pattern[stepIdx % pattern.length];
        const kick = hit ? Math.sin(2 * Math.PI * (120 * Math.exp(-stepT * 24) + 38) * stepT) * Math.exp(-stepT * 9) * 0.9 : 0;
        const metal = stepIdx % 4 === 2 ? (Math.sin(2 * Math.PI * 820 * stepT) + rand() * 0.8) * Math.exp(-stepT * 26) * 0.38 : 0;
        const bassF = bassNotes[Math.floor(t / 2) % bassNotes.length];
        const bass = softClip(Math.sin(2 * Math.PI * bassF * t) * 2.2 + Math.sin(2 * Math.PI * bassF * 2 * t)) * 0.32 * Math.exp(-stepT * 3.5);
        const arpF = bassF * (stepIdx % 2 === 0 ? 4 : 6);
        const arp = Math.sin(2 * Math.PI * arpF * t) * Math.exp(-stepT * 14) * 0.18;

        L[i] = softClip((kick + bass + metal * 0.7 + arp * 1.1) * envMaster);
        R[i] = softClip((kick + bass + metal * 1.2 + arp * 0.7) * envMaster);
      }
      applyStereoReverb(L, R, sampleRate, 0.24, 0.42);
      break;
    }

    case 'drama_series_piano': {
      // Emotional TV drama arpeggio piano + warm pad (Am -> F -> C -> G)
      const chords = [
        [220, 261.63, 329.63, 440],
        [174.61, 220, 261.63, 349.23],
        [130.81, 196.0, 261.63, 329.63],
        [196.0, 246.94, 293.66, 392.0],
      ];
      for (let i = 0; i < totalSamples; i++) {
        const t = i / sampleRate;
        const envMaster = Math.min(1, t / 0.4) * Math.min(1, (duration - t) / 0.9);
        const cIdx = Math.floor(t / 2.0) % chords.length;
        const chord = chords[cIdx];
        const noteSlot = Math.floor((t % 2.0) / 0.5);
        const noteT = (t % 2.0) % 0.5;
        const f = chord[noteSlot % chord.length];
        // Piano-like harmonic decay
        const piano =
          (Math.sin(2 * Math.PI * f * noteT) * 0.7 +
            Math.sin(2 * Math.PI * f * 2 * noteT) * 0.25 * Math.exp(-noteT * 4) +
            Math.sin(2 * Math.PI * f * 3 * noteT) * 0.1 * Math.exp(-noteT * 7)) *
          (1 - Math.exp(-noteT * 180)) *
          Math.exp(-noteT * 2.4);

        // Warm emotional string pad underneath
        let pad = 0;
        for (const cf of chord) {
          pad += Math.sin(2 * Math.PI * (cf * 0.5) * t + Math.sin(t * 1.2) * 0.08) * 0.11;
        }
        L[i] = softClip((piano * 0.65 + pad * 0.85) * envMaster);
        R[i] = softClip((piano * 0.55 + pad * 0.95) * envMaster);
      }
      applyStereoReverb(L, R, sampleRate, 0.42, 0.58);
      break;
    }

    case 'reverse_cymbal': {
      for (let i = 0; i < totalSamples; i++) {
        const t = i / sampleRate;
        const p = t / duration;
        const env = Math.pow(p, 3.2) * (t > duration - 0.04 ? (duration - t) / 0.04 : 1);
        const shimmer =
          rand() * 0.65 +
          Math.sin(2 * Math.PI * 3100 * t) * 0.15 +
          Math.sin(2 * Math.PI * 4730 * t) * 0.12 +
          Math.sin(2 * Math.PI * 6890 * t) * 0.1;
        L[i] = shimmer * env;
        R[i] = (shimmer * 0.85 + rand() * 0.2) * env;
      }
      highpassInPlace(L, sampleRate, 1400);
      highpassInPlace(R, sampleRate, 1400);
      applyStereoReverb(L, R, sampleRate, 0.3, 0.5);
      break;
    }

    case 'pistol_shot': {
      let lp = 0;
      for (let i = 0; i < totalSamples; i++) {
        const t = i / sampleRate;
        const crack = rand() * Math.exp(-t * 48) * 1.8;
        const body = Math.sin(2 * Math.PI * (240 * Math.exp(-t * 28) + 55) * t) * Math.exp(-t * 16) * 1.1;
        const n = rand();
        lp = lp * 0.82 + n * 0.18;
        const tail = lp * Math.exp(-t * 4.5) * 0.65;
        const s = softClip(crack + body + tail);
        L[i] = s;
        R[i] = softClip(crack * 0.96 + body + tail * 1.05);
      }
      applyStereoReverb(L, R, sampleRate, 0.34, 0.52);
      break;
    }

    case 'shotgun_blast': {
      let lp = 0;
      for (let i = 0; i < totalSamples; i++) {
        const t = i / sampleRate;
        const blast = rand() * Math.exp(-t * 24) * 2.1;
        const subBoom = Math.sin(2 * Math.PI * (165 * Math.exp(-t * 14) + 38) * t) * Math.exp(-t * 7.5) * 1.45;
        const n = rand();
        lp = lp * 0.88 + n * 0.12;
        const rumble = lp * Math.exp(-t * 2.8) * 0.95;
        // Pump-action clack at 0.95s
        const pumpT = t - 0.95;
        const pump =
          pumpT > 0 && pumpT < 0.25
            ? (Math.sin(2 * Math.PI * 1400 * pumpT) + rand() * 0.7) * Math.exp(-Math.abs(pumpT - 0.05) * 60) * 0.35 +
              (Math.sin(2 * Math.PI * 1900 * pumpT) + rand() * 0.7) * Math.exp(-Math.abs(pumpT - 0.17) * 65) * 0.35
            : 0;
        L[i] = softClip(blast + subBoom + rumble + pump);
        R[i] = softClip(blast * 0.94 + subBoom + rumble * 1.06 + pump * 0.9);
      }
      applyStereoReverb(L, R, sampleRate, 0.38, 0.56);
      break;
    }

    case 'silenced_gun': {
      for (let i = 0; i < totalSamples; i++) {
        const t = i / sampleRate;
        const chirp = Math.sin(2 * Math.PI * (900 * Math.exp(-t * 55) + 120) * t) * Math.exp(-t * 32) * 0.9;
        const air = rand() * Math.exp(-t * 38) * 0.85;
        const bolt = Math.sin(2 * Math.PI * 2400 * t) * Math.exp(-Math.abs(t - 0.055) * 140) * 0.4;
        const s = softClip(chirp + air + bolt);
        L[i] = s;
        R[i] = s * 0.96;
      }
      applyStereoReverb(L, R, sampleRate, 0.18, 0.3);
      break;
    }

    case 'gun_reload': {
      const clicks = [
        { at: 0.08, f: 1650, d: 75, amp: 0.75 },
        { at: 0.24, f: 2200, d: 90, amp: 0.65 },
        { at: 0.52, f: 1350, d: 60, amp: 0.95 },
        { at: 0.74, f: 2600, d: 85, amp: 0.85 },
      ];
      for (let i = 0; i < totalSamples; i++) {
        const t = i / sampleRate;
        let s = 0;
        for (const c of clicks) {
          const dt = t - c.at;
          if (dt >= 0 && dt < 0.18) {
            s += (Math.sin(2 * Math.PI * c.f * dt) * 0.5 + Math.sin(2 * Math.PI * c.f * 1.47 * dt) * 0.35 + rand() * 0.6) * Math.exp(-dt * c.d) * c.amp;
          }
        }
        L[i] = softClip(s);
        R[i] = softClip(s * 0.95);
      }
      applyStereoReverb(L, R, sampleRate, 0.16, 0.25);
      break;
    }

    case 'knife_slash': {
      let ph = 0;
      for (let i = 0; i < totalSamples; i++) {
        const t = i / sampleRate;
        const f = 1800 + t * 2400;
        ph += (2 * Math.PI * f) / sampleRate;
        const ring = (Math.sin(ph) * 0.5 + Math.sin(ph * 1.63) * 0.35 + Math.sin(ph * 2.41) * 0.25) * Math.exp(-t * 5.2);
        const swish = rand() * Math.sin(Math.PI * Math.min(1, t / 0.45)) * Math.exp(-t * 4.0) * 0.75;
        L[i] = softClip((ring * 0.75 + swish) * (1 - Math.exp(-t * 140)));
        R[i] = softClip((ring * 0.82 + swish * 0.9) * (1 - Math.exp(-t * 140)));
      }
      highpassInPlace(L, sampleRate, 700);
      highpassInPlace(R, sampleRate, 700);
      applyStereoReverb(L, R, sampleRate, 0.22, 0.38);
      break;
    }

    case 'sword_clash': {
      const modes = [1180, 1890, 2740, 3920, 5410];
      for (let i = 0; i < totalSamples; i++) {
        const t = i / sampleRate;
        let metal = 0;
        for (let k = 0; k < modes.length; k++) {
          metal += Math.sin(2 * Math.PI * modes[k] * t) * Math.exp(-t * (3.0 + k * 0.9)) * (0.45 / (k * 0.4 + 1));
        }
        const spark = rand() * Math.exp(-t * 36) * 0.95;
        L[i] = softClip((metal + spark) * 1.15);
        R[i] = softClip((metal * 0.92 + spark * 1.05) * 1.15);
      }
      applyStereoReverb(L, R, sampleRate, 0.28, 0.45);
      break;
    }

    case 'heavy_punch': {
      let lp = 0;
      for (let i = 0; i < totalSamples; i++) {
        const t = i / sampleRate;
        const thud = Math.sin(2 * Math.PI * (150 * Math.exp(-t * 22) + 42) * t) * Math.exp(-t * 11) * 1.5;
        const slap = rand() * Math.exp(-t * 45) * 0.95;
        lp = lp * 0.84 + rand() * 0.16;
        const meat = lp * Math.exp(-t * 14) * 0.9;
        const s = softClip((thud + slap + meat) * (1 - Math.exp(-t * 300)));
        L[i] = s;
        R[i] = s * 0.97;
      }
      applyStereoReverb(L, R, sampleRate, 0.16, 0.25);
      break;
    }

    case 'fight_slap': {
      for (let i = 0; i < totalSamples; i++) {
        const t = i / sampleRate;
        const whip = rand() * Math.exp(-Math.abs(t - 0.07) * 55) * 0.45;
        const crack = t >= 0.08 ? rand() * Math.exp(-(t - 0.08) * 34) * 1.5 : 0;
        const low = t >= 0.08 ? Math.sin(2 * Math.PI * 110 * (t - 0.08)) * Math.exp(-(t - 0.08) * 18) * 0.7 : 0;
        L[i] = softClip(whip + crack + low);
        R[i] = softClip(whip + crack * 0.95 + low);
      }
      applyStereoReverb(L, R, sampleRate, 0.18, 0.3);
      break;
    }

    case 'big_explosion': {
      let lp1 = 0;
      let lp2 = 0;
      let ph = 0;
      for (let i = 0; i < totalSamples; i++) {
        const t = i / sampleRate;
        const f = 95 * Math.exp(-t * 3.5) + 26;
        ph += (2 * Math.PI * f) / sampleRate;
        const n = rand();
        lp1 = lp1 * 0.92 + n * 0.08;
        lp2 = lp2 * 0.975 + n * 0.025;
        const flash = n * Math.exp(-t * 16) * 1.3;
        const fire = lp1 * Math.exp(-t * 1.6) * 1.4;
        const rumble = (lp2 * 1.8 + Math.sin(ph) * 0.9) * Math.exp(-t * 0.95);
        const s = softClip((flash + fire + rumble) * (1 - Math.exp(-t * 180)));
        L[i] = s;
        R[i] = softClip((flash * 0.95 + fire * 1.05 + rumble * 0.97) * (1 - Math.exp(-t * 180)));
      }
      applyStereoReverb(L, R, sampleRate, 0.36, 0.55);
      break;
    }

    case 'car_ignition': {
      let ph = 0;
      for (let i = 0; i < totalSamples; i++) {
        const t = i / sampleRate;
        let s = 0;
        if (t < 0.85) {
          // Starter motor cranking pulses
          const crankMod = 0.5 + 0.5 * Math.sin(2 * Math.PI * 7.5 * t);
          const f = 95 + crankMod * 40;
          ph += (2 * Math.PI * f) / sampleRate;
          s = (softClip(Math.sin(ph) * 2.5) * 0.45 + rand() * 0.25) * crankMod;
        } else {
          // Engine catches -> rev flare -> settles to idle
          const et = t - 0.85;
          const rpmFreq = 58 + 75 * Math.exp(-et * 3.2) + 4 * Math.sin(2 * Math.PI * 9 * et);
          ph += (2 * Math.PI * rpmFreq) / sampleRate;
          const eng = softClip(Math.sin(ph) * 1.8 + Math.sin(ph * 2) * 0.9 + Math.sin(ph * 3) * 0.5);
          const env = Math.min(1, (duration - t) / 0.35);
          s = (eng * 0.65 + rand() * 0.14) * env;
        }
        L[i] = softClip(s);
        R[i] = softClip(s * 0.96);
      }
      lowpassInPlace(L, sampleRate, 1600);
      lowpassInPlace(R, sampleRate, 1600);
      break;
    }

    case 'sports_car_rev': {
      let ph = 0;
      for (let i = 0; i < totalSamples; i++) {
        const t = i / sampleRate;
        // Double throttle rev curve
        const rev1 = Math.exp(-Math.pow((t - 0.85) / 0.45, 2));
        const rev2 = Math.exp(-Math.pow((t - 1.95) / 0.55, 2));
        const freq = 62 + rev1 * 145 + rev2 * 195;
        ph += (2 * Math.PI * freq) / sampleRate;
        const growl =
          Math.sin(ph) +
          0.75 * Math.sin(ph * 2) +
          0.55 * Math.sin(ph * 3) +
          0.35 * Math.sin(ph * 4.5);
        const env = Math.min(1, t / 0.12) * Math.min(1, (duration - t) / 0.35);
        const exhaust = softClip(growl * 1.55) * 0.65 + rand() * 0.12 * (0.4 + rev1 + rev2);
        L[i] = exhaust * env;
        R[i] = (exhaust * 0.95 + Math.sin(ph * 1.5) * 0.08) * env;
      }
      lowpassInPlace(L, sampleRate, 2600);
      lowpassInPlace(R, sampleRate, 2600);
      applyStereoReverb(L, R, sampleRate, 0.2, 0.35);
      break;
    }

    case 'motorcycle_pass': {
      let ph = 0;
      for (let i = 0; i < totalSamples; i++) {
        const t = i / sampleRate;
        const center = duration * 0.5;
        const rel = t - center;
        // True Doppler pitch drop & left-to-right stereo pan!
        const doppler = 1 - 0.38 * Math.tanh(rel * 2.8);
        const freq = 185 * doppler;
        ph += (2 * Math.PI * freq) / sampleRate;
        const distAmp = 1 / (1 + rel * rel * 4.2);
        const engine = softClip(Math.sin(ph) * 1.8 + Math.sin(ph * 2) * 1.2 + Math.sin(ph * 3) * 0.7) * 0.65;
        const wind = rand() * 0.32 * distAmp;
        const pan = Math.tanh(rel * 2.2); // -1 (left) -> +1 (right)
        addStereo(i, (engine + wind) * distAmp, pan);
      }
      break;
    }

    case 'tire_screech': {
      let ph1 = 0;
      let ph2 = 0;
      for (let i = 0; i < totalSamples; i++) {
        const t = i / sampleRate;
        const env = Math.min(1, t / 0.12) * Math.min(1, (duration - t) / 0.35);
        const f1 = 1520 + 260 * Math.sin(2 * Math.PI * 1.3 * t) + 55 * Math.sin(2 * Math.PI * 22 * t);
        const f2 = 2280 + 310 * Math.sin(2 * Math.PI * 1.1 * t + 1);
        ph1 += (2 * Math.PI * f1) / sampleRate;
        ph2 += (2 * Math.PI * f2) / sampleRate;
        const screech = softClip((Math.sin(ph1) * 0.7 + Math.sin(ph2) * 0.5 + rand() * 0.45) * 1.4);
        L[i] = screech * 0.65 * env;
        R[i] = screech * 0.62 * env;
      }
      highpassInPlace(L, sampleRate, 900);
      highpassInPlace(R, sampleRate, 900);
      applyStereoReverb(L, R, sampleRate, 0.2, 0.35);
      break;
    }

    case 'car_horn': {
      // Classic dual-tone European/US car horn (400 Hz + 500 Hz saw-like)
      for (let i = 0; i < totalSamples; i++) {
        const t = i / sampleRate;
        const honk1 = t > 0.05 && t < 0.42 ? 1 : 0;
        const honk2 = t > 0.54 && t < 1.15 ? 1 : 0;
        const gate = Math.max(honk1, honk2);
        const h1 = Math.sin(2 * Math.PI * 405 * t) + 0.5 * Math.sin(2 * Math.PI * 810 * t) + 0.3 * Math.sin(2 * Math.PI * 1215 * t);
        const h2 = Math.sin(2 * Math.PI * 510 * t) + 0.5 * Math.sin(2 * Math.PI * 1020 * t) + 0.3 * Math.sin(2 * Math.PI * 1530 * t);
        const s = softClip((h1 + h2) * 0.85) * 0.65 * gate;
        L[i] = s;
        R[i] = s * 0.96;
      }
      applyStereoReverb(L, R, sampleRate, 0.22, 0.32);
      break;
    }

    case 'police_siren': {
      let ph = 0;
      for (let i = 0; i < totalSamples; i++) {
        const t = i / sampleRate;
        const env = Math.min(1, t / 0.2) * Math.min(1, (duration - t) / 0.35);
        const wail = 0.5 - 0.5 * Math.cos(2 * Math.PI * 0.65 * t);
        const freq = 640 + wail * 720;
        ph += (2 * Math.PI * freq) / sampleRate;
        const s = softClip((Math.sin(ph) * 1.1 + Math.sin(ph * 2) * 0.35 + Math.sin(ph * 3) * 0.2)) * 0.62 * env;
        const pan = 0.4 * Math.sin(2 * Math.PI * 0.25 * t);
        addStereo(i, s, pan);
      }
      applyStereoReverb(L, R, sampleRate, 0.3, 0.45);
      break;
    }

    case 'door_slam': {
      let lp = 0;
      for (let i = 0; i < totalSamples; i++) {
        const t = i / sampleRate;
        const thud = Math.sin(2 * Math.PI * (125 * Math.exp(-t * 18) + 44) * t) * Math.exp(-t * 11) * 1.4;
        const wood = Math.sin(2 * Math.PI * 310 * t) * Math.exp(-t * 24) * 0.55;
        const n = rand();
        lp = lp * 0.8 + n * 0.2;
        const rattle = lp * Math.exp(-t * 15) * 0.95;
        const latch = t > 0.03 ? Math.sin(2 * Math.PI * 1950 * (t - 0.03)) * Math.exp(-(t - 0.03) * 70) * 0.45 : 0;
        const s = softClip((thud + wood + rattle + latch) * (1 - Math.exp(-t * 250)));
        L[i] = s;
        R[i] = s * 0.96;
      }
      applyStereoReverb(L, R, sampleRate, 0.28, 0.44);
      break;
    }

    case 'creaky_door': {
      let ph = 0;
      for (let i = 0; i < totalSamples; i++) {
        const t = i / sampleRate;
        const env = Math.min(1, t / 0.15) * Math.min(1, (duration - t) / 0.3);
        // Slow stick-slip impulse train -> classic horror door creak
        const rate = 28 + 38 * Math.sin(Math.PI * (t / duration)) + 12 * Math.sin(2 * Math.PI * 2.7 * t);
        ph += (2 * Math.PI * rate) / sampleRate;
        const impulse = Math.pow(Math.max(0, Math.sin(ph)), 6);
        const woodRes = Math.sin(2 * Math.PI * (420 + t * 140) * t) * 0.6 + Math.sin(2 * Math.PI * (790 + t * 90) * t) * 0.4;
        const s = softClip(impulse * woodRes * 2.2) * 0.72 * env;
        L[i] = s;
        R[i] = s * 0.92;
      }
      applyStereoReverb(L, R, sampleRate, 0.34, 0.48);
      break;
    }

    case 'door_knock': {
      const knocks = [0.1, 0.42, 0.74];
      for (let i = 0; i < totalSamples; i++) {
        const t = i / sampleRate;
        let s = 0;
        for (const k of knocks) {
          const dt = t - k;
          if (dt >= 0 && dt < 0.28) {
            const body = Math.sin(2 * Math.PI * (185 * Math.exp(-dt * 24) + 115) * dt) * Math.exp(-dt * 22);
            const tap = rand() * Math.exp(-dt * 65) * 0.5;
            s += (body * 1.15 + tap);
          }
        }
        L[i] = softClip(s);
        R[i] = softClip(s * 0.96);
      }
      applyStereoReverb(L, R, sampleRate, 0.22, 0.35);
      break;
    }

    case 'heartbeat_tension': {
      const period = 0.92;
      for (let i = 0; i < totalSamples; i++) {
        const t = i / sampleRate;
        const cyc = t % period;
        const lub = Math.sin(2 * Math.PI * (68 * Math.exp(-cyc * 14) + 34) * cyc) * Math.exp(-cyc * 13) * 1.25;
        const dt2 = cyc - 0.23;
        const dub = dt2 > 0 ? Math.sin(2 * Math.PI * (58 * Math.exp(-dt2 * 16) + 32) * dt2) * Math.exp(-dt2 * 15) * 0.95 : 0;
        const env = Math.min(1, (duration - t) / 0.3);
        const s = softClip((lub + dub) * env);
        L[i] = s;
        R[i] = s;
      }
      lowpassInPlace(L, sampleRate, 260);
      lowpassInPlace(R, sampleRate, 260);
      break;
    }

    case 'ticking_clock': {
      const step = 0.5;
      for (let i = 0; i < totalSamples; i++) {
        const t = i / sampleRate;
        const idx = Math.floor(t / step);
        const dt = t % step;
        const f = idx % 2 === 0 ? 2900 : 2250;
        const tick = (Math.sin(2 * Math.PI * f * dt) * 0.7 + rand() * 0.5) * Math.exp(-dt * 95);
        L[i] = tick * 0.85;
        R[i] = tick * 0.85;
      }
      applyStereoReverb(L, R, sampleRate, 0.2, 0.3);
      break;
    }

    case 'camera_shutter': {
      for (let i = 0; i < totalSamples; i++) {
        const t = i / sampleRate;
        const c1 = (rand() * 0.8 + Math.sin(2 * Math.PI * 3400 * t) * 0.5) * Math.exp(-t * 95);
        const dt2 = t - 0.085;
        const c2 = dt2 > 0 ? (rand() * 0.75 + Math.sin(2 * Math.PI * 2600 * dt2) * 0.45) * Math.exp(-dt2 * 85) : 0;
        const s = softClip((c1 + c2) * 1.1);
        L[i] = s;
        R[i] = s * 0.95;
      }
      break;
    }

    case 'crowd_applause': {
      let lpL = 0;
      let lpR = 0;
      for (let i = 0; i < totalSamples; i++) {
        const t = i / sampleRate;
        const env = Math.min(1, t / 0.45) * Math.min(1, (duration - t) / 0.85);
        // Overlapping rhythmic clap bursts + ambient crowd murmur
        const clapModL = 0.55 + 0.45 * Math.sin(2 * Math.PI * 11.5 * t) * Math.sin(2 * Math.PI * 4.3 * t);
        const clapModR = 0.55 + 0.45 * Math.sin(2 * Math.PI * 13.1 * t + 1.1) * Math.sin(2 * Math.PI * 3.9 * t);
        const nL = rand();
        const nR = rand();
        lpL = lpL * 0.7 + nL * 0.3;
        lpR = lpR * 0.7 + nR * 0.3;
        L[i] = lpL * clapModL * 0.78 * env;
        R[i] = lpR * clapModR * 0.78 * env;
      }
      highpassInPlace(L, sampleRate, 320);
      highpassInPlace(R, sampleRate, 320);
      applyStereoReverb(L, R, sampleRate, 0.35, 0.48);
      break;
    }

    case 'fast_whoosh': {
      let lp = 0;
      for (let i = 0; i < totalSamples; i++) {
        const t = i / sampleRate;
        const p = t / duration;
        const bell = Math.pow(Math.sin(Math.PI * p), 1.6);
        const alpha = 0.03 + bell * 0.42;
        lp = lp + alpha * (rand() - lp);
        const pan = (p - 0.5) * 1.4;
        addStereo(i, lp * bell * 1.35, clampNum(pan, -1, 1));
      }
      break;
    }

    case 'deep_whoosh': {
      let lp = 0;
      let ph = 0;
      for (let i = 0; i < totalSamples; i++) {
        const t = i / sampleRate;
        const p = t / duration;
        const bell = Math.pow(Math.sin(Math.PI * p), 1.4);
        const f = 45 + bell * 130;
        ph += (2 * Math.PI * f) / sampleRate;
        const alpha = 0.02 + bell * 0.25;
        lp = lp + alpha * (rand() - lp);
        const s = softClip((lp * 1.1 + Math.sin(ph) * 0.75) * bell * 1.25);
        addStereo(i, s, (p - 0.5) * 1.2);
      }
      applyStereoReverb(L, R, sampleRate, 0.28, 0.45);
      break;
    }

    case 'glitch_zap': {
      for (let i = 0; i < totalSamples; i++) {
        const t = i / sampleRate;
        const block = Math.floor(t * 28);
        const f = 180 + ((block * 317) % 1800);
        const env = (1 - t / duration) * (block % 3 === 0 ? 1 : 0.45);
        const sq = Math.sign(Math.sin(2 * Math.PI * f * t));
        const bit = Math.round((sq * 0.5 + rand() * 0.5) * 4) / 4;
        L[i] = bit * env * 0.75;
        R[i] = (block % 2 === 0 ? bit : -bit * 0.8) * env * 0.75;
      }
      break;
    }

    case 'social_pop': {
      let ph = 0;
      for (let i = 0; i < totalSamples; i++) {
        const t = i / sampleRate;
        // Cute upward pop + bright chime ding
        const popF = 320 + 680 * Math.min(1, t / 0.07);
        ph += (2 * Math.PI * popF) / sampleRate;
        const pop = Math.sin(ph) * Math.exp(-t * 28) * 0.9;
        const ding = t > 0.05 ? (Math.sin(2 * Math.PI * 1318.5 * (t - 0.05)) * 0.55 + Math.sin(2 * Math.PI * 2637 * (t - 0.05)) * 0.2) * Math.exp(-(t - 0.05) * 8) : 0;
        const s = softClip(pop + ding);
        L[i] = s;
        R[i] = s;
      }
      applyStereoReverb(L, R, sampleRate, 0.2, 0.35);
      break;
    }
  }

  // Normalize peak cleanly to -1 dB (0.89) and prevent any NaN/Inf
  let maxAbs = 0.001;
  for (let i = 0; i < totalSamples; i++) {
    const aL = Number.isFinite(L[i]) ? Math.abs(L[i]) : 0;
    const aR = Number.isFinite(R[i]) ? Math.abs(R[i]) : 0;
    if (aL > maxAbs) maxAbs = aL;
    if (aR > maxAbs) maxAbs = aR;
  }
  const gain = 0.89 / maxAbs;

  // Build normalized 80-bar waveform peaks for Timeline
  const bars = 80;
  const barStep = Math.max(1, Math.floor(totalSamples / bars));
  const waveform: number[] = [];
  for (let b = 0; b < bars; b++) {
    let peak = 0;
    const s0 = b * barStep;
    const s1 = Math.min(totalSamples, s0 + barStep);
    for (let j = s0; j < s1; j += Math.max(1, Math.floor((s1 - s0) / 16))) {
      const v = Math.max(Math.abs(L[j]), Math.abs(R[j])) * gain;
      if (v > peak) peak = v;
    }
    waveform.push(Number(Math.min(1, peak).toFixed(3)));
  }

  // Encode 16-bit PCM Stereo RIFF WAVE
  const numChannels = 2;
  const bitsPerSample = 16;
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const dataSize = totalSamples * blockAlign;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // AudioFormat = 1 (PCM)
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < totalSamples; i++) {
    const sl = clampNum((Number.isFinite(L[i]) ? L[i] : 0) * gain, -1, 1);
    const sr = clampNum((Number.isFinite(R[i]) ? R[i] : 0) * gain, -1, 1);
    view.setInt16(offset, Math.round(sl * 32767), true);
    offset += 2;
    view.setInt16(offset, Math.round(sr * 32767), true);
    offset += 2;
  }

  return {
    wavBytes: new Uint8Array(buffer),
    duration,
    waveform,
  };
}

function clampNum(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}
