import { LEAGUE } from '../../engine/config';
import { computeStandings } from '../../engine/league/standings';
import { useGame } from '../../store/gameStore';
import { PageHead } from '../components/Page';
import { StandingsTable } from '../components/StandingsTable';
import { seasonLabel } from '../format';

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
      <PageHead eyebrow={LEAGUE.name} title={`Classifica ${seasonLabel(season)}${useLast ? ' (finale)' : ''}`} />
      <div className="card flush">
        <StandingsTable game={game} table={table} />
      </div>
      <p className="muted small">In verde le prime quattro, in rosso le ultime tre. A parità di punti: differenza reti, gol fatti, vittorie.</p>
    </>
  );
}
