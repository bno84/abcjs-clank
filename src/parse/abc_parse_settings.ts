// Tables for the music parser (abc_parse_music.ts).

import type { AccidentalName, RestType } from '../data/model.ts';

/** The decorations that can be written as `!name!` or `+name+`. */
export const legalAccents: string[] = [
  'trill',
  'trillh',
  'lowermordent',
  'uppermordent',
  'mordent',
  'pralltriller',
  'accent',
  'fermata',
  'invertedfermata',
  'tenuto',
  '0',
  '1',
  '2',
  '3',
  '4',
  '5',
  '+',
  'wedge',
  'open',
  'thumb',
  'snap',
  'turn',
  'roll',
  'breath',
  'shortphrase',
  'mediumphrase',
  'longphrase',
  'segno',
  'coda',
  'D.S.',
  'D.C.',
  'fine',
  'beambr1',
  'beambr2',
  'slide',
  'marcato',
  'upbow',
  'downbow',
  '/',
  '//',
  '///',
  '////',
  'trem1',
  'trem2',
  'trem3',
  'trem4',
  'turnx',
  'invertedturn',
  'invertedturnx',
  'trill(',
  'trill)',
  'arpeggio',
  'xstem',
  'mark',
  'umarcato',
  'style=normal',
  'style=harmonic',
  'style=rhythm',
  'style=x',
  'style=triangle',
  'D.C.alcoda',
  'D.C.alfine',
  'D.S.alcoda',
  'D.S.alfine',
  'dacapo',
  'dacoda',
  'editorial',
  'courtesy'
];

export const volumeDecorations: string[] = [
  'p',
  'pp',
  'f',
  'ff',
  'mf',
  'mp',
  'ppp',
  'pppp',
  'fff',
  'ffff',
  'sfz'
];

export const dynamicDecorations: string[] = [
  'crescendo(',
  'crescendo)',
  'diminuendo(',
  'diminuendo)',
  'glissando(',
  'glissando)',
  '~(',
  '~)'
];

/** Other names for decorations: [written, decoration]. */
export const accentPseudonyms: Array<[string, string]> = [
  ['<', 'accent'],
  ['>', 'accent'],
  ['tr', 'trill'],
  ['plus', '+'],
  ['emphasis', 'accent'],
  ['^', 'umarcato'],
  ['marcato', 'umarcato']
];

export const accentDynamicPseudonyms: Array<[string, string]> = [
  ['<(', 'crescendo('],
  ['<)', 'crescendo)'],
  ['>(', 'diminuendo('],
  ['>)', 'diminuendo)']
];

export const nonDecorations = 'ABCDEFGabcdefgxyzZ[]|^_{'; // use this to prescreen so we don't have to look for a decoration at every note.

/** The note lengths that can be drawn below a whole note, dotted ones included. */
export const durations: number[] = [
  0.5, 0.75, 0.875, 0.9375, 0.96875, 0.984375, 0.25, 0.375, 0.4375, 0.46875,
  0.484375, 0.4921875, 0.125, 0.1875, 0.21875, 0.234375, 0.2421875, 0.24609375,
  0.0625, 0.09375, 0.109375, 0.1171875, 0.12109375, 0.123046875, 0.03125,
  0.046875, 0.0546875, 0.05859375, 0.060546875, 0.0615234375, 0.015625,
  0.0234375, 0.02734375, 0.029296875, 0.0302734375, 0.03076171875
];

/** The staff position of each note letter; 0 is middle C. */
export const pitches: Record<string, number> = {
  A: 5,
  B: 6,
  C: 0,
  D: 1,
  E: 2,
  F: 3,
  G: 4,
  a: 12,
  b: 13,
  c: 7,
  d: 8,
  e: 9,
  f: 10,
  g: 11
};

export const rests: Record<string, RestType> = {
  x: 'invisible',
  X: 'invisible-multimeasure',
  y: 'spacer',
  z: 'rest',
  Z: 'multimeasure'
};

/** How each accidental is written. */
export const accMap: Record<AccidentalName, string> = {
  dblflat: '__',
  flat: '_',
  natural: '=',
  sharp: '^',
  dblsharp: '^^',
  quarterflat: '_/',
  quartersharp: '^/'
};

/** For `(p`: the number of notes that p notes take the time of. */
export const tripletQ: Record<number, number> = {
  2: 3,
  3: 2,
  4: 3,
  5: 2, // TODO-PER: not handling 6/8 rhythm yet
  6: 2,
  7: 2, // TODO-PER: not handling 6/8 rhythm yet
  8: 3,
  9: 2 // TODO-PER: not handling 6/8 rhythm yet
};
