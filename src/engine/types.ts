/**
 * Data model of the game. Everything here is plain, JSON-serialisable data:
 * the whole GameState can be stored in IndexedDB or exported to a file as is.
 *
 * Extension points for later features (cups, several leagues, promotion):
 * - every fixture, match and stat line carries a `competitionId`;
 * - competitions are a list, with a `type` and their own team list;
 * - teams carry a `leagueId`, so several leagues can coexist.
 */

import type { RngState } from './rng';

// ---------------------------------------------------------------------------
// Players
// ---------------------------------------------------------------------------

/** Role: POR = portiere, DIF = difensore, CEN = centrocampista, ATT = attaccante. */
export type Role = 'POR' | 'DIF' | 'CEN' | 'ATT';
export const ROLES: readonly Role[] = ['POR', 'DIF', 'CEN', 'ATT'];

export type AttributeKey =
  | 'pace' // ritmo
  | 'shooting' // tiro
  | 'passing' // passaggio
  | 'dribbling' // dribbling
  | 'defending' // difesa
  | 'physical' // fisico
  | 'diving' // parate (portieri)
  | 'reflexes'; // riflessi (portieri)

export const ATTRIBUTE_KEYS: readonly AttributeKey[] = [
  'pace',
  'shooting',
  'passing',
  'dribbling',
  'defending',
  'physical',
  'diving',
  'reflexes',
];

/** All attributes are integers in 0-100. */
export type Attributes = Record<AttributeKey, number>;

export interface Contract {
  /** Yearly salary, in currency units. */
  salary: number;
  /** Last season covered by the contract (inclusive). */
  expiresSeason: number;
}

export interface Injury {
  type: string;
  /** Matches the player will still miss. */
  matchesRemaining: number;
}

/** One stat line per player, season, competition and team. */
export interface PlayerSeasonStats {
  season: number;
  competitionId: string;
  teamId: number;
  appearances: number;
  starts: number;
  minutes: number;
  goals: number;
  assists: number;
  shots: number;
  yellowCards: number;
  redCards: number;
  /** Goalkeepers only, but tracked for everyone for simplicity. */
  cleanSheets: number;
  goalsConceded: number;
  saves: number;
  /** Sum of match ratings (divide by appearances for the average). */
  ratingSum: number;
}

/** Snapshot taken at the end of each season, for the player's history page. */
export interface RatingSnapshot {
  season: number;
  age: number;
  ovr: number;
  teamId: number | null;
}

export interface Player {
  id: number;
  firstName: string;
  lastName: string;
  /** Fictional nationality (see generator/regions.ts). */
  regionId: string;
  birthYear: number;
  role: Role;
  attrs: Attributes;
  /** Hidden: the OVR the player can reach at his peak. Never shown in the UI. */
  potential: number;
  /** Team id, or null for free agents. */
  teamId: number | null;
  contract: Contract;
  /** Market value, recomputed after rating changes. */
  value: number;
  /** 0-100, 100 = fully rested. */
  fitness: number;
  injury: Injury | null;
  /** Matches left to serve for a red card or accumulated yellows. */
  suspension: number;
  /** Yellow cards accumulated towards the next ban in the current season. */
  yellowAccum: number;
  stats: PlayerSeasonStats[];
  history: RatingSnapshot[];
  retired: boolean;
  retiredSeason?: number;
  /** Season in which the player entered the game world (youth intake etc.). */
  joinedSeason: number;
}

// ---------------------------------------------------------------------------
// Teams and tactics
// ---------------------------------------------------------------------------

export type FormationId = '4-4-2' | '4-3-3' | '3-5-2' | '4-2-3-1' | '5-3-2';

export interface Tactics {
  formation: FormationId;
  /**
   * Starting XI: one player id per formation slot (same order as the slots in
   * formations.ts), null if the slot is empty.
   */
  lineup: (number | null)[];
  /** Substitutes, in order of preference. */
  bench: number[];
  /** If true the AI picks the lineup before each match (always on for CPU teams). */
  autoLineup: boolean;
}

export interface TeamFinances {
  /** Money available for transfers. */
  transferBudget: number;
  /** Maximum total of yearly salaries. */
  wageBudget: number;
}

export interface Team {
  id: number;
  name: string;
  city: string;
  abbrev: string;
  /** Primary and secondary colour (CSS). */
  colors: [string, string];
  leagueId: string;
  /** 0-100: drives budget and, for CPU teams, ambitions. */
  reputation: number;
  finances: TeamFinances;
  tactics: Tactics;
}

// ---------------------------------------------------------------------------
// Competitions, fixtures, matches
// ---------------------------------------------------------------------------

export type CompetitionType = 'league' | 'cup';

export interface Competition {
  id: string;
  name: string;
  type: CompetitionType;
  season: number;
  teamIds: number[];
}

export interface Fixture {
  id: number;
  competitionId: string;
  season: number;
  /** 1-based round ("giornata"). */
  round: number;
  homeId: number;
  awayId: number;
  /** Set once the match is played. */
  result: { homeGoals: number; awayGoals: number } | null;
}

export type MatchEventType =
  | 'goal'
  | 'ownGoal'
  | 'penaltyGoal'
  | 'shotSaved'
  | 'shotWide'
  | 'shotBlocked'
  | 'yellow'
  | 'red'
  | 'injury'
  | 'sub';

export interface MatchEvent {
  /** Minute of play (45 or 90 during added time, see `added`). */
  minute: number;
  /** Minutes of added time (shown as 90+2). */
  added?: number;
  type: MatchEventType;
  teamId: number;
  playerId: number;
  /** Assist for goals, incoming player for substitutions. */
  otherPlayerId?: number;
  /** Score after the event [home, away] (useful for the replay). */
  score?: [number, number];
  /** Injuries: type and matches missed. */
  injury?: Injury;
  /** Red card from a second yellow. */
  secondYellow?: boolean;
}

export interface TeamMatchStats {
  goals: number;
  shots: number;
  shotsOnTarget: number;
  /** 0-100. */
  possession: number;
  yellowCards: number;
  redCards: number;
}

export interface PlayerMatchLine {
  playerId: number;
  teamId: number;
  /** Role of the slot he played in (his first slot if moved). */
  role: Role;
  started: boolean;
  minutes: number;
  goals: number;
  assists: number;
  shots: number;
  saves: number;
  /** Goals conceded by his team while he was on the pitch. */
  goalsConceded: number;
  yellow: number;
  red: number;
  /** Match rating, 1-10. */
  rating: number;
}

export interface MatchResult {
  fixtureId: number;
  competitionId: string;
  season: number;
  round: number;
  homeId: number;
  awayId: number;
  homeGoals: number;
  awayGoals: number;
  events: MatchEvent[];
  home: TeamMatchStats;
  away: TeamMatchStats;
  players: PlayerMatchLine[];
}

export interface StandingRow {
  teamId: number;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  points: number;
  /** Last results, most recent last: 'W' | 'D' | 'L'. */
  form: ('W' | 'D' | 'L')[];
}

// ---------------------------------------------------------------------------
// History and save
// ---------------------------------------------------------------------------

export interface SeasonAwards {
  championId: number;
  topScorer: { playerId: number; teamId: number; goals: number } | null;
  bestPlayer: { playerId: number; teamId: number } | null;
}

export interface SeasonSummary {
  season: number;
  competitionId: string;
  awards: SeasonAwards;
  table: StandingRow[];
  userTeamId: number;
}

export interface TransferRecord {
  season: number;
  playerId: number;
  fromTeamId: number | null;
  toTeamId: number | null;
  fee: number;
}

export type SeasonPhase = 'regular' | 'seasonOver' | 'offseason';

export type NewsKind = 'award' | 'retirement' | 'transfer' | 'contract' | 'youth' | 'progression' | 'info';

/** A line of the club news feed (end of season summary, market moves...). */
export interface NewsItem {
  season: number;
  kind: NewsKind;
  text: string;
  /** Teams and players involved (used to filter and link). */
  teamIds?: number[];
  playerIds?: number[];
}

export interface GameMeta {
  /** Save format version, for future migrations. */
  version: number;
  saveId: string;
  saveName: string;
  managerName: string;
  userTeamId: number;
  seed: string;
  season: number;
  phase: SeasonPhase;
  createdAt: number;
  updatedAt: number;
}

export interface GameState {
  meta: GameMeta;
  rngState: RngState;
  teams: Team[];
  players: Record<number, Player>;
  nextPlayerId: number;
  competitions: Competition[];
  fixtures: Fixture[];
  /** Results of the current season, keyed by fixture id. */
  results: Record<number, MatchResult>;
  history: SeasonSummary[];
  transfers: TransferRecord[];
  news: NewsItem[];
}
