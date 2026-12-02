/**
 * Negotiations between the user and CPU clubs: bids, counter-offers,
 * answers to incoming offers, proposals, loans, transfer list, shortlist.
 * All functions mutate the state and return a readable outcome.
 */

import { GENERATION, MARKET } from '../config';
import { squadOf } from '../league/game';
import { playerOvr, roundMoney } from '../ratings';
import type { GameState, Player, TransferOffer } from '../types';
import { canAfford, canLetGo, joiningSalary, loanPlayer, ownerOf, rankInSquad, transferPlayer } from './transfers';
import { isWindowOpen } from './window';

// ---------------------------------------------------------------------------
// Valuations
// ---------------------------------------------------------------------------

/** Minimum fee a club accepts for one of its players. */
export function askingPrice(state: GameState, p: Player): number {
  if (p.teamId === null) return 0;
  const rank = rankInSquad(state, p);
  let v = p.value * (MARKET.importance.find((x) => rank <= x.maxRank)?.factor ?? 1);
  if (p.squad === 'youth') v = p.value * 1.2;
  if (p.transferListed) v *= MARKET.listedDiscount;
  if (state.meta.phase !== 'offseason' && p.contract.expiresSeason <= state.meta.season) v *= MARKET.expiringDiscount;
  if (state.teams[p.teamId].finances.cash < 0) v *= MARKET.brokeDiscount;
  return roundMoney(v);
}

/** Most a CPU club would pay for `p`. */
export function cpuMaxPrice(state: GameState, buyerId: number, p: Player): number {
  const cash = Math.max(0, state.teams[buyerId].finances.cash);
  return roundMoney(Math.min(cash, p.value * MARKET.cpuMaxPayFactor));
}

export function loanFee(p: Player): number {
  return roundMoney(p.value * MARKET.loanFeeShare);
}

// ---------------------------------------------------------------------------
// Offer bookkeeping
// ---------------------------------------------------------------------------

export function addOffer(state: GameState, o: Omit<TransferOffer, 'id' | 'season' | 'day'>): TransferOffer {
  const offer: TransferOffer = { ...o, id: state.nextOfferId++, season: state.meta.season, day: state.meta.marketDay };
  state.offers.push(offer);
  // Keep the inbox small: drop old closed offers.
  if (state.offers.length > 200) {
    const open = state.offers.filter((x) => x.status === 'pending' || x.status === 'countered');
    const closed = state.offers.filter((x) => x.status !== 'pending' && x.status !== 'countered').slice(-120);
    state.offers = [...closed, ...open].sort((a, b) => a.id - b.id);
  }
  return offer;
}

/** Offers still waiting for an answer. */
export function openOffers(state: GameState): TransferOffer[] {
  return state.offers.filter((o) => o.status === 'pending' || o.status === 'countered');
}

/** Pending offers addressed to the user (bids for his players, proposals to him). */
export function userInbox(state: GameState): TransferOffer[] {
  const u = state.meta.userTeamId;
  return openOffers(state).filter((o) => (o.sellerId === u && !o.proposal) || (o.buyerId === u && o.proposal));
}

/** Expires offers that are too old, invalid or outside the window. */
export function expireOffers(state: GameState): void {
  const open = isWindowOpen(state);
  for (const o of openOffers(state)) {
    const p = state.players[o.playerId];
    const stale = state.meta.marketDay - o.day > MARKET.offerLifetimeDays;
    const moved = !p || p.retired || ownerOf(p) !== o.sellerId;
    if (!open || stale || moved) o.status = 'expired';
  }
}

// ---------------------------------------------------------------------------
// The user buys
// ---------------------------------------------------------------------------

export type BidOutcome =
  | { result: 'done'; offer: TransferOffer }
  | { result: 'countered'; offer: TransferOffer; counterFee: number }
  | { result: 'salary'; offer: TransferOffer; salaryAsk: number }
  | { result: 'rejected'; offer?: TransferOffer; reason: string };

/** The user bids `fee` for a player of a CPU club, offering `salary` per year. */
export function makeBid(state: GameState, playerId: number, fee: number, salary: number): BidOutcome {
  const userId = state.meta.userTeamId;
  const p = state.players[playerId];
  if (!p || p.retired || p.teamId === null || p.teamId === userId) return { result: 'rejected', reason: 'Giocatore non disponibile.' };
  if (p.loan) return { result: 'rejected', reason: 'Il giocatore è in prestito.' };
  if (!isWindowOpen(state)) return { result: 'rejected', reason: 'Il mercato è chiuso.' };
  const sellerId = p.teamId;
  const afford = canAfford(state, userId, fee, salary);
  if (!afford.ok) return { result: 'rejected', reason: afford.reason };
  const letGo = canLetGo(state, p);
  if (!letGo.ok) return { result: 'rejected', reason: `${state.teams[sellerId].name}: ${letGo.reason}` };

  const ask = askingPrice(state, p);
  const offer = addOffer(state, { kind: 'transfer', playerId, buyerId: userId, sellerId, fee, salary, status: 'pending' });
  if (fee < ask) {
    if (fee >= ask * MARKET.counterThreshold) {
      offer.status = 'countered';
      offer.counterFee = ask;
      offer.note = `${state.teams[sellerId].name} chiede ${ask}`;
      return { result: 'countered', offer, counterFee: ask };
    }
    offer.status = 'rejected';
    offer.note = 'Offerta troppo bassa';
    return { result: 'rejected', offer, reason: `${state.teams[sellerId].name} rifiuta: offerta troppo bassa.` };
  }
  return closeUserPurchase(state, offer);
}

/** Club agreed on the fee: now the player's salary. */
function closeUserPurchase(state: GameState, offer: TransferOffer): BidOutcome {
  const p = state.players[offer.playerId];
  const salaryAsk = joiningSalary(state, p, offer.buyerId);
  if (offer.salary < salaryAsk) {
    offer.status = 'countered';
    offer.counterFee = offer.fee;
    offer.note = `Il giocatore chiede ${salaryAsk} l'anno`;
    return { result: 'salary', offer, salaryAsk };
  }
  const afford = canAfford(state, offer.buyerId, offer.fee, offer.salary);
  if (!afford.ok) {
    offer.status = 'rejected';
    offer.note = afford.reason;
    return { result: 'rejected', offer, reason: afford.reason };
  }
  transferPlayer(state, p, offer.buyerId, offer.fee, offer.salary);
  offer.status = 'accepted';
  return { result: 'done', offer };
}

/** The user accepts a counter-offer (club's price), possibly raising the salary. */
export function acceptCounter(state: GameState, offerId: number, salary?: number): BidOutcome {
  const offer = state.offers.find((o) => o.id === offerId);
  if (!offer || offer.status !== 'countered' || offer.buyerId !== state.meta.userTeamId) {
    return { result: 'rejected', reason: 'Trattativa non più disponibile.' };
  }
  const p = state.players[offer.playerId];
  if (!p || p.teamId !== offer.sellerId || !isWindowOpen(state)) {
    offer.status = 'expired';
    return { result: 'rejected', offer, reason: 'Trattativa scaduta.' };
  }
  offer.fee = offer.counterFee ?? offer.fee;
  if (salary !== undefined) offer.salary = salary;
  return closeUserPurchase(state, offer);
}

export function withdrawOffer(state: GameState, offerId: number): void {
  const offer = state.offers.find((o) => o.id === offerId);
  if (offer && (offer.status === 'pending' || offer.status === 'countered')) offer.status = 'withdrawn';
}

// ---------------------------------------------------------------------------
// The user sells: answers to CPU offers
// ---------------------------------------------------------------------------

export type AnswerOutcome = { result: 'sold' | 'loaned' | 'rejected' | 'countered' | 'withdrawn'; message: string };

export function acceptIncoming(state: GameState, offerId: number): AnswerOutcome {
  const userId = state.meta.userTeamId;
  const offer = state.offers.find((o) => o.id === offerId);
  if (!offer || offer.sellerId !== userId || (offer.status !== 'pending' && offer.status !== 'countered')) {
    return { result: 'withdrawn', message: 'Offerta non più valida.' };
  }
  const p = state.players[offer.playerId];
  const fee = offer.status === 'countered' ? (offer.counterFee ?? offer.fee) : offer.fee;
  const letGo = p ? canLetGo(state, p) : { ok: false as const, reason: 'Giocatore non disponibile.' };
  if (!p || p.teamId !== userId || !letGo.ok) {
    offer.status = 'expired';
    return { result: 'withdrawn', message: letGo.ok ? 'Offerta non più valida.' : letGo.reason };
  }
  const salary = joiningSalary(state, p, offer.buyerId);
  const afford = canAfford(state, offer.buyerId, fee, salary, 0, 2);
  if (!afford.ok) {
    offer.status = 'withdrawn';
    return { result: 'withdrawn', message: `${state.teams[offer.buyerId].name} si ritira: ${afford.reason.toLowerCase()}` };
  }
  if (offer.kind === 'loan') {
    loanPlayer(state, p, offer.buyerId, fee);
    offer.status = 'accepted';
    return { result: 'loaned', message: `${p.firstName} ${p.lastName} va in prestito a ${state.teams[offer.buyerId].name}.` };
  }
  transferPlayer(state, p, offer.buyerId, fee, salary);
  offer.status = 'accepted';
  offer.fee = fee;
  return { result: 'sold', message: `${p.firstName} ${p.lastName} ceduto a ${state.teams[offer.buyerId].name}.` };
}

export function rejectIncoming(state: GameState, offerId: number): void {
  const offer = state.offers.find((o) => o.id === offerId);
  if (offer && (offer.status === 'pending' || offer.status === 'countered')) {
    offer.status = 'rejected';
    offer.note = 'Rifiutata';
  }
}

/** The user asks more money for his player. */
export function counterIncoming(state: GameState, offerId: number, fee: number): AnswerOutcome {
  const offer = state.offers.find((o) => o.id === offerId);
  if (!offer || offer.sellerId !== state.meta.userTeamId || offer.status !== 'pending') {
    return { result: 'withdrawn', message: 'Offerta non più valida.' };
  }
  const p = state.players[offer.playerId];
  const max = cpuMaxPrice(state, offer.buyerId, p);
  if (fee <= max) {
    offer.status = 'countered';
    offer.counterFee = fee;
    return acceptIncoming(state, offer.id);
  }
  if (fee <= max * 1.2 && max > offer.fee) {
    // They meet the user halfway once.
    offer.status = 'countered';
    offer.counterFee = max;
    offer.note = `Rilancio a ${max}`;
    return { result: 'countered', message: `${state.teams[offer.buyerId].name} rilancia: ${max}. Puoi accettare o rifiutare.` };
  }
  offer.status = 'withdrawn';
  offer.note = 'Richiesta troppo alta';
  return { result: 'withdrawn', message: `${state.teams[offer.buyerId].name} considera la richiesta troppo alta e si ritira.` };
}

/** The user accepts a CPU proposal (a player offered to him). */
export function acceptProposal(state: GameState, offerId: number): BidOutcome {
  const offer = state.offers.find((o) => o.id === offerId);
  if (!offer || !offer.proposal || offer.status !== 'pending') return { result: 'rejected', reason: 'Proposta non più valida.' };
  const p = state.players[offer.playerId];
  if (!p || p.teamId !== offer.sellerId || !isWindowOpen(state)) {
    offer.status = 'expired';
    return { result: 'rejected', offer, reason: 'Proposta scaduta.' };
  }
  offer.salary = Math.max(offer.salary, joiningSalary(state, p, offer.buyerId));
  return closeUserPurchase(state, offer);
}

// ---------------------------------------------------------------------------
// Loans
// ---------------------------------------------------------------------------

/** The user asks a CPU club for a loan. */
export function requestLoan(state: GameState, playerId: number): { ok: boolean; message: string } {
  const userId = state.meta.userTeamId;
  const p = state.players[playerId];
  if (!p || p.retired || p.teamId === null || p.teamId === userId || p.loan || p.squad === 'youth') {
    return { ok: false, message: 'Giocatore non disponibile per il prestito.' };
  }
  if (!isWindowOpen(state)) return { ok: false, message: 'Il mercato è chiuso.' };
  if (rankInSquad(state, p) <= MARKET.loanMinRank) return { ok: false, message: `${state.teams[p.teamId].name} non presta un titolare.` };
  const letGo = canLetGo(state, p);
  if (!letGo.ok) return { ok: false, message: letGo.reason };
  const fee = loanFee(p);
  const afford = canAfford(state, userId, fee, p.contract.salary);
  if (!afford.ok) return { ok: false, message: afford.reason };
  const owner = p.teamId;
  loanPlayer(state, p, userId, fee);
  addOffer(state, { kind: 'loan', playerId, buyerId: userId, sellerId: owner, fee, salary: p.contract.salary, status: 'accepted' });
  return { ok: true, message: `${p.firstName} ${p.lastName} arriva in prestito fino a fine stagione.` };
}

/** A CPU club willing to take a user player on loan (returns its id). */
export function findLoanTaker(state: GameState, p: Player): number | null {
  const ovr = playerOvr(p);
  let best: { id: number; score: number } | null = null;
  for (const t of state.teams) {
    if (t.id === state.meta.userTeamId) continue;
    const squad = squadOf(state, t.id);
    if (squad.length >= GENERATION.maxRoster) continue;
    const sameRole = squad.filter((x) => x.role === p.role).map(playerOvr).sort((a, b) => b - a);
    const starters = GENERATION.startersPerRole[p.role];
    const threshold = sameRole[Math.min(sameRole.length - 1, starters)] ?? 0;
    if (ovr < threshold - 2) continue;
    if (t.finances.cash < loanFee(p)) continue;
    const score = ovr - threshold - t.reputation / 50;
    if (!best || score > best.score) best = { id: t.id, score };
  }
  return best?.id ?? null;
}

/** The user lends one of his players to a CPU club that wants him. */
export function loanOut(state: GameState, playerId: number): { ok: boolean; message: string } {
  const userId = state.meta.userTeamId;
  const p = state.players[playerId];
  if (!p || p.teamId !== userId || p.loan) return { ok: false, message: 'Giocatore non disponibile.' };
  if (!isWindowOpen(state)) return { ok: false, message: 'Il mercato è chiuso.' };
  if (p.squad === 'youth') return { ok: false, message: 'Promuovilo prima in prima squadra.' };
  const letGo = canLetGo(state, p);
  if (!letGo.ok) return { ok: false, message: letGo.reason };
  const taker = findLoanTaker(state, p);
  if (taker === null) return { ok: false, message: 'Nessuna squadra lo vuole in prestito.' };
  loanPlayer(state, p, taker, loanFee(p));
  return { ok: true, message: `${p.firstName} ${p.lastName} in prestito a ${state.teams[taker].name} fino a fine stagione.` };
}

// ---------------------------------------------------------------------------
// Quick sale, transfer list, shortlist
// ---------------------------------------------------------------------------

/** The best CPU club willing and able to buy `p` right now, with its price. */
export function findBuyer(state: GameState, p: Player, priceFactor = MARKET.quickSaleFactor): { buyerId: number; fee: number } | null {
  const fee = roundMoney(p.value * priceFactor);
  const ovr = playerOvr(p);
  let best: { id: number; score: number } | null = null;
  for (const t of state.teams) {
    if (t.id === p.teamId || t.id === state.meta.userTeamId) continue;
    if (!canAfford(state, t.id, fee, joiningSalary(state, p, t.id), 0, 2).ok) continue;
    const sameRole = squadOf(state, t.id).filter((x) => x.role === p.role).map(playerOvr).sort((a, b) => b - a);
    const threshold = sameRole[Math.min(sameRole.length - 1, 2)] ?? 0;
    if (ovr < threshold - 3) continue;
    const score = t.reputation + (ovr - threshold);
    if (!best || score > best.score) best = { id: t.id, score };
  }
  return best ? { buyerId: best.id, fee } : null;
}

export function quickSale(state: GameState, playerId: number): { ok: boolean; message: string } {
  const p = state.players[playerId];
  if (!p || p.teamId !== state.meta.userTeamId || p.loan) return { ok: false, message: 'Giocatore non disponibile.' };
  if (!isWindowOpen(state)) return { ok: false, message: 'Il mercato è chiuso.' };
  const letGo = canLetGo(state, p);
  if (!letGo.ok) return { ok: false, message: letGo.reason };
  const buyer = findBuyer(state, p);
  if (!buyer) return { ok: false, message: 'Nessuna squadra è interessata (o può permetterselo).' };
  transferPlayer(state, p, buyer.buyerId, buyer.fee);
  return { ok: true, message: `${p.firstName} ${p.lastName} ceduto a ${state.teams[buyer.buyerId].name}.` };
}

export function toggleTransferList(state: GameState, playerId: number): void {
  const p = state.players[playerId];
  if (p && p.teamId === state.meta.userTeamId && !p.loan) p.transferListed = !p.transferListed;
}

export function toggleShortlist(state: GameState, playerId: number): void {
  state.shortlist = state.shortlist.includes(playerId)
    ? state.shortlist.filter((id) => id !== playerId)
    : [...state.shortlist, playerId];
}

