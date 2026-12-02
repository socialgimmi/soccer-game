import type { Fixture, GameState } from '../../engine/types';
import { href } from '../router';
import { TeamLink } from './Links';

/** One line of the calendar: home - score - away, linking to the match. */
export function FixtureRow({ game, fixture, showRound }: { game: GameState; fixture: Fixture; showRound?: boolean }) {
  const user = game.meta.userTeamId;
  const mine = fixture.homeId === user || fixture.awayId === user;
  const r = fixture.result;
  return (
    <tr className={mine ? 'user-row' : undefined}>
      {showRound && <td className="num">{fixture.round}</td>}
      <td className="right">
        <TeamLink team={game.teams[fixture.homeId]} />
      </td>
      <td className="score-cell">
        {r ? <a href={href(`/partita/${fixture.id}`)}>{`${r.homeGoals} - ${r.awayGoals}`}</a> : <span className="muted">-</span>}
      </td>
      <td>
        <TeamLink team={game.teams[fixture.awayId]} />
      </td>
    </tr>
  );
}
