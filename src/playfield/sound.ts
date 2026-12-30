// Plays the sounds. Effects are decoded once and started without delay, music is streamed.
// The files are optional: without them only the short beeps are heard. Sources: ASSETS.md.
import type { Blip, Effect, Track } from './cues';

const byName = <T>(files: Record<string, string>) =>
  Object.fromEntries(Object.entries(files).map(([path, url]) => [path.slice(path.lastIndexOf('/') + 1, -4).replace('music-', ''), url])) as Partial<Record<T & string, string>>;
const EFFECTS = byName<Effect>(import.meta.glob(['../assets/audio/*.mp3', '!../assets/audio/music-*.mp3'], { eager: true, query: '?inline', import: 'default' }));
const TRACKS = byName<Track>(import.meta.glob('../assets/audio/music-*.mp3', { eager: true, query: '?url', import: 'default' }));

/** Loudness of each effect next to the others, and its longest length in seconds. */
const MIX: Partial<Record<Effect, [gain: number, seconds?: number]>> = {
  flipper: [0.6, 0.25], bumper: [0.8, 0.5], sling: [0.7, 0.4], target: [0.7, 0.4], plunger: [0.8, 0.8], modem: [0.5, 1], floppy: [0.6, 1.2],
};
/** Short computer beeps are made here: pitches in Hz, played one after the other. */
const BLIPS: Record<Blip, number[]> = {
  lane: [880, 1320], magnet: [110, 165], tick: [990], move: [520], ok: [660, 990], back: [520, 350],
};
/** The same effect again within this time is skipped, so a rattling ball does not stack up. */
const REPEAT_S = 0.06;
const FADE_MS = 700;
const STEP_MS = 50;
/** Music stays under the effects. */
const MUSIC_GAIN = 0.55;

export class Sound {
  private context = new AudioContext();
  private buffers = new Map<Effect, AudioBuffer>();
  private lastPlayed = new Map<string, number>();
  private players = new Map<Track, { audio: HTMLAudioElement; level: number }>();
  private track: Track | null = null;
  private effects = 0.8;
  private music = 0.7;
  private quiet = false;

  constructor() {
    for (const [name, url] of Object.entries(EFFECTS) as [Effect, string][]) void this.load(name, url);
    setInterval(() => this.fade(), STEP_MS);
  }

  /** Cuts silence before the sound, so it starts with the button, and evens out the loudness. */
  private async load(name: Effect, url: string) {
    try {
      const bytes = Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), (c) => c.charCodeAt(0));
      const raw = await this.context.decodeAudioData(bytes.buffer);
      const data = raw.getChannelData(0);
      let peak = 0;
      for (const v of data) peak = Math.max(peak, Math.abs(v));
      if (!peak) return;
      const start = Math.max(0, data.findIndex((v) => Math.abs(v) > peak * 0.1) - 32);
      const length = Math.min(raw.length - start, Math.round((MIX[name]?.[1] ?? 4) * raw.sampleRate));
      const out = this.context.createBuffer(1, length, raw.sampleRate);
      const to = out.getChannelData(0);
      const tail = Math.min(length, Math.round(raw.sampleRate * 0.03));
      for (let i = 0; i < length; i++) to[i] = (data[start + i] / peak) * Math.min(1, (length - i) / tail);
      this.buffers.set(name, out);
    } catch (e) {
      console.error(`sound ${name}: ${(e as Error).message}`);
    }
  }

  /** Volumes in percent. */
  volume(music: number, effects: number) {
    this.music = music / 100;
    this.effects = effects / 100;
  }

  play(cue: Effect | Blip) {
    const now = this.context.currentTime;
    if (!this.effects || now - (this.lastPlayed.get(cue) ?? -1) < REPEAT_S) return;
    this.lastPlayed.set(cue, now);
    if (this.context.state === 'suspended') void this.context.resume();
    const gain = this.context.createGain();
    gain.connect(this.context.destination);
    if (cue in BLIPS) {
      const notes = BLIPS[cue as Blip];
      const osc = this.context.createOscillator();
      osc.type = 'square';
      notes.forEach((hz, i) => osc.frequency.setValueAtTime(hz, now + i * 0.06));
      gain.gain.setValueAtTime(0.12 * this.effects, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + notes.length * 0.06 + 0.04);
      osc.connect(gain);
      osc.start(now);
      osc.stop(now + notes.length * 0.06 + 0.05);
      return;
    }
    const buffer = this.buffers.get(cue as Effect);
    if (!buffer) return;
    const source = this.context.createBufferSource();
    source.buffer = buffer;
    gain.gain.value = (MIX[cue as Effect]?.[0] ?? 0.8) * this.effects;
    source.connect(gain);
    source.start(now);
  }

  /** The wanted music, or null for silence. Quiet while the game is paused. */
  setTrack(track: Track | null, quiet = false) {
    this.quiet = quiet;
    if (track === this.track) return;
    this.track = track;
    const url = track && TRACKS[track];
    if (!track || !url) return;
    let p = this.players.get(track);
    if (!p) {
      const audio = new Audio(url);
      audio.loop = true;
      audio.volume = 0;
      this.players.set(track, (p = { audio, level: 0 }));
    }
    // Every change starts the piece from the beginning.
    if (p.level === 0) p.audio.currentTime = 0;
    p.audio.play().catch((e: Error) => console.error(`music ${track}: ${e.message}`));
  }

  private fade() {
    for (const [name, p] of this.players) {
      const wanted = name === this.track ? 1 : 0;
      const step = STEP_MS / FADE_MS;
      p.level = wanted > p.level ? Math.min(wanted, p.level + step) : Math.max(wanted, p.level - step);
      p.audio.volume = Math.min(1, p.level * this.music * MUSIC_GAIN * (this.quiet ? 0.3 : 1));
      if (!p.level && !wanted && !p.audio.paused) p.audio.pause();
    }
  }
}
