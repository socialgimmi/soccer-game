import { it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement as h } from 'react';
import { generateWorld } from '../engine/generator/world';
import { REGIONS } from '../engine/generator/regions';
import { Face } from '../ui/components/Face';
import { Crest } from '../ui/components/Crest';
import { Flag } from '../ui/components/Flag';
it('art', () => {
  const w = generateWorld('arte');
  const players = Object.values(w.players).slice(0, 60);
  const faces = players.map(p => { const t = p.teamId !== null ? w.teams[p.teamId] : null; return h('div', { key: p.id, style: { display: 'inline-block', margin: 4, background: '#e8edf4', borderRadius: 12, overflow: 'hidden' } }, h(Face, { player: p, season: w.season, colors: t ? t.colors : undefined, size: 90 })); });
  const crests = w.teams.map(t => h('span', { key: t.id, style: { margin: 6 } }, h(Crest, { team: t, size: 56, stars: t.id % 3 })));
  const flags = REGIONS.map(r => h('span', { key: r.id, style: { margin: 4 } }, h(Flag, { regionId: r.id, size: 36 })));
  const html = renderToStaticMarkup(h('div', { style: { fontFamily: 'sans-serif', padding: 12, background: '#fff' } }, h('div', null, crests), h('div', null, flags), h('div', null, faces)));
  writeFileSync('/tmp/claude-0/-home-user-soccer-game/5fe25dbf-8592-5446-9c42-c7422618e0b0/scratchpad/art.html', '<!doctype html><html><head><style>.face{display:inline-block}.face svg{width:100%;height:100%;display:block}</style></head><body>' + html + '</body></html>');
});
