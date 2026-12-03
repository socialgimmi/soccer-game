import { GENERATION, ROLE_PROFILES } from '../config';
import { clampRating, computeOvr, marketValue, salaryDemand } from '../ratings';
import type { Rng } from '../rng';
import { ATTRIBUTE_KEYS, type Attributes, type Player, type Role } from '../types';
import { REGION_BY_ID, generateName, pickRegion } from './regions';

export interface PlayerSpec {
  id: number;
  role: Role;
  age: number;
  /** Desired OVR (the generated player lands close to it). */
  targetOvr: number;
  season: number;
  teamId: number | null;
  /** Force a region; otherwise picked from the league's mix. */
  regionId?: string;
  /** First team (default) or youth academy. */
  squad?: 'senior' | 'youth';
  /** Extra potential (youth academy quality). */
  potentialBonus?: number;
  /** Nationality mix of the club's country. */
  homeRegionId?: string;
  homeShare?: number;
  /** League economy factors for salary and value (1 = Serie A). */
  wageFactor?: number;
  valueFactor?: number;
}

/**
 * Builds attributes for a role so that the resulting OVR is close to target.
 * Attributes start from the role profile plus noise, then are shifted as a
 * block to correct the OVR (keeps each player's individual shape).
 */
export function generateAttributes(rng: Rng, role: Role, targetOvr: number): Attributes {
  const profile = ROLE_PROFILES[role];
  const attrs = {} as Attributes;
  for (const key of ATTRIBUTE_KEYS) {
    attrs[key] = targetOvr + profile[key] + rng.normal(0, GENERATION.attributeSd);
  }
  // Two correction passes: clamping can move the OVR slightly.
  for (let pass = 0; pass < 2; pass++) {
    const rounded = Object.fromEntries(ATTRIBUTE_KEYS.map((k) => [k, clampRating(attrs[k])])) as Attributes;
    const diff = targetOvr - computeOvr(rounded, role);
    for (const key of ATTRIBUTE_KEYS) attrs[key] += diff;
  }
  for (const key of ATTRIBUTE_KEYS) attrs[key] = clampRating(attrs[key]);
  return attrs;
}

/** Hidden potential: how far the player can still grow. */
export function generatePotential(rng: Rng, ovr: number, age: number): number {
  const yearsToPeak = Math.max(0, GENERATION.peakAge - age);
  if (yearsToPeak === 0) return ovr;
  const growth = yearsToPeak * GENERATION.potentialPerYear + rng.normal(0, GENERATION.potentialSd);
  return Math.min(95, Math.max(ovr, Math.round(ovr + growth)));
}

export function generatePlayer(rng: Rng, spec: PlayerSpec): Player {
  const region = spec.regionId
    ? REGION_BY_ID[spec.regionId]
    : pickRegion(rng, spec.homeRegionId ?? 'it', spec.homeShare ?? 0.55);
  const { firstName, lastName } = generateName(rng, region);
  const targetOvr = Math.max(25, Math.min(92, Math.round(spec.targetOvr)));
  const attrs = generateAttributes(rng, spec.role, targetOvr);
  const ovr = computeOvr(attrs, spec.role);
  const potential = Math.min(95, generatePotential(rng, ovr, spec.age) + Math.round(spec.potentialBonus ?? 0));
  const contractYears = spec.age <= 19 ? rng.int(2, 4) : rng.int(1, GENERATION.maxContractYears);

  return {
    id: spec.id,
    firstName,
    lastName,
    regionId: region.id,
    birthYear: spec.season - spec.age,
    role: spec.role,
    attrs,
    potential,
    teamId: spec.teamId,
    contract: {
      salary: salaryDemand(ovr, spec.age, spec.wageFactor ?? 1),
      expiresSeason: spec.season + contractYears - 1,
    },
    value: marketValue(ovr, potential, spec.age, spec.valueFactor ?? 1),
    fitness: 100,
    injury: null,
    suspension: 0,
    yellowAccum: 0,
    stats: [],
    history: [],
    retired: false,
    joinedSeason: spec.season,
    squad: spec.squad ?? 'senior',
  };
}

/** Age of a regular (non-prospect) player: bell curve around agePeak. */
export function randomAge(rng: Rng): number {
  const a = Math.round(rng.normal(GENERATION.agePeak, GENERATION.ageSd));
  return Math.max(GENERATION.ageMin, Math.min(GENERATION.ageMax, a));
}
