import { REGION_BY_ID } from '../engine/generator/regions';
import type { MatchEvent, Player, Role } from '../engine/types';

export const ROLE_LABEL: Record<Role, string> = { POR: 'Portiere', DIF: 'Difensore', CEN: 'Centrocampista', ATT: 'Attaccante' };

export const ATTRIBUTE_LABEL = {
  pace: 'Ritmo',
  shooting: 'Tiro',
  passing: 'Passaggio',
  dribbling: 'Dribbling',
  defending: 'Difesa',
  physical: 'Fisico',
  diving: 'Parate',
  reflexes: 'Riflessi',
} as const;

export const ATTRIBUTE_SHORT = {
  pace: 'RIT',
  shooting: 'TIR',
  passing: 'PAS',
  dribbling: 'DRI',
  defending: 'DIF',
  physical: 'FIS',
  diving: 'PAR',
  reflexes: 'RIF',
} as const;

export function money(x: number): string {
  const sign = x < 0 ? '−' : '';
  const a = Math.abs(x);
  if (a >= 1_000_000) return `${sign}€${(a / 1_000_000).toFixed(a >= 10_000_000 ? 0 : 1).replace('.', ',')} mln`;
  if (a >= 1_000) return `${sign}€${Math.round(a / 1_000)}k`;
  return `${sign}€${Math.round(a)}`;
}

export function fullName(p: Player): string {
  return `${p.firstName} ${p.lastName}`;
}

export function shortName(p: Player): string {
  return `${p.firstName[0]}. ${p.lastName}`;
}

export function regionName(id: string): string {
  return REGION_BY_ID[id]?.name ?? id;
}

export function regionCode(id: string): string {
  return REGION_BY_ID[id]?.code ?? id;
}

export function minuteLabel(e: Pick<MatchEvent, 'minute' | 'added'>): string {
  return e.added ? `${e.minute}+${e.added}'` : `${e.minute}'`;
}

export function textRatingClass(x: number): string {
  return ratingClass(x).replace('r-', 't-');
}

export const FOCUS_LABEL: Record<string, string> = {
  bilanciato: 'Bilanciato',
  tecnica: 'Tecnica',
  tiro: 'Tiro',
  difesa: 'Difesa',
  fisico: 'Fisico',
  portiere: 'Portiere',
};

export function seasonLabel(s: number): string {
  return `${s}/${String(s + 1).slice(2)}`;
}

export function signedMoney(x: number): string {
  return `${x >= 0 ? '+' : '−'}${money(Math.abs(x))}`;
}

/** CSS class for a 0-100 rating. */
export function ratingClass(x: number): string {
  if (x >= 80) return 'r-top';
  if (x >= 70) return 'r-good';
  if (x >= 60) return 'r-ok';
  if (x >= 50) return 'r-low';
  return 'r-bad';
}
