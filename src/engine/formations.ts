import type { FormationId, Role } from './types';

/**
 * A formation is a list of 11 slots. Each slot has the role it requires and a
 * position on a pitch drawn left-to-right as seen from the team's own goal:
 * x = 0 (own goal) .. 100 (opponent goal), y = 0 (left) .. 100 (right).
 */
export interface FormationSlot {
  role: Role;
  /** Short Italian label shown on the pitch. */
  label: string;
  x: number;
  y: number;
}

const GK: FormationSlot = { role: 'POR', label: 'POR', x: 5, y: 50 };

function line(role: Role, labels: string[], x: number): FormationSlot[] {
  const n = labels.length;
  return labels.map((label, i) => ({ role, label, x, y: Math.round(((i + 1) * 100) / (n + 1)) }));
}

export const FORMATIONS: Record<FormationId, FormationSlot[]> = {
  '4-4-2': [GK, ...line('DIF', ['TS', 'DC', 'DC', 'TD'], 25), ...line('CEN', ['ES', 'CC', 'CC', 'ED'], 52), ...line('ATT', ['ATT', 'ATT'], 80)],
  '4-3-3': [GK, ...line('DIF', ['TS', 'DC', 'DC', 'TD'], 25), ...line('CEN', ['CC', 'MED', 'CC'], 50), ...line('ATT', ['AS', 'ATT', 'AD'], 80)],
  '3-5-2': [GK, ...line('DIF', ['DC', 'DC', 'DC'], 24), ...line('CEN', ['ES', 'CC', 'MED', 'CC', 'ED'], 52), ...line('ATT', ['ATT', 'ATT'], 80)],
  '4-2-3-1': [GK, ...line('DIF', ['TS', 'DC', 'DC', 'TD'], 24), ...line('CEN', ['MED', 'MED'], 44), ...line('CEN', ['ES', 'TRQ', 'ED'], 64), ...line('ATT', ['ATT'], 84)],
  '5-3-2': [GK, ...line('DIF', ['TS', 'DC', 'DC', 'DC', 'TD'], 24), ...line('CEN', ['CC', 'MED', 'CC'], 52), ...line('ATT', ['ATT', 'ATT'], 80)],
};

export const FORMATION_IDS = Object.keys(FORMATIONS) as FormationId[];

export function roleCounts(formation: FormationId): Record<Role, number> {
  const c: Record<Role, number> = { POR: 0, DIF: 0, CEN: 0, ATT: 0 };
  for (const s of FORMATIONS[formation]) c[s.role]++;
  return c;
}
