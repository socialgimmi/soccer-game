import { SAVE_VERSION } from './league/game';
import type { GameState } from './types';

/**
 * Brings an older save up to the current format. Each version step only adds
 * what is missing, so saves from any earlier version keep working.
 */
export function migrate(raw: GameState): GameState {
  const s = raw as GameState & { news?: GameState['news'] };
  if (s.meta.version < 2) {
    s.news ??= [];
  }
  s.meta.version = SAVE_VERSION;
  return s;
}

export class SaveFormatError extends Error {}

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
