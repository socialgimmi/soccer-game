import type { CrestPattern } from '../types';

/**
 * The 20 clubs of the league. They are inspired by the cities of the Italian
 * top flight but use only geographic names, generic suffixes and colours:
 * no official club names, nicknames, crests or trademarks.
 * `tier`: 1 = big club ... 4 = small club.
 */
export interface ClubTemplate {
  name: string;
  city: string;
  abbrev: string;
  colors: [string, string];
  tier: number;
  crest: CrestPattern;
}

export const CLUBS: readonly ClubTemplate[] = [
  { name: 'Milano Club', city: 'Milano', abbrev: 'MIC', colors: ['#c8102e', '#111111'], tier: 1, crest: 'stripes' },
  { name: 'Milano Atletico', city: 'Milano', abbrev: 'MIA', colors: ['#0b3d91', '#111111'], tier: 1, crest: 'stripes' },
  { name: 'Torino Sporting', city: 'Torino', abbrev: 'TOS', colors: ['#f4f4f4', '#111111'], tier: 1, crest: 'stripes' },
  { name: 'Napoli Sport', city: 'Napoli', abbrev: 'NAP', colors: ['#1e88e5', '#ffffff'], tier: 1, crest: 'plain' },
  { name: 'Roma City', city: 'Roma', abbrev: 'ROC', colors: ['#8e1b2c', '#f0a500'], tier: 2, crest: 'halves' },
  { name: 'Roma Sporting', city: 'Roma', abbrev: 'ROS', colors: ['#87c7ea', '#ffffff'], tier: 2, crest: 'plain' },
  { name: 'Bergamo Club', city: 'Bergamo', abbrev: 'BER', colors: ['#1a5fb4', '#111111'], tier: 2, crest: 'stripes' },
  { name: 'Firenze Sport', city: 'Firenze', abbrev: 'FIR', colors: ['#5b2a86', '#ffffff'], tier: 2, crest: 'plain' },
  { name: 'Torino Città', city: 'Torino', abbrev: 'TOC', colors: ['#7a1f2b', '#ffffff'], tier: 3, crest: 'plain' },
  { name: 'Bologna Sporting', city: 'Bologna', abbrev: 'BOL', colors: ['#a6192e', '#102a5c'], tier: 3, crest: 'stripes' },
  { name: 'Genova Sporting', city: 'Genova', abbrev: 'GES', colors: ['#1c4fa1', '#ffffff'], tier: 3, crest: 'hoops' },
  { name: 'Udine Sport', city: 'Udine', abbrev: 'UDI', colors: ['#f4f4f4', '#222222'], tier: 3, crest: 'stripes' },
  { name: 'Parma Club', city: 'Parma', abbrev: 'PAR', colors: ['#f4f4f4', '#ffd200'], tier: 3, crest: 'cross' },
  { name: 'Como Sport', city: 'Como', abbrev: 'COM', colors: ['#1565c0', '#ffffff'], tier: 3, crest: 'plain' },
  { name: 'Genova Club', city: 'Genova', abbrev: 'GEC', colors: ['#b3202e', '#142c5c'], tier: 4, crest: 'halves' },
  { name: 'Verona Atletico', city: 'Verona', abbrev: 'VER', colors: ['#ffd200', '#003a78'], tier: 4, crest: 'plain' },
  { name: 'Lecce Atletico', city: 'Lecce', abbrev: 'LEC', colors: ['#ffd400', '#c8102e'], tier: 4, crest: 'stripes' },
  { name: 'Cagliari Sporting', city: 'Cagliari', abbrev: 'CAG', colors: ['#9c1b2e', '#0f2b5b'], tier: 4, crest: 'halves' },
  { name: 'Venezia Atletico', city: 'Venezia', abbrev: 'VEN', colors: ['#111111', '#f47b20'], tier: 4, crest: 'sash' },
  { name: 'Sassuolo Sport', city: 'Sassuolo', abbrev: 'SAS', colors: ['#00843d', '#111111'], tier: 4, crest: 'stripes' },
];
