import { SAVE_VERSION } from './league/game';
import { clampRating } from './ratings';
import { emptyIntl } from './intl/intl';
import type { Attributes, GameState } from './types';

export class SaveFormatError extends Error {}

/** First save version with the multi-league world: older saves cannot be converted. */
export const FIRST_COMPATIBLE_VERSION = 4;

export function isCompatible(version: number): boolean {
  return version >= FIRST_COMPATIBLE_VERSION && version <= SAVE_VERSION;
}

/**
 * Brings a save up to the current format. Versions 1-3 (single league) are
 * not convertible to the multi-league world and are rejected.
 */
export function migrate(raw: GameState): GameState {
  if (raw.meta.version < FIRST_COMPATIBLE_VERSION) {
    throw new SaveFormatError('Salvataggio di una versione precedente con un solo campionato: non è compatibile con il nuovo mondo a più campionati. Inizia una nuova carriera.');
  }
  if (raw.meta.version < 5) for (const p of Object.values(raw.players)) p.attrs = expandAttributes(p.attrs as unknown as OldAttributes, p.id);
  if (raw.meta.version < 6) migrateTo6(raw);
  raw.meta.version = SAVE_VERSION;
  return raw;
}

/**
 * Version 5 -> 6: European competitions, national teams, training, accounts
 * history. New fields get their defaults; players' transfer histories are
 * rebuilt from the transfer log. European competitions start next season.
 */
function migrateTo6(raw: GameState): void {
  raw.europe ??= [];
  raw.intl ??= emptyIntl();
  raw.intl.qualifiers ??= [];
  for (const t of raw.teams) {
    for (const l of [t.finances.ledger, t.finances.lastLedger]) {
      if (!l) continue;
      l.uefa ??= 0;
      l.fines ??= 0;
    }
    t.familiarity ??= { [t.tactics.formation]: 100 };
  }
  for (const tr of raw.transfers) {
    const p = raw.players[tr.playerId];
    if (!p) continue;
    (p.moves ??= []).push({ season: tr.season, fromTeamId: tr.fromTeamId, toTeamId: tr.toTeamId, fee: tr.fee, loan: tr.loan });
  }
}

/** Attributes of saves up to version 4. */
interface OldAttributes {
  pace: number;
  shooting: number;
  passing: number;
  dribbling: number;
  defending: number;
  physical: number;
  diving: number;
  reflexes: number;
}

/**
 * Version 4 -> 5: the 8 old attributes become 18. Each new one derives from
 * the old ones it belongs to, with a small deterministic variation per player
 * so that players do not all look alike. OVRs stay about the same.
 */
export function expandAttributes(old: OldAttributes, playerId: number): Attributes {
  if (!old || typeof old.shooting !== 'number') return old as unknown as Attributes;
  let h = (playerId * 2654435761) >>> 0;
  const jitter = () => {
    h = (h ^ (h << 13)) >>> 0;
    h = (h ^ (h >>> 17)) >>> 0;
    h = (h ^ (h << 5)) >>> 0;
    return (h % 7) - 3; // -3..3
  };
  const v = (x: number) => clampRating(x + jitter());
  const o = old;
  return {
    pace: v(o.pace),
    stamina: v(o.physical),
    strength: v(o.physical),
    finishing: v(o.shooting),
    longShots: v(0.8 * o.shooting + 0.2 * o.passing),
    heading: v(0.5 * o.shooting + 0.5 * o.physical),
    passing: v(o.passing),
    vision: v(0.8 * o.passing + 0.2 * o.dribbling),
    crossing: v(0.6 * o.passing + 0.4 * o.dribbling),
    dribbling: v(o.dribbling),
    ballControl: v(0.5 * o.dribbling + 0.5 * o.passing),
    tackling: v(o.defending),
    marking: v(o.defending),
    positioning: v(Math.max(o.defending, 0.5 * o.diving + 0.5 * o.reflexes)),
    composure: v(0.4 * o.shooting + 0.3 * o.passing + 0.3 * o.defending),
    diving: v(o.diving),
    handling: v(0.5 * o.diving + 0.5 * o.reflexes),
    reflexes: v(o.reflexes),
  };
}

/** Parses and validates an exported save (JSON text). */
export function parseSave(json: string): GameState {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    throw new SaveFormatError('Il file non è un JSON valido.');
  }
  const g = data as Partial<GameState> | null;
  const ok =
    !!g &&
    typeof g === 'object' &&
    !!g.meta &&
    typeof g.meta.version === 'number' &&
    typeof g.meta.season === 'number' &&
    typeof g.meta.userTeamId === 'number' &&
    Array.isArray(g.teams) &&
    g.teams.length > 0 &&
    !!g.players &&
    typeof g.players === 'object' &&
    Array.isArray(g.fixtures) &&
    Array.isArray(g.rngState);
  if (!ok) throw new SaveFormatError('Il file non sembra un salvataggio di Calcio GM.');
  if (g.meta!.version > SAVE_VERSION) throw new SaveFormatError('Salvataggio creato da una versione più recente del gioco.');
  return migrate(g as GameState);
}

export function serializeSave(game: GameState): string {
  return JSON.stringify(game);
}
