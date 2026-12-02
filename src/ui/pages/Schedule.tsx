import { useState } from 'react';
import { nextRound, seasonFixtures, totalRounds } from '../../engine/league/round';
import { useGame } from '../../store/gameStore';
import { FixtureRow } from '../components/FixtureRow';

export function Schedule() {
  const game = useGame();
  const rounds = totalRounds(game);
  const [round, setRound] = useState(() => nextRound(game) ?? rounds);
  const [mineOnly, setMineOnly] = useState(false);
  const user = game.meta.userTeamId;
  const fixtures = seasonFixtures(game).filter((f) =>
    mineOnly ? f.homeId === user || f.awayId === user : f.round === round,
  );

  return (
    <>
      <h1>Calendario</h1>
      <div className="toolbar">
        <label>
          <input type="checkbox" checked={mineOnly} onChange={(e) => setMineOnly(e.target.checked)} /> Solo la mia squadra
        </label>
        {!mineOnly && (
          <>
            <button disabled={round <= 1} onClick={() => setRound(round - 1)} aria-label="Giornata precedente">
              ◀
            </button>
            <select value={round} onChange={(e) => setRound(Number(e.target.value))} aria-label="Giornata">
              {Array.from({ length: rounds }, (_, i) => (
                <option key={i + 1} value={i + 1}>
                  Giornata {i + 1} {i + 1 === rounds / 2 + 1 ? '(ritorno)' : ''}
                </option>
              ))}
            </select>
            <button disabled={round >= rounds} onClick={() => setRound(round + 1)} aria-label="Giornata successiva">
              ▶
            </button>
          </>
        )}
      </div>
      <div className="table-wrap">
        <table className="fixtures" data-testid="fixtures">
          <tbody>
            {fixtures.map((f) => (
              <FixtureRow key={f.id} game={game} fixture={f} showRound={mineOnly} />
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
