import { squadOf } from '../../engine/league/game';
import { useGame } from '../../store/gameStore';
import { RosterTable } from '../components/RosterTable';

export function RosterPage() {
  const game = useGame();
  const team = game.teams[game.meta.userTeamId];
  return (
    <>
      <h1>Rosa · {team.name}</h1>
      <RosterTable game={game} players={squadOf(game, team.id)} />
    </>
  );
}
