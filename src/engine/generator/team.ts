import type { Rng } from '../rng';

/** Invented city names (no real towns intended). */
export const CITY_NAMES: readonly string[] = [
  'Aurelvia', 'Brunacco', 'Calvessa', 'Dorvanta', 'Ermiglia', 'Falcorte', 'Galvenna', 'Lurazzo',
  'Marvessa', 'Nerbolla', 'Ostravia', 'Pellacina', 'Quarvento', 'Rovenza', 'Solmarta', 'Tarbessa',
  'Ulvasca', 'Valtorne', 'Zelmonte', 'Brisangue', 'Corvalle', 'Fiorvasco', 'Gravessa', 'Lindoria',
  'Morbessa', 'Saltorvia',
];

/** Generic club-name patterns; {c} is replaced by the city. */
const NAME_PATTERNS: readonly string[] = [
  '{c} FC', 'Sporting {c}', 'Atletica {c}', '{c} Calcio', 'Unione {c}', 'AC {c}', 'Virtus {c}',
  'Pro {c}', 'Olimpia {c}', '{c} United', 'Dinamo {c}', 'Polisportiva {c}',
];

/** Colour pairs (primary, secondary). */
const COLOR_PAIRS: readonly [string, string][] = [
  ['#c62828', '#ffffff'], ['#1565c0', '#ffffff'], ['#2e7d32', '#ffffff'], ['#f9a825', '#212121'],
  ['#6a1b9a', '#ffffff'], ['#212121', '#ffffff'], ['#ef6c00', '#212121'], ['#00838f', '#ffffff'],
  ['#ad1457', '#ffffff'], ['#283593', '#fdd835'], ['#4e342e', '#ffcc80'], ['#558b2f', '#fff59d'],
  ['#b71c1c', '#fdd835'], ['#0277bd', '#212121'], ['#37474f', '#80deea'], ['#d84315', '#ffffff'],
  ['#1b5e20', '#fdd835'], ['#880e4f', '#90caf9'], ['#455a64', '#ff8a65'], ['#3949ab', '#ff7043'],
];

export interface TeamIdentity {
  name: string;
  city: string;
  abbrev: string;
  colors: [string, string];
}

/** Generates n distinct team identities (unique cities and abbreviations). */
export function generateTeamIdentities(rng: Rng, n: number): TeamIdentity[] {
  if (n > CITY_NAMES.length) throw new Error(`Not enough city names for ${n} teams`);
  const cities = rng.shuffle(CITY_NAMES).slice(0, n);
  const colors = rng.shuffle(COLOR_PAIRS);
  const usedAbbrevs = new Set<string>();
  return cities.map((city, i) => {
    const name = rng.pick(NAME_PATTERNS).replace('{c}', city);
    const upper = city.toUpperCase();
    let abbrev = upper.slice(0, 3);
    // Resolve clashes by trying the first letter + two later letters.
    for (let a = 1; usedAbbrevs.has(abbrev) && a < upper.length; a++) {
      for (let b = a + 1; b < upper.length; b++) {
        abbrev = upper[0] + upper[a] + upper[b];
        if (!usedAbbrevs.has(abbrev)) break;
      }
    }
    usedAbbrevs.add(abbrev);
    return { name, city, abbrev, colors: colors[i % colors.length] };
  });
}
