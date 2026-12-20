import type { MediaTrack } from '../types/media';

interface DemoSpec {
  key: string;
  title: string;
  artist: string;
  durationSec: number;
  bpm: number;
  accentHue: number;
  chords: number[][];
  bass: number[];
  filename: string;
}

const DEMO_SPECS: DemoSpec[] = [
  {
    key: 'midnight-pulse',
    title: 'Midnight Pulse (Synth Demo)',
    artist: 'Zema Studio Engine',
    durationSec: 28,
    bpm: 112,
    accentHue: 258,
    chords: [
      [220.0, 261.63, 329.63, 392.0], // Am7
      [174.61, 220.0, 261.63, 329.63], // Fmaj7
      [196.0, 246.94, 293.66, 392.0], // G
      [164.81, 196.0, 246.94, 329.63], // Em7
    ],
    bass: [110.0, 87.31, 98.0, 82.41],
    filename: 'midnight-pulse-demo.wav',
  },
  {
    key: 'neon-horizon',
    title: 'Neon Horizon (Ambient Demo)',
    artist: 'Zema Studio Engine',
    durationSec: 24,
    bpm: 92,
    accentHue: 192,
    chords: [
      [261.63, 329.63, 392.0, 493.88], // Cmaj7
      [220.0, 261.63, 329.63, 440.0], // Am
      [196.0, 246.94, 329.63, 392.0], // G6
      [174.61, 220.0, 293.66, 349.23], // F6
    ],
    bass: [65.41, 110.0, 98.0, 87.31],
    filename: 'neon-horizon-demo.wav',
  },
];

const wavUrlCache = new Map<string, string>();

function writeString(view: DataView, offset: number, str: string) {
  for (let i = 0; i < str.length; i++) {
    view.setUint8(offset + i, str.charCodeAt(i));
  }
}

/** Generate a real, downloadable, crisp PCM WAV audio loop locally so the player works even offline. */
function generateDemoWavUrl(spec: DemoSpec): string {
  const existing = wavUrlCache.get(spec.key);
  if (existing) return existing;

  const sampleRate = 22050;
  const numSamples = Math.floor(sampleRate * spec.durationSec);
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  // RIFF/WAV header
  writeString(view, 0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeString(view, 8, 'WAVE');
  writeString(view, 12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // byte rate
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  writeString(view, 36, 'data');
  view.setUint32(40, numSamples * 2, true);

  const beatDur = 60 / spec.bpm;
  const barDur = beatDur * 4;

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const barIdx = Math.floor(t / barDur) % spec.chords.length;
    const barPos = (t % barDur) / barDur;
    const beatPos = (t % beatDur) / beatDur;
    const stepIdx = Math.floor((t % barDur) / (beatDur / 2));

    const chord = spec.chords[barIdx];
    const bassFreq = spec.bass[barIdx];

    // Warm pad
    let pad = 0;
    for (const f of chord) {
      pad += Math.sin(2 * Math.PI * f * t) * 0.6 + Math.sin(2 * Math.PI * f * 1.003 * t) * 0.4;
    }
    const padEnv = Math.sin(Math.min(barPos, 1) * Math.PI) * 0.28 + 0.16;
    pad = (pad / chord.length) * padEnv;

    // Gentle arpeggio pluck
    const arpFreq = chord[stepIdx % chord.length] * (stepIdx >= 4 ? 2 : 1);
    const arpPos = (t % (beatDur / 2)) / (beatDur / 2);
    const arpEnv = Math.exp(-arpPos * 5.2);
    const arp = (Math.sin(2 * Math.PI * arpFreq * t) + 0.25 * Math.sin(4 * Math.PI * arpFreq * t)) * arpEnv * 0.18;

    // Deep bass pulse
    const bassEnv = Math.exp(-beatPos * 2.8) * 0.45 + 0.18;
    const bass = Math.sin(2 * Math.PI * bassFreq * t) * bassEnv * 0.34;

    // Soft kick thump on beats 1 & 3
    const kickBeat = t % (beatDur * 2);
    const kickEnv = Math.exp(-kickBeat * 14);
    const kickFreq = 52 + 95 * Math.exp(-kickBeat * 28);
    const kick = Math.sin(2 * Math.PI * kickFreq * kickBeat) * kickEnv * 0.28;

    // Subtle hi-hat shimmer
    const hatPos = (t + beatDur / 2) % beatDur;
    const hatEnv = Math.exp(-hatPos * 42);
    const hat = (((Math.sin(i * 12.9898) * 43758.5453) % 1) - 0.5) * hatEnv * 0.06;

    // Fade in/out edges
    const masterFade = Math.min(1, t / 0.5, (spec.durationSec - t) / 1.2);
    const sample = Math.max(-0.96, Math.min(0.96, (pad + arp + bass + kick + hat) * masterFade));
    view.setInt16(44 + i * 2, Math.floor(sample * 32767), true);
  }

  const blob = new Blob([buffer], { type: 'audio/wav' });
  const url = URL.createObjectURL(blob);
  wavUrlCache.set(spec.key, url);
  return url;
}

export function getDemoTracks(): MediaTrack[] {
  const now = Date.now();
  return DEMO_SPECS.map((spec, idx) => ({
    id: `demo_${spec.key}`,
    title: spec.title,
    artist: spec.artist,
    source: 'demo',
    url: generateDemoWavUrl(spec),
    duration: spec.durationSec,
    addedAt: now - idx * 1000,
    downloadable: true,
    accentHue: spec.accentHue,
    filename: spec.filename,
    demoKey: spec.key,
    isEphemeral: true,
  }));
}

export function hydrateDemoTrack(track: MediaTrack): MediaTrack {
  if (track.source !== 'demo' || !track.demoKey) return track;
  const spec = DEMO_SPECS.find((s) => s.key === track.demoKey);
  if (!spec) return track;
  return { ...track, url: generateDemoWavUrl(spec) };
}

export const SAMPLE_YOUTUBE_LINKS = [
  {
    label: 'Lofi Girl — Beats to Relax/Study',
    url: 'https://www.youtube.com/watch?v=jfKfPfyJRdk',
    artist: 'Lofi Girl',
  },
  {
    label: 'Blender — Big Buck Bunny (4K)',
    url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
    artist: 'Blender Foundation',
  },
  {
    label: 'Me at the Zoo (Classic First YT)',
    url: 'https://www.youtube.com/watch?v=jNQXAC9IVRw',
    artist: 'jawed',
  },
];
