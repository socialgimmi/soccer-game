import type { GameState } from '../../engine/types';
import { ArrowDown, ArrowUp, GraduationCap, Sprout, UserMinus } from 'lucide-react';
import { useState } from 'react';
import { FINANCE, TRAINING, YOUTH } from '../../engine/config';
import { upgradeYouth, youthUpgradeCost } from '../../engine/finance/finance';
import { squadOf, youthOf } from '../../engine/league/game';
import { ageOf, playerOvr } from '../../engine/ratings';
import { TRAINING_FOCUSES, type Player, type TrainingFocus } from '../../engine/types';
import { demoteToAcademy, promoteToFirstTeam, releaseYouth, setTrainingFocus } from '../../engine/youth/academy';
import { useGame, useGameStore } from '../../store/gameStore';
import { LevelDots, Ovr, RoleBadge } from '../components/Badges';
import { Crest } from '../components/Crest';
import { PlayerCell } from '../components/Links';
import { Card, PageHead, Stat } from '../components/Page';
import { PotentialCell } from '../components/RosterTable';
import { SortableTable, type Column } from '../components/SortableTable';
import { FOCUS_LABEL, money } from '../format';

export function YouthPage() {
  const game = useGame();
  const { mutate, notify } = useGameStore.getState();
  const userId = game.meta.userTeamId;
  const [teamId, setTeamId] = useState(userId);
  const team = game.teams[teamId];
  const mine = teamId === userId;
  const season = game.meta.season;
  const academy = youthOf(game, teamId);
  const level = team.finances.youthLevel;
  const upgradeCost = level < 5 ? youthUpgradeCost(team) : 0;
  const youngSeniors = mine ? squadOf(game, userId).filter((p) => ageOf(p, season) < YOUTH.graduationAge && !p.loan) : [];

  const act = async (fn: (g: GameState) => { ok: boolean; reason?: string }, okText: string) => {
    const r = await mutate((g) => fn(g));
    notify(r.ok ? okText : (r.reason ?? 'Operazione non riuscita.'), r.ok ? 'ok' : 'err');
  };

  const columns: Column<Player>[] = [
    { key: 'name', label: 'Giocatore', sort: (p) => p.lastName, render: (p) => <PlayerCell game={game} player={p} sub={<span>{ageOf(p, season)} anni</span>} /> },
    { key: 'role', label: 'Ruolo', sort: (p) => p.role, render: (p) => <RoleBadge role={p.role} /> },
    { key: 'ovr', label: 'OVR', numeric: true, sort: playerOvr, render: (p) => <Ovr value={playerOvr(p)} /> },
    { key: 'pot', label: 'Potenziale stimato', sort: (p) => p.potential, render: (p) => <PotentialCell game={game} p={p} /> },
  ];
  if (mine) {
    columns.push(
      {
        key: 'focus',
        label: 'Allenamento',
        render: (p) => (
          <select
            value={p.trainingFocus ?? (p.role === 'POR' ? 'portiere' : 'bilanciato')}
            onChange={(e) => void mutate((g) => setTrainingFocus(g, p.id, e.target.value as TrainingFocus))}
            aria-label={`Allenamento di ${p.lastName}`}
          >
            {TRAINING_FOCUSES.map((f) => (
              <option key={f} value={f}>
                {FOCUS_LABEL[f]}
              </option>
            ))}
          </select>
        ),
      },
      {
        key: 'act',
        label: '',
        render: (p) => (
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button className="btn-sm btn-primary" onClick={() => void act((g) => promoteToFirstTeam(g, p.id), `${p.lastName} promosso in prima squadra.`)}>
              <ArrowUp size={13} /> Promuovi
            </button>
            <button className="btn-sm btn-danger" onClick={() => confirm(`Svincolare ${p.firstName} ${p.lastName}?`) && void act((g) => releaseYouth(g, p.id), `${p.lastName} svincolato.`)}>
              <UserMinus size={13} />
            </button>
          </div>
        ),
      },
    );
  }

  return (
    <>
      <PageHead eyebrow="Settore giovanile" title={mine ? 'Il tuo vivaio' : `Vivaio · ${team.name}`}>
        <select value={teamId} onChange={(e) => setTeamId(Number(e.target.value))} aria-label="Squadra" data-testid="youth-team">
          {game.teams.map((t) => (
            <option key={t.id} value={t.id}>
              {t.id === userId ? `${t.name} (tu)` : t.name}
            </option>
          ))}
        </select>
      </PageHead>

      <div className="grid grid-3" style={{ marginBottom: 16 }}>
        <Card>
          <div className="row" style={{ gap: 14 }}>
            <Crest team={team} size={48} />
            <Stat label="Centro giovanile" value={<LevelDots level={level} />} delta={`Livello ${level} di 5`} />
          </div>
        </Card>
        <Card>
          <Stat label="Giovani in rosa" value={`${academy.length}/${YOUTH.squadMax}`} delta={`Escono dal vivaio a ${YOUTH.graduationAge} anni`} />
        </Card>
        <Card>
          <Stat label="Crescita in allenamento" value={`×${TRAINING.levelGrowth[level].toFixed(2)}`} delta={`Costo annuo ${money(FINANCE.youthCost[level])}`} />
        </Card>
      </div>

      {mine && (
        <div className="notice ok">
          <Sprout size={18} />
          <span>
            I giovani si allenano ogni {TRAINING.everyRounds} giornate. Un centro migliore li fa crescere più in fretta, porta talenti migliori ogni estate e rende più
            precise le stime degli osservatori. L'indirizzo di allenamento concentra la crescita su alcuni attributi: se combacia con il ruolo, l'OVR sale di più.
            {level < 5 && (
              <>
                {' '}
                <button
                  className="btn-sm btn-primary"
                  style={{ marginLeft: 6 }}
                  disabled={game.teams[userId].finances.cash < upgradeCost}
                  onClick={() => void act((g) => upgradeYouth(g, userId), `Centro giovanile al livello ${level + 1}.`)}
                  data-testid="upgrade-youth"
                >
                  <GraduationCap size={13} /> Potenzia a livello {level + 1} ({money(upgradeCost)})
                </button>
              </>
            )}
          </span>
        </div>
      )}

      <div className="card flush">
        {academy.length === 0 ? (
          <div className="empty">Nessun giovane nel vivaio. Ne arrivano di nuovi ogni estate.</div>
        ) : (
          <SortableTable rows={academy} columns={columns} rowKey={(p) => p.id} defaultSort={{ key: 'ovr', desc: true }} testId="academy" />
        )}
      </div>

      {mine && youngSeniors.length > 0 && (
        <div style={{ marginTop: 16 }}>
          <Card title="Giovani in prima squadra">
            <p className="muted small">I giocatori sotto i {YOUTH.graduationAge} anni possono tornare nel vivaio per allenarsi con la Primavera.</p>
            <div className="stack" style={{ gap: 8 }}>
              {youngSeniors.map((p) => (
                <div key={p.id} className="row">
                  <PlayerCell game={game} player={p} sub={<span>{ageOf(p, season)} anni</span>} />
                  <Ovr value={playerOvr(p)} />
                  <span className="spacer" />
                  <button className="btn-sm" onClick={() => void act((g) => demoteToAcademy(g, p.id), `${p.lastName} torna nel vivaio.`)}>
                    <ArrowDown size={13} /> Al vivaio
                  </button>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}
    </>
  );
}
