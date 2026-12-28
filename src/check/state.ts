import type { FpsStats } from '../engine/bus';
import type { CabinetInfo } from '../engine/cabinet';
import type { Action } from '../engine/input';
import type { MenuState } from '../menu/model';
import type { TableState } from '../playfield/table-screen';

/** Everything both windows need to draw. Owned by the playfield window. */
export interface CheckState {
  screen: 'setup' | 'check' | 'table' | 'menu';
  menu: MenuState;
  setup: { index: number; message: string; remaining: number | null };
  info: CabinetInfo;
  gpu: string;
  fps: { playfield: FpsStats | null; score: FpsStats | null };
  pads: string[];
  padMissing: boolean;
  pressed: Action[];
  /** Buttons that worked at least once since the start. */
  seen: Action[];
  /** Longest press of each button in seconds. Shows button boxes that cannot report a held button. */
  longest: Partial<Record<Action, number>>;
  lastSignal: string;
  hold: { id: string; value: number } | null;
  reportSaved: string;
  table: TableState | null;
}
