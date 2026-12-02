import { create } from 'zustand';
import { createGame } from '../engine/league/game';
import { nextRound, playRound } from '../engine/league/round';
import { randomSeed } from '../engine/rng';
import { migrate, parseSave, serializeSave } from '../engine/save';
import type { GameState, Tactics } from '../engine/types';
import { listSaves, readGame, removeGame, writeGame, type SaveSummary } from './db';

const LAST_SAVE_KEY = 'calcio-gm:last-save';

function rememberLastSave(id: string | null): void {
  try {
    if (id) localStorage.setItem(LAST_SAVE_KEY, id);
    else localStorage.removeItem(LAST_SAVE_KEY);
  } catch {
    // Storage unavailable (private mode): the save list still works.
  }
}

export function lastSaveId(): string | null {
  try {
    return localStorage.getItem(LAST_SAVE_KEY);
  } catch {
    return null;
  }
}

function summaryOf(game: GameState): SaveSummary {
  return {
    saveId: game.meta.saveId,
    saveName: game.meta.saveName,
    managerName: game.meta.managerName,
    teamName: game.teams[game.meta.userTeamId].name,
    season: game.meta.season,
    nextRound: nextRound(game),
    updatedAt: game.meta.updatedAt,
  };
}

export interface BusyState {
  label: string;
  /** 0-1 */
  progress?: number;
}

export interface Toast {
  text: string;
  kind: 'ok' | 'err';
  id: number;
}

interface GameStore {
  toast: Toast | null;
  /** Shows a short message at the bottom of the screen. */
  notify(text: string, kind?: 'ok' | 'err'): void;
  /**
   * The current game. The engine mutates it in place; `rev` is bumped after
   * every change so components re-render (cheaper than cloning megabytes).
   */
  game: GameState | null;
  rev: number;
  busy: BusyState | null;
  saves: SaveSummary[];
  error: string | null;

  refreshSaves(): Promise<void>;
  startNewGame(opts: { seed?: string; managerName: string; userTeamId: number }): Promise<void>;
  loadGame(saveId: string): Promise<boolean>;
  closeGame(): void;
  deleteSave(saveId: string): Promise<void>;
  /** Plays the next round and saves. Returns the round played (null at season end). */
  playNextRound(): Promise<number | null>;
  playToEnd(): Promise<void>;
  setTactics(tactics: Tactics): Promise<void>;
  /** Runs an engine operation on the current game, then saves. */
  mutate<T>(fn: (game: GameState) => T): Promise<T>;
  /** Stores a copy of the current game in a new slot (the current one stays open). */
  saveCopy(name: string): Promise<void>;
  /** JSON text of a save (the current game if no id is given). */
  exportSave(saveId?: string): Promise<{ name: string; json: string } | null>;
  /** Imports a JSON save as a new slot. Throws SaveFormatError on bad files. */
  importSave(json: string): Promise<string>;
  /** Saves the current game (also bumps rev). */
  save(): Promise<void>;
}

export const useGameStore = create<GameStore>((set, get) => ({
  toast: null,
  notify(text, kind = 'ok') {
    const id = Date.now();
    set({ toast: { text, kind, id } });
    setTimeout(() => {
      if (get().toast?.id === id) set({ toast: null });
    }, 4500);
  },
  game: null,
  rev: 0,
  busy: null,
  saves: [],
  error: null,

  async refreshSaves() {
    set({ saves: await listSaves() });
  },

  async startNewGame({ seed, managerName, userTeamId }) {
    const now = Date.now();
    const game = createGame({
      seed: seed?.trim() || randomSeed(),
      managerName: managerName.trim() || 'Allenatore',
      userTeamId,
      saveId: `save-${now.toString(36)}`,
      now,
    });
    set({ game, rev: get().rev + 1, error: null });
    rememberLastSave(game.meta.saveId);
    await get().save();
  },

  async loadGame(saveId) {
    const game = await readGame(saveId);
    if (!game) {
      rememberLastSave(null);
      return false;
    }
    set({ game: migrate(game), rev: get().rev + 1, error: null });
    rememberLastSave(saveId);
    return true;
  },

  closeGame() {
    rememberLastSave(null);
    set({ game: null, rev: get().rev + 1 });
    void get().refreshSaves();
  },

  async deleteSave(saveId) {
    await removeGame(saveId);
    if (lastSaveId() === saveId) rememberLastSave(null);
    await get().refreshSaves();
  },

  async save() {
    const { game } = get();
    if (!game) return;
    game.meta.updatedAt = Date.now();
    set({ rev: get().rev + 1 });
    try {
      await writeGame(game, summaryOf(game));
    } catch (e) {
      set({ error: `Salvataggio non riuscito: ${(e as Error).message}` });
    }
  },

  async playNextRound() {
    const { game, busy } = get();
    if (!game || busy) return null;
    set({ busy: { label: 'Simulazione giornata…' } });
    // Let the browser paint the busy indicator before the synchronous work.
    await new Promise((r) => setTimeout(r, 0));
    const round = playRound(game);
    await get().save();
    set({ busy: null });
    return round;
  },

  async playToEnd() {
    const { game, busy } = get();
    if (!game || busy) return;
    const first = nextRound(game);
    if (first === null) return;
    const last = game.fixtures.reduce((m, f) => (f.season === game.meta.season ? Math.max(m, f.round) : m), 0);
    for (;;) {
      const r = nextRound(game);
      if (r === null) break;
      set({ busy: { label: `Simulazione giornata ${r} di ${last}…`, progress: (r - first) / (last - first + 1) } });
      await new Promise((res) => setTimeout(res, 0));
      playRound(game);
      await get().save(); // auto-save after every round
    }
    set({ busy: null });
  },

  async mutate(fn) {
    const { game } = get();
    if (!game) throw new Error('No game loaded');
    const out = fn(game);
    await get().save();
    return out;
  },

  async saveCopy(name) {
    const { game } = get();
    if (!game) return;
    const copy = structuredClone(game);
    const now = Date.now();
    copy.meta.saveId = `save-${now.toString(36)}`;
    copy.meta.saveName = name;
    copy.meta.updatedAt = now;
    await writeGame(copy, summaryOf(copy));
    await get().refreshSaves();
  },

  async exportSave(saveId) {
    const game = saveId ? await readGame(saveId) : get().game;
    if (!game) return null;
    return { name: game.meta.saveName, json: serializeSave(game) };
  },

  async importSave(json) {
    const game = parseSave(json);
    const now = Date.now();
    // Always a new slot, so an import never overwrites an existing game.
    game.meta.saveId = `save-${now.toString(36)}`;
    game.meta.saveName = `${game.meta.saveName} (importata)`;
    game.meta.updatedAt = now;
    await writeGame(game, summaryOf(game));
    await get().refreshSaves();
    return game.meta.saveId;
  },

  async setTactics(tactics) {
    const { game } = get();
    if (!game) return;
    game.teams[game.meta.userTeamId].tactics = tactics;
    await get().save();
  },
}));

/** Subscribes a component to the current game (re-renders on every change). */
export function useGame(): GameState {
  const game = useGameStore((s) => s.game);
  useGameStore((s) => s.rev);
  if (!game) throw new Error('No game loaded');
  return game;
}
