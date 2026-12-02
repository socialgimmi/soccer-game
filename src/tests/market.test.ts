import { describe, expect, it } from 'vitest';
import { MARKET } from '../engine/config';
import { createGame, squadOf } from '../engine/league/game';
import { nextRound, playRound, playToEnd } from '../engine/league/round';
import { cpuMarketDay } from '../engine/market/cpu';
import {
  acceptCounter,
  acceptIncoming,
  acceptProposal,
  addOffer,
  askingPrice,
  counterIncoming,
  loanOut,
  makeBid,
  quickSale,
  rejectIncoming,
  requestLoan,
  toggleShortlist,
  toggleTransferList,
  userInbox,
} from '../engine/market/negotiation';
import { joiningSalary, rankInSquad, releasePlayer, signFreeAgent } from '../engine/market/transfers';
import { windowStatus } from '../engine/market/window';
import { playerOvr } from '../engine/ratings';
import { Rng } from '../engine/rng';
import { advanceMarketDay, finishSeason } from '../engine/season/offseason';
import type { GameState, Player } from '../engine/types';

const newGame = (seed: string) => {
  const g = createGame({ seed, managerName: 'Test', userTeamId: 0, saveId: 'test', now: 0 });
  g.teams[0].tactics.autoLineup = true;
  g.teams[0].finances.cash = 300_000_000;
  g.teams[0].finances.wageBudget = 500_000_000;
  return g;
};

/** A CPU player that is not among his club's key players. */
function benchPlayer(g: GameState, teamId: number): Player {
  return squadOf(g, teamId).filter((p) => p.role !== 'POR').sort((a, b) => playerOvr(a) - playerOvr(b))[3];
}

describe('transfer windows', () => {
  it('opens in summer, early season and winter only', () => {
    const g = newGame('finestre');
    expect(windowStatus(g)).toMatchObject({ open: true, name: 'estiva' });
    while ((nextRound(g) ?? 99) <= MARKET.summerTailRounds) playRound(g);
    expect(windowStatus(g).open).toBe(false);
    const p = benchPlayer(g, 3);
    expect(makeBid(g, p.id, p.value * 3, 10_000_000)).toMatchObject({ result: 'rejected', reason: 'Il mercato è chiuso.' });
    // Free agents can always be signed.
    const fa = Object.values(g.players).find((x) => x.teamId === null && !x.retired)!;
    expect(signFreeAgent(g, 0, fa.id).ok).toBe(true);
    while ((nextRound(g) ?? 99) < MARKET.winterFrom) playRound(g);
    expect(windowStatus(g)).toMatchObject({ open: true, name: 'invernale' });
  }, 30_000);
});

describe('user bids', () => {
  it('accepts a full bid, counters a close one, rejects a low one', () => {
    const g = newGame('offerte');
    const p = benchPlayer(g, 3);
    const ask = askingPrice(g, p);
    const salary = joiningSalary(g, p, 0);
    expect(makeBid(g, p.id, Math.round(ask * 0.5), salary)).toMatchObject({ result: 'rejected' });
    const counter = makeBid(g, p.id, Math.round(ask * 0.85), salary);
    expect(counter).toMatchObject({ result: 'countered', counterFee: ask });
    const done = acceptCounter(g, counter.offer!.id);
    expect(done.result).toBe('done');
    expect(p.teamId).toBe(0);
    expect(g.teams[3].finances.ledger.transfersIn).toBe(ask);
  });

  it('asks for a better salary when the offer is too low', () => {
    const g = newGame('stipendio');
    const p = benchPlayer(g, 4);
    const res = makeBid(g, p.id, askingPrice(g, p), 1000);
    expect(res.result).toBe('salary');
    if (res.result !== 'salary') return;
    expect(acceptCounter(g, res.offer.id, res.salaryAsk).result).toBe('done');
    expect(p.contract.salary).toBe(res.salaryAsk);
  });

  it('values key players more', () => {
    const g = newGame('valore');
    const squad = squadOf(g, 5).sort((a, b) => playerOvr(b) - playerOvr(a));
    const star = squad[0];
    const reserve = squad[squad.length - 1];
    expect(askingPrice(g, star) / star.value).toBeGreaterThan(askingPrice(g, reserve) / reserve.value);
    reserve.transferListed = true;
    expect(askingPrice(g, reserve)).toBeLessThan(reserve.value);
  });
});

describe('CPU market activity', () => {
  it('sends offers and proposals to the user and trades between CPU clubs', () => {
    const g = newGame('cpu');
    for (const p of squadOf(g, 0).slice(0, 6)) toggleTransferList(g, p.id);
    let offers = 0;
    let proposals = 0;
    let deals = 0;
    for (let d = 0; d < 6; d++) {
      g.meta.marketDay++;
      const r = cpuMarketDay(g, Rng.fromSeed(`day-${d}`));
      offers += r.offersToUser;
      proposals += r.proposals;
      deals += r.cpuDeals;
    }
    expect(offers).toBeGreaterThan(2);
    expect(proposals).toBeGreaterThan(0);
    expect(deals).toBeGreaterThan(2);
    expect(userInbox(g).length).toBeGreaterThan(0);
  });

  it('lets the user accept, reject and counter offers', () => {
    const g = newGame('risposte');
    const [a, b, c] = squadOf(g, 0).filter((p) => p.role !== 'POR').slice(0, 3);
    g.teams[7].finances.cash = 200_000_000;
    g.teams[7].finances.wageBudget = 500_000_000;
    const mk = (p: Player, fee: number) => addOffer(g, { kind: 'transfer', playerId: p.id, buyerId: 7, sellerId: 0, fee, salary: p.contract.salary, status: 'pending' });
    const cash = g.teams[0].finances.cash;
    const o1 = mk(a, 1_000_000);
    expect(acceptIncoming(g, o1.id).result).toBe('sold');
    expect(a.teamId).toBe(7);
    expect(g.teams[0].finances.cash).toBe(cash + 1_000_000);
    const o2 = mk(b, 1_000_000);
    rejectIncoming(g, o2.id);
    expect(b.teamId).toBe(0);
    expect(g.offers.find((o) => o.id === o2.id)!.status).toBe('rejected');
    // Asking a fair price: accepted; asking far too much: they walk away.
    const o3 = mk(c, Math.round(c.value * 0.9));
    expect(counterIncoming(g, o3.id, c.value * 5).result).toBe('withdrawn');
    const o4 = mk(c, Math.round(c.value * 0.9));
    expect(counterIncoming(g, o4.id, Math.round(c.value * 1.1)).result).toBe('sold');
  });

  it('lets the user buy a proposed player', () => {
    const g = newGame('proposte');
    const p = benchPlayer(g, 9);
    const o = addOffer(g, { kind: 'transfer', playerId: p.id, buyerId: 0, sellerId: 9, fee: askingPrice(g, p), salary: 0, status: 'pending', proposal: true });
    expect(acceptProposal(g, o.id).result).toBe('done');
    expect(p.teamId).toBe(0);
  });

  it('expires old offers', () => {
    const g = newGame('scadenza');
    const p = squadOf(g, 0)[3];
    const o = addOffer(g, { kind: 'transfer', playerId: p.id, buyerId: 2, sellerId: 0, fee: 1, salary: 1, status: 'pending' });
    g.meta.marketDay += MARKET.offerLifetimeDays + 1;
    cpuMarketDay(g, Rng.fromSeed('x'));
    expect(g.offers.find((x) => x.id === o.id)!.status).toBe('expired');
  });
});

describe('loans', () => {
  it('borrows a reserve, refuses key players, and returns loans at season end', () => {
    const g = newGame('prestiti');
    const squad = squadOf(g, 6).sort((a, b) => playerOvr(b) - playerOvr(a));
    expect(requestLoan(g, squad[0].id).ok).toBe(false);
    const reserve = squad.find((p) => rankInSquad(g, p) > MARKET.loanMinRank && p.role !== 'POR')!;
    expect(requestLoan(g, reserve.id).ok).toBe(true);
    expect(reserve.teamId).toBe(0);
    expect(reserve.loan).toMatchObject({ fromTeamId: 6 });
    // Lend one of ours.
    const mine = squadOf(g, 0).filter((p) => !p.loan && p.role !== 'POR').sort((a, b) => playerOvr(a) - playerOvr(b))[2];
    const out = loanOut(g, mine.id);
    if (out.ok) expect(mine.loan).toMatchObject({ fromTeamId: 0 });
    expect(releasePlayer(g, reserve.id).ok).toBe(false); // not ours
    playToEnd(g);
    finishSeason(g);
    expect(reserve.retired || reserve.teamId === 6).toBe(true);
    expect(reserve.loan ?? null).toBeNull();
    if (out.ok) expect(mine.retired || mine.teamId === 0).toBe(true);
  }, 30_000);
});

describe('user tools', () => {
  it('quick-sells, shortlists and lists players', () => {
    const g = newGame('strumenti');
    const p = squadOf(g, 0).sort((a, b) => playerOvr(b) - playerOvr(a))[2];
    toggleShortlist(g, 123);
    expect(g.shortlist).toContain(123);
    toggleShortlist(g, 123);
    expect(g.shortlist).not.toContain(123);
    toggleTransferList(g, p.id);
    expect(p.transferListed).toBe(true);
    const sold = quickSale(g, p.id);
    if (sold.ok) expect(p.teamId).not.toBe(0);
  });

  it('runs summer market days during the off-season', () => {
    const g = newGame('estate');
    playToEnd(g);
    const report = finishSeason(g);
    expect(report.cpuTransfers).toBeGreaterThanOrEqual(0);
    const before = g.meta.marketDay;
    advanceMarketDay(g);
    expect(g.meta.marketDay).toBe(before + 1);
    for (const t of g.teams.filter((t) => t.id !== 0)) expect(squadOf(g, t.id).length).toBeLessThanOrEqual(25);
  }, 30_000);
});
