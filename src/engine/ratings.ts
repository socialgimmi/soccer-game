import { ECONOMY, OVR_WEIGHTS } from './config';
import type { Attributes, Player, Role } from './types';

export function clampRating(x: number): number {
  return Math.max(1, Math.min(99, Math.round(x)));
}

/** Overall rating for a set of attributes played in a given role. */
export function computeOvr(attrs: Attributes, role: Role): number {
  const weights = OVR_WEIGHTS[role];
  let sum = 0;
  for (const [key, w] of Object.entries(weights)) {
    sum += attrs[key as keyof Attributes] * (w as number);
  }
  return Math.round(sum);
}

export function playerOvr(p: Player): number {
  return computeOvr(p.attrs, p.role);
}

export function ageOf(p: Pick<Player, 'birthYear'>, season: number): number {
  return season - p.birthYear;
}

/** Rounds money to 2 significant-ish digits, to look like real figures. */
export function roundMoney(x: number): number {
  if (x <= 0) return 0;
  const magnitude = Math.pow(10, Math.max(3, Math.floor(Math.log10(x)) - 1));
  return Math.round(x / magnitude) * magnitude;
}

function ageFactor(age: number): number {
  for (const b of ECONOMY.valueAgeFactors) if (age <= b.maxAge) return b.factor;
  return ECONOMY.valueAgeFactors[ECONOMY.valueAgeFactors.length - 1].factor;
}

export function marketValue(ovr: number, potential: number, age: number): number {
  const base = ECONOMY.valueAt60 * Math.exp(ECONOMY.valueGrowthPerPoint * (ovr - 60));
  const upside = age <= 24 ? Math.max(0, potential - ovr) : 0;
  const v = base * ageFactor(age) * (1 + ECONOMY.valuePotentialPerPoint * upside);
  return roundMoney(Math.max(ECONOMY.minValue, v));
}

/** Yearly salary a player expects for his level and age. */
export function salaryDemand(ovr: number, age: number): number {
  let s = ECONOMY.salaryAt60 * Math.exp(ECONOMY.salaryGrowthPerPoint * (ovr - 60));
  if (age >= 30) s *= 1 + ECONOMY.salaryVeteranBonus;
  if (age <= 19) s *= 0.6;
  return roundMoney(Math.max(ECONOMY.minSalary, s));
}

export function updateValue(p: Player, season: number): void {
  p.value = marketValue(playerOvr(p), p.potential, ageOf(p, season));
}
