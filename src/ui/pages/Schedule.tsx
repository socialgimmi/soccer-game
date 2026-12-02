import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { nextRound, seasonFixtures, totalRounds } from '../../engine/league/round';
import { useGame } from '../../store/gameStore';
import { FixtureRow } from '../components/FixtureRow';
import { PageHead } from '../components/Page';

export function Schedule() {
  const game = useGame();
  const rounds = totalRounds(game);
  const [round, setRound] = useState(() => nextRound(game) ?? Math.max(1, rounds));
  const [mineOnly, setMineOnly] = useState(false);
  const user = game.meta.userTeamId;
  const fixtures = seasonFixtures(game).filter((f) => (mineOnly ? f.homeId === user || f.awayId === user : f.round === round));

  return (
    <>
      <PageHead eyebrow="Campionato" title="Calendario">
        <div className="toolbar" style={{ margin: 0 }}>
          <label className="row small">
            <input type="checkbox" checked={mineOnly} onChange={(e) => setMineOnly(e.target.checked)} /> Solo la mia squadra
          </label>
          {!mineOnly && rounds > 0 && (
            <>
              <button className="icon-btn" disabled={round <= 1} onClick={() => setRound(round - 1)} aria-label="Giornata precedente">
                <ChevronLeft size={16} />
              </button>
              <select value={round} onChange={(e) => setRound(Number(e.target.value))} aria-label="Giornata">
                {Array.from({ length: rounds }, (_, i) => (
                  <option key={i + 1} value={i + 1}>
                    Giornata {i + 1}
                    {i + 1 === rounds / 2 + 1 ? ' (ritorno)' : ''}
                  </option>
                ))}
              </select>
              <button className="icon-btn" disabled={round >= rounds} onClick={() => setRound(round + 1)} aria-label="Giornata successiva">
                <ChevronRight size={16} />
              </button>
            </>
          )}
        </div>
      </PageHead>
      {fixtures.length === 0 ? (
        <div className="card empty">Il calendario della nuova stagione sarà pronto quando inizierà il campionato.</div>
      ) : (
        <div className="card flush">
          <div className="table-wrap">
            <table data-testid="fixtures">
              <tbody>
                {fixtures.map((f) => (
                  <FixtureRow key={f.id} game={game} fixture={f} showRound={mineOnly} />
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  );
}
