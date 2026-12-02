import { useState } from 'react';
import type { NewsKind } from '../../engine/types';
import { useGame } from '../../store/gameStore';
import { PlayerLink, TeamLink } from '../components/Links';

const KIND_LABEL: Record<NewsKind, string> = {
  award: '🏆',
  retirement: '👋',
  transfer: '⇄',
  contract: '✍',
  youth: '🌱',
  progression: '📈',
  info: 'ℹ',
};

export function NewsPage() {
  const game = useGame();
  const userId = game.meta.userTeamId;
  const seasons = [...new Set(game.news.map((n) => n.season))].sort((a, b) => b - a);
  const [season, setSeason] = useState(seasons[0] ?? game.meta.season);
  const [mineOnly, setMineOnly] = useState(false);
  const last = game.history.at(-1);
  const items = game.news
    .filter((n) => n.season === season && (!mineOnly || n.teamIds?.includes(userId) || n.kind === 'award'))
    .reverse();

  return (
    <>
      <h1>Notizie</h1>
      {last && (
        <section className="card awards" data-testid="awards">
          <h2>
            Stagione {last.season}/{String(last.season + 1).slice(2)}
          </h2>
          <p>
            🏆 Campione: <TeamLink team={game.teams[last.awards.championId]} />
            {last.awards.topScorer && (
              <>
                <br />⚽ Capocannoniere: <PlayerLink player={game.players[last.awards.topScorer.playerId]} /> (
                {last.awards.topScorer.goals} gol)
              </>
            )}
            {last.awards.bestPlayer && (
              <>
                <br />⭐ Miglior giocatore: <PlayerLink player={game.players[last.awards.bestPlayer.playerId]} />
              </>
            )}
            <br />
            La tua squadra: {last.table.findIndex((r) => r.teamId === last.userTeamId) + 1}° posto
          </p>
        </section>
      )}
      <div className="toolbar">
        <select value={season} onChange={(e) => setSeason(Number(e.target.value))} aria-label="Stagione">
          {(seasons.length ? seasons : [game.meta.season]).map((s) => (
            <option key={s} value={s}>
              {s}/{String(s + 1).slice(2)}
            </option>
          ))}
        </select>
        <label>
          <input type="checkbox" checked={mineOnly} onChange={(e) => setMineOnly(e.target.checked)} /> Solo la mia squadra
        </label>
      </div>
      {items.length === 0 ? (
        <p className="muted">Nessuna notizia.</p>
      ) : (
        <ul className="events" data-testid="news">
          {items.map((n, i) => (
            <li key={i} className={n.teamIds?.includes(userId) ? 'ev-goal' : undefined}>
              <span className="ev-icon">{KIND_LABEL[n.kind]}</span>
              <span>
                {n.text}
                {n.playerIds?.[0] !== undefined && game.players[n.playerIds[0]] && (
                  <>
                    {' '}
                    · <PlayerLink player={game.players[n.playerIds[0]]} short />
                  </>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
