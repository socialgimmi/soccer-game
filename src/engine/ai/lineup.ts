import { LINEUP, ROLE_FIT } from '../config';
import { FORMATIONS, FORMATION_IDS } from '../formations';
import { computeOvr } from '../ratings';
import type { FormationId, Player, Role, Tactics } from '../types';

export function isAvailable(p: Player): boolean {
  return !p.retired && p.injury === null && p.suspension === 0;
}

/** Rating multiplier from physical condition (1 at full fitness). */
export function fitnessFactor(fitness: number): number {
  return 1 - (LINEUP.fitnessImpact * (100 - Math.max(0, Math.min(100, fitness)))) / 100;
}

/** Rating of a player in a slot of the given role, without fitness. */
export function roleRating(p: Player, slotRole: Role): number {
  return computeOvr(p.attrs, slotRole) * ROLE_FIT[p.role][slotRole];
}

/** Rating of a player in a slot of the given role, including fitness. */
export function slotRating(p: Player, slotRole: Role): number {
  return roleRating(p, slotRole) * fitnessFactor(p.fitness);
}

export interface LineupChoice {
  formation: FormationId;
  lineup: (number | null)[];
  /** Sum of the starters' slot ratings: higher is better. */
  score: number;
}

/**
 * Fills the formation slots greedily: repeatedly takes the best remaining
 * (slot, player) pair. Good enough and fast; goalkeepers win the POR slot
 * because of the role-fit penalty on everyone else.
 */
export function pickLineup(formation: FormationId, squad: Player[], previous?: ReadonlySet<number>): LineupChoice {
  const slots = FORMATIONS[formation];
  const available = squad.filter(isAvailable);
  const pairs: { slot: number; player: Player; r: number }[] = [];
  slots.forEach((s, slot) => {
    for (const player of available) {
      const bonus = previous?.has(player.id) ? 1 + LINEUP.continuityBonus : 1;
      pairs.push({ slot, player, r: slotRating(player, s.role) * bonus });
    }
  });
  pairs.sort((a, b) => b.r - a.r || a.player.id - b.player.id);

  const lineup: (number | null)[] = slots.map(() => null);
  const used = new Set<number>();
  let score = 0;
  let filled = 0;
  for (const { slot, player, r } of pairs) {
    if (filled === slots.length) break;
    if (lineup[slot] !== null || used.has(player.id)) continue;
    lineup[slot] = player.id;
    used.add(player.id);
    score += r;
    filled++;
  }
  return { formation, lineup, score };
}

/** Bench: a backup goalkeeper first, then the best remaining players. */
export function pickBench(squad: Player[], lineup: (number | null)[]): number[] {
  const starters = new Set(lineup.filter((id): id is number => id !== null));
  const rest = squad
    .filter((p) => isAvailable(p) && !starters.has(p.id))
    .sort((a, b) => slotRating(b, b.role) - slotRating(a, a.role) || a.id - b.id);
  const bench: Player[] = [];
  const gk = rest.find((p) => p.role === 'POR');
  if (gk) bench.push(gk);
  for (const p of rest) {
    if (bench.length >= LINEUP.benchSize) break;
    if (p !== gk) bench.push(p);
  }
  return bench.map((p) => p.id);
}

/** Best formation and lineup for a squad (used by CPU teams). */
export function bestLineup(
  squad: Player[],
  formations: readonly FormationId[] = FORMATION_IDS,
  previous?: ReadonlySet<number>,
): LineupChoice {
  let best: LineupChoice | null = null;
  for (const f of formations) {
    const choice = pickLineup(f, squad, previous);
    if (!best || choice.score > best.score + 1e-9) best = choice;
  }
  return best!;
}

/**
 * Full automatic tactics; keeps the given formation unless `chooseFormation`.
 * `previousLineup` (last starting XI) gives regulars a small continuity bonus.
 */
export function autoTactics(
  squad: Player[],
  formation: FormationId,
  chooseFormation: boolean,
  previousLineup?: readonly (number | null)[],
): Tactics {
  const previous = previousLineup ? new Set(previousLineup.filter((id): id is number => id !== null)) : undefined;
  const choice = chooseFormation ? bestLineup(squad, FORMATION_IDS, previous) : pickLineup(formation, squad, previous);
  return {
    formation: choice.formation,
    lineup: choice.lineup,
    bench: pickBench(squad, choice.lineup),
    autoLineup: true,
  };
}

/**
 * Makes a manual lineup playable: unavailable or missing starters are replaced
 * by the best available player for that slot, and the bench is cleaned.
 */
export function repairTactics(tactics: Tactics, squad: Player[]): Tactics {
  const byId = new Map(squad.map((p) => [p.id, p]));
  const slots = FORMATIONS[tactics.formation];
  const lineup = slots.map((_, i) => {
    const id = tactics.lineup[i] ?? null;
    const p = id === null ? undefined : byId.get(id);
    return p && isAvailable(p) ? p.id : null;
  });
  const used = new Set(lineup.filter((id): id is number => id !== null));
  slots.forEach((s, i) => {
    if (lineup[i] !== null) return;
    const candidates = squad.filter((p) => isAvailable(p) && !used.has(p.id));
    if (candidates.length === 0) return;
    const best = candidates.reduce((a, b) => (slotRating(b, s.role) > slotRating(a, s.role) ? b : a));
    lineup[i] = best.id;
    used.add(best.id);
  });
  let bench = tactics.bench.filter((id) => {
    const p = byId.get(id);
    return p !== undefined && isAvailable(p) && !used.has(id);
  });
  bench = [...new Set(bench)].slice(0, LINEUP.benchSize);
  if (bench.length < LINEUP.benchSize) {
    const extra = pickBench(squad, [...lineup, ...bench]).filter((id) => !bench.includes(id));
    bench = [...bench, ...extra].slice(0, LINEUP.benchSize);
  }
  return { ...tactics, lineup, bench };
}
