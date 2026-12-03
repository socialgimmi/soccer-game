import { SAVE_VERSION } from './league/game';
import type { GameState } from './types';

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
  raw.meta.version = SAVE_VERSION;
  return raw;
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
