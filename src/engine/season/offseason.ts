/**
 * End of season and start of the next one.
 *
 *   regular ──(last round)──▶ seasonOver ──finishSeason()──▶ offseason ──startSeason()──▶ regular
 *
 * finishSeason: awards and history, finances, then the season number moves
 * on and the off-season happens (development, retirements, CPU contracts,
 * youth intake, free agents, CPU transfers, squad checks).
 * During the off-season the user renews contracts and uses the market.
 * startSeason: the user's unrenewed players leave, squads are completed and
 * the new calendar is created.
 */

import { autoTactics, repairTactics } from '../ai/lineup';
import { CONTRACTS, FINANCE, GENERATION, LEAGUE, TRANSFERS, YOUTH } from '../config';
import { generatePlayer, randomAge } from '../generator/player';
import { scheduleSeason, squadOf } from '../league/game';
import { computeStandings } from '../league/standings';
import { seasonLeaders, topScorers } from '../league/stats';
import { payroll } from '../market/contracts';
import { askingPrice, checkPurchase, dropFromTactics, joiningSalary, transferPlayer } from '../market/transfers';
import { developPlayer, retirementChance } from '../progression/develop';
import { ageOf, playerOvr, roundMoney, salaryDemand, updateValue } from '../ratings';
import { Rng } from '../rng';
import { ROLES, type GameState, type Player, type Role, type SeasonAwards } from '../types';

/** Minimum players per role every squad keeps. */
const MIN_PER_ROLE: Record<Role, number> = { POR: TRANSFERS.minGoalkeepers, DIF: 6, CEN: 6, ATT: 3 };

const fullName = (p: Player) => `${p.firstName} ${p.lastName}`;

function activePlayers(state: GameState): Player[] {
  return Object.values(state.players).filter((p) => !p.retired);
}

function teamLevel(squad: Player[]): number {
  const best = squad.map(playerOvr).sort((a, b) => b - a).slice(0, 14);
  return best.length ? best.reduce((s, x) => s + x, 0) / best.length : GENERATION.teamStrengthMin;
}

// ---------------------------------------------------------------------------
// Awards and history
// ---------------------------------------------------------------------------

export function computeAwards(state: GameState): SeasonAwards {
  const season = state.meta.season;
  const table = computeStandings(state.teams, state.fixtures, LEAGUE.competitionId, season);
  const top = topScorers(state, season, LEAGUE.competitionId, 1)[0];
  const matches = Math.max(...table.map((r) => r.played), 0);
  const best = seasonLeaders(state, season, LEAGUE.competitionId)
    .filter((r) => r.totals.appearances >= matches / 2)
    .sort((a, b) => b.totals.avgRating - a.totals.avgRating || b.totals.goals - a.totals.goals)[0];
  return {
    championId: table[0].teamId,
    topScorer: top ? { playerId: top.player.id, teamId: top.teamId, goals: top.totals.goals } : null,
    bestPlayer: best ? { playerId: best.player.id, teamId: best.teamId } : null,
  };
}

// ---------------------------------------------------------------------------
// Off-season steps (exported for tests)
// ---------------------------------------------------------------------------

export function newsFor(state: GameState, kind: GameState['news'][number]['kind'], text: string, p?: Player, teamIds?: number[]): void {
  state.news.push({ season: state.meta.season, kind, text, playerIds: p ? [p.id] : undefined, teamIds });
}

function signYouth(state: GameState, rng: Rng, teamId: number, role: Role, level: number): Player {
  const age = rng.int(YOUTH.ageMin, YOUTH.ageMax);
  const p = generatePlayer(rng, {
    id: state.nextPlayerId++,
    role,
    age,
    targetOvr: level - YOUTH.ovrGap + rng.normal(0, YOUTH.ovrSd) - (YOUTH.ageMax - age) * 2,
    season: state.meta.season,
    teamId,
  });
  state.players[p.id] = p;
  return p;
}

/** Role most lacking in a squad compared with the generation template. */
function neediestRole(squad: Player[]): Role {
  let best: Role = 'CEN';
  let gap = -Infinity;
  for (const r of ROLES) {
    const have = squad.filter((p) => p.role === r).length;
    const g = (GENERATION.rosterTemplate[r] - have) / GENERATION.rosterTemplate[r];
    if (g > gap) {
      gap = g;
      best = r;
    }
  }
  return best;
}

function retirePlayer(state: GameState, p: Player): void {
  const from = p.teamId;
  p.retired = true;
  p.retiredSeason = state.meta.season - 1;
  p.teamId = null;
  p.injury = null;
  if (from !== null) dropFromTactics(state, from, p.id);
}

/** Signs the best affordable free agent of a role (for squad completion). */
function signFreeAgent(state: GameState, teamId: number, role: Role, rng: Rng): Player {
  const pool = activePlayers(state)
    .filter((p) => p.teamId === null && p.role === role && ageOf(p, state.meta.season) <= 34)
    .sort((a, b) => playerOvr(b) - playerOvr(a));
  const team = state.teams[teamId];
  const room = team.finances.wageBudget - payroll(state, teamId);
  const affordable = pool.find((p) => joiningSalary(state, p) <= room) ?? pool[pool.length - 1];
  if (affordable) {
    transferPlayer(state, affordable, teamId, 0, joiningSalary(state, affordable));
    return affordable;
  }
  // Nobody available: promote a youth player.
  return signYouth(state, rng, teamId, role, teamLevel(squadOf(state, teamId)));
}

/** Keeps a CPU squad within roster limits and role minimums. */
export function fixCpuSquad(state: GameState, teamId: number, rng: Rng): void {
  let squad = squadOf(state, teamId);
  // Too many: release the least valuable players (keeping role minimums).
  while (squad.length > GENERATION.maxRoster) {
    const removable = squad
      .filter((p) => squad.filter((x) => x.role === p.role).length > MIN_PER_ROLE[p.role])
      .sort((a, b) => a.value - b.value);
    if (removable.length === 0) break;
    transferPlayer(state, removable[0], null, 0);
    squad = squadOf(state, teamId);
  }
  // Missing roles, then too few players.
  for (const role of ROLES) {
    while (squadOf(state, teamId).filter((p) => p.role === role).length < MIN_PER_ROLE[role]) {
      signFreeAgent(state, teamId, role, rng);
    }
  }
  while (squadOf(state, teamId).length < GENERATION.minRoster) {
    signFreeAgent(state, teamId, neediestRole(squadOf(state, teamId)), rng);
  }
}

/** Starting-XI level of a role in a squad (average of the usual starters). */
function roleStarterLevel(squad: Player[], role: Role): { weakest: number; avg: number } {
  const n = GENERATION.startersPerRole[role];
  const ovrs = squad.filter((p) => p.role === role).map(playerOvr).sort((a, b) => b - a).slice(0, n);
  if (ovrs.length < n) return { weakest: 0, avg: 0 };
  return { weakest: ovrs[ovrs.length - 1], avg: ovrs.reduce((s, x) => s + x, 0) / n };
}

/** A few CPU transfers: each club tries to upgrade its weakest starting role. */
export function cpuTransferWindow(state: GameState, rng: Rng): number {
  const userId = state.meta.userTeamId;
  let deals = 0;
  const candidates = activePlayers(state);
  // A player moves at most once per window.
  const moved = new Set<number>();
  // CPU clubs do not sell their best eleven to each other (avoids stripping
  // weak teams of their key players season after season).
  const protectedIds = new Set<number>();
  for (const t of state.teams) {
    for (const p of [...squadOf(state, t.id)].sort((a, b) => playerOvr(b) - playerOvr(a)).slice(0, 11)) protectedIds.add(p.id);
  }
  for (const team of rng.shuffle(state.teams.filter((t) => t.id !== userId))) {
    const attempts = rng.int(0, TRANSFERS.cpuMaxDeals);
    for (let a = 0; a < attempts; a++) {
      const squad = squadOf(state, team.id);
      const level = teamLevel(squad);
      const role = ROLES.reduce((worst, r) =>
        roleStarterLevel(squad, r).avg - level < roleStarterLevel(squad, worst).avg - level ? r : worst,
      );
      const target = roleStarterLevel(squad, role).weakest + TRANSFERS.cpuUpgradeMargin;
      const options = candidates
        .filter((p) => p.role === role && p.teamId !== team.id && p.teamId !== userId && !p.retired && !moved.has(p.id))
        .filter((p) => !protectedIds.has(p.id))
        .filter((p) => playerOvr(p) >= target)
        .filter((p) => ageOf(p, state.meta.season) <= 31)
        // Squads may exceed the limit for now: fixCpuSquad trims them afterwards.
        .map((p) => ({ p, check: checkPurchase(state, team.id, p, 2) }))
        .filter((o) => o.check.ok)
        // Best value for money: OVR first, cheaper fee as tie-break.
        .sort((x, y) => playerOvr(y.p) - playerOvr(x.p) || askingPrice(x.p) - askingPrice(y.p));
      const pick = options[0];
      if (!pick || !pick.check.ok) continue;
      transferPlayer(state, pick.p, team.id, pick.check.fee, pick.check.salary);
      moved.add(pick.p.id);
      deals++;
    }
  }
  return deals;
}

// ---------------------------------------------------------------------------
// Main transitions
// ---------------------------------------------------------------------------

export interface SeasonReport {
  season: number;
  awards: SeasonAwards;
  retired: number;
  youth: number;
  cpuTransfers: number;
}

export function finishSeason(state: GameState): SeasonReport {
  if (state.meta.phase !== 'seasonOver') throw new Error('La stagione non è ancora conclusa');
  const rng = Rng.fromState(state.rngState);
  const S = state.meta.season;
  const userId = state.meta.userTeamId;

  // 1. Awards and history.
  const table = computeStandings(state.teams, state.fixtures, LEAGUE.competitionId, S);
  const awards = computeAwards(state);
  state.history.push({ season: S, competitionId: LEAGUE.competitionId, awards, table, userTeamId: userId });
  newsFor(state, 'award', `${state.teams[awards.championId].name} vince il campionato ${S}/${String(S + 1).slice(2)}`, undefined, [awards.championId]);
  if (awards.topScorer) {
    const p = state.players[awards.topScorer.playerId];
    newsFor(state, 'award', `Capocannoniere: ${fullName(p)} (${state.teams[awards.topScorer.teamId].name}) con ${awards.topScorer.goals} gol`, p);
  }
  if (awards.bestPlayer) {
    const p = state.players[awards.bestPlayer.playerId];
    newsFor(state, 'award', `Miglior giocatore: ${fullName(p)} (${state.teams[awards.bestPlayer.teamId].name})`, p);
  }
  const userPos = table.findIndex((r) => r.teamId === userId) + 1;
  newsFor(state, 'info', `${state.teams[userId].name} chiude al ${userPos}° posto con ${table[userPos - 1].points} punti`, undefined, [userId]);

  // 2. Rating snapshots for the history pages.
  for (const p of activePlayers(state)) p.history.push({ season: S, age: ageOf(p, S), ovr: playerOvr(p), teamId: p.teamId });

  // 3. Finances and reputation.
  const byRep = [...state.teams].sort((a, b) => b.reputation - a.reputation).map((t) => t.id);
  table.forEach((row, i) => {
    const t = state.teams[row.teamId];
    const prize = FINANCE.prizeFirst + ((FINANCE.prizeLast - FINANCE.prizeFirst) * i) / Math.max(1, table.length - 1);
    t.finances.transferBudget = roundMoney(
      t.finances.transferBudget * FINANCE.budgetCarryOver + prize + FINANCE.incomeBase + FINANCE.incomePerRep2 * t.reputation ** 2,
    );
    const expected = byRep.indexOf(t.id);
    t.reputation = Math.round(Math.max(1, Math.min(100, t.reputation + (expected - i) * FINANCE.reputationPerPosition)));
  });

  // 4. The new season begins (off-season).
  state.meta.season = S + 1;
  state.meta.phase = 'offseason';
  const season = S + 1;

  // 5. Development.
  for (const p of activePlayers(state)) {
    const change = developPlayer(p, ageOf(p, season), rng);
    if (p.teamId === userId && Math.abs(change) >= 3) {
      newsFor(state, 'progression', `${fullName(p)} ${change > 0 ? 'migliora' : 'peggiora'}: ${change > 0 ? '+' : ''}${change} (OVR ${playerOvr(p)})`, p, [userId]);
    }
  }

  // 6. Retirements.
  let retired = 0;
  for (const p of activePlayers(state)) {
    if (!rng.chance(retirementChance(p, ageOf(p, season)))) continue;
    const from = p.teamId;
    const ovr = playerOvr(p);
    retirePlayer(state, p);
    retired++;
    if (from === userId || ovr >= 76) {
      newsFor(state, 'retirement', `${fullName(p)} si ritira a ${ageOf(p, season)} anni${from !== null ? ` (${state.teams[from].name})` : ''}`, p, from !== null ? [from] : undefined);
    }
  }

  // 7. CPU contracts: keep the important players, let most others go.
  for (const team of state.teams) {
    if (team.id === userId) continue;
    const squad = squadOf(state, team.id);
    const ranked = [...squad].sort((a, b) => playerOvr(b) - playerOvr(a));
    for (const p of squad.filter((x) => x.contract.expiresSeason < season)) {
      const important = ranked.indexOf(p) < CONTRACTS.keepTopN || ageOf(p, season) <= CONTRACTS.keepYoungAge;
      if (important || !rng.chance(CONTRACTS.releaseChance)) {
        p.contract = { salary: salaryDemand(playerOvr(p), ageOf(p, season)), expiresSeason: season + rng.int(1, 4) - 1 };
      } else {
        transferPlayer(state, p, null, 0);
      }
    }
  }

  // 8. Youth intake.
  let youth = 0;
  const leagueLevel = state.teams.reduce((sum, t) => sum + teamLevel(squadOf(state, t.id)), 0) / state.teams.length;
  for (const team of state.teams) {
    const n = rng.int(YOUTH.perTeamMin, YOUTH.perTeamMax);
    const own = teamLevel(squadOf(state, team.id));
    const level = own * (1 - YOUTH.leagueLevelWeight) + leagueLevel * YOUTH.leagueLevelWeight;
    for (let i = 0; i < n; i++) {
      const p = signYouth(state, rng, team.id, neediestRole(squadOf(state, team.id)), level);
      youth++;
      if (team.id === userId) newsFor(state, 'youth', `Dal vivaio: ${fullName(p)}, ${p.role}, ${ageOf(p, season)} anni (OVR ${playerOvr(p)})`, p, [userId]);
    }
  }

  // 9. Free agent pool.
  const free = activePlayers(state).filter((p) => p.teamId === null).length;
  for (let i = free; i < YOUTH.freeAgentPool; i++) {
    const role = rng.weighted(ROLES, (r) => GENERATION.rosterTemplate[r]);
    const p = generatePlayer(rng, {
      id: state.nextPlayerId++,
      role,
      age: randomAge(rng),
      targetOvr: GENERATION.teamStrengthMin - GENERATION.freeAgentOvrGap + rng.normal(0, 4),
      season,
      teamId: null,
    });
    p.contract.expiresSeason = season - 1;
    state.players[p.id] = p;
  }

  // 10. Wage budgets follow payrolls and reputation; market values are
  // refreshed; then the CPU market and squad checks.
  for (const team of state.teams) {
    team.finances.wageBudget = roundMoney(
      Math.max(
        team.finances.wageBudget,
        payroll(state, team.id) * FINANCE.wageBudgetHeadroom,
        FINANCE.wageBudgetPerRep2 * team.reputation ** 2,
      ),
    );
  }
  for (const p of activePlayers(state)) updateValue(p, season);
  const cpuTransfers = cpuTransferWindow(state, rng);
  for (const team of state.teams) if (team.id !== userId) fixCpuSquad(state, team.id, rng);


  // 11. Rest: everyone fit, bans reset, long injuries shortened.
  for (const p of activePlayers(state)) {
    p.fitness = 100;
    p.suspension = 0;
    p.yellowAccum = 0;
    if (p.injury) {
      p.injury.matchesRemaining -= 8;
      if (p.injury.matchesRemaining <= 0) p.injury = null;
    }
  }
  state.results = {}; // detailed match reports are kept for the current season only
  refreshTactics(state);
  state.rngState = rng.getState();
  return { season: S, awards, retired, youth, cpuTransfers };
}

function refreshTactics(state: GameState): void {
  for (const team of state.teams) {
    const squad = squadOf(state, team.id);
    const isUser = team.id === state.meta.userTeamId;
    if (!isUser) team.tactics = autoTactics(squad, team.tactics.formation, true);
    else if (team.tactics.autoLineup) team.tactics = autoTactics(squad, team.tactics.formation, false);
    else team.tactics = repairTactics(team.tactics, squad);
  }
}

export function startSeason(state: GameState): void {
  if (state.meta.phase !== 'offseason') throw new Error('Non siamo nella pausa estiva');
  const rng = Rng.fromState(state.rngState);
  const userId = state.meta.userTeamId;
  const season = state.meta.season;

  // Unrenewed contracts: the players leave on a free transfer.
  for (const p of squadOf(state, userId).filter((x) => x.contract.expiresSeason < season)) {
    transferPlayer(state, p, null, 0);
  }
  // The club completes the squad if it is too short.
  for (const role of ROLES) {
    while (squadOf(state, userId).filter((p) => p.role === role).length < Math.min(MIN_PER_ROLE[role], 2)) {
      const p = signFreeAgent(state, userId, role, rng);
      newsFor(state, 'transfer', `Rosa incompleta: il club ingaggia ${fullName(p)} (${p.role})`, p, [userId]);
    }
  }
  while (squadOf(state, userId).length < TRANSFERS.userMinRoster) {
    const p = signFreeAgent(state, userId, neediestRole(squadOf(state, userId)), rng);
    newsFor(state, 'transfer', `Rosa incompleta: il club ingaggia ${fullName(p)} (${p.role})`, p, [userId]);
  }
  // CPU clubs may have changed after the user's market moves.
  for (const team of state.teams) if (team.id !== userId) fixCpuSquad(state, team.id, rng);
  for (const p of activePlayers(state)) updateValue(p, season);
  refreshTactics(state);
  scheduleSeason(state, season);
  state.meta.phase = 'regular';
  state.rngState = rng.getState();
}
