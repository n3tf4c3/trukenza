import * as THREE from 'three';

/**
 * Esqueleto dos personagens. O Blender entrega o corpo numa malha só, em pose A (`personagens.py`); aqui ela
 * ganha ossos e pesos calculados pela posição de cada vértice, e os braços alcançam um ponto (`solveArm`) em
 * vez de girar em torno do ombro. É o que tira o jeito de boneco de madeira: cotovelo, pulso, cintura e joelho
 * dobram a própria roupa, e a mão que está na mesa continua na mesa enquanto o corpo respira.
 *
 * Origem no quadril, frente em -z; índice 0 = esquerda do personagem (x negativo), 1 = direita.
 */

/** Medidas comuns, iguais às do script do Blender. */
export const SHOULDER_Y = 0.52;
export const UPPER_ARM = 0.25;
export const FOREARM = 0.24;
export const ARM_ANGLE = (50 * Math.PI) / 180;
export const SHIN = 0.42;
export const CHEST_Y = 0.1;
export const NECK_Y = 0.66;
/** Do pulso ao meio da palma. */
export const PALM = 0.07;

/** Medidas de cada um, gravadas pelo Blender nos `extras` do nó `corpo`. */
export interface Build {
  /** Meia distância entre os ombros. */
  sx: number;
  /** Meia distância entre os quadris. */
  hx: number;
  /** Raio da cabeça. */
  r: number;
}

export const BONE = {
  hips: 0, chest: 1, head: 2,
  arm: [3, 6], fore: [4, 7], hand: [5, 8],
  thigh: [9, 12], shin: [10, 13], foot: [11, 14],
} as const;
const BONE_COUNT = 15;

const step = (a: number, b: number, v: number) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Pesos de um vértice da pose A: até quatro ossos, soma 1. Escreve em `out` como [osso, peso, …]. */
export function boneWeights(x: number, y: number, b: Build, out: number[]): number[] {
  out.length = 0;
  const add = (bone: number, w: number) => {
    if (w > 1e-4) out.push(bone, w);
  };
  const side = x < 0 ? 0 : 1;
  // Ao longo do braço (0 no ombro) e quanto acima do eixo dele: abaixo, já é a lateral do tronco.
  const dx = Math.abs(x) - b.sx;
  const dy = y - SHOULDER_Y;
  const along = dx * Math.sin(ARM_ANGLE) - dy * Math.cos(ARM_ANGLE);
  const above = dx * Math.cos(ARM_ANGLE) + dy * Math.sin(ARM_ANGLE);
  const arm = step(-0.05, 0.07, along) * step(-0.11, -0.06, above);
  if (arm > 1e-4) {
    const hand = step(0.47, 0.515, along);
    const fore = step(UPPER_ARM - 0.055, UPPER_ARM + 0.055, along);
    add(BONE.chest, 1 - arm);
    add(BONE.arm[side]!, arm * (1 - fore));
    add(BONE.fore[side]!, arm * fore * (1 - hand));
    add(BONE.hand[side]!, arm * fore * hand);
    return out;
  }
  if (y < 0.05) {
    const leg = step(0.05, -0.13, y);
    const right = step(-0.02, 0.02, x);
    if (y > -0.2) {
      add(BONE.hips, 1 - leg);
      add(BONE.thigh[0], leg * (1 - right));
      add(BONE.thigh[1], leg * right);
      return out;
    }
    const shin = step(-SHIN + 0.06, -SHIN - 0.06, y);
    const foot = step(-0.82, -0.87, y);
    add(BONE.thigh[side]!, 1 - shin);
    add(BONE.shin[side]!, shin * (1 - foot));
    add(BONE.foot[side]!, shin * foot);
    return out;
  }
  // Cintura flexível; o alto do pescoço acompanha a cabeça.
  const neck = Math.abs(x) < 0.09 ? step(0.62, 0.71, y) : 0;
  const chest = step(0, 0.3, y);
  add(BONE.hips, 1 - chest);
  add(BONE.chest, chest * (1 - neck));
  add(BONE.head, neck);
  return out;
}

/** Acrescenta pesos à geometria (uma vez: os clones a compartilham). */
export function skinGeometry(geometry: THREE.BufferGeometry, b: Build): void {
  if (geometry.getAttribute('skinWeight')) return;
  const p = geometry.getAttribute('position');
  const index = new Uint8Array(p.count * 4);
  const weight = new Float32Array(p.count * 4);
  const w: number[] = [];
  for (let i = 0; i < p.count; i++) {
    boneWeights(p.getX(i), p.getY(i), b, w);
    let total = 0;
    for (let k = 0; k < w.length; k += 2) total += w[k + 1]!;
    for (let k = 0; k < 4 && k * 2 < w.length; k++) {
      index[i * 4 + k] = w[k * 2]!;
      weight[i * 4 + k] = w[k * 2 + 1]! / total;
    }
  }
  geometry.setAttribute('skinIndex', new THREE.BufferAttribute(index, 4));
  geometry.setAttribute('skinWeight', new THREE.BufferAttribute(weight, 4));
}

export interface Rig {
  hips: THREE.Bone;
  chest: THREE.Bone;
  /** Gira na base do crânio; o centro da cabeça fica em `headCenter`, dentro dele. */
  head: THREE.Bone;
  headCenter: THREE.Group;
  arm: THREE.Bone[];
  fore: THREE.Bone[];
  hand: THREE.Bone[];
  thigh: THREE.Bone[];
  shin: THREE.Bone[];
  foot: THREE.Bone[];
  skins: THREE.SkinnedMesh[];
  dispose(): void;
}

/** Monta os ossos na pose A e veste a malha do corpo neles. */
export function buildRig(body: THREE.Object3D, b: Build): Rig {
  const bones = Array.from({ length: BONE_COUNT }, () => new THREE.Bone());
  const at = (i: number) => bones[i]!;
  const hang = (parent: number, child: number, x: number, y: number) => {
    at(child).position.set(x, y, 0);
    at(parent).add(at(child));
  };
  hang(BONE.hips, BONE.chest, 0, CHEST_Y);
  hang(BONE.chest, BONE.head, 0, NECK_Y - CHEST_Y);
  for (const i of [0, 1] as const) {
    const s = i === 0 ? -1 : 1;
    hang(BONE.chest, BONE.arm[i], s * b.sx, SHOULDER_Y - CHEST_Y);
    at(BONE.arm[i]).rotation.z = s * ARM_ANGLE;
    hang(BONE.arm[i], BONE.fore[i], 0, -UPPER_ARM);
    hang(BONE.fore[i], BONE.hand[i], 0, -FOREARM);
    hang(BONE.hips, BONE.thigh[i], s * b.hx, 0);
    hang(BONE.thigh[i], BONE.shin[i], 0, -SHIN);
    hang(BONE.shin[i], BONE.foot[i], 0, -SHIN);
  }
  const headCenter = new THREE.Group();
  headCenter.position.y = 0.62 + b.r - NECK_Y;
  at(BONE.head).add(headCenter);
  at(0).updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);
  const skins: THREE.SkinnedMesh[] = [];
  body.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    skinGeometry(mesh.geometry, b);
    const skin = new THREE.SkinnedMesh(mesh.geometry, mesh.material);
    skin.bind(skeleton, new THREE.Matrix4());
    // A pose muda a cada quadro: a esfera da pose A não serve para descartar a malha.
    skin.frustumCulled = false;
    skin.castShadow = skin.receiveShadow = true;
    skins.push(skin);
  });
  const pair = (ids: readonly number[]) => ids.map((i) => at(i));
  return {
    hips: at(0), chest: at(1), head: at(2), headCenter, skins,
    arm: pair(BONE.arm), fore: pair(BONE.fore), hand: pair(BONE.hand),
    thigh: pair(BONE.thigh), shin: pair(BONE.shin), foot: pair(BONE.foot),
    dispose: () => skeleton.dispose(),
  };
}

const t = new THREE.Vector3();
const p = new THREE.Vector3();
const u = new THREE.Vector3();
const h = new THREE.Vector3();
const z = new THREE.Vector3();
const basis = new THREE.Matrix4();

/**
 * Braço de dois segmentos: orienta o ombro (`upper`) e devolve a dobra do cotovelo para o pulso chegar a
 * `target`. `pole` diz para que lado o cotovelo cai. Tudo no referencial do peito. Alvo longe demais: o braço
 * estica nessa direção, sem travar reto.
 */
export function solveArm(shoulder: THREE.Vector3, target: THREE.Vector3, pole: THREE.Vector3, upper: THREE.Quaternion): number {
  t.copy(target).sub(shoulder);
  const reach = Math.max(0.14, Math.min((UPPER_ARM + FOREARM) * 0.985, t.length()));
  if (t.lengthSq() < 1e-8) t.set(0, -1, 0);
  t.normalize();
  p.copy(pole).addScaledVector(t, -pole.dot(t));
  if (p.lengthSq() < 1e-6) p.set(0, 0, 1).addScaledVector(t, -t.z);
  p.normalize();
  const cosA = (UPPER_ARM ** 2 + reach ** 2 - FOREARM ** 2) / (2 * UPPER_ARM * reach);
  const a = Math.acos(Math.max(-1, Math.min(1, cosA)));
  u.copy(t).multiplyScalar(Math.cos(a)).addScaledVector(p, Math.sin(a));
  // Eixo da dobradiça: girar em +x leva o antebraço do cotovelo para o alvo.
  h.crossVectors(p, t).normalize();
  u.negate();
  z.crossVectors(h, u);
  upper.setFromRotationMatrix(basis.makeBasis(h, u, z));
  const cosE = (UPPER_ARM ** 2 + FOREARM ** 2 - reach ** 2) / (2 * UPPER_ARM * FOREARM);
  return Math.PI - Math.acos(Math.max(-1, Math.min(1, cosE)));
}

/** Mola amortecida: chega ao alvo com um leve passar do ponto, como um corpo de verdade. */
export class Spring {
  value: number;
  velocity = 0;
  private readonly frequency: number;
  private readonly damping: number;
  constructor(value = 0, frequency = 2.2, damping = 0.7) {
    this.value = value;
    this.frequency = frequency;
    this.damping = damping;
  }
  to(target: number, dt: number): number {
    // Passos curtos: estável também a 10 quadros por segundo.
    const w = this.frequency * Math.PI * 2;
    const n = Math.max(1, Math.ceil(dt / 0.012));
    const d = dt / n;
    for (let i = 0; i < n; i++) {
      this.velocity += (w * w * (target - this.value) - 2 * this.damping * w * this.velocity) * d;
      this.value += this.velocity * d;
    }
    return this.value;
  }
  reset(value: number): void {
    this.value = value;
    this.velocity = 0;
  }
}

/** Oscilação lenta que nunca se repete igual (senos sem período comum), entre -1 e 1. */
export function drift(time: number, seed: number): number {
  return (Math.sin(time * 0.83 + seed) + Math.sin(time * 0.47 + seed * 2.3) * 0.8 + Math.sin(time * 1.31 + seed * 4.1) * 0.45) / 2.25;
}
