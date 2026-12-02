import type { Player, Team } from '../../engine/types';
import { fullName, shortName } from '../format';
import { href } from '../router';

export function TeamLink({ team, short }: { team: Team; short?: boolean }) {
  return (
    <a href={href(`/squadra/${team.id}`)} className="team-link">
      <span className="swatch" style={{ background: team.colors[0], borderColor: team.colors[1] }} />
      {short ? team.abbrev : team.name}
    </a>
  );
}

export function PlayerLink({ player, short }: { player: Player; short?: boolean }) {
  return <a href={href(`/giocatore/${player.id}`)}>{short ? shortName(player) : fullName(player)}</a>;
}
