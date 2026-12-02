import { autoTactics, repairTactics } from '../ai/lineup';
import type { Player, Tactics, Team } from '../types';
import type { MatchSideInput } from './simulate';

/**
 * Tactics actually used for the next match:
 * - CPU teams: best formation and lineup chosen by the AI;
 * - user team with automatic lineup: AI lineup in the user's formation;
 * - user team with manual lineup: the user's lineup, with unavailable players
 *   replaced automatically.
 */
export function matchTactics(team: Team, squad: Player[], isUser: boolean): Tactics {
  if (!isUser) return autoTactics(squad, team.tactics.formation, true, team.tactics.lineup);
  if (team.tactics.autoLineup) return autoTactics(squad, team.tactics.formation, false, team.tactics.lineup);
  return repairTactics(team.tactics, squad);
}

export function sideFromTactics(teamId: number, tactics: Tactics, players: Record<number, Player>): MatchSideInput {
  return {
    teamId,
    formation: tactics.formation,
    lineup: tactics.lineup.map((id) => (id === null ? null : (players[id] ?? null))),
    bench: tactics.bench.map((id) => players[id]).filter((p): p is Player => p !== undefined),
  };
}
