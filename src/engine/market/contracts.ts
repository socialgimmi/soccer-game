import { CONTRACTS } from '../config';
import { clubPayroll } from '../finance/finance';
import { loanedOut, squadOf } from '../league/game';
import { ageOf, playerOvr, roundMoney, salaryDemand } from '../ratings';
import { Rng } from '../rng';
import type { GameState, Player } from '../types';

/**
 * Players whose contract needs renewing: during the season, those expiring
 * at its end; in the off-season, those whose contract has already ended.
 */
export function expiringPlayers(state: GameState, teamId: number): Player[] {
  const limit = state.meta.phase === 'offseason' ? state.meta.season - 1 : state.meta.season;
  const owned = [...squadOf(state, teamId).filter((p) => !p.loan), ...loanedOut(state, teamId)];
  return owned.filter((p) => p.contract.expiresSeason <= limit);
}

/**
 * Salary the player asks to renew. Deterministic per player and season
 * (a personal factor between askFactorMin and askFactorMax).
 */
export function renewalAsk(state: GameState, p: Player): number {
  const r = Rng.fromSeed(`${state.meta.seed}:ask:${state.meta.season}:${p.id}`);
  const factor = r.float(CONTRACTS.askFactorMin, CONTRACTS.askFactorMax);
  return roundMoney(salaryDemand(playerOvr(p), ageOf(p, state.meta.season)) * factor);
}

/** Yearly wages paid by a club (first team, academy, players on loan at the club). */
export function payroll(state: GameState, teamId: number): number {
  return clubPayroll(state, teamId);
}

export type RenewalOutcome =
  | { ok: true; salary: number; expiresSeason: number }
  | { ok: false; reason: 'tooLow' | 'wageBudget' | 'notExpiring' | 'invalid'; ask: number };

/** The user offers `salary` per year for `years` seasons. */
export function offerRenewal(state: GameState, playerId: number, salary: number, years: number): RenewalOutcome {
  const p = state.players[playerId];
  const teamId = state.meta.userTeamId;
  if (!p || ((p.teamId !== teamId || p.loan) && p.loan?.fromTeamId !== teamId) || years < 1 || years > CONTRACTS.maxYears || !(salary > 0)) {
    return { ok: false, reason: 'invalid', ask: p ? renewalAsk(state, p) : 0 };
  }
  const ask = renewalAsk(state, p);
  if (!expiringPlayers(state, teamId).includes(p)) return { ok: false, reason: 'notExpiring', ask };
  if (salary < ask) return { ok: false, reason: 'tooLow', ask };
  const team = state.teams[teamId];
  if (payroll(state, teamId) - p.contract.salary + salary > team.finances.wageBudget) {
    return { ok: false, reason: 'wageBudget', ask };
  }
  // A contract signed in the off-season starts with the new season.
  const first = state.meta.phase === 'offseason' ? state.meta.season : state.meta.season + 1;
  p.contract = { salary: roundMoney(salary), expiresSeason: first + years - 1 };
  state.news.push({
    season: state.meta.season,
    kind: 'contract',
    text: `${p.firstName} ${p.lastName} rinnova fino al ${p.contract.expiresSeason}`,
    teamIds: [teamId],
    playerIds: [p.id],
  });
  return { ok: true, salary: p.contract.salary, expiresSeason: p.contract.expiresSeason };
}
