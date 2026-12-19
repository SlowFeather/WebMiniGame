import { applyMove, isSolved, parseLevel, validateLevel, type SokobanLevel } from 'miaoda-game-sokoban-core';
import { z } from 'zod';

const plans = [
  ['######', '#  . #', '#    #', '#  $ #', '# @  #', '######'],
  ['#######', '#  .  #', '# # $ #', '#   @ #', '# $ # #', '#  .  #', '#######'],
  ['########', '#  @   #', '# .$#. #', '#      #', '# $ #  #', '#      #', '########'],
  ['########', '#      #', '# $ #  #', '#  @$. #', '#   #. #', '#      #', '########'],
  ['########', '#  @   #', '#  $#$ #', '#  .   #', '# . #  #', '#      #', '########'],
  ['########', '#      #', '# $ #. #', '# @$.. #', '# $ #  #', '#      #', '########']
];
const rooms = plans.map(rows => {
  const parsed = parseLevel(rows.join('\n'));
  if (!parsed.ok) throw Error('Invalid room layout');
  return parsed.level;
});
export const roomAt = (rank: number) => rooms[Math.min(rooms.length, rank) - 1];
const places = z.array(z.int().min(0).max(99)).min(1).max(4);
const position = { at: z.int().min(0).max(99), boxes: places };
export const carrySchema = z.strictObject({ mode: z.literal('carry'), ...position,
  history: z.array(z.strictObject(position)).max(128) });
export const ledgerSchema = z.strictObject({ mode: z.literal('ledger'), focus: z.int().min(0).max(2),
  allocations: z.array(z.int().min(0).max(2)).max(24) });
type Carry = z.infer<typeof carrySchema>;
type Ledger = z.infer<typeof ledgerSchema>;

export function fitsRoom(room: SokobanLevel, s: Carry) {
  return [s, ...s.history].every(({ at, boxes }) =>
    validateLevel({ board: room.board, state: { player: at, boxes } }).ok);
}

export function carry(room: SokobanLevel, s: Carry, next: number, undo: boolean) {
  if (undo) {
    const prior = s.history.pop();
    if (prior) Object.assign(s, prior);
    return prior ? 'step' : 'miss';
  }
  const direction = [1, room.board.width, -1, -room.board.width].indexOf(next - s.at);
  if (direction < 0) return 'miss';
  const result = applyMove({ board: room.board, state: { player: s.at, boxes: s.boxes } },
    (['right', 'down', 'left', 'up'] as const)[direction]);
  if (!result.ok) return 'miss';
  s.history.push({ at: s.at, boxes: s.boxes });
  if (s.history.length > 128) s.history.shift();
  s.at = result.level.state.player;
  s.boxes = [...result.level.state.boxes];
  if (isSolved(result.level)) return 'clear';
  return result.move.kind === 'push' ? 'take' : 'step';
}

// Each intact pay slip belongs in one envelope. Totals come from a hidden valid allocation.
export function ledger(rank: number, rng: () => number, chapter: number) {
  const names = chapter === 12 ? ['学费', '车票', '饭钱'] : chapter === 15 ? ['酒席', '鲜花', '旅费'] :
    chapter >= 16 ? ['房贷', '日用', '学费'] : ['还贷', '房租', '日用'];
  const totals = [0, 0, 0];
  const slips = Array.from({ length: 5 + rank }, (_, i) => {
    const amount = 1 + Math.floor(rng() * (3 + rank));
    totals[i % 3] += amount;
    return amount;
  });
  for (let i = slips.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [slips[i], slips[j]] = [slips[j], slips[i]];
  }
  return { names, totals, slips };
}

export function balances(book: ReturnType<typeof ledger>, s: Ledger) {
  const left = [...book.totals];
  s.allocations.forEach((account, i) => left[account] -= book.slips[i]);
  return left;
}
