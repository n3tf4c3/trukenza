import { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * O que deixa o bolicho com cara de festa de amigos: bandeirinhas em volta da sala, varal de lampadinhas
 * saindo da viga do lampião, tapete redondo sob a mesa e vasos floridos. Tudo desenhado aqui, em quatro
 * malhas; nada projeta sombra nem é fonte de luz (as lampadinhas só brilham), então vale em todos os perfis.
 */

const FLAGS = ['#d8483a', '#eab54a', '#3f9a68', '#3f7fb8', '#f3e6cb'];
const BULBS = ['#ffd58a', '#ffc46b', '#ffe3ae', '#ffb27a'];
type Point = [number, number, number];

/** Volta da sala, por dentro das vigas (sala de 12 m, forro a 3,4 m); a frente passa adiante da coifa. */
const BUNTING: [Point, Point][] = [
  [[-5.7, 2.92, -5.3], [0, 2.92, -5.3]], [[0, 2.92, -5.3], [5.7, 2.92, -5.3]],
  [[5.7, 2.92, -5.3], [5.7, 2.92, 0]], [[5.7, 2.92, 0], [5.7, 2.92, 5]],
  [[5.7, 2.92, 5], [0, 2.92, 5]], [[0, 2.92, 5], [-5.7, 2.92, 5]],
  [[-5.7, 2.92, 5], [-5.7, 2.92, 0]], [[-5.7, 2.92, 0], [-5.7, 2.92, -5.3]],
];
const LIGHTS: [Point, Point][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => [[x! * 0.25, 2.95, z! * 0.25], [x! * 5.5, 2.95, z! * 4.9]]);

/** Ponto do barbante que pende entre dois pregos. */
export function hang([a, b]: [Point, Point], u: number, sag: number): THREE.Vector3 {
  return new THREE.Vector3().fromArray(a).lerp(new THREE.Vector3().fromArray(b), u).setY(a[1] + (b[1] - a[1]) * u - sag * 4 * u * (1 - u));
}

function tint(g: THREE.BufferGeometry, color: string): THREE.BufferGeometry {
  const c = new THREE.Color(color);
  const plain = g.index ? g.toNonIndexed() : g;
  const n = plain.getAttribute('position').count;
  plain.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n * 3 }, (_, i) => c.toArray()[i % 3]!), 3));
  plain.deleteAttribute('uv');
  return plain;
}

function string(line: [Point, Point], sag: number, color: string): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(Array.from({ length: 13 }, (_, i) => hang(line, i / 12, sag)));
  return tint(new THREE.TubeGeometry(curve, 24, 0.006, 4), color);
}

/** Bandeirinhas de São João: retângulo com o corte em "v" embaixo. */
function buntingGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  let n = 0;
  for (const line of BUNTING) {
    parts.push(string(line, 0.28, '#6b4a2e'));
    const count = 15;
    for (let i = 0; i < count; i++) {
      const u = (i + 0.5) / count;
      const at = hang(line, u, 0.28);
      const along = hang(line, u + 0.01, 0.28).sub(at).normalize();
      const out = new THREE.Vector3(-along.z, 0, along.x).normalize();
      // Cada uma pende com uma inclinação própria: papel, não azulejo.
      const swing = Math.sin(n * 2.7) * 0.05;
      const p = (x: number, y: number) => at.clone().addScaledVector(along, x).add(new THREE.Vector3(0, y, 0)).addScaledVector(out, -y * swing * 4);
      const tl = p(-0.095, 0), tr = p(0.095, 0), bl = p(-0.095, -0.27), br = p(0.095, -0.27), mid = p(0, -0.18);
      const g = new THREE.BufferGeometry().setFromPoints([tl, bl, mid, tl, mid, tr, tr, mid, br]);
      g.computeVertexNormals();
      parts.push(tint(g, FLAGS[n++ % FLAGS.length]!));
    }
  }
  for (const line of LIGHTS) parts.push(string(line, 0.3, '#3a2a1e'));
  return mergeGeometries(parts)!;
}

function plantGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, color: string, m: THREE.Matrix4) => parts.push(tint(g.applyMatrix4(m), color));
  const move = (x: number, y: number, z: number) => new THREE.Matrix4().makeTranslation(x, y, z);
  const vase = (x: number, y: number, z: number, s: number, leaves: number, flower: string | null) => {
    const base = move(x, y, z).multiply(new THREE.Matrix4().makeScale(s, s, s));
    const profile = [[0.0, 0], [0.13, 0], [0.19, 0.3], [0.215, 0.3], [0.215, 0.36], [0.18, 0.36], [0.17, 0.32], [0, 0.32]].map(([r, h]) => new THREE.Vector2(r, h));
    add(new THREE.LatheGeometry(profile, 20), '#b9623d', base);
    for (let i = 0; i < leaves; i++) {
      const a = i * 2.4, spread = 0.35 + 0.6 * ((i * 0.618) % 1), len = 0.42 + 0.22 * Math.sin(i * 1.7);
      const leaf = new THREE.SphereGeometry(1, 8, 6).applyMatrix4(new THREE.Matrix4().makeScale(0.065, len / 2, 0.014)).translate(0, len / 2, 0);
      // Ponta caída: a folha dobra para fora com a altura.
      const pos = leaf.getAttribute('position');
      for (let k = 0; k < pos.count; k++) pos.setZ(k, pos.getZ(k) + (pos.getY(k) / len) ** 2 * 0.16);
      leaf.computeVertexNormals();
      const turn = new THREE.Matrix4().makeRotationY(a).multiply(new THREE.Matrix4().makeRotationX(spread));
      add(leaf, ['#3f7d45', '#55944d', '#2f6a42'][i % 3]!, base.clone().multiply(move(0, 0.3, 0)).multiply(turn));
      if (flower && i % 2 === 0) {
        const tip = new THREE.Vector3(0, len * 0.95, 0.16).applyMatrix4(turn);
        add(new THREE.SphereGeometry(0.05, 8, 6), flower, base.clone().multiply(move(tip.x, 0.33 + tip.y, tip.z)));
      }
    }
  };
  vase(5.35, 0, -5.35, 1.35, 22, null);
  vase(5.35, 0, 5.3, 1.2, 20, '#e2604f');
  vase(-5.45, 0, -1.75, 1.1, 18, '#eab54a');
  vase(5.8, 1.02, -0.72, 0.5, 14, '#e2604f');
  vase(5.8, 1.02, 0.72, 0.5, 14, '#f0a9b8');
  return mergeGeometries(parts)!;
}

let rug: THREE.CanvasTexture | null = null;
/** Tapete tecido: anéis de cor com triângulos, em tons de terra que não disputam com as cartas. */
function rugTexture(): THREE.CanvasTexture {
  if (rug) return rug;
  const s = 1024, c = s / 2;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = s;
  const g = canvas.getContext('2d')!;
  const disc = (r: number, color: string) => {
    g.fillStyle = color;
    g.beginPath();
    g.arc(c, c, r * c, 0, Math.PI * 2);
    g.fill();
  };
  const teeth = (r: number, h: number, n: number, color: string) => {
    g.fillStyle = color;
    for (let i = 0; i < n; i++) {
      const at = (k: number, q: number): [number, number] => [c + Math.cos(((i + k) / n) * Math.PI * 2) * q * c, c + Math.sin(((i + k) / n) * Math.PI * 2) * q * c];
      g.beginPath();
      g.moveTo(...at(0, r));
      g.lineTo(...at(0.5, r + h));
      g.lineTo(...at(1, r));
      g.fill();
    }
  };
  disc(1, '#e0cba0'); disc(0.965, '#8f3b2e'); teeth(0.86, 0.075, 60, '#e2b45c'); disc(0.86, '#e0cba0'); disc(0.835, '#39695f');
  teeth(0.71, 0.09, 48, '#e0cba0'); disc(0.71, '#b5523b'); disc(0.6, '#e2b45c'); disc(0.575, '#8f3b2e'); disc(0.4, '#39695f');
  // Trama: fios concêntricos quase invisíveis.
  for (let r = 4; r < c; r += 4) {
    g.strokeStyle = r % 8 ? 'rgba(40,20,10,0.10)' : 'rgba(255,240,215,0.07)';
    g.lineWidth = 2;
    g.beginPath();
    g.arc(c, c, r, 0, Math.PI * 2);
    g.stroke();
  }
  rug = new THREE.CanvasTexture(canvas);
  rug.colorSpace = THREE.SRGBColorSpace;
  rug.anisotropy = 8;
  return rug;
}

const PER_LINE = 14;

export function Aconchego() {
  const bunting = useMemo(buntingGeometry, []);
  const plants = useMemo(plantGeometry, []);
  const map = useMemo(rugTexture, []);
  const bulbs = useRef<THREE.InstancedMesh>(null);
  const glow = useRef<THREE.MeshBasicMaterial>(null);
  useLayoutEffect(() => {
    const mesh = bulbs.current!;
    const m = new THREE.Matrix4();
    const c = new THREE.Color();
    LIGHTS.forEach((line, l) => {
      for (let i = 0; i < PER_LINE; i++) {
        const at = hang(line, (i + 0.7) / PER_LINE, 0.3);
        const k = l * PER_LINE + i;
        mesh.setMatrixAt(k, m.makeScale(1, 1.3, 1).setPosition(at.x, at.y - 0.04, at.z));
        mesh.setColorAt(k, c.set(BULBS[k % BULBS.length]!));
      }
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, []);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    glow.current?.color.setScalar(1.12 + 0.06 * Math.sin(t * 1.3) + 0.03 * Math.sin(t * 3.1));
  });
  return (
    <>
      <mesh geometry={bunting}>
        <meshStandardMaterial vertexColors side={THREE.DoubleSide} roughness={0.95} />
      </mesh>
      <mesh geometry={plants}>
        <meshStandardMaterial vertexColors roughness={0.8} />
      </mesh>
      <instancedMesh ref={bulbs} args={[undefined, undefined, LIGHTS.length * PER_LINE]}>
        <sphereGeometry args={[0.032, 10, 8]} />
        <meshBasicMaterial ref={glow} />
      </instancedMesh>
      <mesh position={[0, 0.006, 0]} rotation-x={-Math.PI / 2} receiveShadow>
        <circleGeometry args={[2.75, 64]} />
        <meshStandardMaterial map={map} color="#d9cdbf" roughness={1} />
      </mesh>
    </>
  );
}
