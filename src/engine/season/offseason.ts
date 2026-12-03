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
import { CONTRACTS, FINANCE, GENERATION, MARKET, RETIREMENT, TRANSFERS, YOUTH } from '../config';
import { closeLeagueFinances, clubPayroll, cpuInvest, openSeasonFinances, rollLedgers, startSeasonFinances } from '../finance/finance';
import { generatePlayer, randomAge } from '../generator/player';
import { leagueContext } from '../generator/world';
import { playerEcon, teamEcon, valueFactor, wageFactor } from '../leagues/economy';
import { LEAGUE_BY_ID, leagueOfCompetition } from '../leagues/leagues';
import { activeLeagues, scheduleSeason, squadOf, teamCompetition, youthOf } from '../league/game';
import { addPlayer, invalidateRoster } from '../league/roster';
import { computeStandings } from '../league/standings';
import { seasonLeaders, topScorers } from '../league/stats';
import { cpuListPlayers, cpuMarketDay, type MarketDayReport } from '../market/cpu';
import { canAfford, dropFromTactics, endLoan, joiningSalary, transferPlayer } from '../market/transfers';
import { developPlayer, retirementChance } from '../progression/develop';
import { ageOf, playerOvr, salaryDemand, updateValue } from '../ratings';
import { Rng } from '../rng';
import { ROLES, type GameState, type Player, type Role, type SeasonAwards, type SeasonSummary } from '../types';
import { academyIntake, extendAcademyContracts, graduateUserAcademy, manageCpuAcademies, promoteToFirstTeam } from '../youth/academy';
import { applyMovements, resolveMovements, type Tables } from './promotion';

/** Minimum players per role every squad keeps. */
const MIN_PER_ROLE: Record<Role, number> = { POR: TRANSFERS.minGoalkeepers, DIF: 6, CEN: 6, ATT: 3 };

const fullName = (p: Player) => `${p.firstName} ${p.lastName}`;

function activePlayers(state: GameState): Player[] {
  return Object.values(state.players).filter((p) => !p.retired);
}

// ---------------------------------------------------------------------------
// Awards and history
// ---------------------------------------------------------------------------

export function computeAwards(state: GameState, competitionId: string, table = computeStandings(state.teams, state.fixtures, competitionId, state.meta.season)): SeasonAwards {
  const season = state.meta.season;
  const top = topScorers(state, season, competitionId, 1)[0];
  const matches = Math.max(...table.map((r) => r.played), 0);
  const best = seasonLeaders(state, season, competitionId)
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
  invalidateRoster(state);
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
  // Nobody available: a new young professional from the club's country.
  const league = LEAGUE_BY_ID[state.teams[teamId].leagueId];
  const p = generatePlayer(rng, {
    id: state.nextPlayerId++,
    role,
    age: rng.int(18, 21),
    targetOvr: (league?.strength[0] ?? 60) - 6,
    season: state.meta.season,
    teamId,
    ...(league ? leagueContext(league) : {}),
  });
  addPlayer(state, p);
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
  /** Awards of the user's competition. */
  awards: SeasonAwards;
  retired: number;
  youth: number;
  cpuTransfers: number;
  promoted: number;
}

/** Market value of every active player, in the economy of his club's league. */
export function refreshValues(state: GameState): void {
  for (const p of activePlayers(state)) updateValue(p, state.meta.season, valueFactor(playerEcon(state, p.loan ? p.loan.fromTeamId : p.teamId)));
}

/** Removes data that is no longer needed: old fixtures and forgotten retired players. */
function prune(state: GameState): void {
  const season = state.meta.season;
  state.fixtures = state.fixtures.filter((f) => f.season >= season - 1);
  state.competitions = state.competitions.filter((c) => c.season >= season - 1);
  const keep = new Set<number>();
  for (const h of state.history) {
    if (h.awards.topScorer) keep.add(h.awards.topScorer.playerId);
    if (h.awards.bestPlayer) keep.add(h.awards.bestPlayer.playerId);
  }
  const userId = state.meta.userTeamId;
  for (const p of Object.values(state.players)) {
    if (!p.retired || keep.has(p.id) || (p.retiredSeason ?? season) >= season - 2) continue;
    if (p.stats.some((s) => s.teamId === userId)) continue;
    delete state.players[p.id];
  }
  const alive = (id: number) => state.players[id] !== undefined;
  state.transfers = state.transfers.filter((t) => alive(t.playerId)).slice(-3000);
  state.offers = state.offers.filter((o) => alive(o.playerId));
  state.shortlist = state.shortlist.filter(alive);
  state.news = state.news.filter((n) => n.season >= season - 3);
  invalidateRoster(state);
}

export function finishSeason(state: GameState): SeasonReport {
  if (state.meta.phase !== 'seasonOver') throw new Error('La stagione non è ancora conclusa');
  const rng = Rng.fromState(state.rngState);
  const S = state.meta.season;
  const userId = state.meta.userTeamId;
  const userComp = teamCompetition(state.teams[userId]);

  // 1. Final tables and awards of every competition; playoffs, playouts, promotions.
  const tables: Tables = new Map();
  for (const c of state.competitions.filter((x) => x.season === S)) tables.set(c.id, computeStandings(state.teams, state.fixtures, c.id, S));
  const movements = resolveMovements(state, tables, rng);
  let userAwards: SeasonAwards | null = null;
  for (const [compId, table] of tables) {
    if (table.length === 0) continue;
    const leagueId = leagueOfCompetition(compId);
    const awards = computeAwards(state, compId, table);
    const inTable = new Set(table.map((r) => r.teamId));
    const summary: SeasonSummary = {
      season: S,
      competitionId: compId,
      leagueId,
      awards,
      table,
      userTeamId: userId,
      promoted: (movements.promoted.get(leagueId) ?? []).filter((id) => inTable.has(id)),
      relegated: (movements.relegated.get(leagueId) ?? []).filter((id) => inTable.has(id)),
      playoffs: (movements.playoffs.get(leagueId) ?? []).filter((r) => r.ties.some((t) => inTable.has(t.homeId) || inTable.has(t.awayId))),
    };
    state.history.push(summary);
    if (compId === userComp) userAwards = awards;
    const league = LEAGUE_BY_ID[leagueId];
    if (league?.level === 1 || compId === userComp) {
      newsFor(state, 'award', `${state.teams[awards.championId].name} vince ${league?.name ?? compId} ${S}/${String(S + 1).slice(2)}`, undefined, [awards.championId]);
    }
  }
  const awards = userAwards ?? computeAwards(state, userComp);
  if (awards.topScorer) {
    const p = state.players[awards.topScorer.playerId];
    newsFor(state, 'award', `Capocannoniere del tuo campionato: ${fullName(p)} (${state.teams[awards.topScorer.teamId].name}) con ${awards.topScorer.goals} gol`, p);
  }
  const userTable = tables.get(userComp) ?? [];
  const userPos = userTable.findIndex((r) => r.teamId === userId) + 1;
  if (userPos > 0) newsFor(state, 'info', `${state.teams[userId].name} chiude al ${userPos}° posto con ${userTable[userPos - 1].points} punti`, undefined, [userId]);
  for (const rec of [...movements.playoffs.values()].flat()) {
    if (rec.ties.some((t) => t.homeId === userId || t.awayId === userId)) {
      newsFor(state, 'info', `${rec.name}: ${rec.winnerId === userId ? 'la tua squadra vince' : `vince ${state.teams[rec.winnerId].name}`}`, undefined, [userId]);
    }
  }
  const userMove = movements.moves.get(userId);
  if (userMove) {
    const up = (LEAGUE_BY_ID[userMove]?.level ?? 9) < (LEAGUE_BY_ID[state.teams[userId].leagueId]?.level ?? 9);
    newsFor(state, 'award', up ? `PROMOZIONE! ${state.teams[userId].name} giocherà in ${LEAGUE_BY_ID[userMove].name}` : `Retrocessione: ${state.teams[userId].name} scende in ${LEAGUE_BY_ID[userMove].name}`, undefined, [userId]);
  }

  // 2. Rating snapshots for the history pages.
  for (const p of activePlayers(state)) p.history.push({ season: S, age: ageOf(p, S), ovr: playerOvr(p), teamId: p.teamId });

  // 3. Finances: prizes, sponsor bonuses, supporters, reputation, then close the books.
  for (const table of tables.values()) {
    const expected = [...table].sort((a, b) => state.teams[b.teamId].reputation - state.teams[a.teamId].reputation).map((r) => r.teamId);
    closeLeagueFinances(state, table, expected);
  }
  const userCash = state.teams[userId].finances;
  newsFor(state, 'finance', `Bilancio ${S}/${String(S + 1).slice(2)}: cassa a fine stagione ${Math.round(userCash.cash / 100_000) / 10} mln`, undefined, [userId]);
  rollLedgers(state);

  // 4. Promotions and relegations take effect; loans end.
  applyMovements(state, movements);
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
    if (from === userId || ovr >= 80) {
      newsFor(state, 'retirement', `${fullName(p)} si ritira a ${ageOf(p, season)} anni${from !== null ? ` (${state.teams[from].name})` : ''}`, p, from !== null ? [from] : undefined);
    }
  }

  // Free agents nobody signed for over a season leave professional football.
  for (const p of activePlayers(state)) {
    if (p.teamId === null && p.contract.expiresSeason < S - 1 && rng.chance(RETIREMENT.idleFreeAgentExit)) {
      retirePlayer(state, p);
      retired++;
    }
  }

  // 8. CPU contracts: keep the important players if the wage budget allows, let most others go.
  for (const team of state.teams) {
    if (team.id === userId) continue;
    const squad = squadOf(state, team.id);
    const ranked = [...squad].sort((a, b) => playerOvr(b) - playerOvr(a));
    const wf = wageFactor(teamEcon(team));
    for (const p of squad.filter((x) => x.contract.expiresSeason < season && !x.loan)) {
      const important = ranked.indexOf(p) < CONTRACTS.keepTopN || ageOf(p, season) <= CONTRACTS.keepYoungAge;
      const newSalary = salaryDemand(playerOvr(p), ageOf(p, season), wf);
      const affordable = clubPayroll(state, team.id) - p.contract.salary + newSalary <= team.finances.wageBudget;
      if (affordable && (important || !rng.chance(CONTRACTS.releaseChance))) {
        p.contract = { salary: newSalary, expiresSeason: season + rng.int(1, 4) - 1 };
      } else {
        transferPlayer(state, p, null, 0);
      }
    }
  }

  // 9. Academies: contracts, new talents, CPU promotions and releases.
  extendAcademyContracts(state);
  const youth = academyIntake(state, rng);
  manageCpuAcademies(state);

  // 10. Free agents: keep a pool at the level of each league.
  const leagues = activeLeagues(state);
  const free = activePlayers(state).filter((p) => p.teamId === null).length;
  const wanted = YOUTH.freeAgentPoolPerLeague * leagues.reduce((s, l) => s + l.groups, 0);
  for (let i = free; i < wanted; i++) {
    const league = rng.pick(leagues);
    const p = generatePlayer(rng, {
      id: state.nextPlayerId++,
      role: rng.weighted(ROLES, (r) => GENERATION.rosterTemplate[r]),
      age: randomAge(rng),
      targetOvr: league.strength[0] - GENERATION.freeAgentOvrGap + rng.normal(0, 4),
      season,
      teamId: null,
      ...leagueContext(league),
    });
    p.contract.expiresSeason = season - 1;
    state.players[p.id] = p;
  }

  // 11. New budgets and sponsor offers, investments, values, transfer lists, first market days.
  openSeasonFinances(state, rng);
  cpuInvest(state);
  refreshValues(state);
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
  prune(state);
  refreshTactics(state);
  state.rngState = rng.getState();
  return { season: S, awards, retired, youth, cpuTransfers, promoted: movements.moves.size };
}

/** The user moves the summer market forward by one day. */
export function advanceMarketDay(state: GameState): MarketDayReport {
  if (state.meta.phase !== 'offseason') throw new Error('Il mercato estivo è aperto solo nella pausa estiva');
  const rng = Rng.fromState(state.rngState);
  const report = marketDay(state, rng);
  refreshValues(state);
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
  refreshValues(state);
  startSeasonFinances(state);
  refreshTactics(state);
  scheduleSeason(state, season);
  state.meta.phase = 'regular';
  state.meta.marketDay = 0;
  state.rngState = rng.getState();
}
