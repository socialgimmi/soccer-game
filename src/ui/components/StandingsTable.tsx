import type { GameState, StandingRow } from '../../engine/types';
import { FormChips } from './FormChips';
import { TeamLink } from './Links';

interface Props {
  game: GameState;
  table: StandingRow[];
  /** Show only these positions (0-based indices), e.g. around the user team. */
  only?: number[];
  compact?: boolean;
}

export function StandingsTable({ game, table, only, compact }: Props) {
  const userId = game.meta.userTeamId;
  const rows = table.map((r, i) => ({ r, pos: i + 1 })).filter((_, i) => !only || only.includes(i));
  return (
    <div className="table-wrap">
      <table data-testid="standings">
        <thead>
          <tr>
            <th className="num">#</th>
            <th>Squadra</th>
            <th className="num" title="Giocate">G</th>
            {!compact && (
              <>
                <th className="num" title="Vinte">V</th>
                <th className="num" title="Pareggiate">N</th>
                <th className="num" title="Perse">P</th>
                <th className="num" title="Gol fatti">GF</th>
                <th className="num" title="Gol subiti">GS</th>
              </>
            )}
            <th className="num" title="Differenza reti">DR</th>
            <th className="num" title="Punti">Pt</th>
            {!compact && <th>Forma</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ r, pos }) => (
            <tr key={r.teamId} className={r.teamId === userId ? 'user-row' : undefined}>
              <td className="num">{pos}</td>
              <td>
                <TeamLink team={game.teams[r.teamId]} />
              </td>
              <td className="num">{r.played}</td>
              {!compact && (
                <>
                  <td className="num">{r.won}</td>
                  <td className="num">{r.drawn}</td>
                  <td className="num">{r.lost}</td>
                  <td className="num">{r.goalsFor}</td>
                  <td className="num">{r.goalsAgainst}</td>
                </>
              )}
              <td className="num">{r.goalsFor - r.goalsAgainst > 0 ? '+' : ''}{r.goalsFor - r.goalsAgainst}</td>
              <td className="num">
                <b>{r.points}</b>
              </td>
              {!compact && (
                <td>
                  <FormChips form={r.form} />
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
