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
      {showRound && <td className="num muted">G{fixture.round}</td>}
      <td style={{ textAlign: 'right', width: '44%' }}>
        <span style={{ display: 'inline-flex', flexDirection: 'row-reverse' }}>
          <TeamLink team={game.teams[fixture.homeId]} />
        </span>
      </td>
      <td className="center" style={{ width: 90 }}>
        {r ? (
          <a href={href(`/partita/${fixture.id}`)} style={{ fontFamily: 'var(--display)', fontSize: 18, fontWeight: 700, color: 'var(--fg)' }}>
            {r.homeGoals} - {r.awayGoals}
          </a>
        ) : (
          <span className="muted">vs</span>
        )}
      </td>
      <td style={{ width: '44%' }}>
        <TeamLink team={game.teams[fixture.awayId]} />
      </td>
    </tr>
  );
}
