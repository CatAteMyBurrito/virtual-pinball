import type { Language } from './i18n';
import type { Bindings } from './input';

export interface DisplayInfo { id: number; width: number; height: number; hz: number; scale: number }
export type Rotation = 0 | 90 | 270;
export interface Settings {
  version: 2;
  bindings: Bindings;
  swap: boolean;
  rotation: Rotation | 'auto';
  /** Balls per player. */
  balls: number;
  /** Seconds at the start of a ball in which a lost ball comes back. */
  ballSave: number;
  /** Magnet saves per side and ball. */
  magnetSaves: number;
  /** Volume in percent. */
  music: number;
  effects: number;
  lessFlash: boolean;
  /** Stretch the playfield to the edges instead of a black border. */
  stretch: boolean;
  autostart: boolean;
  language: Language;
}
export interface Player { id: string; name: string }
export interface ScoreEntry { player: string; name: string; score: number; /** ISO date. */ date: string }
export interface CabinetInfo {
  settings: Settings;
  players: Player[];
  /** Best results by table id. */
  scores: Record<string, ScoreEntry[]>;
  canAutostart: boolean;
  /** Rotation in use, also when the setting is 'auto'. */
  rotation: Rotation;
  windowed: boolean;
  portable: boolean;
  displays: { playfield: DisplayInfo | null; score: DisplayInfo | null; count: number };
  system: { windows: string; cpu: string; memoryGb: number; app: string };
}
export interface CabinetApi {
  info(): Promise<CabinetInfo>;
  saveSettings(patch: Partial<Settings>): Promise<CabinetInfo>;
  savePlayers(players: Player[]): Promise<CabinetInfo>;
  addScores(table: string, results: { player: string; name: string; score: number }[]): Promise<CabinetInfo>;
  saveReport(text: string): Promise<string | null>;
  /** Text of the table value file, or null if there is none yet. */
  loadTuning(): Promise<string | null>;
  saveTuning(text: string): Promise<void>;
  onTuning(fn: (text: string) => void): void;
  quit(): void;
  send(msg: unknown): void;
  onMessage(fn: (msg: unknown) => void): void;
  onInfo(fn: (info: CabinetInfo) => void): void;
}
declare global {
  interface Window { cabinet?: CabinetApi }
}
