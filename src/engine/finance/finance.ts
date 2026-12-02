/**
 * Club economy: tickets, merchandising, TV and sponsors come in; wages,
 * stadium upkeep and youth academy costs go out, round by round. Cash pays
 * for transfers and investments (stadium expansion, shops, youth academy).
 */

import { FINANCE, GENERATION, LEAGUE } from '../config';
import { roundMoney } from '../ratings';
import type { GameState, Ledger, StandingRow, Team, TeamFinances } from '../types';

export function emptyLedger(): Ledger {
  return {
    tickets: 0,
    merch: 0,
    tv: 0,
    prizes: 0,
    transfersIn: 0,
    wages: 0,
    maintenance: 0,
    youth: 0,
    investments: 0,
    transfersOut: 0,
    homeGames: 0,
    attendance: 0,
  };
}

export function ledgerIncome(l: Ledger): number {
  return l.tickets + l.merch + l.tv + l.prizes + l.transfersIn;
}
export function ledgerExpenses(l: Ledger): number {
  return l.wages + l.maintenance + l.youth + l.investments + l.transfersOut;
}

/** (reputation / 100)³, 0-1. */
export function clubSize(reputation: number): number {
  return (Math.max(0, Math.min(100, reputation)) / 100) ** 3;
}

export function referenceTicketPrice(reputation: number): number {
  return Math.round(FINANCE.ticketPriceBase + FINANCE.ticketPricePerRep * reputation);
}

export function seasonRounds(): number {
  return (LEAGUE.numTeams - 1) * 2;
}

/** Players paid by a club: its squads, plus players it has loaned out are paid by the borrower. */
export function clubPayroll(state: GameState, teamId: number): number {
  let sum = 0;
  for (const p of Object.values(state.players)) {
    if (!p.retired && p.teamId === teamId) sum += p.contract.salary;
  }
  return sum;
}

export function tvIncome(reputation: number): number {
  return FINANCE.tvBase + FINANCE.tvPerSize * clubSize(reputation);
}

export function merchIncome(f: TeamFinances, formFactor = 1): number {
  return f.fans * FINANCE.merchPerFan * (1 + FINANCE.merchLevelBonus * (f.merchLevel - 1)) * formFactor;
}

/** Form multiplier (1 ± formEffect) from the last results. */
export function formFactor(row: StandingRow | undefined): number {
  if (!row || row.form.length === 0) return 1;
  const score = row.form.reduce((s, r) => s + (r === 'W' ? 1 : r === 'L' ? -1 : 0), 0) / row.form.length;
  return 1 + FINANCE.formEffect * score;
}

/** Spectators wanting a ticket for a home game. */
export function ticketDemand(team: Team, form = 1): number {
  const f = team.finances;
  const ref = referenceTicketPrice(team.reputation);
  const priceFactor = Math.pow(ref / Math.max(1, f.ticketPrice), FINANCE.priceElasticity);
  return f.fans * FINANCE.attendanceShare * priceFactor * form;
}

export function attendance(team: Team, form = 1): number {
  return Math.round(Math.min(team.finances.stadiumCapacity, ticketDemand(team, form)));
}

/** Expected income of a full season with the current settings (for the board and the UI). */
export function projectedRevenue(team: Team): number {
  const rounds = seasonRounds();
  const tickets = attendance(team) * team.finances.ticketPrice * (rounds / 2);
  return tickets + merchIncome(team.finances) + tvIncome(team.reputation);
}

/** Expected yearly running costs (excluding wages). */
export function projectedCosts(team: Team): number {
  return team.finances.stadiumCapacity * FINANCE.maintenancePerSeat + FINANCE.youthCost[team.finances.youthLevel];
}

export function boardWageBudget(team: Team): number {
  return roundMoney((projectedRevenue(team) - projectedCosts(team)) * FINANCE.wageBudgetShare);
}

/** Finances of a newly generated club. */
export function initialFinances(reputation: number): TeamFinances {
  const size = clubSize(reputation);
  const fans = Math.round(FINANCE.fansBase + FINANCE.fansPerSize * size);
  const ticketPrice = referenceTicketPrice(reputation);
  const demand = fans * FINANCE.attendanceShare;
  const capacity = Math.max(FINANCE.minCapacity, Math.round((demand * FINANCE.initialCapacityRatio) / 1000) * 1000);
  return {
    cash: roundMoney(FINANCE.cashBase + FINANCE.cashPerSize * size),
    wageBudget: 0,
    fans,
    stadiumCapacity: Math.min(FINANCE.maxCapacity, capacity),
    stadiumExpansion: null,
    ticketPrice,
    merchLevel: 1,
    youthLevel: reputation >= 80 ? 3 : reputation >= 60 ? 2 : 1,
    ledger: emptyLedger(),
    lastLedger: null,
  };
}

/**
 * Money flows of one round for every club. `homeTeams` played at home this
 * round; `table` gives the current form.
 */
export function processRoundFinances(state: GameState, homeTeams: Set<number>, table: StandingRow[]): void {
  const rounds = seasonRounds();
  for (const team of state.teams) {
    const f = team.finances;
    const L = f.ledger;
    const form = formFactor(table.find((r) => r.teamId === team.id));
    const tv = tvIncome(team.reputation) / rounds;
    const merch = merchIncome(f, form) / rounds;
    const wages = clubPayroll(state, team.id) / rounds;
    const maintenance = (f.stadiumCapacity * FINANCE.maintenancePerSeat) / rounds;
    const youth = FINANCE.youthCost[f.youthLevel] / rounds;
    let tickets = 0;
    if (homeTeams.has(team.id)) {
      const crowd = attendance(team, form);
      tickets = crowd * f.ticketPrice;
      L.homeGames++;
      L.attendance += crowd;
    }
    L.tv += tv;
    L.merch += merch;
    L.tickets += tickets;
    L.wages += wages;
    L.maintenance += maintenance;
    L.youth += youth;
    f.cash += tv + merch + tickets - wages - maintenance - youth;
  }
}

/** Records a transfer fee in both clubs' accounts. */
export function payTransfer(state: GameState, buyerId: number | null, sellerId: number | null, fee: number): void {
  if (fee <= 0) return;
  if (buyerId !== null) {
    const f = state.teams[buyerId].finances;
    f.cash -= fee;
    f.ledger.transfersOut += fee;
  }
  if (sellerId !== null) {
    const f = state.teams[sellerId].finances;
    f.cash += fee;
    f.ledger.transfersIn += fee;
  }
}

// ---------------------------------------------------------------------------
// Investments
// ---------------------------------------------------------------------------

export type InvestResult = { ok: true; cost: number } | { ok: false; reason: string };

function spend(team: Team, cost: number): void {
  team.finances.cash -= cost;
  team.finances.ledger.investments += cost;
}

export function expansionCost(): number {
  return FINANCE.expansionSeats * FINANCE.seatCost;
}

export function expandStadium(state: GameState, teamId: number): InvestResult {
  const team = state.teams[teamId];
  const f = team.finances;
  const cost = expansionCost();
  if (f.stadiumExpansion) return { ok: false, reason: 'Un ampliamento è già in corso.' };
  if (f.stadiumCapacity + FINANCE.expansionSeats > FINANCE.maxCapacity) return { ok: false, reason: 'Lo stadio ha raggiunto la capienza massima.' };
  if (f.cash < cost) return { ok: false, reason: 'Cassa insufficiente.' };
  spend(team, cost);
  f.stadiumExpansion = { seats: FINANCE.expansionSeats, readySeason: state.meta.season + 1 };
  return { ok: true, cost };
}

export function upgradeMerch(state: GameState, teamId: number): InvestResult {
  const team = state.teams[teamId];
  const level = team.finances.merchLevel;
  if (level >= 5) return { ok: false, reason: 'Livello massimo raggiunto.' };
  const cost = FINANCE.merchUpgradeCost[level + 1];
  if (team.finances.cash < cost) return { ok: false, reason: 'Cassa insufficiente.' };
  spend(team, cost);
  team.finances.merchLevel = level + 1;
  return { ok: true, cost };
}

export function upgradeYouth(state: GameState, teamId: number): InvestResult {
  const team = state.teams[teamId];
  const level = team.finances.youthLevel;
  if (level >= 5) return { ok: false, reason: 'Livello massimo raggiunto.' };
  const cost = FINANCE.youthUpgradeCost[level + 1];
  if (team.finances.cash < cost) return { ok: false, reason: 'Cassa insufficiente.' };
  spend(team, cost);
  team.finances.youthLevel = level + 1;
  return { ok: true, cost };
}

export function setTicketPrice(state: GameState, teamId: number, price: number): void {
  const p = Math.round(Math.max(FINANCE.minTicketPrice, Math.min(FINANCE.maxTicketPrice, price)));
  state.teams[teamId].finances.ticketPrice = p;
}

// ---------------------------------------------------------------------------
// End of season
// ---------------------------------------------------------------------------

/**
 * Prizes, supporters, reputation and the board's wage budget. `table` is the
 * final table; `expectedOrder` the team ids sorted by pre-season reputation.
 */
export function closeSeasonFinances(state: GameState, table: StandingRow[], expectedOrder: number[]): void {
  table.forEach((row, i) => {
    const t = state.teams[row.teamId];
    const f = t.finances;
    const prize = FINANCE.prizeFirst + ((FINANCE.prizeLast - FINANCE.prizeFirst) * i) / Math.max(1, table.length - 1);
    f.cash += prize;
    f.ledger.prizes += prize;
    const diff = expectedOrder.indexOf(t.id) - i; // positive = better than expected
    f.fans = Math.round(f.fans * (1 + diff * FINANCE.fanGrowthPerPosition + (i === 0 ? FINANCE.championFanBonus : 0)));
    const base = GENERATION.tierReputation[t.tier] ?? t.reputation;
    const rep = t.reputation + diff * FINANCE.reputationPerPosition;
    t.reputation = Math.round(Math.max(1, Math.min(100, rep + (base - rep) * FINANCE.reputationRegression)));
  });
  for (const t of state.teams) {
    t.finances.lastLedger = t.finances.ledger;
    t.finances.ledger = emptyLedger();
  }
}

/** At the start of a season: finished stadium works, new wage budgets, CPU ticket prices. */
export function openSeasonFinances(state: GameState): void {
  const season = state.meta.season;
  for (const t of state.teams) {
    const f = t.finances;
    if (f.stadiumExpansion && f.stadiumExpansion.readySeason <= season) {
      f.stadiumCapacity += f.stadiumExpansion.seats;
      f.stadiumExpansion = null;
    }
    if (t.id !== state.meta.userTeamId) f.ticketPrice = referenceTicketPrice(t.reputation);
    // The board sets the wage budget from expected revenue; the user's club is
    // never forced below its current wage bill (it is warned instead).
    const board = roundMoney(boardWageBudget(t) + Math.max(0, f.cash) * FINANCE.cashToWages);
    f.wageBudget = t.id === state.meta.userTeamId ? Math.max(board, roundMoney(clubPayroll(state, t.id))) : board;
  }
}

/** CPU clubs invest when they have plenty of cash. Returns the number of investments. */
export function cpuInvest(state: GameState): number {
  let n = 0;
  for (const t of state.teams) {
    if (t.id === state.meta.userTeamId) continue;
    const f = t.finances;
    const multiple = FINANCE.cpuInvestCashMultiple;
    const crowdFull = ticketDemand(t) > f.stadiumCapacity * 0.97;
    if (crowdFull && !f.stadiumExpansion && f.cash > expansionCost() * multiple && expandStadium(state, t.id).ok) n++;
    if (f.youthLevel < 5 && f.cash > FINANCE.youthUpgradeCost[f.youthLevel + 1] * multiple && upgradeYouth(state, t.id).ok) n++;
    if (f.merchLevel < 5 && f.cash > FINANCE.merchUpgradeCost[f.merchLevel + 1] * multiple && upgradeMerch(state, t.id).ok) n++;
  }
  return n;
}
