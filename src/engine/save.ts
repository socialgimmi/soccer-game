import { boardWageBudget, initialFinances } from './finance/finance';
import { LEGACY_REGION_MAP } from './generator/regions';
import { SAVE_VERSION } from './league/game';
import type { CrestPattern, GameState } from './types';

type LegacyFinances = { transferBudget?: number; wageBudget?: number };

/**
 * Brings an older save up to the current format. Each version step only adds
 * what is missing, so saves from any earlier version keep working.
 */
export function migrate(raw: GameState): GameState {
  const s = raw as GameState & { news?: GameState['news'] };
  if (s.meta.version < 2) {
    s.news ??= [];
  }
  if (s.meta.version < 3) {
    // v3: academies, club economy, market negotiations, real nationalities.
    s.meta.marketDay ??= 0;
    s.offers ??= [];
    s.nextOfferId ??= 1;
    s.shortlist ??= [];
    for (const p of Object.values(s.players)) {
      p.squad ??= 'senior';
      p.loan ??= null;
      p.regionId = LEGACY_REGION_MAP[p.regionId] ?? p.regionId;
    }
    for (const t of s.teams) {
      const old = t.finances as unknown as LegacyFinances;
      const rep = t.reputation;
      t.tier ??= rep >= 85 ? 1 : rep >= 72 ? 2 : rep >= 58 ? 3 : 4;
      t.crest ??= 'plain' as CrestPattern;
      const fresh = initialFinances(rep);
      fresh.cash = old.transferBudget ?? fresh.cash;
      t.finances = fresh;
      t.finances.wageBudget = Math.max(old.wageBudget ?? 0, boardWageBudget(t));
    }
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
