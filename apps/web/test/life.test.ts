import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { CHARACTER_IDS } from '../../../packages/shared/src/characters.ts';
import { IDLE_DURATION, type IdleKind } from '../src/acting.ts';
import { blinkAt, EXPRESSIONS, FACE_KEYS, faceFor, fadeMood, LIDS_MEET, RESTING, type FaceContext } from '../src/emotion.ts';
import { gestureHand, idleHand, type HandPose } from '../src/hands.ts';
import type { GestureKind } from '../src/performance.ts';
import { mouthShape } from '../src/scene/mouth.ts';
import { boneWeights, drift, FOREARM, solveArm, Spring, UPPER_ARM } from '../src/scene/rig.ts';

const KINDS: GestureKind[] = ['canto', 'quero', 'recusa', 'jogar', 'vaza', 'vitoria', 'derrota'];
const FRAME = { sx: 0.2, r: 0.24 };
const calm = (character: FaceContext['character']): FaceContext => ({
  character, mood: 0, gesture: undefined, gestureAge: 0, idle: undefined, idleAge: 0, think: 0, challengeAge: -1, speechAge: -1, connected: true,
});

test('a malha contínua tem pesos que somam 1 e não rasgam entre vértices vizinhos', () => {
  const build = { sx: 0.2, hx: 0.09, r: 0.24 };
  const dense = (x: number, y: number) => {
    const out = boneWeights(x, y, build, []);
    assert.ok(out.length >= 2 && out.length <= 8, 'de um a quatro ossos');
    const all = new Array<number>(15).fill(0);
    for (let k = 0; k < out.length; k += 2) all[out[k]!]! += out[k + 1]!;
    assert.ok(Math.abs(all.reduce((a, b) => a + b, 0) - 1) < 1e-3, `soma em ${x},${y}`);
    return all;
  };
  for (let y = -0.95; y < 0.9; y += 0.02) for (let x = -0.62; x < 0.62; x += 0.02) dense(x, y);
  // Ao longo do eixo do braço e da coluna, a passagem de um osso ao outro é gradual.
  for (const path of [(s: number) => [0.2 + s * 0.55 * Math.sin(0.8727), 0.52 - s * 0.55 * Math.cos(0.8727)], (s: number) => [0, 0.9 - s * 0.9]]) {
    let previous: number[] | null = null;
    for (let s = 0; s <= 1; s += 0.005) {
      const now = dense(path(s)[0]!, path(s)[1]!);
      if (previous) now.forEach((w, i) => assert.ok(Math.abs(w - previous![i]!) < 0.2, `osso ${i} saltou`));
      previous = now;
    }
  }
});

test('o braço leva o pulso ao alvo alcançável e estica, sem quebrar, quando está longe', () => {
  const shoulder = new THREE.Vector3(0.2, 0.42, 0);
  const pole = new THREE.Vector3(0.4, -1, 0.3);
  const reach = (target: THREE.Vector3) => {
    const upper = new THREE.Quaternion();
    const bend = solveArm(shoulder, target, pole, upper);
    const fore = upper.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), bend));
    return shoulder.clone().add(new THREE.Vector3(0, -UPPER_ARM, 0).applyQuaternion(upper)).add(new THREE.Vector3(0, -FOREARM, 0).applyQuaternion(fore));
  };
  for (const [x, y, z] of [[0.2, 0.17, -0.35], [0.1, 0.5, -0.3], [0.32, 0.75, -0.1], [0, 0.35, -0.36]] as const) {
    const target = new THREE.Vector3(x, y, z);
    assert.ok(reach(target).distanceTo(target) < 1e-3, `pulso longe de ${x},${y},${z}`);
  }
  const far = reach(new THREE.Vector3(0.2, 0.42, -3));
  assert.ok([far.x, far.y, far.z].every(Number.isFinite) && far.distanceTo(shoulder) < UPPER_ARM + FOREARM);
});

test('as mãos saem do repouso e voltam sem saltos em todo gesto e ação ociosa', () => {
  const check = (name: string, at: (t: number) => HandPose, end: number) => {
    assert.equal(at(0).w, 0, name);
    assert.equal(at(end + 0.6).w, 0, name);
    let previous = at(0);
    for (let t = 0; t <= end + 0.6; t += 0.01) {
      const p = at(t);
      assert.ok(Object.values(p).every(Number.isFinite), name);
      assert.ok(Math.abs(p.w - previous.w) < 0.16, `${name}: peso saltou em ${t.toFixed(2)}`);
      if (p.w > 0.3 && previous.w > 0.3) assert.ok(Math.hypot(p.x - previous.x, p.y - previous.y, p.z - previous.z) < 0.09, `${name}: mão saltou em ${t.toFixed(2)}`);
      previous = p;
    }
  };
  for (const c of CHARACTER_IDS) for (const kind of KINDS) check(`${c}/${kind}`, (t) => gestureHand(c, kind, t, FRAME), 2);
  for (const kind of Object.keys(IDLE_DURATION) as IdleKind[]) check(kind, (t) => idleHand(kind, t, FRAME), IDLE_DURATION[kind]);
});

test('cada rosto tem repouso próprio, olhos abertos, e reage só ao que é público', () => {
  assert.equal(new Set(CHARACTER_IDS.map((c) => JSON.stringify(RESTING[c]))).size, CHARACTER_IDS.length);
  for (const c of CHARACTER_IDS) {
    const rest = faceFor(calm(c));
    assert.deepEqual(rest, RESTING[c]);
    assert.ok(rest.smile > 0.3 && rest.lidUp > 0.5, `${c} em paz tem cara amigável`);
    assert.ok(faceFor({ ...calm(c), gesture: 'vitoria', gestureAge: 0.7 }).smile > 0.8);
    assert.ok(faceFor({ ...calm(c), gesture: 'derrota', gestureAge: 0.7 }).smile < 0);
    assert.ok(faceFor({ ...calm(c), gesture: 'canto', gestureAge: 0.5 }).open > 0.8);
    assert.ok(faceFor({ ...calm(c), challengeAge: 0.4 }).lidUp > rest.lidUp, `${c} arregala os olhos`);
    assert.deepEqual(faceFor({ ...calm(c), gesture: 'vitoria', gestureAge: 3 }), rest);
    for (const k of FACE_KEYS) assert.ok(Number.isFinite(faceFor({ ...calm(c), mood: -1, think: 1, speechAge: 2 })[k]));
  }
  assert.ok(EXPRESSIONS.gargalhada.smile > EXPRESSIONS.firme.smile);
  assert.ok(Math.abs(fadeMood(1, 30)) < 0.01, 'o humor passa');
});

test('piscada fecha por completo, abre de novo e as bordas se encontram', () => {
  assert.equal(blinkAt(-1), 0);
  assert.equal(blinkAt(0.3), 0);
  assert.equal(blinkAt(0.09), 1);
  assert.ok(LIDS_MEET < 0 && LIDS_MEET > -0.6);
});

test('a boca sorri, cai, abre e faz "ó"', () => {
  const pose = { smile: 0, open: 0, round: 0, width: 1, shift: 0 };
  const corner = (smile: number) => mouthShape({ ...pose, smile }, 1)[0]![1]! - mouthShape({ ...pose, smile }, 1)[Math.floor(mouthShape(pose, 1).length / 2)]![1]!;
  assert.ok(corner(1) > 0 && corner(-1) < 0);
  const gap = (open: number) => Math.max(...mouthShape({ ...pose, open }, 1).map(([, up, down]) => up! - down!));
  assert.ok(gap(0) < 1e-6 && gap(1) > 0.05);
  const width = (round: number) => mouthShape({ ...pose, round }, 1).at(-1)![0]!;
  assert.ok(width(1) < width(0) * 0.7);
});

test('molas chegam ao alvo e continuam estáveis a 10 quadros por segundo', () => {
  for (const dt of [1 / 60, 0.1]) {
    const s = new Spring(0);
    for (let t = 0; t < 4; t += dt) assert.ok(Math.abs(s.to(1, dt)) < 1.4);
    assert.ok(Math.abs(s.value - 1) < 0.01);
  }
  for (let t = 0; t < 60; t += 0.5) assert.ok(Math.abs(drift(t, 7)) <= 1);
});
