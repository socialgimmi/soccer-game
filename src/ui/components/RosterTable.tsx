import { useState } from 'react';
import { playerSeasonTotals } from '../../engine/league/stats';
import { ageOf, playerOvr } from '../../engine/ratings';
import { ROLES, type AttributeKey, type GameState, type Player, type Role } from '../../engine/types';
import { ATTRIBUTE_LABEL, ATTRIBUTE_SHORT, money, ratingClass, regionCode, regionName } from '../format';
import { PlayerLink } from './Links';
import { SortableTable, type Column } from './SortableTable';

const ROLE_ORDER: Record<Role, number> = { POR: 0, DIF: 1, CEN: 2, ATT: 3 };
const OUTFIELD: AttributeKey[] = ['pace', 'shooting', 'passing', 'dribbling', 'defending', 'physical'];
const KEEPER: AttributeKey[] = ['diving', 'reflexes'];

export function StatusBadge({ p }: { p: Player }) {
  if (p.injury)
    return (
      <span className="badge injury" title={`${p.injury.type}: ${p.injury.matchesRemaining} giornate`}>
        Inf. {p.injury.matchesRemaining}
      </span>
    );
  if (p.suspension > 0) return <span className="badge susp">Squal. {p.suspension}</span>;
  return null;
}

export function FitnessBar({ value }: { value: number }) {
  const v = Math.round(value);
  return (
    <span className="fitness" title={`Condizione ${v}%`}>
      <span style={{ width: `${v}%` }} className={v >= 85 ? 'ok' : v >= 70 ? 'mid' : 'low'} />
    </span>
  );
}

export function RosterTable({ game, players }: { game: GameState; players: Player[] }) {
  const [role, setRole] = useState<Role | ''>('');
  const [query, setQuery] = useState('');
  const [view, setView] = useState<'attributi' | 'statistiche' | 'contratti'>('attributi');
  const season = game.meta.season;

  const q = query.trim().toLowerCase();
  const rows = players.filter(
    (p) => (!role || p.role === role) && (!q || `${p.firstName} ${p.lastName}`.toLowerCase().includes(q)),
  );

  const attrCol = (k: AttributeKey): Column<Player> => ({
    key: k,
    label: ATTRIBUTE_SHORT[k],
    title: ATTRIBUTE_LABEL[k],
    numeric: true,
    sort: (p) => p.attrs[k],
    render: (p) => <span className={ratingClass(p.attrs[k])}>{p.attrs[k]}</span>,
  });

  const base: Column<Player>[] = [
    { key: 'name', label: 'Giocatore', sort: (p) => p.lastName, render: (p) => <PlayerLink player={p} /> },
    { key: 'role', label: 'Ruolo', sort: (p) => ROLE_ORDER[p.role] * 1000 - playerOvr(p), render: (p) => <span className={`role role-${p.role}`}>{p.role}</span> },
    { key: 'age', label: 'Età', numeric: true, sort: (p) => ageOf(p, season), render: (p) => ageOf(p, season) },
    { key: 'nat', label: 'Naz.', sort: (p) => p.regionId, render: (p) => <span title={regionName(p.regionId)}>{regionCode(p.regionId)}</span> },
    { key: 'ovr', label: 'OVR', title: 'Valutazione complessiva', numeric: true, sort: (p) => playerOvr(p), render: (p) => <b className={ratingClass(playerOvr(p))}>{playerOvr(p)}</b> },
  ];
  const tail: Column<Player>[] = [
    { key: 'fit', label: 'Cond.', title: 'Condizione fisica', numeric: true, sort: (p) => p.fitness, render: (p) => <FitnessBar value={p.fitness} /> },
    { key: 'status', label: '', render: (p) => <StatusBadge p={p} /> },
  ];

  let middle: Column<Player>[];
  if (view === 'attributi') {
    middle = [...OUTFIELD, ...KEEPER].map(attrCol);
  } else if (view === 'statistiche') {
    const t = (p: Player) => playerSeasonTotals(p, season);
    middle = [
      { key: 'apps', label: 'PG', title: 'Presenze', numeric: true, sort: (p) => t(p).appearances, render: (p) => t(p).appearances },
      { key: 'starts', label: 'Tit.', title: 'Da titolare', numeric: true, sort: (p) => t(p).starts, render: (p) => t(p).starts },
      { key: 'min', label: 'Min', numeric: true, sort: (p) => t(p).minutes, render: (p) => t(p).minutes },
      { key: 'goals', label: 'Gol', numeric: true, sort: (p) => t(p).goals, render: (p) => t(p).goals },
      { key: 'assists', label: 'Assist', numeric: true, sort: (p) => t(p).assists, render: (p) => t(p).assists },
      { key: 'yc', label: 'Amm.', numeric: true, sort: (p) => t(p).yellowCards, render: (p) => t(p).yellowCards },
      { key: 'rc', label: 'Esp.', numeric: true, sort: (p) => t(p).redCards, render: (p) => t(p).redCards },
      { key: 'rating', label: 'Voto', title: 'Voto medio', numeric: true, sort: (p) => t(p).avgRating, render: (p) => (t(p).appearances ? t(p).avgRating.toFixed(2) : '-') },
    ];
  } else {
    middle = [
      { key: 'value', label: 'Valore', numeric: true, sort: (p) => p.value, render: (p) => money(p.value) },
      { key: 'salary', label: 'Stipendio', title: 'Stipendio annuo', numeric: true, sort: (p) => p.contract.salary, render: (p) => money(p.contract.salary) },
      { key: 'exp', label: 'Scadenza', numeric: true, sort: (p) => p.contract.expiresSeason, render: (p) => `${p.contract.expiresSeason}/${String(p.contract.expiresSeason + 1).slice(2)}` },
    ];
  }

  return (
    <>
      <div className="toolbar">
        <select value={role} onChange={(e) => setRole(e.target.value as Role | '')} aria-label="Ruolo">
          <option value="">Tutti i ruoli</option>
          {ROLES.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>
        <input placeholder="Cerca giocatore" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Cerca" />
        <div className="tabs">
          {(['attributi', 'statistiche', 'contratti'] as const).map((v) => (
            <button key={v} className={view === v ? 'active' : ''} onClick={() => setView(v)}>
              {v[0].toUpperCase() + v.slice(1)}
            </button>
          ))}
        </div>
        <span className="muted small">{rows.length} giocatori</span>
      </div>
      <SortableTable
        rows={rows}
        columns={[...base, ...middle, ...tail]}
        rowKey={(p) => p.id}
        defaultSort={{ key: 'role', desc: false }}
        testId="roster"
      />
    </>
  );
}
