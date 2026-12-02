import { useEffect, useMemo, useState } from 'react';
import type { GameState, MatchEvent, MatchResult, PlayerMatchLine } from '../../engine/types';
import { useGame } from '../../store/gameStore';
import { PlayerLink, TeamLink } from '../components/Links';
import { minuteLabel } from '../format';

const ICON: Record<MatchEvent['type'], string> = {
  goal: '⚽',
  penaltyGoal: '⚽',
  ownGoal: '⚽',
  shotSaved: '🧤',
  shotWide: '↗',
  shotBlocked: '⛔',
  yellow: '🟨',
  red: '🟥',
  injury: '✚',
  sub: '⇄',
};

const SHOT_TYPES = new Set<MatchEvent['type']>(['goal', 'penaltyGoal', 'shotSaved', 'shotWide', 'shotBlocked']);
const ON_TARGET = new Set<MatchEvent['type']>(['goal', 'penaltyGoal', 'shotSaved']);
const GOAL_TYPES = new Set<MatchEvent['type']>(['goal', 'penaltyGoal', 'ownGoal']);

function describe(game: GameState, e: MatchEvent) {
  const p = game.players[e.playerId];
  const o = e.otherPlayerId !== undefined ? game.players[e.otherPlayerId] : undefined;
  const name = p ? <PlayerLink player={p} short /> : '?';
  const other = o ? <PlayerLink player={o} short /> : null;
  switch (e.type) {
    case 'goal':
      return (
        <>
          <b>GOL!</b> {name}
          {other && <span className="muted"> (assist {other})</span>}
        </>
      );
    case 'penaltyGoal':
      return (
        <>
          <b>GOL su rigore!</b> {name}
        </>
      );
    case 'ownGoal':
      return (
        <>
          <b>Autogol</b> di {name}
        </>
      );
    case 'shotSaved':
      return <>Tiro di {name}, parato</>;
    case 'shotWide':
      return <>Tiro di {name}, fuori</>;
    case 'shotBlocked':
      return <>Tiro di {name}, murato</>;
    case 'yellow':
      return <>Ammonito {name}</>;
    case 'red':
      return (
        <>
          Espulso {name}
          {e.secondYellow ? ' (doppia ammonizione)' : ''}
        </>
      );
    case 'injury':
      return (
        <>
          Infortunio per {name}
          {e.injury && <span className="muted"> ({e.injury.type}, {e.injury.matchesRemaining} giornate)</span>}
        </>
      );
    case 'sub':
      return (
        <>
          Cambio: esce {name}, entra {other}
        </>
      );
  }
}

/** Ordered list of clock ticks: 1..45, 45+1.., 46..90, 90+1.. */
function buildTicks(events: MatchEvent[]): { minute: number; added?: number }[] {
  const maxAdded = (m: number) => Math.max(0, ...events.filter((e) => e.minute === m && e.added).map((e) => e.added!));
  const ticks: { minute: number; added?: number }[] = [];
  for (let m = 1; m <= 45; m++) ticks.push({ minute: m });
  for (let a = 1; a <= maxAdded(45); a++) ticks.push({ minute: 45, added: a });
  for (let m = 46; m <= 90; m++) ticks.push({ minute: m });
  for (let a = 1; a <= Math.max(maxAdded(90), 2); a++) ticks.push({ minute: 90, added: a });
  return ticks;
}

const key = (e: { minute: number; added?: number }) => e.minute * 100 + (e.added ?? 0);

export function MatchView({ fixtureId, live }: { fixtureId: number; live: boolean }) {
  const game = useGame();
  const fixture = game.fixtures.find((f) => f.id === fixtureId);
  const result = game.results[fixtureId];
  if (!fixture) return <p>Partita non trovata.</p>;
  if (!result) {
    return (
      <>
        <h1>
          <TeamLink team={game.teams[fixture.homeId]} /> - <TeamLink team={game.teams[fixture.awayId]} />
        </h1>
        <p>
          {fixture.result
            ? `Risultato finale ${fixture.result.homeGoals} - ${fixture.result.awayGoals}. Resoconto non più disponibile.`
            : 'Partita non ancora giocata.'}
        </p>
      </>
    );
  }
  return <Replay game={game} result={result} live={live} />;
}

function Replay({ game, result, live }: { game: GameState; result: MatchResult; live: boolean }) {
  const ticks = useMemo(() => buildTicks(result.events), [result]);
  const [tick, setTick] = useState(live ? 0 : ticks.length);
  const [speed, setSpeed] = useState(1);
  const [paused, setPaused] = useState(false);
  const finished = tick >= ticks.length;

  useEffect(() => {
    if (finished || paused) return;
    const id = setTimeout(() => setTick((t) => t + 1), 250 / speed);
    return () => clearTimeout(id);
  }, [tick, finished, paused, speed]);

  const now = finished ? Infinity : key(ticks[Math.max(0, tick - 1)]);
  const shown = result.events.filter((e) => key(e) <= now);
  const home = game.teams[result.homeId];
  const away = game.teams[result.awayId];
  const score = [0, 1].map((s) => shown.filter((e) => GOAL_TYPES.has(e.type) && e.teamId === (s ? away.id : home.id)).length);
  const count = (teamId: number, set: Set<MatchEvent['type']>) => shown.filter((e) => e.teamId === teamId && set.has(e.type)).length;
  const clock = finished ? 'Finale' : tick === 0 ? "0'" : minuteLabel(ticks[tick - 1]);

  return (
    <>
      <div className="scoreboard" data-testid="scoreboard">
        <div className="sb-team">
          <TeamLink team={home} />
        </div>
        <div className="sb-score" data-testid="live-score">
          {score[0]} - {score[1]}
        </div>
        <div className="sb-team">
          <TeamLink team={away} />
        </div>
        <div className="sb-clock">{clock}</div>
      </div>
      <p className="muted center">Giornata {result.round}</p>
      {!finished && (
        <div className="toolbar center">
          <button onClick={() => setPaused(!paused)}>{paused ? '▶ Riprendi' : '⏸ Pausa'}</button>
          {[1, 3, 10].map((s) => (
            <button key={s} className={speed === s ? 'active' : ''} onClick={() => setSpeed(s)}>
              ×{s}
            </button>
          ))}
          <button className="primary" onClick={() => setTick(ticks.length)}>
            Vai alla fine
          </button>
        </div>
      )}

      <table className="match-stats">
        <tbody>
          <tr>
            <td className="num">{count(home.id, SHOT_TYPES)}</td>
            <th>Tiri</th>
            <td className="num">{count(away.id, SHOT_TYPES)}</td>
          </tr>
          <tr>
            <td className="num">{count(home.id, ON_TARGET)}</td>
            <th>Tiri in porta</th>
            <td className="num">{count(away.id, ON_TARGET)}</td>
          </tr>
          {finished && (
            <tr>
              <td className="num">{result.home.possession}%</td>
              <th>Possesso</th>
              <td className="num">{result.away.possession}%</td>
            </tr>
          )}
          <tr>
            <td className="num">{count(home.id, new Set(['yellow']))}</td>
            <th>Ammonizioni</th>
            <td className="num">{count(away.id, new Set(['yellow']))}</td>
          </tr>
          <tr>
            <td className="num">{count(home.id, new Set(['red']))}</td>
            <th>Espulsioni</th>
            <td className="num">{count(away.id, new Set(['red']))}</td>
          </tr>
        </tbody>
      </table>

      <h2>Cronaca</h2>
      <ul className="events" data-testid="events">
        {[...shown].reverse().map((e, i) => (
          <li key={shown.length - i} className={`ev ev-${e.type} ${e.teamId === home.id ? 'ev-home' : 'ev-away'}`}>
            <span className="ev-min">{minuteLabel(e)}</span>
            <span className="ev-icon">{ICON[e.type]}</span>
            <span className="ev-team">{game.teams[e.teamId].abbrev}</span>
            <span>{describe(game, e)}</span>
            {e.score && GOAL_TYPES.has(e.type) && (
              <span className="ev-score">
                {e.score[0]}-{e.score[1]}
              </span>
            )}
          </li>
        ))}
        {shown.length === 0 && <li className="muted">Fischio d'inizio…</li>}
      </ul>

      {finished && (
        <div className="grid two">
          {[home, away].map((t) => (
            <section key={t.id}>
              <h2>{t.name}</h2>
              <LinesTable game={game} lines={result.players.filter((l) => l.teamId === t.id)} />
            </section>
          ))}
        </div>
      )}
    </>
  );
}

function LinesTable({ game, lines }: { game: GameState; lines: PlayerMatchLine[] }) {
  return (
    <table className="compact-table">
      <thead>
        <tr>
          <th>Ruolo</th>
          <th>Giocatore</th>
          <th className="num">Min</th>
          <th className="num">Gol</th>
          <th className="num">Ass.</th>
          <th className="num">Voto</th>
        </tr>
      </thead>
      <tbody>
        {lines.map((l) => {
          const p = game.players[l.playerId];
          return (
            <tr key={l.playerId} className={l.started ? undefined : 'muted'}>
              <td>
                <span className={`role role-${l.role}`}>{l.role}</span>
              </td>
              <td>
                {p ? <PlayerLink player={p} /> : '?'}
                {l.yellow > 0 && ' 🟨'}
                {l.red > 0 && ' 🟥'}
                {!l.started && <span className="small"> (sub)</span>}
              </td>
              <td className="num">{l.minutes}</td>
              <td className="num">{l.goals || ''}</td>
              <td className="num">{l.assists || ''}</td>
              <td className="num">
                <b>{l.rating.toFixed(1)}</b>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
