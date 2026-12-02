import { useState } from 'react';
import { squadOf } from '../../engine/league/game';
import { payroll } from '../../engine/market/contracts';
import { askingPrice, buyPlayer, checkPurchase, checkSale, joiningSalary, releasePlayer, sellPlayer } from '../../engine/market/transfers';
import { ageOf, playerOvr } from '../../engine/ratings';
import { ROLES, type Player, type Role } from '../../engine/types';
import { useGame, useGameStore } from '../../store/gameStore';
import { PlayerLink, TeamLink } from '../components/Links';
import { StatusBadge } from '../components/RosterTable';
import { SortableTable } from '../components/SortableTable';
import { fullName, money, ratingClass, regionCode } from '../format';

type Tab = 'acquista' | 'vendi' | 'movimenti';
const MAX_ROWS = 150;

export function MarketPage() {
  const game = useGame();
  const mutate = useGameStore((s) => s.mutate);
  const [tab, setTab] = useState<Tab>('acquista');
  const [role, setRole] = useState<Role | ''>('');
  const [origin, setOrigin] = useState<'tutti' | 'squadre' | 'svincolati'>('tutti');
  const [maxPrice, setMaxPrice] = useState('');
  const [minOvr, setMinOvr] = useState('');
  const [query, setQuery] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const userId = game.meta.userTeamId;
  const team = game.teams[userId];
  const season = game.meta.season;
  const squad = squadOf(game, userId);

  const buy = async (p: Player) => {
    const c = checkPurchase(game, userId, p);
    if (!c.ok) return setMessage(c.reason);
    const from = p.teamId === null ? 'svincolato' : `da ${game.teams[p.teamId].name}`;
    if (!confirm(`Acquistare ${fullName(p)} (${from}) per ${money(c.fee)}?\nStipendio: ${money(c.salary)} l'anno.`)) return;
    const res = await mutate((g) => buyPlayer(g, userId, p.id));
    setMessage(res.ok ? `${fullName(p)} è un tuo giocatore.` : res.reason);
  };
  const sell = async (p: Player) => {
    const c = checkSale(game, p.id);
    if (!c.ok) return setMessage(c.reason);
    if (!confirm(`${game.teams[c.buyerId].name} offre ${money(c.fee)} per ${fullName(p)}. Vendere?`)) return;
    const res = await mutate((g) => sellPlayer(g, p.id));
    setMessage(res.ok ? `${fullName(p)} ceduto a ${game.teams[res.buyerId].name} per ${money(res.fee)}.` : res.reason);
  };
  const release = async (p: Player) => {
    if (!confirm(`Svincolare ${fullName(p)}? Non riceverai nulla.`)) return;
    const res = await mutate((g) => releasePlayer(g, p.id));
    setMessage(res.ok ? `${fullName(p)} è stato svincolato.` : (res.reason ?? null));
  };

  const header = (
    <p className="finance-bar">
      Budget trasferimenti <b>{money(team.finances.transferBudget)}</b> · Monte ingaggi <b>{money(payroll(game, userId))}</b> /{' '}
      {money(team.finances.wageBudget)} · Rosa <b>{squad.length}</b> giocatori
    </p>
  );

  let content;
  if (tab === 'acquista') {
    const q = query.trim().toLowerCase();
    const max = maxPrice ? Number(maxPrice) * 1_000_000 : Infinity;
    const min = minOvr ? Number(minOvr) : 0;
    const rows = Object.values(game.players)
      .filter((p) => !p.retired && p.teamId !== userId)
      .filter((p) => (origin === 'tutti' ? true : origin === 'svincolati' ? p.teamId === null : p.teamId !== null))
      .filter((p) => (!role || p.role === role) && playerOvr(p) >= min && askingPrice(p) <= max)
      .filter((p) => !q || fullName(p).toLowerCase().includes(q))
      .sort((a, b) => playerOvr(b) - playerOvr(a))
      .slice(0, MAX_ROWS);
    content = (
      <>
        <div className="toolbar">
          <select value={role} onChange={(e) => setRole(e.target.value as Role | '')} aria-label="Ruolo">
            <option value="">Tutti i ruoli</option>
            {ROLES.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
          <select value={origin} onChange={(e) => setOrigin(e.target.value as typeof origin)} aria-label="Provenienza">
            <option value="tutti">Tutti</option>
            <option value="squadre">Altre squadre</option>
            <option value="svincolati">Svincolati</option>
          </select>
          <input className="narrow" placeholder="Prezzo max (mln)" value={maxPrice} onChange={(e) => setMaxPrice(e.target.value.replace(/[^\d.]/g, ''))} />
          <input className="narrow" placeholder="OVR min" value={minOvr} onChange={(e) => setMinOvr(e.target.value.replace(/\D/g, ''))} />
          <input placeholder="Cerca giocatore" value={query} onChange={(e) => setQuery(e.target.value)} />
          <span className="muted small">migliori {rows.length} per OVR</span>
        </div>
        <SortableTable
          rows={rows}
          rowKey={(p) => p.id}
          testId="market-buy"
          columns={[
            { key: 'name', label: 'Giocatore', sort: (p) => p.lastName, render: (p) => <PlayerLink player={p} /> },
            { key: 'role', label: 'Ruolo', sort: (p) => p.role, render: (p) => <span className={`role role-${p.role}`}>{p.role}</span> },
            { key: 'age', label: 'Età', numeric: true, sort: (p) => ageOf(p, season), render: (p) => ageOf(p, season) },
            { key: 'nat', label: 'Naz.', render: (p) => regionCode(p.regionId) },
            { key: 'ovr', label: 'OVR', numeric: true, sort: playerOvr, render: (p) => <b className={ratingClass(playerOvr(p))}>{playerOvr(p)}</b> },
            { key: 'team', label: 'Squadra', sort: (p) => (p.teamId === null ? '' : game.teams[p.teamId].name), render: (p) => (p.teamId === null ? <i className="muted">svincolato</i> : <TeamLink team={game.teams[p.teamId]} short />) },
            { key: 'price', label: 'Prezzo', numeric: true, sort: askingPrice, render: (p) => money(askingPrice(p)) },
            { key: 'salary', label: 'Stipendio richiesto', numeric: true, sort: (p) => joiningSalary(game, p), render: (p) => money(joiningSalary(game, p)) },
            { key: 'st', label: '', render: (p) => <StatusBadge p={p} /> },
            {
              key: 'buy',
              label: '',
              render: (p) => {
                const c = checkPurchase(game, userId, p);
                return (
                  <button className={c.ok ? 'primary' : ''} disabled={!c.ok} title={c.ok ? undefined : c.reason} onClick={() => void buy(p)}>
                    Acquista
                  </button>
                );
              },
            },
          ]}
        />
      </>
    );
  } else if (tab === 'vendi') {
    content = (
      <SortableTable
        rows={squad}
        rowKey={(p) => p.id}
        defaultSort={{ key: 'ovr', desc: true }}
        testId="market-sell"
        columns={[
          { key: 'name', label: 'Giocatore', sort: (p) => p.lastName, render: (p) => <PlayerLink player={p} /> },
          { key: 'role', label: 'Ruolo', sort: (p) => p.role, render: (p) => <span className={`role role-${p.role}`}>{p.role}</span> },
          { key: 'age', label: 'Età', numeric: true, sort: (p) => ageOf(p, season), render: (p) => ageOf(p, season) },
          { key: 'ovr', label: 'OVR', numeric: true, sort: playerOvr, render: (p) => <b className={ratingClass(playerOvr(p))}>{playerOvr(p)}</b> },
          { key: 'value', label: 'Valore', numeric: true, sort: (p) => p.value, render: (p) => money(p.value) },
          { key: 'salary', label: 'Stipendio', numeric: true, sort: (p) => p.contract.salary, render: (p) => money(p.contract.salary) },
          {
            key: 'act',
            label: '',
            render: (p) => (
              <span className="row-actions">
                <button onClick={() => void sell(p)}>Vendi</button>
                <button onClick={() => void release(p)}>Svincola</button>
              </span>
            ),
          },
        ]}
      />
    );
  } else {
    const moves = [...game.transfers].reverse().slice(0, 300);
    content = (
      <div className="table-wrap">
        <table data-testid="market-log">
          <thead>
            <tr>
              <th>Stagione</th>
              <th>Giocatore</th>
              <th>Da</th>
              <th>A</th>
              <th className="num">Costo</th>
            </tr>
          </thead>
          <tbody>
            {moves.map((t, i) => {
              const p = game.players[t.playerId];
              const mine = t.fromTeamId === userId || t.toTeamId === userId;
              return (
                <tr key={i} className={mine ? 'user-row' : undefined}>
                  <td>{t.season}</td>
                  <td>{p ? <PlayerLink player={p} /> : '?'}</td>
                  <td>{t.fromTeamId === null ? <i className="muted">svincolato</i> : <TeamLink team={game.teams[t.fromTeamId]} short />}</td>
                  <td>{t.toTeamId === null ? <i className="muted">svincolato</i> : <TeamLink team={game.teams[t.toTeamId]} short />}</td>
                  <td className="num">{t.fee ? money(t.fee) : '-'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <>
      <h1>Mercato</h1>
      {header}
      <div className="toolbar">
        <div className="tabs">
          {(['acquista', 'vendi', 'movimenti'] as Tab[]).map((t) => (
            <button key={t} className={tab === t ? 'active' : ''} onClick={() => setTab(t)}>
              {t[0].toUpperCase() + t.slice(1)}
            </button>
          ))}
        </div>
      </div>
      {message && (
        <p className="notice" role="status" data-testid="market-message">
          {message} <button className="link" onClick={() => setMessage(null)}>×</button>
        </p>
      )}
      {content}
    </>
  );
}
