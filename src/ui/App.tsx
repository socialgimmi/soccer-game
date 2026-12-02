import { useMemo } from 'react';
import { generateWorld, playerOvr } from '../engine';

/** Temporary page (Tappa 1): shows the generated league. Replaced in Tappa 4. */
export function App() {
  const world = useMemo(() => generateWorld('anteprima'), []);
  const rows = world.teams.map((t) => {
    const squad = Object.values(world.players).filter((p) => p.teamId === t.id);
    const best = squad.map(playerOvr).sort((a, b) => b - a).slice(0, 11);
    return { t, size: squad.length, avg: Math.round(best.reduce((a, b) => a + b, 0) / best.length) };
  });
  return (
    <main className="page">
      <h1>Calcio GM — anteprima generatore</h1>
      <table>
        <thead>
          <tr><th>Squadra</th><th>Sigla</th><th>Giocatori</th><th>OVR top 11</th><th>Reputazione</th></tr>
        </thead>
        <tbody>
          {rows.map(({ t, size, avg }) => (
            <tr key={t.id}>
              <td><span className="swatch" style={{ background: t.colors[0], borderColor: t.colors[1] }} />{t.name}</td>
              <td>{t.abbrev}</td><td>{size}</td><td>{avg}</td><td>{t.reputation}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}
