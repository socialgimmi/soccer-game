import { AlertTriangle, Wand2 } from 'lucide-react';
import { useState } from 'react';
import { autoTactics, isAvailable, roleRating, slotRating } from '../../engine/ai/lineup';
import { LINEUP, ROLE_FIT } from '../../engine/config';
import { FORMATIONS, formationGroups } from '../../engine/formations';
import { squadOf } from '../../engine/league/game';
import { familiarity } from '../../engine/training/training';
import { playerOvr } from '../../engine/ratings';
import type { FormationId, Player, Tactics } from '../../engine/types';
import { useGame, useGameStore } from '../../store/gameStore';
import { FitnessBar, Ovr, RoleBadge, StatusBadges } from '../components/Badges';
import { Face } from '../components/Face';
import { PlayerCell } from '../components/Links';
import { Card, PageHead } from '../components/Page';
import { Pitch } from '../components/Pitch';
import { shortName, textRatingClass } from '../format';

type Selection = { kind: 'slot'; index: number } | { kind: 'player'; id: number } | null;
const TIRED = 75;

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
  const reserves = squad.filter((p) => !lineupIds.has(p.id) && !benchIds.includes(p.id)).sort((a, b) => playerOvr(b) - playerOvr(a));

  /** Any manual edit switches off the automatic lineup. */
  const update = (t: Partial<Tactics>) => {
    void setTactics({ ...tactics, ...t, autoLineup: t.autoLineup ?? false });
    setSel(null);
  };
  const changeFormation = (f: FormationId) => {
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
    if (from >= 0) lineup[from] = current;
    else {
      const bi = bench.indexOf(id);
      if (bi >= 0) {
        if (current !== null) bench[bi] = current;
        else bench.splice(bi, 1);
      } else if (current !== null && bench.length < LINEUP.benchSize) bench = [...bench, current];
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
  const toBench = (id: number) => benchIds.length < LINEUP.benchSize && update({ bench: [...benchIds, id] });
  const fromBench = (id: number) => update({ bench: benchIds.filter((x) => x !== id) });

  const selectedSlotRole = sel?.kind === 'slot' ? slots[sel.index].role : null;
  const lineupRating = tactics.lineup.reduce<number>((s, id, i) => {
    const p = id === null ? undefined : byId.get(id);
    return s + (p ? slotRating(p, slots[i].role) : 0);
  }, 0);
  const starters = tactics.lineup.map((id) => (id === null ? undefined : byId.get(id)));
  const tired = starters.filter((p): p is Player => !!p && isAvailable(p) && p.fitness < TIRED);
  const problems = starters.filter((p) => !p || !isAvailable(p));

  const playerRow = (p: Player, where: 'bench' | 'reserve') => {
    const r = selectedSlotRole ? Math.round(slotRating(p, selectedSlotRole)) : null;
    return (
      <tr key={p.id} className={`clickable ${sel?.kind === 'player' && sel.id === p.id ? 'selected' : ''} ${!isAvailable(p) ? 'unavailable' : ''}`} onClick={() => clickPlayer(p.id)}>
        <td>
          <PlayerCell game={game} player={p} size={28} short sub={<RoleBadge role={p.role} />} />
        </td>
        <td className="num">
          <Ovr value={playerOvr(p)} />
        </td>
        <td className="num">{r !== null ? <b className={textRatingClass(r)}>{r}</b> : ''}</td>
        <td>
          <FitnessBar value={p.fitness} />
        </td>
        <td>
          <span className="row">
            <StatusBadges p={p} />
          </span>
        </td>
        <td className="actions" onClick={(e) => e.stopPropagation()}>
          {where === 'bench' ? (
            <button className="btn-sm" onClick={() => fromBench(p.id)}>
              Togli
            </button>
          ) : (
            <button className="btn-sm" disabled={benchIds.length >= LINEUP.benchSize} onClick={() => toBench(p.id)}>
              In panchina
            </button>
          )}
        </td>
      </tr>
    );
  };

  return (
    <>
      <PageHead eyebrow={team.name} title="Formazione">
        <div className="toolbar" style={{ margin: 0 }}>
          <select value={tactics.formation} onChange={(e) => changeFormation(e.target.value as FormationId)} data-testid="formation" aria-label="Modulo">
            {formationGroups().map((g) => (
              <optgroup key={g.label} label={g.label}>
                {g.ids.map((f) => (
                  <option key={f} value={f}>
                    Modulo {f} · affiatamento {Math.round(familiarity(team, f))}%
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          <button className="btn-primary" onClick={autoPick}>
            <Wand2 size={15} /> Formazione automatica
          </button>
        </div>
      </PageHead>
      <div className="toolbar">
        <label className="row small" title="Prima di ogni partita la formazione viene scelta automaticamente (modulo invariato)">
          <input type="checkbox" checked={tactics.autoLineup} onChange={(e) => update({ autoLineup: e.target.checked })} data-testid="auto-lineup" />
          Aggiorna automaticamente prima di ogni partita
        </label>
        <span className="chip">Forza titolari {Math.round(lineupRating / 11)}</span>
        <span className="muted small">Clicca un ruolo sul campo e poi un giocatore (o un altro ruolo) per scambiarli.</span>
      </div>
      {problems.length > 0 && (
        <div className="notice warn">
          <AlertTriangle size={18} /> {problems.length} titolari non disponibili: prima della partita verranno sostituiti automaticamente.
        </div>
      )}
      {tired.length > 0 && (
        <div className="notice warn" data-testid="tired-warning">
          <AlertTriangle size={18} /> Titolari stanchi (sotto il {TIRED}%): {tired.map(shortName).join(', ')}. Rendono meno: falli riposare
          {tactics.autoLineup ? '' : ' o attiva l’aggiornamento automatico'}.
        </div>
      )}
      <div className="tactics-layout">
        <Pitch
          formation={tactics.formation}
          selected={sel?.kind === 'slot' ? sel.index : null}
          onSlotClick={clickSlot}
          renderSlot={(i) => {
            const p = starters[i];
            if (!p) return <span className="slot-empty">vuoto</span>;
            const role = slots[i].role;
            const off = p.role !== role;
            const r = Math.round(slotRating(p, role));
            return (
              <>
                <Face player={p} season={game.meta.season} colors={team.colors} size={36} />
                <span className="slot-name">{p.lastName}</span>
                <span className={`slot-rating ${off ? 'off-role' : ''}`} title={off ? `Fuori ruolo (${p.role}): ${Math.round(roleRating(p, role))} × ${ROLE_FIT[p.role][role]}` : undefined}>
                  {r}
                  {off ? ` · ${p.role}` : ''}
                </span>
                {!isAvailable(p) && <span className="slot-warn">!</span>}
              </>
            );
          }}
        />
        <div className="stack">
          <Card title={`Panchina (${benchIds.length}/${LINEUP.benchSize})`} flush>
            <div className="table-wrap">
              <table className="compact" data-testid="bench">
                <tbody>{benchIds.map((id) => playerRow(byId.get(id)!, 'bench'))}</tbody>
              </table>
            </div>
          </Card>
          <Card title="Altri giocatori" flush>
            <div className="table-wrap">
              <table className="compact" data-testid="reserves">
                <tbody>{reserves.map((p) => playerRow(p, 'reserve'))}</tbody>
              </table>
            </div>
          </Card>
          {selectedSlotRole && <p className="muted small">La terza colonna mostra il rendimento nel ruolo selezionato ({selectedSlotRole}).</p>}
        </div>
      </div>
    </>
  );
}
