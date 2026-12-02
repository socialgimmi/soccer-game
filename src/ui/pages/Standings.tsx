import { LEAGUE } from '../../engine/config';
import { computeStandings } from '../../engine/league/standings';
import { useGame } from '../../store/gameStore';
import { StandingsTable } from '../components/StandingsTable';

export function Standings() {
  const game = useGame();
  const table = computeStandings(game.teams, game.fixtures, LEAGUE.competitionId, game.meta.season);
  return (
    <>
      <h1>
        Classifica {LEAGUE.name} {game.meta.season}/{String(game.meta.season + 1).slice(2)}
      </h1>
      <StandingsTable game={game} table={table} />
      <p className="muted small">A parità di punti: differenza reti, gol fatti, vittorie.</p>
    </>
  );
}
