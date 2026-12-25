import * as THREE from 'three';
import type { CharacterId } from '@trukenza/shared';

/**
 * A boca dos personagens: uma malha pequena redesenhada a cada quadro sobre a curva do rosto, porque muda de
 * forma o tempo todo (sorriso, espanto, fala, bico). Fundo, língua, dentes e lábios num material só, com a cor
 * nos vértices. `mouthShape` é pura; `Mouth` só a leva para a geometria.
 */

export interface MouthPose {
  /** -1 cantos para baixo … 1 sorriso largo. */
  smile: number;
  /** 0 fechada … 1 bem aberta. */
  open: number;
  /** 1 = "ó". */
  round: number;
  /** Largura (sinais: bico, lábio mordido). */
  width: number;
  /** Deslocamento lateral, em metros (sinal da boca torta). */
  shift: number;
}

const COLUMNS = 15;
const SIDES = 6;
const LOOP = COLUMNS * 2 - 2;

/** Curvas do lábio de cima e de baixo: [x, cima, baixo] por coluna, em metros, centradas na boca. */
export function mouthShape(m: MouthPose, scale: number, cat = false, columns = COLUMNS, inset = 1): number[][] {
  const w = 0.056 * scale * (1 + 0.24 * Math.max(0, m.smile) - 0.48 * m.round) * m.width;
  const out: number[][] = [];
  for (let i = 0; i < columns; i++) {
    const u = (-1 + (2 * i) / (columns - 1)) * inset;
    const arch = Math.max(0, 1 - u * u);
    const dome = Math.sqrt(arch);
    // Gato: dois arcos que se encontram no meio, somem quando a boca abre.
    const curve = m.smile * 0.027 * scale * (u * u - 0.3) - (cat ? 0.009 * scale * Math.abs(Math.sin(Math.PI * u)) * (1 - Math.min(1, m.open * 2)) : 0);
    const full = arch + (dome - arch) * (0.35 + 0.65 * m.round);
    const up = curve + m.open * 0.017 * scale * full * (1 - 0.6 * Math.max(0, m.smile) * (1 - m.round));
    const down = curve - m.open * 0.052 * scale * full;
    out.push([u * w + m.shift, up, down]);
  }
  return out;
}

/** Relevo do rosto em volta da boca: profundidade z da pele numa grade, por interpolação. */
export class FaceRelief {
  private readonly nx = 21;
  private readonly ny = 17;
  private readonly z: Float32Array;
  private readonly halfWidth: number;
  private readonly y0: number;
  private readonly y1: number;
  constructor(meshes: { position: ArrayLike<number>; index: ArrayLike<number> }[], halfWidth: number, y0: number, y1: number) {
    this.halfWidth = halfWidth;
    this.y0 = y0;
    this.y1 = y1;
    this.z = new Float32Array(this.nx * this.ny).fill(Infinity);
    const { nx, ny } = this;
    const gx = (x: number) => ((x + halfWidth) / (2 * halfWidth)) * (nx - 1);
    const gy = (y: number) => ((y - y0) / (y1 - y0)) * (ny - 1);
    for (const { position: v, index } of meshes) {
      for (let f = 0; f < index.length; f += 3) {
        const [a, b, c] = [index[f]! * 3, index[f + 1]! * 3, index[f + 2]! * 3];
        const [ax, ay, bx, by, cx, cy] = [gx(v[a]!), gy(v[a + 1]!), gx(v[b]!), gy(v[b + 1]!), gx(v[c]!), gy(v[c + 1]!)];
        const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
        if (Math.abs(area) < 1e-9 || Math.min(v[a + 2]!, v[b + 2]!, v[c + 2]!) > 0) continue;
        for (let j = Math.max(0, Math.ceil(Math.min(ay, by, cy))); j <= Math.min(ny - 1, Math.max(ay, by, cy)); j++) {
          for (let i = Math.max(0, Math.ceil(Math.min(ax, bx, cx))); i <= Math.min(nx - 1, Math.max(ax, bx, cx)); i++) {
            const s = ((i - ax) * (cy - ay) - (cx - ax) * (j - ay)) / area;
            const t = ((bx - ax) * (j - ay) - (i - ax) * (by - ay)) / area;
            if (s < -1e-6 || t < -1e-6 || s + t > 1 + 1e-6) continue;
            const z = v[a + 2]! + s * (v[b + 2]! - v[a + 2]!) + t * (v[c + 2]! - v[a + 2]!);
            const k = j * nx + i;
            if (z < this.z[k]!) this.z[k] = z;
          }
        }
      }
    }
  }
  /** z da pele em (x, y); fora do rosto, o ponto conhecido mais próximo. */
  at(x: number, y: number): number {
    const { nx, ny } = this;
    const fx = Math.max(0, Math.min(nx - 1.001, ((x + this.halfWidth) / (2 * this.halfWidth)) * (nx - 1)));
    const fy = Math.max(0, Math.min(ny - 1.001, ((y - this.y0) / (this.y1 - this.y0)) * (ny - 1)));
    const i = Math.floor(fx), j = Math.floor(fy);
    let sum = 0, total = 0;
    for (const [di, dj] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) {
      const z = this.z[(j + dj) * nx + i + di]!;
      const w = (di ? fx - i : 1 - fx + i) * (dj ? fy - j : 1 - fy + j) + 1e-6;
      if (Number.isFinite(z)) { sum += z * w; total += w; }
    }
    return total > 0 ? sum / total : 0;
  }
}

const LIPS: Record<CharacterId, string> = {
  neymt: '#b8404a', presuntinho: '#c2566e', moleti: '#a4573f', baiaca: '#6a352a', luistesoura: '#a55f48',
  sardinha: '#4a5660', gordodofusca: '#8a4c36', tiba: '#98553c', negon: '#552e24',
};

export class Mouth {
  readonly mesh: THREE.Mesh;
  private readonly position: THREE.BufferAttribute;
  private readonly normal: THREE.BufferAttribute;
  private readonly scale: number;
  /** Altura da boca a partir do centro da cabeça. */
  readonly y: number;

  private readonly character: CharacterId;
  private readonly relief: FaceRelief;
  constructor(character: CharacterId, r: number, relief: FaceRelief) {
    this.character = character;
    this.relief = relief;
    this.scale = r / 0.22;
    this.y = MOUTH_Y(character, r);
    const braces = character === 'negon';
    const strips = 3; // fundo, língua, dentes
    const count = strips * COLUMNS * 2 + LOOP * SIDES + (braces ? COLUMNS * 2 + 5 * 8 : 0);
    const color = new Float32Array(count * 3);
    const index: number[] = [];
    const paint = (from: number, n: number, hex: string) => {
      const c = new THREE.Color(hex);
      for (let i = from; i < from + n; i++) c.toArray(color, i * 3);
    };
    const strip = (from: number, columns = COLUMNS) => {
      for (let i = 0; i < columns - 1; i++) index.push(from + i * 2, from + i * 2 + 2, from + i * 2 + 1, from + i * 2 + 2, from + i * 2 + 3, from + i * 2 + 1);
    };
    ['#3b1418', '#d9707a', '#fffaf0'].forEach((hex, k) => {
      paint(k * COLUMNS * 2, COLUMNS * 2, hex);
      strip(k * COLUMNS * 2);
    });
    const lips = strips * COLUMNS * 2;
    paint(lips, LOOP * SIDES, LIPS[character]);
    for (let i = 0; i < LOOP; i++) for (let s = 0; s < SIDES; s++) {
      const a = lips + i * SIDES + s, b = lips + i * SIDES + ((s + 1) % SIDES);
      const c = lips + ((i + 1) % LOOP) * SIDES + s, d = lips + ((i + 1) % LOOP) * SIDES + ((s + 1) % SIDES);
      index.push(a, c, b, b, c, d);
    }
    if (braces) {
      // Aparelho: fio metálico e cinco bráquetes com elástico azul, presos aos dentes.
      const wire = lips + LOOP * SIDES;
      paint(wire, COLUMNS * 2, '#8ea4b3');
      strip(wire);
      for (let k = 0; k < 5; k++) for (const [j, hex] of [[0, '#447fc7'], [1, '#c3d0d8']] as const) {
        const q = wire + COLUMNS * 2 + k * 8 + j * 4;
        paint(q, 4, hex);
        index.push(q, q + 2, q + 1, q + 2, q + 3, q + 1);
      }
    }
    const geometry = new THREE.BufferGeometry();
    this.position = new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage);
    const normals = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) normals[i * 3 + 2] = -1;
    this.normal = new THREE.BufferAttribute(normals, 3).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('position', this.position);
    geometry.setAttribute('normal', this.normal);
    geometry.setAttribute('color', new THREE.BufferAttribute(color, 3));
    geometry.setIndex(index);
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, envMapIntensity: 0.5 });
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.name = 'boca';
  }

  update(m: MouthPose): void {
    const { position: p, normal: n, scale, relief, y: my } = this;
    const cat = this.character === 'sardinha';
    const put = (i: number, x: number, y: number, off: number) => p.setXYZ(i, x, my + y, relief.at(x, my + y) - off * scale);
    const curve = mouthShape(m, scale, cat);
    const inner = mouthShape(m, scale, cat, COLUMNS, 0.86);
    curve.forEach(([x, up, down], i) => {
      put(i * 2, x!, up!, 0.0025);
      put(i * 2 + 1, x!, down!, 0.0025);
      // Língua: meia-lua que sobe do lábio de baixo.
      const u = -1 + (2 * i) / (COLUMNS - 1);
      const gap = up! - down!;
      const rise = Math.max(0, 1 - u * u * 1.7) * Math.min(gap * 0.42, 0.018 * scale);
      put(COLUMNS * 2 + i * 2, x! * 0.92, down! + rise, 0.0038);
      put(COLUMNS * 2 + i * 2 + 1, x! * 0.92, down!, 0.0038);
    });
    inner.forEach(([x, up, down], i) => {
      const tooth = Math.min((up! - down!) * 0.5, (this.character === 'negon' ? 0.026 : 0.017) * scale);
      put(COLUMNS * 4 + i * 2, x!, up!, 0.0050);
      put(COLUMNS * 4 + i * 2 + 1, x!, up! - tooth, 0.0050);
      if (this.character !== 'negon') return;
      const wire = COLUMNS * 6 + LOOP * SIDES;
      put(wire + i * 2, x!, up! - tooth * 0.52, 0.0062);
      put(wire + i * 2 + 1, x!, up! - tooth * 0.62, 0.0062);
      const k = (i - 3) / 2;
      if (k < 0 || k > 4 || !Number.isInteger(k)) return;
      for (const [j, half, off] of [[0, 0.30, 0.0070], [1, 0.17, 0.0080]] as const) {
        const q = wire + COLUMNS * 2 + k * 8 + j * 4;
        const hw = Math.min(0.0062 * scale, tooth) * (half / 0.30);
        const y = up! - tooth * 0.57;
        put(q, x! - hw, y + tooth * half, off);
        put(q + 1, x! - hw, y - tooth * half, off);
        put(q + 2, x! + hw, y + tooth * half, off);
        put(q + 3, x! + hw, y - tooth * half, off);
      }
    });
    // Lábios: um tubo fino em volta da abertura; fechada, vira a linha da boca.
    const loop = (i: number): [number, number] => {
      const k = ((i % LOOP) + LOOP) % LOOP;
      const c = k < COLUMNS ? curve[k]! : curve[LOOP - k]!;
      return [c[0]!, k < COLUMNS ? c[1]! : c[2]!];
    };
    for (let i = 0; i < LOOP; i++) {
      const [x, y] = loop(i);
      const [ax, ay] = loop(i - 1);
      const [bx, by] = loop(i + 1);
      const len = Math.hypot(bx - ax, by - ay) || 1;
      const nx = -(by - ay) / len, ny = (bx - ax) / len;
      const u = i < COLUMNS ? i / (COLUMNS - 1) : (LOOP - i) / (COLUMNS - 1);
      const radius = (cat ? 0.0032 : 0.0036 + 0.0026 * Math.sin(Math.PI * u)) * scale;
      const z = relief.at(x, my + y) - 0.0030 * scale;
      for (let s = 0; s < SIDES; s++) {
        const a = (s / SIDES) * Math.PI * 2;
        const k = COLUMNS * 6 + i * SIDES + s;
        p.setXYZ(k, x + nx * Math.cos(a) * radius, my + y + ny * Math.cos(a) * radius, z - Math.sin(a) * radius);
        n.setXYZ(k, nx * Math.cos(a), ny * Math.cos(a), -Math.sin(a));
      }
    }
    p.needsUpdate = n.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

/** Abaixo do nariz (e do focinho, no porco e no gato). */
export function MOUTH_Y(character: CharacterId, r: number): number {
  return r * (character === 'presuntinho' ? -0.60 : character === 'sardinha' ? -0.50 : character === 'moleti' ? -0.56 : character === 'luistesoura' ? -0.54 : -0.47);
}
