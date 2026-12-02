/**
 * BALANCING PARAMETERS
 *
 * Every number that tunes the game lives here, grouped by subsystem. The engine
 * reads these values instead of using magic numbers, so the game can be
 * rebalanced by editing this file only. After changing match parameters, run
 * `npm test`: the statistical test checks that results stay realistic.
 */

import type { AttributeKey, Role } from './types';

// ---------------------------------------------------------------------------
// League and world generation
// ---------------------------------------------------------------------------

export const LEAGUE = {
  /** Number of teams in the single league. */
  numTeams: 20,
  /** Id and display name of the (only) league competition. */
  competitionId: 'lega',
  name: 'Lega Valmorese',
  /** First season of a new game. */
  startSeason: 2027,
  /** Region of the league: most players are born there. */
  homeRegionId: 'valmora',
  /** Share of players born in the home region. */
  homeRegionShare: 0.62,
};

export const GENERATION = {
  /**
   * Squad template: how many players per role. Each count can randomly vary by
   * the matching amount in `rosterVariation` (never for goalkeepers), keeping
   * squads within 22-25 players.
   */
  rosterTemplate: { POR: 3, DIF: 8, CEN: 8, ATT: 5 } as Record<Role, number>,
  rosterVariation: { POR: 0, DIF: 1, CEN: 1, ATT: 1 } as Record<Role, number>,
  minRoster: 22,
  maxRoster: 25,
  /**
   * Typical number of starters per role (used only to decide which generated
   * players are "first team" and which are depth).
   */
  startersPerRole: { POR: 1, DIF: 4, CEN: 4, ATT: 2 } as Record<Role, number>,
  /** Average OVR of starters for the weakest and the strongest team. */
  teamStrengthMin: 60,
  teamStrengthMax: 78,
  /** Spread (standard deviation) of individual OVR around the team level. */
  playerOvrSd: 3.5,
  /** OVR drop for depth players compared to starters: random in [min, max]. */
  depthPenaltyMin: 3,
  depthPenaltyMax: 10,
  /** Each squad includes this many teenage prospects (low OVR, high potential). */
  prospectsPerTeam: 2,
  prospectAgeMin: 16,
  prospectAgeMax: 19,
  /** Age range and peak of the age distribution of regular players. */
  ageMin: 18,
  ageMax: 36,
  agePeak: 26,
  ageSd: 4.2,
  /** Standard deviation of each attribute around the player's level. */
  attributeSd: 5,
  /** Age at which players have usually reached their potential. */
  peakAge: 27,
  /**
   * Extra potential (OVR points) for each year a player is younger than
   * `peakAge`, on average; actual growth is random around it.
   */
  potentialPerYear: 2.2,
  potentialSd: 4,
  /** Contracts last between 1 and this many seasons. */
  maxContractYears: 5,
  /** Free agents (no team) created with the world, available on the market. */
  freeAgents: 30,
  /** Free agents are about this many OVR points below the weakest team. */
  freeAgentOvrGap: 4,
  /** Reputation (0-100) of the weakest and strongest team. */
  reputationMin: 40,
  reputationMax: 92,
};

// ---------------------------------------------------------------------------
// Ratings
// ---------------------------------------------------------------------------

/**
 * OVR weights per role: OVR = sum(attribute * weight). Each row sums to 1.
 */
export const OVR_WEIGHTS: Record<Role, Partial<Record<AttributeKey, number>>> = {
  POR: { diving: 0.4, reflexes: 0.4, physical: 0.08, passing: 0.07, pace: 0.05 },
  DIF: { defending: 0.4, physical: 0.22, pace: 0.15, passing: 0.13, dribbling: 0.05, shooting: 0.05 },
  CEN: { passing: 0.32, dribbling: 0.18, defending: 0.14, shooting: 0.14, physical: 0.11, pace: 0.11 },
  ATT: { shooting: 0.38, pace: 0.2, dribbling: 0.18, physical: 0.12, passing: 0.12 },
};

/**
 * Attribute profile per role: offset of each attribute from the player's
 * general level when generating him. Goalkeepers have very low outfield
 * skills; outfield players have very low goalkeeping skills.
 */
export const ROLE_PROFILES: Record<Role, Record<AttributeKey, number>> = {
  POR: { pace: -20, shooting: -40, passing: -15, dribbling: -30, defending: -25, physical: -5, diving: 4, reflexes: 4 },
  DIF: { pace: -2, shooting: -16, passing: -6, dribbling: -10, defending: 8, physical: 4, diving: -55, reflexes: -55 },
  CEN: { pace: -4, shooting: -5, passing: 6, dribbling: 2, defending: -6, physical: -4, diving: -55, reflexes: -55 },
  ATT: { pace: 3, shooting: 6, passing: -6, dribbling: 2, defending: -30, physical: -3, diving: -55, reflexes: -55 },
};

// ---------------------------------------------------------------------------
// Economy
// ---------------------------------------------------------------------------

export const ECONOMY = {
  /** Market value of a 60-OVR player in his prime. */
  valueAt60: 600_000,
  /** Value grows by this factor per OVR point (exponential). */
  valueGrowthPerPoint: 0.19,
  /** Multiplier on value by age bracket (upper bound inclusive). */
  valueAgeFactors: [
    { maxAge: 20, factor: 1.25 },
    { maxAge: 23, factor: 1.15 },
    { maxAge: 27, factor: 1.0 },
    { maxAge: 29, factor: 0.85 },
    { maxAge: 31, factor: 0.6 },
    { maxAge: 33, factor: 0.35 },
    { maxAge: 99, factor: 0.18 },
  ],
  /** Extra value for each point of potential above current OVR (young players). */
  valuePotentialPerPoint: 0.06,
  minValue: 25_000,
  /** Yearly salary of a 60-OVR player. */
  salaryAt60: 90_000,
  salaryGrowthPerPoint: 0.13,
  minSalary: 30_000,
  /** Older players ask for a bit more relative to their level. */
  salaryVeteranBonus: 0.15,
  /** Transfer budget of a team = this × reputation² (reputation 0-100). */
  transferBudgetPerRep2: 2_500,
  /** Wage budget = current payroll × this factor. */
  wageBudgetHeadroom: 1.12,
};
