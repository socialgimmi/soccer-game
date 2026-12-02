import { sumStats } from '../../engine/league/stats';
import { ageOf, playerOvr } from '../../engine/ratings';
import { ATTRIBUTE_KEYS, type PlayerSeasonStats } from '../../engine/types';
import { useGame } from '../../store/gameStore';
import { PlayerLink, TeamLink } from '../components/Links';
import { FitnessBar, StatusBadge } from '../components/RosterTable';
import { ATTRIBUTE_LABEL, ROLE_LABEL, fullName, money, ratingClass, regionName } from '../format';
import { href } from '../router';

export function PlayerPage({ playerId }: { playerId: number }) {
  const game = useGame();
  const p = game.players[playerId];
  if (!p) return <p>Giocatore non trovato.</p>;
  const season = game.meta.season;
  const ovr = playerOvr(p);
  const team = p.teamId !== null ? game.teams[p.teamId] : null;
  const keys = p.role === 'POR' ? (['diving', 'reflexes', 'physical', 'passing', 'pace'] as const) : ATTRIBUTE_KEYS.filter((k) => k !== 'diving' && k !== 'reflexes');

  // One row per season and team, newest first.
  const groups = new Map<string, PlayerSeasonStats[]>();
  for (const s of p.stats) {
    const k = `${s.season}:${s.teamId}`;
    groups.set(k, [...(groups.get(k) ?? []), s]);
  }
  const seasons = [...groups.values()]
    .map((lines) => ({ season: lines[0].season, teamId: lines[0].teamId, t: sumStats(lines) }))
    .sort((a, b) => b.season - a.season);
  const career = sumStats(p.stats);

  const matches = Object.values(game.results)
    .filter((m) => m.players.some((l) => l.playerId === p.id))
    .sort((a, b) => b.round - a.round)
    .slice(0, 8);

  return (
    <>
      <h1>
        {fullName(p)} <span className={`role role-${p.role}`}>{p.role}</span>
      </h1>
      <p className="muted">
        {ROLE_LABEL[p.role]} · {ageOf(p, season)} anni · {regionName(p.regionId)} ·{' '}
        {team ? <TeamLink team={team} /> : 'Svincolato'}
        {p.retired && ` · Ritirato nel ${p.retiredSeason}`}
      </p>
      <div className="grid">
        <section className="card">
          <div className="ovr-big">
            <span className={ratingClass(ovr)}>{ovr}</span>
            <small>OVR</small>
          </div>
          <table className="attrs">
            <tbody>
              {keys.map((k) => (
                <tr key={k}>
                  <th>{ATTRIBUTE_LABEL[k]}</th>
                  <td className="num">{p.attrs[k]}</td>
                  <td className="bar-cell">
                    <span className="bar">
                      <span className={ratingClass(p.attrs[k])} style={{ width: `${p.attrs[k]}%` }} />
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <section className="card">
          <h2>Situazione</h2>
          <p>
            Condizione <FitnessBar value={p.fitness} /> {Math.round(p.fitness)}% <StatusBadge p={p} />
            <br />
            {p.injury && (
              <>
                Infortunio: {p.injury.type} ({p.injury.matchesRemaining} giornate)
                <br />
              </>
            )}
            Valore di mercato: <b>{money(p.value)}</b>
            <br />
            Stipendio: {money(p.contract.salary)} l'anno, contratto fino al {p.contract.expiresSeason}/
            {String(p.contract.expiresSeason + 1).slice(2)}
            <br />
            Ammonizioni in diffida: {p.yellowAccum}
          </p>
        </section>
        {matches.length > 0 && (
          <section className="card">
            <h2>Ultime partite</h2>
            <table className="compact-table">
              <tbody>
                {matches.map((m) => {
                  const l = m.players.find((x) => x.playerId === p.id)!;
                  const opp = game.teams[l.teamId === m.homeId ? m.awayId : m.homeId];
                  return (
                    <tr key={m.fixtureId}>
                      <td>G{m.round}</td>
                      <td>
                        {l.teamId === m.homeId ? 'vs' : '@'} {opp.abbrev}
                      </td>
                      <td>
                        <a href={href(`/partita/${m.fixtureId}`)}>
                          {m.homeGoals}-{m.awayGoals}
                        </a>
                      </td>
                      <td className="num">{l.minutes}'</td>
                      <td className="num">{l.goals ? `⚽${l.goals}` : ''}</td>
                      <td className="num">
                        <b>{l.rating.toFixed(1)}</b>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        )}
      </div>

      <h2>Statistiche per stagione</h2>
      <div className="table-wrap">
        <table data-testid="player-seasons">
          <thead>
            <tr>
              <th>Stagione</th>
              <th>Squadra</th>
              <th className="num">PG</th>
              <th className="num">Min</th>
              <th className="num">Gol</th>
              <th className="num">Assist</th>
              {p.role === 'POR' && <th className="num">Inviolata</th>}
              <th className="num">Amm.</th>
              <th className="num">Esp.</th>
              <th className="num">Voto</th>
            </tr>
          </thead>
          <tbody>
            {seasons.map((s) => (
              <tr key={`${s.season}-${s.teamId}`}>
                <td>
                  {s.season}/{String(s.season + 1).slice(2)}
                </td>
                <td>
                  <TeamLink team={game.teams[s.teamId]} short />
                </td>
                <td className="num">{s.t.appearances}</td>
                <td className="num">{s.t.minutes}</td>
                <td className="num">{s.t.goals}</td>
                <td className="num">{s.t.assists}</td>
                {p.role === 'POR' && <td className="num">{s.t.cleanSheets}</td>}
                <td className="num">{s.t.yellowCards}</td>
                <td className="num">{s.t.redCards}</td>
                <td className="num">{s.t.appearances ? s.t.avgRating.toFixed(2) : '-'}</td>
              </tr>
            ))}
            {seasons.length > 1 && (
              <tr className="total-row">
                <td>Carriera</td>
                <td />
                <td className="num">{career.appearances}</td>
                <td className="num">{career.minutes}</td>
                <td className="num">{career.goals}</td>
                <td className="num">{career.assists}</td>
                {p.role === 'POR' && <td className="num">{career.cleanSheets}</td>}
                <td className="num">{career.yellowCards}</td>
                <td className="num">{career.redCards}</td>
                <td className="num">{career.avgRating.toFixed(2)}</td>
              </tr>
            )}
            {seasons.length === 0 && (
              <tr>
                <td colSpan={10} className="muted">
                  Nessuna presenza.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {p.history.length > 0 && (
        <>
          <h2>Evoluzione</h2>
          <table className="compact-table">
            <thead>
              <tr>
                <th>Stagione</th>
                <th className="num">Età</th>
                <th className="num">OVR</th>
                <th>Squadra</th>
              </tr>
            </thead>
            <tbody>
              {p.history.map((h) => (
                <tr key={h.season}>
                  <td>{h.season}</td>
                  <td className="num">{h.age}</td>
                  <td className="num">{h.ovr}</td>
                  <td>{h.teamId !== null ? <TeamLink team={game.teams[h.teamId]} short /> : '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      <p className="muted small">
        <PlayerLink player={p} /> · ID {p.id}
      </p>
    </>
  );
}
