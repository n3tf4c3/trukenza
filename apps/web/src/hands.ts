import type { CharacterId } from '@trukenza/shared';
import { ACTING, type IdleKind } from './acting.ts';
import { smooth, type GestureKind } from './performance.ts';

/**
 * Para onde vão as mãos. Cada gesto é um caminho de pontos no espaço do corpo (origem no quadril, frente em
 * -z, metros), e o braço o segue por cinemática inversa (`solveArm`). Assim a palmada bate mesmo na mesa, a
 * mão chega ao copo e o queixo se apoia nela, seja qual for o tamanho do personagem.
 */

/** Sentado: quanto o quadril fica à frente do centro da cadeira e onde isso deixa a mesa. */
export const SIT_FORWARD = 0.12;
export const SEATED_HIP_Y = 0.55;
/** Altura do pulso com a mão pousada no tampo (0,78 m) e a beira da mesa, no espaço do corpo. */
export const TABLE_WRIST_Y = 0.272;
export const TABLE_EDGE_Z = -0.48;

export interface HandPose {
  /** 0 = repouso, 1 = no ponto. */
  w: number;
  x: number;
  y: number;
  z: number;
  /** Giro da palma: 0 polegar para cima, 1 palma para baixo. */
  palm: number;
}

/** [tempo, peso, x, y, z, palma] do pulso direito. */
type Key = readonly [number, number, number, number, number, number];

const NONE: HandPose = { w: 0, x: 0, y: 0, z: 0, palm: 0 };

function follow(keys: readonly Key[], t: number): HandPose {
  if (t <= keys[0]![0] || t >= keys.at(-1)![0]) return { ...NONE };
  let i = 1;
  while (t > keys[i]![0]) i++;
  const a = keys[i - 1]!, b = keys[i]!;
  const k = smooth((t - a[0]) / (b[0] - a[0]));
  const mix = (n: 1 | 2 | 3 | 4 | 5) => a[n] + (b[n] - a[n]) * k;
  return { w: mix(1), x: mix(2), y: mix(3), z: mix(4), palm: mix(5) };
}

/** Centro da cabeça e alcance dependem do raio dela; ombros largos afastam as mãos. */
interface Frame { sx: number; r: number }

const GESTURES: Record<GestureKind, (f: Frame) => Key[]> = {
  // TRUCO!: a mão sobe e desce espalmada na mesa.
  canto: ({ sx }) => [[0, 0, sx + 0.12, 0.50, -0.2, 0.4], [0.24, 1, sx + 0.13, 0.86, -0.12, 0.6], [0.32, 1, sx + 0.12, 0.87, -0.13, 0.8], [0.46, 1, sx - 0.02, TABLE_WRIST_Y, -0.44, 1],
    [0.62, 1, sx - 0.02, TABLE_WRIST_Y + 0.02, -0.44, 1], [0.95, 1, sx - 0.02, TABLE_WRIST_Y, -0.44, 1], [1.55, 0, sx, 0.33, -0.4, 1]],
  // Quero: punho firme à frente, com um repique.
  quero: ({ sx }) => [[0, 0, sx, 0.4, -0.35, 0.3], [0.26, 1, sx + 0.02, 0.60, -0.30, 0.1], [0.42, 1, sx + 0.01, 0.50, -0.35, 0.1], [0.58, 1, sx + 0.02, 0.58, -0.31, 0.1], [0.8, 1, sx + 0.01, 0.52, -0.34, 0.1], [1.5, 0, sx, 0.35, -0.36, 0.6]],
  // Recusa: mão espalmada que abana.
  recusa: ({ sx }) => [[0, 0, sx + 0.05, 0.42, -0.3, 0.5], [0.26, 1, sx + 0.12, 0.62, -0.26, 0.9], [0.44, 1, sx + 0.02, 0.62, -0.31, 0.9], [0.62, 1, sx + 0.14, 0.61, -0.25, 0.9], [0.82, 1, sx + 0.05, 0.60, -0.3, 0.9], [1.5, 0, sx + 0.02, 0.36, -0.34, 1]],
  // Jogar: alcança o meio da mesa e solta a carta.
  jogar: ({ sx }) => [[0, 0, sx, 0.35, -0.4, 0.8], [0.28, 1, sx * 0.45, 0.36, -0.55, 1], [0.44, 1, sx * 0.42, 0.33, -0.56, 1], [1.05, 0, sx, 0.34, -0.42, 1]],
  vaza: ({ sx }) => [[0, 0, sx + 0.05, 0.4, -0.3, 0.2], [0.28, 1, sx + 0.10, 0.72, -0.20, 0], [0.46, 1, sx + 0.05, 0.50, -0.26, 0], [0.75, 1, sx + 0.06, 0.52, -0.26, 0], [1.4, 0, sx + 0.02, 0.35, -0.36, 0.7]],
  vitoria: ({ sx }) => [[0, 0, sx + 0.1, 0.55, -0.15, 0.2], [0.3, 1, sx + 0.12, 0.95, -0.08, 0.1], [0.48, 1, sx + 0.14, 0.86, -0.10, 0.1], [0.66, 1, sx + 0.12, 0.96, -0.08, 0.1], [0.84, 1, sx + 0.14, 0.87, -0.10, 0.1], [1.58, 0, sx + 0.05, 0.40, -0.32, 0.6]],
  // Derrota: a mão vai à testa.
  derrota: ({ r }) => [[0, 0, 0.16, 0.5, -0.3, 0.2], [0.36, 1, 0.13, 0.62 + r * 0.9, -r - 0.10, 0.1], [0.95, 1, 0.13, 0.61 + r * 0.88, -r - 0.09, 0.1], [1.58, 0, 0.18, 0.40, -0.36, 0.6]],
};

const IDLES: Partial<Record<IdleKind, (f: Frame) => Key[]>> = {
  gole: ({ r }) => [[0, 0, 0.26, 0.32, -0.4, 0.3], [0.5, 1, 0.31, 0.315, -0.47, 0], [0.66, 1, 0.31, 0.325, -0.47, 0], [1.15, 1, 0.13, 0.50 + r * 0.66, -r - 0.10, 0], [1.6, 1, 0.13, 0.52 + r * 0.68, -r - 0.09, 0],
    [2.15, 1, 0.31, 0.325, -0.47, 0], [2.3, 1, 0.31, 0.315, -0.47, 0], [2.78, 0, 0.27, 0.30, -0.4, 0.8]],
  // A direita ajeita as cartas que a esquerda segura.
  leque: () => [[0, 0, 0.12, 0.36, -0.36, 0.4], [0.45, 1, 0.02, 0.45, -0.37, 0.2], [0.8, 1, -0.03, 0.47, -0.36, 0.1], [1.15, 1, 0.03, 0.44, -0.37, 0.2], [1.85, 0, 0.14, 0.34, -0.38, 0.8]],
  cocar: ({ sx, r }) => [[0, 0, sx + 0.12, 0.55, -0.15, 0.2], [0.5, 1, sx + 0.08, 0.66 + r * 1.05, 0.03, 0.2], [0.7, 1, sx + 0.06, 0.70 + r * 1.05, 0.03, 0.2], [0.9, 1, sx + 0.08, 0.66 + r * 1.05, 0.03, 0.2],
    [1.1, 1, sx + 0.06, 0.70 + r * 1.05, 0.03, 0.2], [1.3, 1, sx + 0.08, 0.66 + r * 1.05, 0.03, 0.2], [1.98, 0, sx + 0.08, 0.42, -0.3, 0.7]],
  recostar: ({ sx }) => [[0, 0, sx + 0.03, 0.2, -0.36, 1], [0.8, 1, sx, 0.13, -0.30, 1], [2.7, 1, sx, 0.13, -0.30, 1], [3.55, 0, sx + 0.03, 0.25, -0.38, 1]],
  // Rindo, bate a mão na mesa.
  rir: ({ sx }) => [[0, 0, sx + 0.04, 0.32, -0.4, 1], [0.4, 1, sx + 0.04, 0.40, -0.40, 1], [0.58, 1, sx + 0.03, TABLE_WRIST_Y, -0.43, 1], [0.78, 1, sx + 0.04, 0.38, -0.40, 1], [0.96, 1, sx + 0.03, TABLE_WRIST_Y, -0.43, 1], [1.85, 0, sx + 0.04, 0.29, -0.4, 1]],
  espreguicar: ({ sx }) => [[0, 0, sx + 0.15, 0.6, -0.1, 0.3], [0.8, 1, sx + 0.10, 0.98, 0.02, 0.4], [1.9, 1, sx + 0.14, 0.99, 0.04, 0.4], [2.75, 0, sx + 0.14, 0.42, -0.28, 0.8]],
};

/** Pulso direito num gesto. `amplitude` do personagem afasta ou recolhe o caminho em torno do peito. */
export function gestureHand(character: CharacterId, kind: GestureKind | undefined, age: number, frame: Frame): HandPose {
  if (!kind || !Number.isFinite(age)) return { ...NONE };
  const style = ACTING[character];
  const t = age * (kind === 'jogar' ? 1 : style.tempo);
  const p = follow(GESTURES[kind](frame), t);
  // Só o que é aberto muda de tamanho: a mesa, a testa e o centro ficam onde estão.
  if (kind === 'vitoria' || kind === 'vaza' || kind === 'recusa') p.y = 0.45 + (p.y - 0.45) * style.arm;
  if (kind === 'vitoria' && p.w > 0) {
    if (character === 'tiba') p.y += Math.sin(t * 16) * 0.05 * p.w;
    if (character === 'luistesoura') p.x += Math.sin(t * 12) * 0.05 * p.w;
    if (character === 'neymt') p.x += Math.sin(t * 6) * 0.07 * p.w;
  }
  return p;
}

export function idleHand(kind: IdleKind | undefined, age: number, frame: Frame): HandPose {
  const path = kind && IDLES[kind];
  if (!path || !Number.isFinite(age)) return { ...NONE };
  return follow(path(frame), age);
}

/** Mão no queixo de quem pensa: o pulso fica logo abaixo e à frente dele. */
export function chinHand(weight: number, frame: Frame): HandPose {
  return { w: weight, x: 0.085, y: 0.52, z: -frame.r - 0.015, palm: 0.15 };
}

/** Dedos na mesa: batidas curtas, uma depois da outra. */
export function drumming(kind: IdleKind | undefined, age: number): number {
  if (kind !== 'tamborilar' || !(age > 0.4 && age < 1.9)) return 0;
  return Math.abs(Math.sin((age - 0.4) * 15.7)) * 0.016;
}
