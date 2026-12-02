import type { ReactNode } from 'react';
import { LEAGUE } from '../../engine/config';
import { nextRound, seasonFixtures, totalRounds } from '../../engine/league/round';
import { useGame, useGameStore } from '../../store/gameStore';
import { href, navigate, useRoute } from '../router';
import { useTheme, type ThemeChoice } from '../theme';

const NAV: { path: string; label: string }[] = [
  { path: '', label: 'Panoramica' },
  { path: 'classifica', label: 'Classifica' },
  { path: 'calendario', label: 'Calendario' },
  { path: 'rosa', label: 'Rosa' },
  { path: 'formazione', label: 'Formazione' },
  { path: 'statistiche', label: 'Statistiche' },
];

export function Layout({ children }: { children: ReactNode }) {
  const game = useGame();
  const busy = useGameStore((s) => s.busy);
  const error = useGameStore((s) => s.error);
  const { playNextRound, playToEnd, closeGame } = useGameStore.getState();
  const [theme, setTheme] = useTheme();
  const route = useRoute();
  const team = game.teams[game.meta.userTeamId];
  const round = nextRound(game);
  const rounds = totalRounds(game);

  const watchMatch = async () => {
    const played = await playNextRound();
    if (played === null) return;
    const f = seasonFixtures(game).find(
      (x) => x.round === played && (x.homeId === team.id || x.awayId === team.id) && x.competitionId === LEAGUE.competitionId,
    );
    if (f) navigate(`/partita/${f.id}/live`);
  };

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <a href={href('/')}>Calcio GM</a>
        </div>
        <div className="status">
          <span className="swatch" style={{ background: team.colors[0], borderColor: team.colors[1] }} />
          <b>{team.name}</b>
          <span className="muted">
            {' '}
            · Stagione {game.meta.season}/{String(game.meta.season + 1).slice(2)} ·{' '}
            {round === null ? 'Stagione conclusa' : `Giornata ${round} di ${rounds}`}
          </span>
        </div>
        <div className="actions">
          <button className="primary" disabled={!!busy || round === null} onClick={() => void playNextRound()}>
            Simula prossima giornata
          </button>
          <button disabled={!!busy || round === null} onClick={() => void watchMatch()}>
            Guarda la partita
          </button>
          <button disabled={!!busy || round === null} onClick={() => void playToEnd()}>
            Simula fino a fine stagione
          </button>
        </div>
      </header>
      <nav className="nav">
        {NAV.map((n) => (
          <a key={n.path} href={href(`/${n.path}`)} className={(route[0] ?? '') === n.path ? 'active' : ''}>
            {n.label}
          </a>
        ))}
        <span className="spacer" />
        <label className="theme-select">
          Tema{' '}
          <select value={theme} onChange={(e) => setTheme(e.target.value as ThemeChoice)} aria-label="Tema">
            <option value="system">Sistema</option>
            <option value="light">Chiaro</option>
            <option value="dark">Scuro</option>
          </select>
        </label>
        <button className="link" onClick={closeGame}>
          Menu principale
        </button>
      </nav>
      {error && <div className="error">{error}</div>}
      {busy && (
        <div className="busy" role="status">
          {busy.label}
          {busy.progress !== undefined && (
            <div className="progress">
              <div style={{ width: `${Math.round(busy.progress * 100)}%` }} />
            </div>
          )}
        </div>
      )}
      <main className="page">{children}</main>
    </div>
  );
}
