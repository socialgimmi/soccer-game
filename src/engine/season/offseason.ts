/**
 * End of season and start of the next one.
 *
 *   regular ──(last round)──▶ seasonOver ──finishSeason()──▶ offseason ──startSeason()──▶ regular
 *
 * finishSeason: awards and history, finances (prizes, supporters, reputation),
 * loans end, then the season number moves on and the off-season happens
 * (development, retirements, CPU contracts, academies, free agents, first
 * market days). During the off-season the user renews contracts and uses the
 * market; advanceMarketDay() moves the summer market forward.
 * startSeason: the user's unrenewed players leave, academy graduates join the
 * first team, squads are completed and the new calendar is created.
 */

import { autoTactics, repairTactics } from '../ai/lineup';
import { CONTRACTS, FINANCE, GENERATION, LEAGUE, MARKET, TRANSFERS, YOUTH } from '../config';
import { closeSeasonFinances, clubPayroll, cpuInvest, openSeasonFinances } from '../finance/finance';
import { generatePlayer, randomAge } from '../generator/player';
import { scheduleSeason, squadOf, youthOf } from '../league/game';
import { computeStandings } from '../league/standings';
import { seasonLeaders, topScorers } from '../league/stats';
import { cpuListPlayers, cpuMarketDay, type MarketDayReport } from '../market/cpu';
import { canAfford, dropFromTactics, endLoan, joiningSalary, transferPlayer } from '../market/transfers';
import { developPlayer, retirementChance } from '../progression/develop';
import { ageOf, playerOvr, salaryDemand, updateValue } from '../ratings';
import { Rng } from '../rng';
import { ROLES, type GameState, type Player, type Role, type SeasonAwards } from '../types';
import { academyIntake, extendAcademyContracts, graduateUserAcademy, manageCpuAcademies, promoteToFirstTeam } from '../youth/academy';

/** Minimum players per role every squad keeps. */
const MIN_PER_ROLE: Record<Role, number> = { POR: TRANSFERS.minGoalkeepers, DIF: 6, CEN: 6, ATT: 3 };

const fullName = (p: Player) => `${p.firstName} ${p.lastName}`;

function activePlayers(state: GameState): Player[] {
  return Object.values(state.players).filter((p) => !p.retired);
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

export function newsFor(state: GameState, kind: GameState['news'][number]['kind'], text: string, p?: Player, teamIds?: number[]): void {
  state.news.push({ season: state.meta.season, kind, text, playerIds: p ? [p.id] : undefined, teamIds });
}

// ---------------------------------------------------------------------------
// Squad maintenance
// ---------------------------------------------------------------------------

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
  p.loan = null;
  if (from !== null) dropFromTactics(state, from, p.id);
}

/** Completes a squad: academy players first, then the best affordable free agent. */
function addPlayerForRole(state: GameState, teamId: number, role: Role, rng: Rng): Player {
  const youth = youthOf(state, teamId)
    .filter((p) => p.role === role)
    .sort((a, b) => playerOvr(b) - playerOvr(a))[0];
  if (youth && ageOf(youth, state.meta.season) >= 17 && promoteToFirstTeam(state, youth.id).ok) return youth;
  // Not the players the club has just let go.
  const leftNow = new Set(
    state.transfers.filter((t) => t.season === state.meta.season && t.fromTeamId === teamId && t.toTeamId === null).map((t) => t.playerId),
  );
  const pool = activePlayers(state)
    .filter((p) => p.teamId === null && p.role === role && ageOf(p, state.meta.season) <= 34 && !leftNow.has(p.id))
    .sort((a, b) => playerOvr(b) - playerOvr(a));
  const affordable = pool.find((p) => canAfford(state, teamId, 0, joiningSalary(state, p, teamId), 0, 5).ok) ?? pool[pool.length - 1];
  if (affordable) {
    transferPlayer(state, affordable, teamId, 0, joiningSalary(state, affordable, teamId));
    return affordable;
  }
  // Nobody available: a new young professional.
  const p = generatePlayer(rng, {
    id: state.nextPlayerId++,
    role,
    age: rng.int(18, 21),
    targetOvr: GENERATION.teamStrengthMin - 8,
    season: state.meta.season,
    teamId,
  });
  state.players[p.id] = p;
  return p;
}

/** Keeps a CPU squad within roster limits and role minimums. */
export function fixCpuSquad(state: GameState, teamId: number, rng: Rng): void {
  let squad = squadOf(state, teamId);
  // Too many: release the least valuable players (keeping role minimums, never loanees).
  while (squad.length > GENERATION.maxRoster) {
    const removable = squad
      .filter((p) => !p.loan && squad.filter((x) => x.role === p.role).length > MIN_PER_ROLE[p.role])
      .sort((a, b) => a.value - b.value);
    if (removable.length === 0) break;
    transferPlayer(state, removable[0], null, 0);
    squad = squadOf(state, teamId);
  }
  // In debt and over the wage budget: shed the most overpaid players.
  const team = state.teams[teamId];
  const limit = team.finances.cash < 0 ? team.finances.wageBudget : team.finances.wageBudget * FINANCE.cpuWageTolerance;
  while (clubPayroll(state, teamId) > limit) {
    squad = squadOf(state, teamId);
    if (squad.length <= GENERATION.minRoster) break;
    const victim = squad
      .filter((p) => !p.loan && squad.filter((x) => x.role === p.role).length > MIN_PER_ROLE[p.role])
      .sort((a, b) => b.contract.salary / playerOvr(b) - a.contract.salary / playerOvr(a))[0];
    if (!victim) break;
    transferPlayer(state, victim, null, 0);
  }
  for (const role of ROLES) {
    while (squadOf(state, teamId).filter((p) => p.role === role).length < MIN_PER_ROLE[role]) {
      addPlayerForRole(state, teamId, role, rng);
    }
  }
  while (squadOf(state, teamId).length < GENERATION.minRoster) {
    addPlayerForRole(state, teamId, neediestRole(squadOf(state, teamId)), rng);
  }
}

function fixAllCpuSquads(state: GameState, rng: Rng): void {
  for (const team of state.teams) if (team.id !== state.meta.userTeamId) fixCpuSquad(state, team.id, rng);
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

/** A summer market day: CPU deals, offers and proposals for the user. */
function marketDay(state: GameState, rng: Rng): MarketDayReport {
  state.meta.marketDay++;
  const report = cpuMarketDay(state, rng);
  fixAllCpuSquads(state, rng);
  return report;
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

  // 3. Finances: prizes, supporters, reputation (expected order = by reputation).
  const expectedOrder = [...state.teams].sort((a, b) => b.reputation - a.reputation).map((t) => t.id);
  closeSeasonFinances(state, table, expectedOrder);
  const userCash = state.teams[userId].finances;
  newsFor(state, 'finance', `Bilancio ${S}/${String(S + 1).slice(2)}: cassa a fine stagione ${Math.round(userCash.cash / 100_000) / 10} mln`, undefined, [userId]);

  // 4. Loans end.
  for (const p of activePlayers(state)) if (p.loan && p.loan.untilSeason <= S) endLoan(state, p);

  // 5. The new season begins (off-season).
  state.meta.season = S + 1;
  state.meta.phase = 'offseason';
  state.meta.marketDay = 0;
  const season = S + 1;

  // 6. Development of first-team players and free agents (academy players train during the season).
  for (const p of activePlayers(state)) {
    if (p.squad === 'youth') continue;
    const change = developPlayer(p, ageOf(p, season), rng);
    if (p.teamId === userId && Math.abs(change) >= 3) {
      newsFor(state, 'progression', `${fullName(p)} ${change > 0 ? 'migliora' : 'peggiora'}: ${change > 0 ? '+' : ''}${change} (OVR ${playerOvr(p)})`, p, [userId]);
    }
  }

  // 7. Retirements.
  let retired = 0;
  for (const p of activePlayers(state)) {
    if (p.squad === 'youth' || !rng.chance(retirementChance(p, ageOf(p, season)))) continue;
    const from = p.teamId;
    const ovr = playerOvr(p);
    retirePlayer(state, p);
    retired++;
    if (from === userId || ovr >= 76) {
      newsFor(state, 'retirement', `${fullName(p)} si ritira a ${ageOf(p, season)} anni${from !== null ? ` (${state.teams[from].name})` : ''}`, p, from !== null ? [from] : undefined);
    }
  }

  // 8. CPU contracts: keep the important players, let most others go.
  for (const team of state.teams) {
    if (team.id === userId) continue;
    const squad = squadOf(state, team.id);
    const ranked = [...squad].sort((a, b) => playerOvr(b) - playerOvr(a));
    for (const p of squad.filter((x) => x.contract.expiresSeason < season && !x.loan)) {
      const important = ranked.indexOf(p) < CONTRACTS.keepTopN || ageOf(p, season) <= CONTRACTS.keepYoungAge;
      const newSalary = salaryDemand(playerOvr(p), ageOf(p, season));
      const affordable = clubPayroll(state, team.id) - p.contract.salary + newSalary <= team.finances.wageBudget;
      if (affordable && (important || !rng.chance(CONTRACTS.releaseChance))) {
        p.contract = { salary: salaryDemand(playerOvr(p), ageOf(p, season)), expiresSeason: season + rng.int(1, 4) - 1 };
      } else {
        transferPlayer(state, p, null, 0);
      }
    }
  }

  // 9. Academies: contracts, new talents, CPU promotions and releases.
  extendAcademyContracts(state);
  const youth = academyIntake(state, rng);
  manageCpuAcademies(state);

  // 10. Free agent pool.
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

  // 11. New budgets, investments, market values, transfer lists, first market days.
  openSeasonFinances(state);
  cpuInvest(state);
  for (const p of activePlayers(state)) updateValue(p, season);
  cpuListPlayers(state);
  fixAllCpuSquads(state, rng);
  let cpuTransfers = 0;
  for (let d = 0; d < MARKET.offseasonAutoDays; d++) cpuTransfers += marketDay(state, rng).cpuDeals;

  // 12. Rest: everyone fit, bans reset, long injuries shortened.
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

/** The user moves the summer market forward by one day. */
export function advanceMarketDay(state: GameState): MarketDayReport {
  if (state.meta.phase !== 'offseason') throw new Error('Il mercato estivo è aperto solo nella pausa estiva');
  const rng = Rng.fromState(state.rngState);
  const report = marketDay(state, rng);
  for (const p of activePlayers(state)) updateValue(p, state.meta.season);
  refreshTactics(state);
  state.rngState = rng.getState();
  return report;
}

export function startSeason(state: GameState): void {
  if (state.meta.phase !== 'offseason') throw new Error('Non siamo nella pausa estiva');
  const rng = Rng.fromState(state.rngState);
  const userId = state.meta.userTeamId;
  const season = state.meta.season;

  // One last summer market day, then the user's unrenewed contracts end.
  marketDay(state, rng);
  for (const p of squadOf(state, userId).filter((x) => x.contract.expiresSeason < season && !x.loan)) {
    newsFor(state, 'contract', `${fullName(p)} lascia la squadra a parametro zero`, p, [userId]);
    transferPlayer(state, p, null, 0);
  }
  graduateUserAcademy(state);
  // The club completes the squad if it is too short.
  for (const role of ROLES) {
    while (squadOf(state, userId).filter((p) => p.role === role).length < Math.min(MIN_PER_ROLE[role], 2)) {
      const p = addPlayerForRole(state, userId, role, rng);
      newsFor(state, 'transfer', `Rosa incompleta: il club inserisce ${fullName(p)} (${p.role})`, p, [userId]);
    }
  }
  while (squadOf(state, userId).length < TRANSFERS.userMinRoster) {
    const p = addPlayerForRole(state, userId, neediestRole(squadOf(state, userId)), rng);
    newsFor(state, 'transfer', `Rosa incompleta: il club inserisce ${fullName(p)} (${p.role})`, p, [userId]);
  }
  fixAllCpuSquads(state, rng);
  for (const p of activePlayers(state)) updateValue(p, season);
  openSeasonFinances(state);
  refreshTactics(state);
  scheduleSeason(state, season);
  state.meta.phase = 'regular';
  state.meta.marketDay = 0;
  state.rngState = rng.getState();
}
