import { autoTactics, repairTactics } from '../ai/lineup';
import { GENERATION, TRANSFERS } from '../config';
import { squadOf } from '../league/game';
import { ageOf, playerOvr, roundMoney, salaryDemand } from '../ratings';
import type { GameState, Player } from '../types';
import { payroll } from './contracts';

/** Fee another club asks for a player (0 for free agents). */
export function askingPrice(p: Player): number {
  return p.teamId === null ? 0 : roundMoney(p.value * TRANSFERS.buyPremium);
}

/** What the user gets when selling a player. */
export function salePrice(p: Player): number {
  return roundMoney(p.value * TRANSFERS.sellFactor);
}

/** Salary a player asks to join a new club. */
export function joiningSalary(state: GameState, p: Player): number {
  return Math.max(p.contract.salary, salaryDemand(playerOvr(p), ageOf(p, state.meta.season)));
}

function maxRoster(state: GameState, teamId: number): number {
  return teamId === state.meta.userTeamId ? TRANSFERS.userMaxRoster : GENERATION.maxRoster;
}
function minRoster(state: GameState, teamId: number): number {
  return teamId === state.meta.userTeamId ? TRANSFERS.userMinRoster : GENERATION.minRoster;
}

export type TransferCheck = { ok: true; fee: number; salary: number } | { ok: false; reason: string };

/** Whether `buyerId` can sign player `p` now, and at what cost. */
export function checkPurchase(state: GameState, buyerId: number, p: Player, rosterSlack = 0): TransferCheck {
  if (p.retired) return { ok: false, reason: 'Il giocatore si è ritirato.' };
  if (p.teamId === buyerId) return { ok: false, reason: 'Il giocatore è già in squadra.' };
  const buyer = state.teams[buyerId];
  const fee = askingPrice(p);
  const salary = joiningSalary(state, p);
  if (squadOf(state, buyerId).length >= maxRoster(state, buyerId) + rosterSlack) return { ok: false, reason: 'Rosa al completo.' };
  if (fee > buyer.finances.transferBudget) return { ok: false, reason: 'Budget trasferimenti insufficiente.' };
  if (payroll(state, buyerId) + salary > buyer.finances.wageBudget) return { ok: false, reason: 'Monte ingaggi insufficiente.' };
  if (p.teamId !== null) {
    const seller = squadOf(state, p.teamId);
    if (seller.length <= minRoster(state, p.teamId)) return { ok: false, reason: 'La squadra non vende: rosa corta.' };
    if (p.role === 'POR' && seller.filter((x) => x.role === 'POR').length <= TRANSFERS.minGoalkeepers) {
      return { ok: false, reason: 'La squadra non vende il portiere.' };
    }
  }
  return { ok: true, fee, salary };
}

/** Removes a player from his team's lineup and bench. */
export function dropFromTactics(state: GameState, teamId: number, playerId: number): void {
  const team = state.teams[teamId];
  const squad = squadOf(state, teamId);
  const t = team.tactics;
  if (!t.lineup.includes(playerId) && !t.bench.includes(playerId)) return;
  team.tactics = t.autoLineup
    ? autoTactics(squad, t.formation, teamId !== state.meta.userTeamId)
    : repairTactics({ ...t, lineup: t.lineup.map((id) => (id === playerId ? null : id)), bench: t.bench.filter((id) => id !== playerId) }, squad);
  team.tactics.autoLineup = t.autoLineup;
}

/** Moves a player (with fee and new contract). No checks: use checkPurchase first. */
export function transferPlayer(state: GameState, p: Player, toTeamId: number | null, fee: number, salary?: number): void {
  const from = p.teamId;
  if (from !== null) state.teams[from].finances.transferBudget += fee;
  if (toTeamId !== null) state.teams[toTeamId].finances.transferBudget -= fee;
  p.teamId = toTeamId;
  if (from !== null) dropFromTactics(state, from, p.id);
  if (toTeamId !== null) {
    const start = state.meta.phase === 'offseason' ? state.meta.season : state.meta.season + 1;
    p.contract = { salary: roundMoney(salary ?? joiningSalary(state, p)), expiresSeason: start + TRANSFERS.contractYears - 1 };
  } else {
    p.contract = { ...p.contract, expiresSeason: Math.min(p.contract.expiresSeason, state.meta.season - 1) };
  }
  // Bans for accumulated yellows do not follow the player to another club.
  p.yellowAccum = 0;
  state.transfers.push({ season: state.meta.season, playerId: p.id, fromTeamId: from, toTeamId, fee });
  const name = `${p.firstName} ${p.lastName}`;
  const teams = [from, toTeamId].filter((x): x is number => x !== null);
  const text =
    toTeamId === null
      ? `${name} lascia ${state.teams[from!].name} ed è svincolato`
      : from === null
        ? `${state.teams[toTeamId].name} ingaggia lo svincolato ${name}`
        : `${name} passa da ${state.teams[from].name} a ${state.teams[toTeamId].name}`;
  // News only for moves that matter: the user's club, or real transfers between clubs.
  if (teams.includes(state.meta.userTeamId) || (from !== null && toTeamId !== null)) {
    state.news.push({ season: state.meta.season, kind: 'transfer', text, teamIds: teams, playerIds: [p.id] });
  }
}

export function buyPlayer(state: GameState, buyerId: number, playerId: number): TransferCheck {
  const p = state.players[playerId];
  if (!p) return { ok: false, reason: 'Giocatore inesistente.' };
  const check = checkPurchase(state, buyerId, p);
  if (check.ok) transferPlayer(state, p, buyerId, check.fee, check.salary);
  return check;
}

/** The best CPU club willing and able to buy `p` from the user, if any. */
export function findBuyer(state: GameState, p: Player): number | null {
  const fee = salePrice(p);
  const ovr = playerOvr(p);
  let best: { id: number; score: number } | null = null;
  for (const t of state.teams) {
    if (t.id === p.teamId || t.id === state.meta.userTeamId) continue;
    const squad = squadOf(state, t.id);
    if (squad.length >= GENERATION.maxRoster) continue;
    if (t.finances.transferBudget < fee) continue;
    const salary = joiningSalary(state, p);
    if (payroll(state, t.id) + salary > t.finances.wageBudget * 1.05) continue;
    // Interested if he would be among their better players in his role.
    const sameRole = squad.filter((x) => x.role === p.role).map(playerOvr).sort((a, b) => b - a);
    const threshold = sameRole[Math.min(sameRole.length - 1, 2)] ?? 0;
    if (ovr < threshold - 3) continue;
    const score = t.reputation + (ovr - threshold);
    if (!best || score > best.score) best = { id: t.id, score };
  }
  return best?.id ?? null;
}

export type SaleCheck = { ok: true; buyerId: number; fee: number } | { ok: false; reason: string };

export function checkSale(state: GameState, playerId: number): SaleCheck {
  const p = state.players[playerId];
  const userId = state.meta.userTeamId;
  if (!p || p.teamId !== userId) return { ok: false, reason: 'Il giocatore non è nella tua squadra.' };
  const squad = squadOf(state, userId);
  if (squad.length <= TRANSFERS.userMinRoster) return { ok: false, reason: `Servono almeno ${TRANSFERS.userMinRoster} giocatori.` };
  if (p.role === 'POR' && squad.filter((x) => x.role === 'POR').length <= TRANSFERS.minGoalkeepers) {
    return { ok: false, reason: `Servono almeno ${TRANSFERS.minGoalkeepers} portieri.` };
  }
  const buyerId = findBuyer(state, p);
  if (buyerId === null) return { ok: false, reason: 'Nessuna squadra è interessata (o può permetterselo).' };
  return { ok: true, buyerId, fee: salePrice(p) };
}

export function sellPlayer(state: GameState, playerId: number): SaleCheck {
  const check = checkSale(state, playerId);
  if (check.ok) transferPlayer(state, state.players[playerId], check.buyerId, check.fee);
  return check;
}

/** Releases a user player for free (he becomes a free agent). */
export function releasePlayer(state: GameState, playerId: number): { ok: boolean; reason?: string } {
  const p = state.players[playerId];
  const userId = state.meta.userTeamId;
  if (!p || p.teamId !== userId) return { ok: false, reason: 'Il giocatore non è nella tua squadra.' };
  const squad = squadOf(state, userId);
  if (squad.length <= TRANSFERS.userMinRoster) return { ok: false, reason: `Servono almeno ${TRANSFERS.userMinRoster} giocatori.` };
  if (p.role === 'POR' && squad.filter((x) => x.role === 'POR').length <= TRANSFERS.minGoalkeepers) {
    return { ok: false, reason: `Servono almeno ${TRANSFERS.minGoalkeepers} portieri.` };
  }
  transferPlayer(state, p, null, 0);
  return { ok: true };
}
