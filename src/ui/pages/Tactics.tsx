import { useState } from 'react';
import { autoTactics, isAvailable, roleRating, slotRating } from '../../engine/ai/lineup';
import { LINEUP, ROLE_FIT } from '../../engine/config';
import { FORMATIONS, FORMATION_IDS } from '../../engine/formations';
import { squadOf } from '../../engine/league/game';
import { playerOvr } from '../../engine/ratings';
import type { FormationId, Player, Tactics } from '../../engine/types';
import { useGame, useGameStore } from '../../store/gameStore';
import { PlayerLink } from '../components/Links';
import { Pitch } from '../components/Pitch';
import { FitnessBar, StatusBadge } from '../components/RosterTable';
import { ratingClass, shortName } from '../format';

type Selection = { kind: 'slot'; index: number } | { kind: 'player'; id: number } | null;

export function TacticsPage() {
  const game = useGame();
  const setTactics = useGameStore((s) => s.setTactics);
  const team = game.teams[game.meta.userTeamId];
  const tactics = team.tactics;
  const squad = squadOf(game, team.id);
  const byId = new Map(squad.map((p) => [p.id, p]));
  const slots = FORMATIONS[tactics.formation];
  const [sel, setSel] = useState<Selection>(null);

  const lineupIds = new Set(tactics.lineup.filter((id): id is number => id !== null));
  const benchIds = tactics.bench.filter((id) => byId.has(id) && !lineupIds.has(id));
  const reserves = squad
    .filter((p) => !lineupIds.has(p.id) && !benchIds.includes(p.id))
    .sort((a, b) => playerOvr(b) - playerOvr(a));

  /** Any manual edit switches off the automatic lineup. */
  const update = (t: Partial<Tactics>) => {
    void setTactics({ ...tactics, ...t, autoLineup: t.autoLineup ?? false });
    setSel(null);
  };

  const changeFormation = (f: FormationId) => {
    // Re-arrange the current players in the new formation (keeping them if possible).
    const t = autoTactics(squad, f, false, tactics.lineup);
    update({ formation: f, lineup: t.lineup, bench: t.bench, autoLineup: tactics.autoLineup });
  };

  const autoPick = () => {
    const t = autoTactics(squad, tactics.formation, false);
    update({ lineup: t.lineup, bench: t.bench, autoLineup: tactics.autoLineup });
  };

  /** Puts player `id` into slot `index`, swapping with wherever he was. */
  const placeInSlot = (index: number, id: number) => {
    const lineup = [...tactics.lineup];
    let bench = [...benchIds];
    const current = lineup[index];
    const from = lineup.indexOf(id);
    if (from >= 0) {
      lineup[from] = current; // swap two starters
    } else {
      const bi = bench.indexOf(id);
      if (bi >= 0) {
        if (current !== null) bench[bi] = current;
        else bench.splice(bi, 1);
      } else if (current !== null && bench.length < LINEUP.benchSize) {
        bench = [...bench, current];
      }
    }
    lineup[index] = id;
    update({ lineup, bench });
  };

  const clickSlot = (index: number) => {
    if (sel?.kind === 'player') placeInSlot(index, sel.id);
    else if (sel?.kind === 'slot' && sel.index !== index) {
      const other = tactics.lineup[sel.index];
      if (other !== null) placeInSlot(index, other);
      else setSel(null);
    } else setSel(sel?.kind === 'slot' && sel.index === index ? null : { kind: 'slot', index });
  };

  const clickPlayer = (id: number) => {
    if (sel?.kind === 'slot') placeInSlot(sel.index, id);
    else setSel(sel?.kind === 'player' && sel.id === id ? null : { kind: 'player', id });
  };

  const toBench = (id: number) => {
    if (benchIds.length >= LINEUP.benchSize) return;
    update({ bench: [...benchIds, id] });
  };
  const fromBench = (id: number) => update({ bench: benchIds.filter((x) => x !== id) });

  const selectedSlotRole = sel?.kind === 'slot' ? slots[sel.index].role : null;
  const lineupRating = tactics.lineup.reduce<number>((s, id, i) => {
    const p = id === null ? undefined : byId.get(id);
    return s + (p ? slotRating(p, slots[i].role) : 0);
  }, 0);
  const TIRED = 75;
  const tired = tactics.lineup
    .map((id) => (id === null ? undefined : byId.get(id)))
    .filter((p): p is Player => !!p && isAvailable(p) && p.fitness < TIRED);
  const problems = tactics.lineup
    .map((id, i) => ({ p: id === null ? undefined : byId.get(id), i }))
    .filter(({ p }) => !p || !isAvailable(p));

  const playerRow = (p: Player, where: 'bench' | 'reserve') => {
    const r = selectedSlotRole ? Math.round(slotRating(p, selectedSlotRole)) : null;
    return (
      <tr
        key={p.id}
        className={`clickable ${sel?.kind === 'player' && sel.id === p.id ? 'selected' : ''} ${!isAvailable(p) ? 'unavailable' : ''}`}
        onClick={() => clickPlayer(p.id)}
      >
        <td>
          <span className={`role role-${p.role}`}>{p.role}</span>
        </td>
        <td>
          <PlayerLink player={p} />
        </td>
        <td className="num">
          <b className={ratingClass(playerOvr(p))}>{playerOvr(p)}</b>
        </td>
        <td className="num">{r !== null ? <span className={ratingClass(r)}>{r}</span> : ''}</td>
        <td>
          <FitnessBar value={p.fitness} />
        </td>
        <td>
          <StatusBadge p={p} />
        </td>
        <td className="row-actions" onClick={(e) => e.stopPropagation()}>
          {where === 'bench' ? (
            <button onClick={() => fromBench(p.id)}>Togli</button>
          ) : (
            <button disabled={benchIds.length >= LINEUP.benchSize} onClick={() => toBench(p.id)}>
              In panchina
            </button>
          )}
        </td>
      </tr>
    );
  };

  return (
    <>
      <h1>Formazione</h1>
      <div className="toolbar">
        <label>
          Modulo{' '}
          <select value={tactics.formation} onChange={(e) => changeFormation(e.target.value as FormationId)} data-testid="formation">
            {FORMATION_IDS.map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </select>
        </label>
        <button className="primary" onClick={autoPick}>
          Formazione automatica
        </button>
        <label title="Prima di ogni partita la formazione viene scelta automaticamente (modulo invariato)">
          <input
            type="checkbox"
            checked={tactics.autoLineup}
            onChange={(e) => update({ autoLineup: e.target.checked })}
            data-testid="auto-lineup"
          />{' '}
          Aggiorna automaticamente prima di ogni partita
        </label>
        <span className="muted small">Forza titolari: {Math.round(lineupRating / 11)}</span>
      </div>
      <p className="muted small">
        Clicca un ruolo sul campo e poi un giocatore (o un altro ruolo) per scambiarli. Fuori ruolo il rendimento cala
        (valore in rosso).
      </p>
      {problems.length > 0 && (
        <p className="warning">
          {problems.length} titolare/i non disponibile/i: prima della partita verranno sostituiti automaticamente.
        </p>
      )}
      {tired.length > 0 && (
        <p className="warning" data-testid="tired-warning">
          Titolari stanchi (condizione sotto {TIRED}%): {tired.map((p) => shortName(p)).join(', ')}. Rendono meno: valuta
          di farli riposare{tactics.autoLineup ? '' : ' o attiva l\'aggiornamento automatico della formazione'}.
        </p>
      )}
      <div className="tactics">
        <Pitch
          formation={tactics.formation}
          selected={sel?.kind === 'slot' ? sel.index : null}
          onSlotClick={clickSlot}
          renderSlot={(i) => {
            const id = tactics.lineup[i];
            const p = id === null ? undefined : byId.get(id);
            if (!p) return <span className="slot-empty">vuoto</span>;
            const role = slots[i].role;
            const off = p.role !== role;
            const r = Math.round(slotRating(p, role));
            return (
              <>
                <span className="slot-name">{shortName(p)}</span>
                <span
                  className={`slot-rating ${off ? 'off-role' : ''}`}
                  title={off ? `Fuori ruolo (${p.role}): ${Math.round(roleRating(p, role))} × ${ROLE_FIT[p.role][role]}` : undefined}
                >
                  {r}
                  {off ? ` (${p.role})` : ''}
                </span>
                {!isAvailable(p) && <span className="slot-warn">!</span>}
              </>
            );
          }}
        />
        <div className="lists">
          <h2>
            Panchina ({benchIds.length}/{LINEUP.benchSize})
          </h2>
          <table className="compact-table" data-testid="bench">
            <tbody>{benchIds.map((id) => playerRow(byId.get(id)!, 'bench'))}</tbody>
          </table>
          <h2>Altri giocatori</h2>
          <table className="compact-table" data-testid="reserves">
            <tbody>{reserves.map((p) => playerRow(p, 'reserve'))}</tbody>
          </table>
          {selectedSlotRole && <p className="muted small">Colonna 2: valore del giocatore nel ruolo selezionato ({selectedSlotRole}).</p>}
        </div>
      </div>
    </>
  );
}
