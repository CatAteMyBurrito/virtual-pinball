import type { TableState } from './table-screen';

/** Whose turn it is and which of their balls. */
export function turn(s: TableState): { player: string; index: number; ball: number } {
  const n = Math.max(0, s.ball - 1);
  const { players } = s.game!;
  const index = n % players.length;
  return { player: players[index].name, index, ball: Math.floor(n / players.length) + 1 };
}

/** Players of a finished game, best first. Equal scores share a rank. */
export function ranked(s: TableState): { id: string; name: string; score: number; rank: number }[] {
  const list = s.game!.players.map((p, i) => ({ ...p, score: s.play!.players[i].score })).sort((a, b) => b.score - a.score);
  return list.map((p) => ({ ...p, rank: list.findIndex((x) => x.score === p.score) + 1 }));
}
