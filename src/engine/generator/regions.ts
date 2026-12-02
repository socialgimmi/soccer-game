/**
 * Fictional regions (nationalities). Every name is built at random from
 * invented syllables and first-name lists, so players are not real people.
 * Each region has its own "sound" to give the world some variety.
 */

import type { Rng } from '../rng';

export interface Region {
  id: string;
  /** Country name shown in the UI. */
  name: string;
  /** Short code shown in tables. */
  code: string;
  firstNames: readonly string[];
  surnameStarts: readonly string[];
  surnameEnds: readonly string[];
  /** Relative frequency among foreign players. */
  weight: number;
}

export const REGIONS: readonly Region[] = [
  {
    id: 'valmora',
    name: 'Valmora',
    code: 'VAL',
    firstNames: [
      'Aurelio', 'Brunello', 'Ciriano', 'Dalmo', 'Eliseo', 'Fausto', 'Gianmaro', 'Ilario',
      'Leandro', 'Mirko', 'Nevio', 'Orsino', 'Paride', 'Quinto', 'Rodolfo', 'Saverio',
      'Tazio', 'Ulderico', 'Vasco', 'Zeno', 'Arvino', 'Belisario', 'Corrado', 'Ettore',
      'Furio', 'Gualtiero', 'Lino', 'Marzio', 'Nazario', 'Oreste', 'Primo', 'Remo',
    ],
    surnameStarts: [
      'Bar', 'Cav', 'Dor', 'Fal', 'Gar', 'Lom', 'Mar', 'Nerv', 'Orl', 'Pell', 'Ros', 'Sab',
      'Tarv', 'Ulm', 'Vel', 'Zan', 'Brav', 'Cerv', 'Folg', 'Gual', 'Mosc', 'Pazz', 'Sorb', 'Trev',
    ],
    surnameEnds: [
      'etti', 'aroni', 'ucci', 'ardini', 'ozzi', 'engo', 'atelli', 'isani', 'ovese', 'uccio',
      'elli', 'anti', 'orio', 'acchi', 'imbe', 'ugno',
    ],
    weight: 0,
  },
  {
    id: 'nordhavia',
    name: 'Nordhavia',
    code: 'NOR',
    firstNames: [
      'Arnvik', 'Bjarlo', 'Eskel', 'Folke', 'Gunnvar', 'Halvik', 'Ingmar', 'Jorvald', 'Kjeld',
      'Leiv', 'Magnar', 'Nils', 'Oddvar', 'Ragne', 'Sten', 'Torvik', 'Ulvar', 'Vidar',
    ],
    surnameStarts: ['Ask', 'Berg', 'Dahl', 'Fjell', 'Grim', 'Hal', 'Lund', 'Mork', 'Ny', 'Strom', 'Vik', 'Ulf'],
    surnameEnds: ['heim', 'stad', 'vold', 'rud', 'gaard', 'sen', 'lie', 'nes', 'by', 'mo'],
    weight: 3,
  },
  {
    id: 'castaria',
    name: 'Castaria',
    code: 'CAS',
    firstNames: [
      'Alvar', 'Benicio', 'Calixto', 'Dorian', 'Esteban', 'Fermin', 'Gaspar', 'Iker', 'Joaquim',
      'Leocadio', 'Matias', 'Nuno', 'Oriol', 'Rafel', 'Sancho', 'Teo', 'Valero', 'Xavi',
    ],
    surnameStarts: ['Alba', 'Bel', 'Carv', 'Duer', 'Esp', 'Gal', 'Lor', 'Mend', 'Ner', 'Quint', 'Sar', 'Tov'],
    surnameEnds: ['ández', 'eira', 'osa', 'ales', 'uero', 'illa', 'anes', 'ido', 'arro', 'ejo'],
    weight: 4,
  },
  {
    id: 'brannoch',
    name: 'Brannoch',
    code: 'BRA',
    firstNames: [
      'Aodh', 'Brennan', 'Cathal', 'Declan', 'Ewan', 'Fergal', 'Gareth', 'Ianto', 'Kieran',
      'Lorcan', 'Morgan', 'Niall', 'Owain', 'Ronan', 'Seamus', 'Tadhg', 'Rhodri', 'Callum',
    ],
    surnameStarts: ['Mac', 'Bryn', 'Car', 'Dun', 'Glen', 'Kil', 'Llan', 'Mor', 'Pen', 'Tre'],
    surnameEnds: ['dall', 'ock', 'arren', 'more', 'wyn', 'roch', 'ennan', 'lagh', 'owan', 'ith'],
    weight: 3,
  },
  {
    id: 'zoravia',
    name: 'Zoravia',
    code: 'ZOR',
    firstNames: [
      'Bogdar', 'Dragan', 'Emil', 'Goran', 'Ivor', 'Jarek', 'Kazimir', 'Luben', 'Milos',
      'Nikodem', 'Radek', 'Stanko', 'Tomislav', 'Vuk', 'Zdenek', 'Borys', 'Ljuben', 'Pavel',
    ],
    surnameStarts: ['Brod', 'Draz', 'Hor', 'Kov', 'Lisn', 'Mrav', 'Nov', 'Pet', 'Rad', 'Stoj', 'Vel', 'Zub'],
    surnameEnds: ['ić', 'ovski', 'enko', 'ak', 'evic', 'inski', 'ar', 'ov', 'čuk', 'ek'],
    weight: 3,
  },
  {
    id: 'ombassa',
    name: 'Ombassa',
    code: 'OMB',
    firstNames: [
      'Abeni', 'Babatu', 'Chidozie', 'Dembo', 'Ekon', 'Femi', 'Jabari', 'Kwasi', 'Lamine',
      'Moussa', 'Nnamdi', 'Obinna', 'Sekou', 'Tunde', 'Yaw', 'Zuberi', 'Kofi', 'Issa',
    ],
    surnameStarts: ['Ade', 'Ban', 'Dia', 'Eko', 'Kam', 'Kon', 'Mba', 'Nda', 'Oka', 'Sow', 'Tra', 'Yeb'],
    surnameEnds: ['ra', 'ye', 'oko', 'mbe', 'wale', 'ssa', 'oré', 'nde', 'aba', 'uwa'],
    weight: 3,
  },
  {
    id: 'lusquera',
    name: 'Lusquera',
    code: 'LUS',
    firstNames: [
      'Adriel', 'Caio', 'Danilo', 'Edinho', 'Fabiano', 'Gilmar', 'Heitor', 'Jairo', 'Lauro',
      'Marcelo', 'Nilton', 'Otavio', 'Renan', 'Sidnei', 'Tiago', 'Wendel', 'Ygor', 'Cleber',
    ],
    surnameStarts: ['Albu', 'Bra', 'Cor', 'Fer', 'Gou', 'Lim', 'Mou', 'Per', 'Ribe', 'Sou', 'Tei', 'Val'],
    surnameEnds: ['quino', 'ndão', 'reira', 'lho', 'tinho', 'rão', 'eiro', 'ssa', 'lves', 'nho'],
    weight: 3,
  },
];

export const REGION_BY_ID: Record<string, Region> = Object.fromEntries(REGIONS.map((r) => [r.id, r]));

export function generateName(rng: Rng, region: Region): { firstName: string; lastName: string } {
  const firstName = rng.pick(region.firstNames);
  const lastName = rng.pick(region.surnameStarts) + rng.pick(region.surnameEnds);
  return { firstName, lastName };
}

/** Picks the birth region of a new player. */
export function pickRegion(rng: Rng, homeRegionId: string, homeShare: number): Region {
  if (rng.chance(homeShare)) return REGION_BY_ID[homeRegionId];
  const foreign = REGIONS.filter((r) => r.id !== homeRegionId);
  return rng.weighted(foreign, (r) => r.weight);
}
