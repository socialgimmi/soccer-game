import { autoTactics } from '../ai/lineup';
import { LEAGUE } from '../config';
import { generateWorld } from '../generator/world';
import { Rng } from '../rng';
import type { GameState, Player } from '../types';
import { buildFixtures, doubleRoundRobin } from './schedule';

export const SAVE_VERSION = 3;

export interface NewGameOptions {
  seed: string;
  managerName: string;
  userTeamId: number;
  saveId: string;
  saveName?: string;
  /** Timestamp (passed in so the engine stays free of clocks). */
  now: number;
}

/** First-team squad (including players on loan at the club). */
export function squadOf(state: Pick<GameState, 'players'>, teamId: number): Player[] {
  return Object.values(state.players).filter((p) => p.teamId === teamId && !p.retired && p.squad !== 'youth');
}

/** Youth academy of a club. */
export function youthOf(state: Pick<GameState, 'players'>, teamId: number): Player[] {
  return Object.values(state.players).filter((p) => p.teamId === teamId && !p.retired && p.squad === 'youth');
}

/** Players owned by a club and currently on loan elsewhere. */
export function loanedOut(state: Pick<GameState, 'players'>, teamId: number): Player[] {
  return Object.values(state.players).filter((p) => !p.retired && p.loan?.fromTeamId === teamId);
}

/**
 * Creates the fixtures and competition for `season` and stores them in the
 * state (used for the first season and, later, for every new season).
 */
export function scheduleSeason(state: GameState, season: number): void {
  const teamIds = state.teams.filter((t) => t.leagueId === LEAGUE.competitionId).map((t) => t.id);
  const rng = Rng.fromSeed(`${state.meta.seed}:schedule:${season}`);
  const firstId = state.fixtures.reduce((m, f) => Math.max(m, f.id), 0) + 1;
  state.competitions = state.competitions.filter((c) => c.season !== season || c.id !== LEAGUE.competitionId);
  state.competitions.push({ id: LEAGUE.competitionId, name: LEAGUE.name, type: 'league', season, teamIds });
  state.fixtures.push(...buildFixtures(doubleRoundRobin(teamIds, rng), LEAGUE.competitionId, season, firstId));
}

/** Builds a complete new game. The world depends only on the seed. */
export function createGame(opts: NewGameOptions): GameState {
  const world = generateWorld(opts.seed);
  if (!world.teams.some((t) => t.id === opts.userTeamId)) throw new Error(`Unknown team ${opts.userTeamId}`);
  const userTeam = world.teams[opts.userTeamId];
  const state: GameState = {
    meta: {
      version: SAVE_VERSION,
      saveId: opts.saveId,
      saveName: opts.saveName ?? `${opts.managerName} - ${userTeam.name}`,
      managerName: opts.managerName,
      userTeamId: opts.userTeamId,
      seed: opts.seed,
      season: world.season,
      phase: 'regular',
      marketDay: 0,
      createdAt: opts.now,
      updatedAt: opts.now,
    },
    rngState: world.rng.getState(),
    teams: world.teams,
    players: world.players,
    nextPlayerId: world.nextPlayerId,
    competitions: [],
    fixtures: [],
    results: {},
    history: [],
    transfers: [],
    news: [],
    offers: [],
    nextOfferId: 1,
    shortlist: [],
  };
  // Every team starts with a sensible lineup (CPU teams also pick a formation).
  for (const team of state.teams) {
    team.tactics = autoTactics(squadOf(state, team.id), team.tactics.formation, true);
  }
  scheduleSeason(state, world.season);
  return state;
}
