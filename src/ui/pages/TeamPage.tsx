import { LEAGUE } from '../../engine/config';
import { squadOf } from '../../engine/league/game';
import { seasonFixtures } from '../../engine/league/round';
import { computeStandings } from '../../engine/league/standings';
import { useGame } from '../../store/gameStore';
import { FixtureRow } from '../components/FixtureRow';
import { FormChips } from '../components/FormChips';
import { RosterTable } from '../components/RosterTable';
import { money } from '../format';

export function TeamPage({ teamId }: { teamId: number }) {
  const game = useGame();
  const team = game.teams.find((t) => t.id === teamId);
  if (!team) return <p>Squadra non trovata.</p>;
  const table = computeStandings(game.teams, game.fixtures, LEAGUE.competitionId, game.meta.season);
  const pos = table.findIndex((r) => r.teamId === team.id);
  const row = table[pos];
  const squad = squadOf(game, team.id);
  const payroll = squad.reduce((s, p) => s + p.contract.salary, 0);
  const fixtures = seasonFixtures(game).filter((f) => f.homeId === team.id || f.awayId === team.id);
  const history = game.history
    .map((h) => ({ season: h.season, pos: h.table.findIndex((r) => r.teamId === team.id) + 1, row: h.table.find((r) => r.teamId === team.id) }))
    .filter((h) => h.row);

  return (
    <>
      <h1 className="team-title">
        <span className="swatch big" style={{ background: team.colors[0], borderColor: team.colors[1] }} />
        {team.name}
        {team.id === game.meta.userTeamId && <span className="badge">La tua squadra</span>}
      </h1>
      <p className="muted">
        {pos + 1}° posto · {row?.points ?? 0} punti · Modulo {team.tactics.formation} · Reputazione {team.reputation}
        {row && row.form.length > 0 && (
          <>
            {' '}
            · Forma <FormChips form={row.form} />
          </>
        )}
      </p>
      <p className="muted">
        Budget trasferimenti {money(team.finances.transferBudget)} · Monte ingaggi {money(payroll)} /{' '}
        {money(team.finances.wageBudget)}
      </p>
      <h2>Rosa</h2>
      <RosterTable game={game} players={squad} />
      <h2>Partite della stagione</h2>
      <div className="table-wrap">
        <table className="fixtures">
          <tbody>
            {fixtures.map((f) => (
              <FixtureRow key={f.id} game={game} fixture={f} showRound />
            ))}
          </tbody>
        </table>
      </div>
      {history.length > 0 && (
        <>
          <h2>Stagioni precedenti</h2>
          <table>
            <thead>
              <tr>
                <th>Stagione</th>
                <th className="num">Pos.</th>
                <th className="num">Pt</th>
                <th className="num">GF</th>
                <th className="num">GS</th>
              </tr>
            </thead>
            <tbody>
              {history.map((h) => (
                <tr key={h.season}>
                  <td>
                    {h.season}/{String(h.season + 1).slice(2)}
                  </td>
                  <td className="num">{h.pos}</td>
                  <td className="num">{h.row!.points}</td>
                  <td className="num">{h.row!.goalsFor}</td>
                  <td className="num">{h.row!.goalsAgainst}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </>
  );
}
