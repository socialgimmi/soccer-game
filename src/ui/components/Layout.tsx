import type { ReactNode } from 'react';
import { LEAGUE } from '../../engine/config';
import { nextRound, seasonFixtures, totalRounds } from '../../engine/league/round';
import { expiringPlayers } from '../../engine/market/contracts';
import { finishSeason, startSeason } from '../../engine/season/offseason';
import { useGame, useGameStore } from '../../store/gameStore';
import { href, navigate, useRoute } from '../router';
import { useTheme, type ThemeChoice } from '../theme';
import { downloadText, saveFileName } from '../download';

const NAV: { path: string; label: string }[] = [
  { path: '', label: 'Panoramica' },
  { path: 'classifica', label: 'Classifica' },
  { path: 'calendario', label: 'Calendario' },
  { path: 'rosa', label: 'Rosa' },
  { path: 'formazione', label: 'Formazione' },
  { path: 'statistiche', label: 'Statistiche' },
  { path: 'mercato', label: 'Mercato' },
  { path: 'contratti', label: 'Contratti' },
  { path: 'notizie', label: 'Notizie' },
  { path: 'storico', label: 'Storico' },
];

export function Layout({ children }: { children: ReactNode }) {
  const game = useGame();
  const busy = useGameStore((s) => s.busy);
  const error = useGameStore((s) => s.error);
  const { playNextRound, playToEnd, closeGame, mutate, saveCopy, exportSave } = useGameStore.getState();
  const [theme, setTheme] = useTheme();
  const route = useRoute();
  const team = game.teams[game.meta.userTeamId];
  const round = nextRound(game);
  const rounds = totalRounds(game);
  const phase = game.meta.phase;
  const seasonLabel = (s: number) => `${s}/${String(s + 1).slice(2)}`;

  const endSeason = async () => {
    await mutate((g) => finishSeason(g));
    navigate('/notizie');
  };
  const beginSeason = async () => {
    const leaving = expiringPlayers(game, team.id);
    if (
      leaving.length > 0 &&
      !confirm(`${leaving.length} giocatori con il contratto scaduto lasceranno la squadra (vedi Contratti). Iniziare la stagione?`)
    ) {
      return;
    }
    await mutate((g) => startSeason(g));
    navigate('/');
  };
  const doExport = async () => {
    const out = await exportSave();
    if (out) downloadText(saveFileName(out.name), out.json);
  };
  const copy = async () => {
    const name = prompt('Nome della copia del salvataggio:', `${game.meta.saveName} (copia)`);
    if (name) await saveCopy(name);
  };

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
            · Stagione {seasonLabel(game.meta.season)} ·{' '}
            {phase === 'offseason'
              ? 'Pausa estiva: rinnovi e mercato'
              : round === null
                ? 'Campionato concluso'
                : `Giornata ${round} di ${rounds}`}
          </span>
        </div>
        <div className="actions">
          {phase === 'regular' && (
            <>
              <button className="primary" disabled={!!busy || round === null} onClick={() => void playNextRound()}>
                Simula prossima giornata
              </button>
              <button disabled={!!busy || round === null} onClick={() => void watchMatch()}>
                Guarda la partita
              </button>
              <button disabled={!!busy || round === null} onClick={() => void playToEnd()}>
                Simula fino a fine stagione
              </button>
            </>
          )}
          {phase === 'seasonOver' && (
            <button className="primary" disabled={!!busy} onClick={() => void endSeason()}>
              Concludi la stagione
            </button>
          )}
          {phase === 'offseason' && (
            <button className="primary" disabled={!!busy} onClick={() => void beginSeason()}>
              Inizia la stagione {seasonLabel(game.meta.season)}
            </button>
          )}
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
        <button className="link" onClick={() => void doExport()} title="Scarica questa partita come file JSON">
          Esporta
        </button>
        <button className="link" onClick={() => void copy()} title="Crea un nuovo slot con una copia di questa partita">
          Salva copia
        </button>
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
