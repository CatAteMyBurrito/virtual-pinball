import type { TableState } from './table-screen';

/** Whose turn it is and which of their balls. */
export function turn(s: TableState): { player: string; ball: number } {
  const n = Math.max(0, s.ball - 1);
  const { players } = s.game!;
  return { player: players[n % players.length], ball: Math.floor(n / players.length) + 1 };
}
