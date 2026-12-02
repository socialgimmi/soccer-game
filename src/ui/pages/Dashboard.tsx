import { LEAGUE } from '../../engine/config';
import { squadOf } from '../../engine/league/game';
import { seasonFixtures } from '../../engine/league/round';
import { computeStandings } from '../../engine/league/standings';
import { topScorers } from '../../engine/league/stats';
import { expiringPlayers } from '../../engine/market/contracts';
import { useGame } from '../../store/gameStore';
import { FixtureRow } from '../components/FixtureRow';
import { PlayerLink, TeamLink } from '../components/Links';
import { StandingsTable } from '../components/StandingsTable';
import { money } from '../format';
import { href } from '../router';

export function Dashboard() {
  const game = useGame();
  const user = game.meta.userTeamId;
  const team = game.teams[user];
  const season = game.meta.season;
  const table = computeStandings(game.teams, game.fixtures, LEAGUE.competitionId, season);
  const pos = table.findIndex((r) => r.teamId === user);
  const row = table[pos];
  const mine = seasonFixtures(game).filter((f) => f.homeId === user || f.awayId === user);
  const next = mine.find((f) => f.result === null);
  const last = mine.filter((f) => f.result !== null).slice(-5).reverse();
  const around = [pos - 2, pos - 1, pos, pos + 1, pos + 2]
    .map((i) => Math.max(0, Math.min(table.length - 1, i)))
    .filter((v, i, a) => a.indexOf(v) === i);
  const squad = squadOf(game, user);
  const unavailable = squad.filter((p) => p.injury || p.suspension > 0);
  const tiredStarters = team.tactics.autoLineup
    ? []
    : team.tactics.lineup
        .map((id) => (id === null ? undefined : game.players[id]))
        .filter((p): p is NonNullable<typeof p> => !!p && !p.injury && p.suspension === 0 && p.fitness < 75);
  const scorers = topScorers(game, season, LEAGUE.competitionId, 100).filter((r) => r.teamId === user).slice(0, 5);
  const payroll = squad.reduce((s, p) => s + p.contract.salary, 0);

  return (
    <>
      <h1>
        <TeamLink team={team} />
      </h1>
      <p className="muted">
        Allenatore: {game.meta.managerName}
        {row ? ` · ${pos + 1}° posto, ${row.points} punti` : ''}
        {game.meta.phase === 'seasonOver' && ' · Campionato concluso'}
      </p>
      {game.meta.phase === 'seasonOver' && (
        <p className="notice" data-testid="phase-notice">
          Il campionato è finito. Premi <b>Concludi la stagione</b> per assegnare i premi, far crescere o invecchiare i
          giocatori e aprire la pausa estiva.
        </p>
      )}
      {game.meta.phase === 'offseason' && (
        <p className="notice" data-testid="phase-notice">
          Pausa estiva. <a href={href('/contratti')}>Contratti da rinnovare: {expiringPlayers(game, user).length}</a> ·{' '}
          <a href={href('/mercato')}>Mercato</a> · <a href={href('/notizie')}>Notizie della stagione</a>. Quando sei pronto,
          premi <b>Inizia la stagione</b>.
        </p>
      )}
      {game.meta.phase === 'regular' && expiringPlayers(game, user).length > 0 && (
        <p className="muted small">
          {expiringPlayers(game, user).length} contratti scadono a fine stagione · <a href={href('/contratti')}>Rinnovi</a>
        </p>
      )}
      <div className="grid">
        <section className="card">
          <h2>Prossima partita</h2>
          {next ? (
            <p className="next-match">
              Giornata {next.round}: <TeamLink team={game.teams[next.homeId]} /> - <TeamLink team={game.teams[next.awayId]} />
              <br />
              <span className="muted">{next.homeId === user ? 'In casa' : 'In trasferta'}</span>
            </p>
          ) : (
            <p className="muted">Nessuna partita in programma.</p>
          )}
          {tiredStarters.length > 0 && (
            <p className="warning small">
              Formazione manuale con {tiredStarters.length} titolari stanchi.
            </p>
          )}
          <p>
            <a href={href('/formazione')}>Imposta la formazione →</a>
            {!team.tactics.autoLineup && <span className="muted small"> (manuale)</span>}
          </p>
        </section>
        <section className="card">
          <h2>Classifica</h2>
          {table.length === 0 && <p className="muted">Il calendario sarà pronto all'inizio della stagione.</p>}
          <StandingsTable game={game} table={table} only={around} compact />
          <a href={href('/classifica')}>Classifica completa →</a>
        </section>
        <section className="card">
          <h2>Ultimi risultati</h2>
          {last.length === 0 ? (
            <p className="muted">Ancora nessuna partita giocata.</p>
          ) : (
            <table className="fixtures">
              <tbody>
                {last.map((f) => (
                  <FixtureRow key={f.id} game={game} fixture={f} showRound />
                ))}
              </tbody>
            </table>
          )}
        </section>
        <section className="card">
          <h2>Marcatori della squadra</h2>
          {scorers.length === 0 ? (
            <p className="muted">-</p>
          ) : (
            <ul className="plain">
              {scorers.map((r) => (
                <li key={r.player.id}>
                  <PlayerLink player={r.player} /> <b>{r.totals.goals}</b>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="card">
          <h2>Indisponibili</h2>
          {unavailable.length === 0 ? (
            <p className="muted">Tutti disponibili.</p>
          ) : (
            <ul className="plain">
              {unavailable.map((p) => (
                <li key={p.id}>
                  <PlayerLink player={p} />{' '}
                  {p.injury ? (
                    <span className="badge injury">
                      {p.injury.type}, {p.injury.matchesRemaining} g.
                    </span>
                  ) : (
                    <span className="badge susp">Squalificato, {p.suspension} g.</span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="card">
          <h2>Finanze</h2>
          <p>
            Budget trasferimenti: <b>{money(team.finances.transferBudget)}</b>
            <br />
            Monte ingaggi: <b>{money(payroll)}</b> / {money(team.finances.wageBudget)}
          </p>
        </section>
      </div>
    </>
  );
}
