import type { CharacterId } from '@trukenza/shared';
import { gesturePose, smooth, type GestureKind } from './performance.ts';

/** Ritmo, amplitude das mãos (`arm`), da cabeça e do tronco. Independente das vozes. */
export const ACTING = {
  neymt:        { tempo: 1.10, arm: 1.05, head: 0.9, lean: 1, sway: 0.065 },
  presuntinho:  { tempo: 1.04, arm: 0.90, head: 0.85, lean: 0.8, sway: 0.045 },
  moleti:       { tempo: 0.92, arm: 0.83, head: 0.8, lean: 0.9, sway: 0.025 },
  baiaca:       { tempo: 0.96, arm: 0.98, head: 0.85, lean: 0.85, sway: 0.075 },
  luistesoura:  { tempo: 1.12, arm: 0.88, head: 0.9, lean: 0.8, sway: 0.035 },
  sardinha:     { tempo: 1.14, arm: 0.78, head: 0, lean: 0.65, sway: 0.05 },
  gordodofusca: { tempo: 0.86, arm: 0.85, head: 0.8, lean: 0.7, sway: 0.04 },
  tiba:        { tempo: 1.08, arm: 1.08, head: 1, lean: 1.1, sway: 0.055 },
  negon:       { tempo: 0.98, arm: 0.96, head: 0.55, lean: 0.85, sway: 0.035 },
} satisfies Record<CharacterId, { tempo: number; arm: number; head: number; lean: number; sway: number }>;

export function characterGesture(character: CharacterId, kind: GestureKind | undefined, age: number) {
  const style = ACTING[character];
  // A jogada acompanha o mesmo voo de carta em todos os personagens.
  const t = age * (kind === 'jogar' ? 1 : style.tempo);
  const p = { ...gesturePose(kind, t), sway: 0 };
  if (!kind || !Number.isFinite(t) || t <= 0 || t >= 1.6) return p;
  const envelope = smooth(t / 0.22) * (1 - smooth((t - 0.65) / 0.95));
  p.lean *= style.lean;
  p.nod *= style.head; p.shake *= style.head;
  if (kind === 'derrota') {
    // Ombros caem e a cabeça vai junto.
    p.lean = -0.10 * envelope; p.shrug = -0.03 * envelope;
    p.nod = -0.26 * style.head * envelope;
  } else if (kind === 'vitoria' || kind === 'vaza') {
    p.sway = Math.sin(t * 7) * style.sway * envelope;
    if (character === 'presuntinho') p.bounce += Math.sin(t * 9) ** 2 * 0.02 * envelope;
    if (character === 'gordodofusca') p.twist += Math.sin(t * 5) * 0.065 * envelope;
    if (character === 'sardinha') p.sway += Math.sin(t * 12) * 0.025 * envelope;
  } else if (kind === 'canto') {
    p.sway = style.sway * envelope;
    if (character === 'luistesoura') p.twist += Math.sin(t * 8) * 0.04 * envelope;
    if (character === 'negon') p.nod += Math.sin(t * 8) * 0.045 * envelope;
  }
  return p;
}

/**
 * Vida entre as jogadas: pequenas ações que cada um faz sozinho na mesa, sem relação com as cartas
 * (o sorteio é local e nada aqui sabe o que alguém tem na mão). Somam-se à pose de repouso sentado.
 */
export type IdleKind = 'gole' | 'leque' | 'cocar' | 'recostar' | 'rir' | 'tamborilar' | 'espreguicar' | 'dancar';

export const IDLE_DURATION: Record<IdleKind, number> = { gole: 2.8, leque: 1.9, cocar: 2.0, recostar: 3.6, rir: 1.9, tamborilar: 2.2, espreguicar: 2.8, dancar: 3.4 };

/** Quanto cada personagem gosta de cada ação (soma livre): o Gordo bebe, o Luis arruma, o Moleti se recosta. */
export const IDLE_TASTE: Record<CharacterId, Record<IdleKind, number>> = {
  neymt:        { gole: 3, leque: 2, cocar: 1, recostar: 3, rir: 2, tamborilar: 1, espreguicar: 2, dancar: 5 },
  presuntinho:  { gole: 4, leque: 2, cocar: 2, recostar: 1, rir: 5, tamborilar: 3, espreguicar: 1, dancar: 3 },
  moleti:       { gole: 3, leque: 1, cocar: 1, recostar: 4, rir: 2, tamborilar: 2, espreguicar: 3, dancar: 2 },
  baiaca:       { gole: 4, leque: 2, cocar: 1, recostar: 2, rir: 3, tamborilar: 2, espreguicar: 1, dancar: 6 },
  luistesoura:  { gole: 2, leque: 4, cocar: 1, recostar: 2, rir: 2, tamborilar: 4, espreguicar: 1, dancar: 1 },
  sardinha:     { gole: 3, leque: 2, cocar: 3, recostar: 1, rir: 1, tamborilar: 4, espreguicar: 4, dancar: 1 },
  gordodofusca: { gole: 6, leque: 1, cocar: 1, recostar: 2, rir: 6, tamborilar: 1, espreguicar: 3, dancar: 2 },
  tiba:         { gole: 4, leque: 1, cocar: 2, recostar: 2, rir: 3, tamborilar: 5, espreguicar: 1, dancar: 3 },
  negon:        { gole: 3, leque: 2, cocar: 2, recostar: 2, rir: 6, tamborilar: 2, espreguicar: 1, dancar: 3 },
};

/** Sorteia a próxima ação conforme o gosto do personagem; sem cartas na mão não há leque para arrumar. */
export function pickIdle(character: CharacterId, hasCards: boolean, random: number): IdleKind {
  const taste = IDLE_TASTE[character];
  const kinds = (Object.keys(taste) as IdleKind[]).filter(k => hasCards || k !== 'leque');
  const total = kinds.reduce((sum, k) => sum + taste[k], 0);
  let r = Math.max(0, Math.min(0.999999, random)) * total;
  for (const k of kinds) {
    r -= taste[k];
    if (r < 0) return k;
  }
  return kinds.at(-1)!;
}

/** Segura o copo (na mão, fora da mesa) entre o pegar e o soltar. */
export const GOLE_HELD: readonly [number, number] = [0.6, 2.2];

/** Sobe, sustenta e desce dentro da duração da ação. */
function envelopeOf(kind: IdleKind, age: number, attack = 0.45, release = 0.55): number {
  return smooth(age / attack) * (1 - smooth((age - (IDLE_DURATION[kind] - release)) / release));
}

/** Corpo e cabeça na ação ociosa. As mãos estão em `hands.ts`. `cup`: quanto o copo já veio até a mão. */
export function idlePose(kind: IdleKind | undefined, age: number) {
  const p = { lean: 0, nod: 0, twist: 0, sway: 0, bounce: 0, shrug: 0, cup: 0, tilt: 0 };
  if (!kind || !Number.isFinite(age) || age <= 0 || age >= IDLE_DURATION[kind]) return p;
  const e = envelopeOf(kind, age);
  switch (kind) {
    case 'gole': {
      const drink = smooth((age - 0.7) / 0.45) * (1 - smooth((age - 1.65) / 0.4));
      const lean = smooth(age / 0.5) * (1 - smooth((age - 2.25) / 0.5));
      p.cup = smooth(age / 0.55) * (1 - smooth((age - 2.25) / 0.3));
      p.lean = -0.20 * lean + 0.32 * drink;
      p.nod = 0.24 * drink;
      p.tilt = 0.95 * drink;
      break;
    }
    case 'leque':
      p.nod = -0.16 * e;
      p.twist = 0.06 * e;
      break;
    case 'cocar':
      p.nod = -0.08 * e;
      p.twist = -0.08 * e;
      p.sway = 0.05 * e;
      break;
    case 'recostar':
      p.lean = 0.20 * e;
      p.nod = -0.05 * e;
      p.sway = Math.sin(age * 1.6) * 0.03 * e;
      break;
    case 'rir':
      // A risada vem da barriga: ombros sacodem e a cabeça vai para trás.
      p.lean = (0.10 + Math.sin(age * 21) * 0.018) * e;
      p.nod = (0.16 + Math.sin(age * 21 + 0.6) * 0.03) * e;
      p.bounce = Math.abs(Math.sin(age * 10.5)) * 0.012 * e;
      p.shrug = Math.abs(Math.sin(age * 10.5)) * 0.022 * e;
      break;
    case 'tamborilar':
      p.lean = -0.05 * e;
      p.sway = 0.04 * e;
      break;
    case 'espreguicar':
      p.lean = 0.24 * e;
      p.nod = 0.18 * e;
      p.shrug = 0.04 * e;
      p.twist = Math.sin(age * 2.4) * 0.06 * e;
      break;
    case 'dancar':
      // Balança com a trilha do baile.
      p.sway = Math.sin(age * 5.2) * 0.085 * e;
      p.twist = Math.sin(age * 5.2 + 0.7) * 0.09 * e;
      p.bounce = Math.abs(Math.sin(age * 5.2)) * 0.012 * e;
      p.nod = Math.sin(age * 10.4) * 0.05 * e;
      break;
  }
  return p;
}

/** Quem tem a vez pensa: corpo à frente, cabeça apoiada, olhar nas próprias cartas. */
export function thinkingPose(weight: number, t: number) {
  const w = Math.max(0, Math.min(1, weight));
  return { nod: (-0.13 + Math.sin(t * 0.9) * 0.03) * w, lean: -0.09 * w, sway: (0.035 + Math.sin(t * 0.6) * 0.02) * w };
}
