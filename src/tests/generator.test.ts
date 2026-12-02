import { describe, expect, it } from 'vitest';
import { GENERATION, LEAGUE } from '../engine/config';
import { generateAttributes, generatePlayer } from '../engine/generator/player';
import { REGION_BY_ID } from '../engine/generator/regions';
import { generateWorld } from '../engine/generator/world';
import { ageOf, computeOvr, marketValue, playerOvr, salaryDemand } from '../engine/ratings';
import { Rng } from '../engine/rng';
import { ATTRIBUTE_KEYS, ROLES, type Player } from '../engine/types';

const world = generateWorld('test-seed');
const all = Object.values(world.players);
const squadOf = (teamId: number): Player[] => all.filter((p) => p.teamId === teamId && p.squad === 'senior');

describe('generateWorld', () => {
  it('is deterministic for the same seed', () => {
    const again = generateWorld('test-seed');
    expect(again.teams).toEqual(world.teams);
    expect(again.players).toEqual(world.players);
    expect(again.rng.getState()).toEqual(world.rng.getState());
  });

  it('changes with a different seed', () => {
    const other = generateWorld('another-seed');
    expect(Object.values(other.players).slice(0, 20).map((p) => p.lastName)).not.toEqual(all.slice(0, 20).map((p) => p.lastName));
  });

  it('uses the 20 clubs with tiers: big clubs are stronger and richer', () => {
    const strength = (teamId: number) => squadOf(teamId).map(playerOvr).sort((a, b) => b - a).slice(0, 11).reduce((a, b) => a + b, 0) / 11;
    const avgBy = (tier: number, f: (id: number) => number) => {
      const ts = world.teams.filter((t) => t.tier === tier);
      return ts.reduce((s, t) => s + f(t.id), 0) / ts.length;
    };
    expect(avgBy(1, strength)).toBeGreaterThan(avgBy(2, strength));
    expect(avgBy(2, strength)).toBeGreaterThan(avgBy(4, strength));
    expect(avgBy(1, (id) => world.teams[id].finances.fans)).toBeGreaterThan(avgBy(4, (id) => world.teams[id].finances.fans) * 2);
    expect(world.teams.map((t) => t.city)).toContain('Milano');
  });

  it('gives every club a youth academy', () => {
    for (const t of world.teams) {
      const academy = all.filter((p) => p.teamId === t.id && p.squad === 'youth');
      expect(academy.length).toBeGreaterThanOrEqual(5);
      for (const p of academy) expect(ageOf(p, world.season)).toBeLessThanOrEqual(17);
    }
  });

  it('creates 20 teams with unique names and abbreviations', () => {
    expect(world.teams).toHaveLength(LEAGUE.numTeams);
    expect(new Set(world.teams.map((t) => t.name)).size).toBe(LEAGUE.numTeams);
    expect(new Set(world.teams.map((t) => t.abbrev)).size).toBe(LEAGUE.numTeams);
    for (const t of world.teams) expect(t.abbrev).toMatch(/^[A-Z]{3}$/);
  });

  it('gives every team a valid 22-25 player squad', () => {
    for (const t of world.teams) {
      const squad = squadOf(t.id);
      expect(squad.length).toBeGreaterThanOrEqual(22);
      expect(squad.length).toBeLessThanOrEqual(25);
      const byRole = Object.fromEntries(ROLES.map((r) => [r, squad.filter((p) => p.role === r).length]));
      expect(byRole.POR).toBe(3);
      expect(byRole.DIF).toBeGreaterThanOrEqual(5);
      expect(byRole.CEN).toBeGreaterThanOrEqual(5);
      expect(byRole.ATT).toBeGreaterThanOrEqual(3);
      expect(t.tactics.lineup).toHaveLength(11);
      expect(t.finances.cash).toBeGreaterThan(0);
      expect(t.finances.stadiumCapacity).toBeGreaterThanOrEqual(12_000);
      const payroll = squad.reduce((s, p) => s + p.contract.salary, 0);
      expect(t.finances.wageBudget).toBeGreaterThanOrEqual(payroll);
    }
  });

  it('has unique player ids and a correct nextPlayerId', () => {
    const ids = all.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(world.nextPlayerId).toBe(Math.max(...ids) + 1);
  });

  it('creates free agents', () => {
    expect(all.filter((p) => p.teamId === null)).toHaveLength(GENERATION.freeAgents);
  });

  it('keeps every player within valid ranges', () => {
    for (const p of all) {
      const age = ageOf(p, world.season);
      expect(age).toBeGreaterThanOrEqual(15);
      expect(age).toBeLessThanOrEqual(38);
      for (const k of ATTRIBUTE_KEYS) {
        expect(Number.isInteger(p.attrs[k])).toBe(true);
        expect(p.attrs[k]).toBeGreaterThanOrEqual(0);
        expect(p.attrs[k]).toBeLessThanOrEqual(100);
      }
      expect(p.potential).toBeGreaterThanOrEqual(playerOvr(p));
      expect(p.potential).toBeLessThanOrEqual(95);
      expect(p.value).toBeGreaterThan(0);
      expect(p.contract.salary).toBeGreaterThan(0);
      expect(REGION_BY_ID[p.regionId]).toBeDefined();
      expect(p.firstName.length).toBeGreaterThan(1);
      expect(p.lastName.length).toBeGreaterThan(2);
      if (p.teamId !== null) expect(p.contract.expiresSeason).toBeGreaterThanOrEqual(world.season);
    }
  });

  it('spreads team strength between the configured extremes', () => {
    const top11 = world.teams.map((t) => {
      const ovrs = squadOf(t.id).map(playerOvr).sort((a, b) => b - a).slice(0, 11);
      return ovrs.reduce((a, b) => a + b, 0) / 11;
    });
    const min = Math.min(...top11);
    const max = Math.max(...top11);
    expect(min).toBeGreaterThan(GENERATION.teamStrengthMin - 6);
    expect(max).toBeLessThan(GENERATION.teamStrengthMax + 6);
    expect(max - min).toBeGreaterThan(10);
  });

  it('mostly uses the home region', () => {
    const home = all.filter((p) => p.regionId === LEAGUE.homeRegionId).length / all.length;
    expect(home).toBeGreaterThan(0.45);
    expect(home).toBeLessThan(0.7);
  });

  it('gives young players more room to grow than veterans', () => {
    const gap = (ps: Player[]) => ps.reduce((s, p) => s + p.potential - playerOvr(p), 0) / ps.length;
    const young = all.filter((p) => ageOf(p, world.season) <= 20);
    const old = all.filter((p) => ageOf(p, world.season) >= 28);
    expect(young.length).toBeGreaterThan(20);
    expect(gap(young)).toBeGreaterThan(8);
    expect(gap(old)).toBe(0);
  });
});

describe('player ratings', () => {
  it('hits the target OVR for every role', () => {
    const rng = Rng.fromSeed('attrs');
    for (const role of ROLES) {
      for (const target of [40, 60, 75, 88]) {
        const attrs = generateAttributes(rng, role, target);
        expect(Math.abs(computeOvr(attrs, role) - target)).toBeLessThanOrEqual(1);
      }
    }
  });

  it('computes OVR differently per role', () => {
    const rng = Rng.fromSeed('roles');
    const gk = generatePlayer(rng, { id: 1, role: 'POR', age: 27, targetOvr: 75, season: 2027, teamId: null });
    const fw = generatePlayer(rng, { id: 2, role: 'ATT', age: 27, targetOvr: 75, season: 2027, teamId: null });
    expect(computeOvr(gk.attrs, 'ATT')).toBeLessThan(50);
    expect(computeOvr(fw.attrs, 'POR')).toBeLessThan(35);
    expect(gk.attrs.reflexes).toBeGreaterThan(gk.attrs.shooting + 25);
    expect(fw.attrs.shooting).toBeGreaterThan(fw.attrs.defending + 20);
  });

  it('prices better and younger players higher', () => {
    expect(marketValue(80, 80, 26)).toBeGreaterThan(marketValue(70, 70, 26));
    expect(marketValue(70, 70, 24)).toBeGreaterThan(marketValue(70, 70, 33));
    expect(marketValue(65, 85, 19)).toBeGreaterThan(marketValue(65, 65, 19));
    expect(salaryDemand(80, 27)).toBeGreaterThan(salaryDemand(65, 27));
  });
});
