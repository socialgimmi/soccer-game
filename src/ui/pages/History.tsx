import { useState } from 'react';
import { useGame } from '../../store/gameStore';
import { PlayerLink, TeamLink } from '../components/Links';
import { StandingsTable } from '../components/StandingsTable';

export function HistoryPage() {
  const game = useGame();
  const [open, setOpen] = useState<number | null>(null);
  const seasons = [...game.history].reverse();
  const selected = game.history.find((h) => h.season === open);

  return (
    <>
      <h1>Storico</h1>
      {seasons.length === 0 ? (
        <p className="muted">Nessuna stagione conclusa. Lo storico si aggiorna alla fine di ogni stagione.</p>
      ) : (
        <div className="table-wrap">
          <table data-testid="history">
            <thead>
              <tr>
                <th>Stagione</th>
                <th>Campione</th>
                <th>Capocannoniere</th>
                <th>Miglior giocatore</th>
                <th className="num">La tua squadra</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {seasons.map((h) => {
                const pos = h.table.findIndex((r) => r.teamId === h.userTeamId);
                const ts = h.awards.topScorer;
                const bp = h.awards.bestPlayer;
                return (
                  <tr key={h.season} className={open === h.season ? 'selected' : undefined}>
                    <td>
                      {h.season}/{String(h.season + 1).slice(2)}
                    </td>
                    <td>
                      <TeamLink team={game.teams[h.awards.championId]} /> ({h.table[0].points} pt)
                    </td>
                    <td>{ts ? <><PlayerLink player={game.players[ts.playerId]} /> ({ts.goals})</> : '-'}</td>
                    <td>{bp ? <PlayerLink player={game.players[bp.playerId]} /> : '-'}</td>
                    <td className="num">
                      {pos + 1}° · {h.table[pos].points} pt
                    </td>
                    <td>
                      <button onClick={() => setOpen(open === h.season ? null : h.season)}>
                        {open === h.season ? 'Chiudi' : 'Classifica'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {selected && (
        <>
          <h2>
            Classifica finale {selected.season}/{String(selected.season + 1).slice(2)}
          </h2>
          <StandingsTable game={game} table={selected.table} />
        </>
      )}
    </>
  );
}
