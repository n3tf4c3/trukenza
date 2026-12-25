import type { CharacterId } from '@trukenza/shared';
import { IDLE_DURATION, type IdleKind } from './acting.ts';
import { smooth, type GestureKind } from './performance.ts';

/**
 * O que o rosto sente. Tudo sai de acontecimentos públicos (cantos, vazas, vitórias, a vez de jogar) e de
 * sorteios locais: nenhuma expressão conhece as cartas de ninguém.
 */
export interface Face {
  /** Boca. */
  smile: number;
  open: number;
  round: number;
  /** Borda das pálpebras, em radianos de elevação no olho: de cima (0,71 repouso) e de baixo (-0,6 repouso). */
  lidUp: number;
  lidLow: number;
  /** Sobrancelhas: altura (m), inclinação (positiva = triste, negativa = bravo) e uma mais alta que a outra. */
  browY: number;
  browTilt: number;
  browAsym: number;
}

export const FACE_KEYS = ['smile', 'open', 'round', 'lidUp', 'lidLow', 'browY', 'browTilt', 'browAsym'] as const satisfies readonly (keyof Face)[];

const face = (f: Partial<Face> = {}): Face => ({ smile: 0.3, open: 0, round: 0, lidUp: 0.71, lidLow: -0.6, browY: 0, browTilt: 0, browAsym: 0, ...f });

/** O rosto de cada um em paz: ninguém tem cara de paisagem. */
export const RESTING: Record<CharacterId, Face> = {
  neymt: face({ smile: 0.5, lidUp: 0.62, browAsym: 0.010, browY: 0.004 }),
  presuntinho: face({ smile: 0.62, open: 0.12, lidUp: 0.84, browY: 0.006, browTilt: 0.08 }),
  moleti: face({ smile: 0.55, lidUp: 0.66, lidLow: -0.48, browAsym: 0.006 }),
  baiaca: face({ smile: 0.65, open: 0.16, lidUp: 0.60, lidLow: -0.42, browY: 0.004 }),
  luistesoura: face({ smile: 0.36, lidUp: 0.68, browY: 0.004, browAsym: 0.005 }),
  sardinha: face({ smile: 0.4, lidUp: 0.76, browTilt: 0.06 }),
  gordodofusca: face({ smile: 0.6, lidUp: 0.64, lidLow: -0.40, browTilt: 0.08 }),
  tiba: face({ smile: 0.48, open: 0.10, lidUp: 0.76, browTilt: -0.08 }),
  negon: face({ smile: 0.72, open: 0.30, lidUp: 0.72, lidLow: -0.48, browY: 0.004 }),
};

export const EXPRESSIONS = {
  alegre: { smile: 0.95, open: 0.42, lidUp: 0.58, lidLow: -0.22, browY: 0.010, browTilt: 0.06 },
  gargalhada: { smile: 1, open: 0.85, lidUp: 0.10, lidLow: -0.05, browY: 0.012, browTilt: 0.12 },
  grito: { smile: 0.6, open: 1, round: 0.25, lidUp: 0.74, lidLow: -0.50, browY: 0.002, browTilt: -0.12 },
  firme: { smile: 0.6, open: 0.05, lidUp: 0.52, lidLow: -0.40, browY: 0.001, browTilt: -0.10 },
  desdem: { smile: -0.35, open: 0, lidUp: 0.24, lidLow: -0.45, browY: 0.002, browTilt: 0.05, browAsym: 0.010 },
  triste: { smile: -0.75, open: 0.05, lidUp: 0.34, lidLow: -0.52, browY: 0.004, browTilt: 0.42 },
  susto: { smile: -0.1, open: 0.55, round: 0.9, lidUp: 0.95, lidLow: -0.85, browY: 0.020, browTilt: 0.12 },
  pensando: { smile: 0.05, open: 0, round: 0.35, lidUp: 0.58, lidLow: -0.45, browY: -0.002, browTilt: -0.10, browAsym: 0.013 },
  gole: { smile: 0, open: 0.18, round: 0.8, lidUp: 0.18, lidLow: -0.5, browY: 0.010 },
  sono: { smile: 0.1, open: 0.12, round: 0.3, lidUp: -0.3, lidLow: -0.3 },
  espreguica: { smile: -0.1, open: 0.8, round: 0.75, lidUp: 0.0, lidLow: -0.25, browY: 0.012, browTilt: 0.2 },
  curtindo: { smile: 0.85, open: 0.10, lidUp: 0.16, lidLow: -0.25, browY: 0.008 },
} satisfies Record<string, Partial<Face>>;

const OF_GESTURE: Record<GestureKind, keyof typeof EXPRESSIONS> = {
  canto: 'grito', quero: 'firme', recusa: 'desdem', jogar: 'firme', vaza: 'alegre', vitoria: 'gargalhada', derrota: 'triste',
};
const OF_IDLE: Partial<Record<IdleKind, keyof typeof EXPRESSIONS>> = {
  gole: 'gole', leque: 'pensando', rir: 'gargalhada', espreguicar: 'espreguica', dancar: 'curtindo', cocar: 'pensando',
};

function blend(into: Face, name: keyof typeof EXPRESSIONS, w: number): void {
  const e: Partial<Face> = EXPRESSIONS[name];
  for (const k of FACE_KEYS) into[k] += ((e[k] ?? RESTING_FALLBACK[k]) - into[k]) * w;
}
const RESTING_FALLBACK = face();

export interface FaceContext {
  character: CharacterId;
  /** Humor que fica depois do lance: -1 abatido … 1 radiante. */
  mood: number;
  gesture: GestureKind | undefined;
  gestureAge: number;
  idle: IdleKind | undefined;
  idleAge: number;
  /** 0..1: quanto está pensando na jogada. */
  think: number;
  /** Segundos desde o canto adversário que precisa responder; negativo = nenhum. */
  challengeAge: number;
  /** Segundos falando; negativo = calado. */
  speechAge: number;
  connected: boolean;
}

/** Expressão desejada agora; quem chama suaviza a passagem de uma à outra. */
export function faceFor(c: FaceContext): Face {
  const f = { ...RESTING[c.character] };
  if (!c.connected) {
    blend(f, 'sono', 1);
    return f;
  }
  if (c.mood > 0) blend(f, 'alegre', Math.min(1, c.mood) * 0.7);
  if (c.mood < 0) blend(f, 'triste', Math.min(1, -c.mood) * 0.75);
  blend(f, 'pensando', c.think * 0.85);
  // Truco do outro lado: um susto, e depois a cara de quem calcula.
  if (c.challengeAge >= 0 && c.challengeAge < 1.4) blend(f, 'susto', smooth(c.challengeAge / 0.12) * (1 - smooth((c.challengeAge - 0.6) / 0.8)));
  const idle = c.idle && OF_IDLE[c.idle];
  if (idle) {
    const d = IDLE_DURATION[c.idle!];
    const start = c.idle === 'gole' ? 0.7 : 0;
    blend(f, idle, smooth((c.idleAge - start) / 0.35) * (1 - smooth((c.idleAge - (d - 0.6)) / 0.6)));
  }
  if (c.gesture && c.gestureAge > 0 && c.gestureAge < 2.2) {
    blend(f, OF_GESTURE[c.gesture], smooth(c.gestureAge / 0.16) * (1 - smooth((c.gestureAge - 1.2) / 1)));
  }
  if (c.speechAge >= 0) {
    // Sílabas aproximadas: a boca acompanha a fala, sem sincronia labial exata.
    const syllable = Math.max(0, Math.sin(c.speechAge * 19) * 0.6 + Math.sin(c.speechAge * 12.3 + 1) * 0.45);
    f.open = Math.max(f.open * 0.45, 0.10 + syllable * 0.62);
    f.round = f.round * 0.5 + Math.max(0, Math.sin(c.speechAge * 7.1)) * 0.35;
  }
  return f;
}

/** Humor deixado por um acontecimento e quanto resta dele depois de `dt` segundos. */
export const MOOD_OF: Partial<Record<GestureKind, number>> = { vitoria: 1, vaza: 0.6, derrota: -0.9, recusa: -0.25, canto: 0.35, quero: 0.25 };
export function fadeMood(mood: number, dt: number): number {
  return mood * Math.exp(-dt / 5);
}

/** Pálpebras numa piscada: 0 abertas … 1 fechadas; fecha depressa e abre mais devagar. */
export function blinkAt(age: number): number {
  if (age < 0 || age > 0.24) return 0;
  return age < 0.08 ? smooth(age / 0.08) : 1 - smooth((age - 0.1) / 0.14);
}
/** Onde as duas pálpebras se encontram. */
export const LIDS_MEET = -0.24;
