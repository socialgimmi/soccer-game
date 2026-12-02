import { useMemo, useState } from 'react';
import { Rng, generateWorld, matchTactics, playerOvr, sideFromTactics, simulateMatch, type MatchEvent } from '../engine';

const world = generateWorld('anteprima');

/** Temporary page (Tappe 1-2): generated league + a test match. Replaced in Tappa 4. */
export function App() {
  const [homeId, setHomeId] = useState(0);
  const [awayId, setAwayId] = useState(1);
  const [matchNo, setMatchNo] = useState(1);

  const rows = world.teams.map((t) => {
    const squad = Object.values(world.players).filter((p) => p.teamId === t.id);
    const best = squad.map(playerOvr).sort((a, b) => b - a).slice(0, 11);
    return { t, size: squad.length, avg: Math.round(best.reduce((a, b) => a + b, 0) / best.length) };
  });

  const match = useMemo(() => {
    const prep = (id: number) => {
      const squad = Object.values(world.players).filter((p) => p.teamId === id);
      return sideFromTactics(id, matchTactics(world.teams[id], squad, false), world.players);
    };
    const home = prep(homeId);
    const away = prep(awayId);
    const result = simulateMatch(home, away, Rng.fromSeed(`prova-${matchNo}`), {
      fixtureId: matchNo,
      competitionId: 'prova',
      season: world.season,
      round: 1,
    });
    return { result, homeFormation: home.formation, awayFormation: away.formation };
  }, [homeId, awayId, matchNo]);

  const name = (id: number) => {
    const p = world.players[id];
    return p ? `${p.firstName[0]}. ${p.lastName}` : '?';
  };
  const describe = (e: MatchEvent) => {
    switch (e.type) {
      case 'goal':
        return `GOL ${name(e.playerId)}${e.otherPlayerId ? ` (assist ${name(e.otherPlayerId)})` : ''}`;
      case 'penaltyGoal':
        return `GOL su rigore ${name(e.playerId)}`;
      case 'ownGoal':
        return `Autogol ${name(e.playerId)}`;
      case 'yellow':
        return `Ammonito ${name(e.playerId)}`;
      case 'red':
        return `Espulso ${name(e.playerId)}${e.secondYellow ? ' (doppia ammonizione)' : ''}`;
      case 'injury':
        return `Infortunio ${name(e.playerId)}: ${e.injury?.type} (${e.injury?.matchesRemaining} giornate)`;
      case 'sub':
        return `Cambio: esce ${name(e.playerId)}, entra ${name(e.otherPlayerId!)}`;
      default:
        return null;
    }
  };
  const r = match.result;

  return (
    <main className="page">
      <h1>Calcio GM — anteprima motore</h1>

      <h2>Partita di prova</h2>
      <p>
        <select value={homeId} onChange={(e) => setHomeId(Number(e.target.value))}>
          {world.teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>{' '}
        vs{' '}
        <select value={awayId} onChange={(e) => setAwayId(Number(e.target.value))}>
          {world.teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>{' '}
        <button onClick={() => setMatchNo((n) => n + 1)}>Rigioca</button>
      </p>
      <p className="score" data-testid="score">
        {world.teams[r.homeId].name} {r.homeGoals} - {r.awayGoals} {world.teams[r.awayId].name}
      </p>
      <p className="muted">
        Moduli {match.homeFormation} / {match.awayFormation} · Possesso {r.home.possession}% - {r.away.possession}% · Tiri{' '}
        {r.home.shots} ({r.home.shotsOnTarget}) - {r.away.shots} ({r.away.shotsOnTarget})
      </p>
      <ul className="events">
        {r.events.map((e, i) => {
          const text = describe(e);
          if (!text) return null;
          return (
            <li key={i}>
              <b>{e.minute}{e.added ? `+${e.added}` : ''}'</b> [{world.teams[e.teamId].abbrev}] {text}
            </li>
          );
        })}
      </ul>

      <h2>Squadre generate</h2>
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
