import { useEffect, useMemo, useState } from 'react';
import { autoTactics } from '../../engine/ai/lineup';
import { generateWorld } from '../../engine/generator/world';
import { playerOvr } from '../../engine/ratings';
import { randomSeed } from '../../engine/rng';
import type { Player } from '../../engine/types';
import { useGameStore } from '../../store/gameStore';
import { downloadText, saveFileName } from '../download';
import { money } from '../format';
import { navigate } from '../router';
import { useTheme, type ThemeChoice } from '../theme';

function stars(x: number): string {
  const n = Math.max(1, Math.min(5, Math.round(x)));
  return '★'.repeat(n) + '☆'.repeat(5 - n);
}

export function Home() {
  const saves = useGameStore((s) => s.saves);
  const { refreshSaves, loadGame, deleteSave, startNewGame, exportSave, importSave } = useGameStore.getState();
  const [importMsg, setImportMsg] = useState<string | null>(null);

  const doExport = async (saveId: string) => {
    const out = await exportSave(saveId);
    if (out) downloadText(saveFileName(out.name), out.json);
  };
  const doImport = async (file: File | undefined) => {
    if (!file) return;
    try {
      await importSave(await file.text());
      setImportMsg(`Importato "${file.name}".`);
    } catch (e) {
      setImportMsg(`Importazione non riuscita: ${(e as Error).message}`);
    }
  };
  const [theme, setTheme] = useTheme();
  const [manager, setManager] = useState('');
  const [seed, setSeed] = useState(() => randomSeed());
  const [teamId, setTeamId] = useState<number | null>(null);
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    void refreshSaves();
  }, [refreshSaves]);

  // The world depends only on the seed: preview it to choose a team.
  const preview = useMemo(() => {
    const world = generateWorld(seed.trim() || 'vuoto');
    const rows = world.teams.map((t) => {
      const squad = Object.values(world.players).filter((p) => p.teamId === t.id);
      const lineup = autoTactics(squad, '4-4-2', true).lineup;
      const xi = lineup.map((id) => world.players[id!]).filter((p): p is Player => !!p);
      const ovr = xi.reduce((s, p) => s + playerOvr(p), 0) / xi.length;
      return { team: t, ovr, size: squad.length };
    });
    const ovrs = rows.map((r) => r.ovr);
    const min = Math.min(...ovrs);
    const max = Math.max(...ovrs);
    return rows
      .map((r) => ({ ...r, stars: 1 + (4 * (r.ovr - min)) / Math.max(1, max - min) }))
      .sort((a, b) => a.team.name.localeCompare(b.team.name));
  }, [seed]);

  const start = async () => {
    if (teamId === null) return;
    setStarting(true);
    await startNewGame({ seed: seed.trim() || randomSeed(), managerName: manager, userTeamId: teamId });
    navigate('/');
  };

  return (
    <main className="page home">
      <div className="home-head">
        <h1>Calcio GM</h1>
        <label className="theme-select">
          Tema{' '}
          <select value={theme} onChange={(e) => setTheme(e.target.value as ThemeChoice)} aria-label="Tema">
            <option value="system">Sistema</option>
            <option value="light">Chiaro</option>
            <option value="dark">Scuro</option>
          </select>
        </label>
      </div>
      <p className="muted">Gestisci un club di un campionato immaginario: rosa, formazione, stagioni.</p>

      <section>
        <div className="section-head">
          <h2>Partite salvate</h2>
          <label className="file-button">
            Importa da file JSON
            <input
              type="file"
              accept="application/json,.json"
              data-testid="import"
              onChange={(e) => {
                void doImport(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </label>
        </div>
        {importMsg && <p className="notice">{importMsg}</p>}
        {saves.length === 0 && <p className="muted">Nessun salvataggio in questo browser.</p>}
      </section>
      {saves.length > 0 && (
        <section>
          <table data-testid="saves">
            <thead>
              <tr>
                <th>Salvataggio</th>
                <th>Squadra</th>
                <th>Stagione</th>
                <th>Ultima modifica</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {saves.map((s) => (
                <tr key={s.saveId}>
                  <td>{s.saveName}</td>
                  <td>{s.teamName}</td>
                  <td>
                    {s.season} · {s.nextRound === null ? 'conclusa' : `giornata ${s.nextRound}`}
                  </td>
                  <td>{new Date(s.updatedAt).toLocaleString('it-IT')}</td>
                  <td className="row-actions">
                    <button
                      className="primary"
                      onClick={async () => {
                        await loadGame(s.saveId);
                        navigate('/');
                      }}
                    >
                      Carica
                    </button>
                    <button onClick={() => void doExport(s.saveId)}>Esporta</button>
                    <button
                      onClick={() => {
                        if (confirm(`Eliminare "${s.saveName}"?`)) void deleteSave(s.saveId);
                      }}
                    >
                      Elimina
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <section>
        <h2>Nuova partita</h2>
        <div className="form-row">
          <label>
            Nome dell'allenatore
            <input value={manager} onChange={(e) => setManager(e.target.value)} placeholder="Allenatore" maxLength={40} />
          </label>
          <label>
            Seed (opzionale)
            <span className="inline">
              <input value={seed} onChange={(e) => setSeed(e.target.value)} maxLength={40} data-testid="seed" />
              <button type="button" onClick={() => setSeed(randomSeed())} title="Nuovo seed casuale">
                ↻
              </button>
            </span>
          </label>
        </div>
        <p className="muted">Lo stesso seed genera sempre le stesse squadre e gli stessi giocatori. Scegli il tuo club:</p>
        <div className="table-wrap">
          <table data-testid="team-choice">
            <thead>
              <tr>
                <th />
                <th>Squadra</th>
                <th>Forza</th>
                <th className="num">Giocatori</th>
                <th className="num">Budget trasferimenti</th>
                <th className="num">Monte ingaggi</th>
              </tr>
            </thead>
            <tbody>
              {preview.map(({ team, stars: st, size }) => (
                <tr
                  key={team.id}
                  className={`clickable ${teamId === team.id ? 'selected' : ''}`}
                  onClick={() => setTeamId(team.id)}
                >
                  <td>
                    <input
                      type="radio"
                      name="team"
                      checked={teamId === team.id}
                      onChange={() => setTeamId(team.id)}
                      aria-label={team.name}
                    />
                  </td>
                  <td>
                    <span className="swatch" style={{ background: team.colors[0], borderColor: team.colors[1] }} />
                    {team.name}
                  </td>
                  <td className="stars" title={`${st.toFixed(1)} / 5`}>
                    {stars(st)}
                  </td>
                  <td className="num">{size}</td>
                  <td className="num">{money(team.finances.transferBudget)}</td>
                  <td className="num">{money(team.finances.wageBudget)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>
          <button className="primary big" disabled={teamId === null || starting} onClick={() => void start()}>
            {starting ? 'Creazione…' : 'Inizia la stagione'}
          </button>
        </p>
      </section>
    </main>
  );
}
