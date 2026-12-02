import { LEAGUE } from '../../engine/config';
import { computeStandings } from '../../engine/league/standings';
import { useGame } from '../../store/gameStore';
import { StandingsTable } from '../components/StandingsTable';

export function Standings() {
  const game = useGame();
  const current = computeStandings(game.teams, game.fixtures, LEAGUE.competitionId, game.meta.season);
  // In the off-season the new calendar does not exist yet: show the last final table.
  const last = game.history.at(-1);
  const useLast = current.length === 0 && last !== undefined;
  const table = useLast ? last.table : current;
  const season = useLast ? last.season : game.meta.season;
  return (
    <>
      <h1>
        Classifica {LEAGUE.name} {season}/{String(season + 1).slice(2)}
        {useLast && <span className="muted small"> (finale)</span>}
      </h1>
      <StandingsTable game={game} table={table} />
      <p className="muted small">A parità di punti: differenza reti, gol fatti, vittorie.</p>
    </>
  );
}
