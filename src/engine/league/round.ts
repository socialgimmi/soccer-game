/**
 * Season progression: playing rounds and applying their consequences
 * (statistics, injuries, suspensions, fitness) to the game state.
 *
 * These functions MUTATE the state they receive. The store works on a copy.
 */

import { FATIGUE, LEAGUE, MATCH, TRAINING } from '../config';
import { processRoundFinances } from '../finance/finance';
import { cpuMarketDay } from '../market/cpu';
import { trainAcademies } from '../youth/academy';
import { computeStandings } from './standings';
import { matchTactics, sideFromTactics } from '../match/prepare';
import { simulateMatch } from '../match/simulate';
import { Rng } from '../rng';
import type { Fixture, GameState, MatchResult, Player, PlayerMatchLine, PlayerSeasonStats } from '../types';
import { squadOf } from './game';

/** Fixtures of the current season's league. */
export function seasonFixtures(state: GameState): Fixture[] {
  return state.fixtures.filter((f) => f.season === state.meta.season && f.competitionId === LEAGUE.competitionId);
}

/** Next round to play (lowest round with unplayed fixtures), or null at season end. */
export function nextRound(state: GameState): number | null {
  let min: number | null = null;
  for (const f of seasonFixtures(state)) {
    if (f.result === null && (min === null || f.round < min)) min = f.round;
  }
  return min;
}

export function totalRounds(state: GameState): number {
  return seasonFixtures(state).reduce((m, f) => Math.max(m, f.round), 0);
}

/** Per-fixture RNG: results do not depend on the order matches are simulated. */
function fixtureRng(state: GameState, f: Fixture): Rng {
  return Rng.fromSeed(`${state.meta.seed}:match:${f.season}:${f.id}`);
}

function statLine(p: Player, season: number, competitionId: string, teamId: number): PlayerSeasonStats {
  let s = p.stats.find((x) => x.season === season && x.competitionId === competitionId && x.teamId === teamId);
  if (!s) {
    s = {
      season,
      competitionId,
      teamId,
      appearances: 0,
      starts: 0,
      minutes: 0,
      goals: 0,
      assists: 0,
      shots: 0,
      yellowCards: 0,
      redCards: 0,
      cleanSheets: 0,
      goalsConceded: 0,
      saves: 0,
      ratingSum: 0,
    };
    p.stats.push(s);
  }
  return s;
}

function addLine(p: Player, line: PlayerMatchLine, result: MatchResult): void {
  const s = statLine(p, result.season, result.competitionId, line.teamId);
  s.appearances++;
  if (line.started) s.starts++;
  s.minutes += line.minutes;
  s.goals += line.goals;
  s.assists += line.assists;
  s.shots += line.shots;
  s.yellowCards += line.yellow;
  s.redCards += line.red;
  s.saves += line.saves;
  s.ratingSum += line.rating;
  if (line.role === 'POR') {
    s.goalsConceded += line.goalsConceded;
    if (line.goalsConceded === 0 && line.minutes >= 60) s.cleanSheets++;
  }
}

/** Fitness cost of a match for one player. */
export function matchFatigue(p: Player, minutes: number): number {
  const relief = Math.max(0, Math.min(0.6, (p.attrs.physical - 50) * FATIGUE.physicalRelief));
  const roleFactor = p.role === 'POR' ? FATIGUE.goalkeeperFactor : 1;
  return (FATIGUE.matchCost * (1 - relief) * roleFactor * minutes) / 90;
}

/** Applies one match result to fixture, results archive and players. */
export function applyResult(state: GameState, fixture: Fixture, result: MatchResult, rng: Rng): void {
  fixture.result = { homeGoals: result.homeGoals, awayGoals: result.awayGoals };
  state.results[fixture.id] = result;

  for (const line of result.players) {
    const p = state.players[line.playerId];
    if (!p) continue;
    addLine(p, line, result);
    p.fitness = Math.max(0, p.fitness - matchFatigue(p, line.minutes));

    // Discipline: a red card means a ban (one match for a second yellow);
    // otherwise yellow cards accumulate towards a one-match ban.
    if (line.red > 0) {
      const secondYellow = result.events.some((e) => e.type === 'red' && e.playerId === p.id && e.secondYellow);
      p.suspension += secondYellow ? 1 : rng.int(MATCH.redBanMatches[0], MATCH.redBanMatches[1]);
    } else if (line.yellow > 0) {
      p.yellowAccum += line.yellow;
      if (p.yellowAccum >= MATCH.yellowsForBan) {
        p.yellowAccum -= MATCH.yellowsForBan;
        p.suspension += 1;
      }
    }
  }
  for (const e of result.events) {
    if (e.type !== 'injury' || !e.injury) continue;
    const p = state.players[e.playerId];
    if (!p) continue;
    // Keep the longer injury if a player was already hurt (cannot normally happen).
    if (!p.injury || p.injury.matchesRemaining < e.injury.matchesRemaining) p.injury = { ...e.injury };
  }
}

/**
 * Time passes for everyone between rounds: injuries heal, bans are served.
 * Called after the matches of a round are simulated and
 * BEFORE their results are applied, so a new injury or ban is not reduced by
 * the round in which it happened.
 */
export function passRound(state: GameState): void {
  for (const p of Object.values(state.players)) {
    if (p.retired) continue;
    if (p.injury) {
      p.injury.matchesRemaining--;
      if (p.injury.matchesRemaining <= 0) p.injury = null;
    }
    // Only players at a club serve bans (free agents keep them for later).
    if (p.suspension > 0 && p.teamId !== null) p.suspension--;
  }
}

/** Rest after the round: everyone recovers some fitness. */
export function recover(state: GameState): void {
  for (const p of Object.values(state.players)) {
    if (p.retired) continue;
    p.fitness = Math.min(100, p.fitness + FATIGUE.recoveryPerRound);
    if (p.injury) p.fitness = Math.max(p.fitness, FATIGUE.minFitness);
  }
}

/** Plays every fixture of the next round. Returns the round played, or null. */
export function playRound(state: GameState): number | null {
  const round = nextRound(state);
  if (round === null) return null;
  const fixtures = seasonFixtures(state).filter((f) => f.round === round && f.result === null);
  const userId = state.meta.userTeamId;

  // 1. Pick lineups and simulate (on the state as it is before the round).
  const played: { fixture: Fixture; result: MatchResult; rng: Rng }[] = [];
  for (const f of fixtures) {
    const sides = [f.homeId, f.awayId].map((teamId) => {
      const team = state.teams[teamId];
      const isUser = teamId === userId;
      const tactics = matchTactics(team, squadOf(state, teamId), isUser);
      // Remember what CPU (and auto-managed user) teams used, for the UI.
      if (!isUser || team.tactics.autoLineup) team.tactics = { ...tactics, autoLineup: team.tactics.autoLineup };
      return sideFromTactics(teamId, tactics, state.players);
    });
    const rng = fixtureRng(state, f);
    const result = simulateMatch(sides[0], sides[1], rng, {
      fixtureId: f.id,
      competitionId: f.competitionId,
      season: f.season,
      round: f.round,
    });
    played.push({ fixture: f, result, rng });
  }

  // 2. Time passes (injuries heal, bans served).
  passRound(state);

  // 3. Consequences of the new matches (stats, fatigue, new injuries and bans).
  for (const { fixture, result, rng } of played) applyResult(state, fixture, result, rng);

  // 4. Rest until the next round.
  recover(state);

  // 5. Money: gate receipts for home teams, merchandising, TV, wages, costs.
  const table = computeStandings(state.teams, state.fixtures, LEAGUE.competitionId, state.meta.season);
  processRoundFinances(state, new Set(fixtures.map((f) => f.homeId)), table);

  // 6. Academy training sessions.
  const rounds = totalRounds(state);
  if (round % TRAINING.everyRounds === 0) {
    trainAcademies(state, Rng.fromSeed(`${state.meta.seed}:training:${state.meta.season}:${round}`), Math.max(1, Math.floor(rounds / TRAINING.everyRounds)));
  }

  if (nextRound(state) === null) state.meta.phase = 'seasonOver';

  // 7. Transfer market day (only while a window is open; offers expire otherwise).
  state.meta.marketDay++;
  cpuMarketDay(state, Rng.fromSeed(`${state.meta.seed}:market:${state.meta.season}:${state.meta.marketDay}`));
  return round;
}

/** Plays all remaining rounds of the season. Returns how many were played. */
export function playToEnd(state: GameState): number {
  let n = 0;
  while (playRound(state) !== null) n++;
  return n;
}
