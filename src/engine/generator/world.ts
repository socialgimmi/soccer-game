import { ECONOMY, GENERATION, LEAGUE } from '../config';
import { FORMATIONS } from '../formations';
import { roundMoney } from '../ratings';
import { Rng } from '../rng';
import { ROLES, type Player, type Role, type Team } from '../types';
import { generatePlayer, randomAge } from './player';
import { generateTeamIdentities } from './team';

export interface World {
  teams: Team[];
  players: Record<number, Player>;
  nextPlayerId: number;
  season: number;
  /** RNG state after generation, to continue the same random stream. */
  rng: Rng;
}

/** Number of players per role for one squad, within min/max roster size. */
export function squadSizes(rng: Rng): Record<Role, number> {
  for (;;) {
    const sizes = {} as Record<Role, number>;
    let total = 0;
    for (const role of ROLES) {
      const v = GENERATION.rosterVariation[role];
      sizes[role] = GENERATION.rosterTemplate[role] + rng.int(-v, v);
      total += sizes[role];
    }
    if (total >= GENERATION.minRoster && total <= GENERATION.maxRoster) return sizes;
  }
}

/**
 * Generates one squad around a strength level (average OVR of starters).
 * Returns the new players; ids are taken from `nextId`.
 */
export function generateSquad(
  rng: Rng,
  teamId: number,
  strength: number,
  season: number,
  nextId: () => number,
): Player[] {
  const sizes = squadSizes(rng);
  const players: Player[] = [];
  // Prospects replace depth players in random outfield roles.
  const prospectKeys = new Set<number>();
  const outfieldSlots: { role: Role; index: number }[] = [];
  for (const role of ROLES) {
    for (let i = 0; i < sizes[role]; i++) {
      if (role !== 'POR' && i >= GENERATION.startersPerRole[role]) outfieldSlots.push({ role, index: i });
    }
  }
  for (const s of rng.shuffle(outfieldSlots).slice(0, GENERATION.prospectsPerTeam)) {
    prospectKeys.add(ROLES.indexOf(s.role) * 100 + s.index);
  }

  for (const role of ROLES) {
    for (let i = 0; i < sizes[role]; i++) {
      const isStarter = i < GENERATION.startersPerRole[role];
      const isProspect = prospectKeys.has(ROLES.indexOf(role) * 100 + i);
      let age: number;
      let target: number;
      if (isProspect) {
        age = rng.int(GENERATION.prospectAgeMin, GENERATION.prospectAgeMax);
        target = strength - 14 + rng.normal(0, 3) - (GENERATION.prospectAgeMax - age) * 2;
      } else {
        age = randomAge(rng);
        target = strength + rng.normal(0, GENERATION.playerOvrSd);
        if (!isStarter) target -= rng.float(GENERATION.depthPenaltyMin, GENERATION.depthPenaltyMax);
        // Young players are usually not yet at their best.
        target -= Math.max(0, 22 - age) * 1.5;
        // Veterans tend to have declined.
        target -= Math.max(0, age - 31) * 1.2;
      }
      players.push(generatePlayer(rng, { id: nextId(), role, age, targetOvr: target, season, teamId }));
    }
  }
  return players;
}

export function generateWorld(seed: string): World {
  const rng = Rng.fromSeed(seed);
  const season = LEAGUE.startSeason;
  let id = 1;
  const nextId = () => id++;

  const n = LEAGUE.numTeams;
  const identities = generateTeamIdentities(rng, n);
  // Strength levels evenly spread from weakest to strongest, plus some noise,
  // then shuffled so team order does not reveal strength.
  const strengths = rng.shuffle(
    Array.from({ length: n }, (_, i) => {
      const t = i / (n - 1);
      return GENERATION.teamStrengthMin + t * (GENERATION.teamStrengthMax - GENERATION.teamStrengthMin) + rng.normal(0, 1);
    }),
  );

  const players: Record<number, Player> = {};
  const teams: Team[] = identities.map((ident, i) => {
    const strength = strengths[i];
    const squad = generateSquad(rng, i, strength, season, nextId);
    for (const p of squad) players[p.id] = p;
    const t = (strength - GENERATION.teamStrengthMin) / (GENERATION.teamStrengthMax - GENERATION.teamStrengthMin);
    const reputation = Math.round(
      Math.max(1, Math.min(100, GENERATION.reputationMin + t * (GENERATION.reputationMax - GENERATION.reputationMin))),
    );
    const payroll = squad.reduce((sum, p) => sum + p.contract.salary, 0);
    return {
      id: i,
      ...ident,
      leagueId: LEAGUE.competitionId,
      reputation,
      finances: {
        transferBudget: roundMoney(ECONOMY.transferBudgetPerRep2 * reputation * reputation),
        wageBudget: roundMoney(payroll * ECONOMY.wageBudgetHeadroom),
      },
      tactics: {
        formation: '4-4-2',
        lineup: FORMATIONS['4-4-2'].map(() => null),
        bench: [],
        autoLineup: true,
      },
    };
  });

  // Free agents: mostly modest players, a few useful veterans.
  for (let i = 0; i < GENERATION.freeAgents; i++) {
    const role = rng.weighted(ROLES, (r) => GENERATION.rosterTemplate[r]);
    const age = randomAge(rng);
    const target = GENERATION.teamStrengthMin - GENERATION.freeAgentOvrGap + rng.normal(0, 4);
    const p = generatePlayer(rng, { id: nextId(), role, age, targetOvr: target, season, teamId: null });
    p.contract.expiresSeason = season - 1;
    players[p.id] = p;
  }

  return { teams, players, nextPlayerId: id, season, rng };
}
