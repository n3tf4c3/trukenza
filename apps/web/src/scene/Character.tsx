import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { CHARACTERS, SIGNAL_DURATION_MS, type CharacterId, type SignalId } from '@trukenza/shared';
import type { Card } from '@trukenza/game-engine';
import { Portrait } from '../ui/Portrait';
import { CHAIR_RADIUS, CUP_RADIUS, CUP_SIDE, DOOR, SEAT_HEIGHT, TABLE_HEIGHT, polar } from './layout';
import { useCupModel } from './Bolicho';
import { idleSound } from '../sound';
import { HeldCards } from './Cards';
import { localAvatar } from './avatar';
import { htmlLayer } from './htmlLayer';
import { useCharacterModel } from './personagens';
import { CHEST_Y, PALM, SHOULDER_Y, Spring, drift, solveArm } from './rig';
import type { Gesture } from '../store';
import { signalPose, smooth } from '../performance';
import { GOLE_HELD, IDLE_DURATION, characterGesture, idlePose, pickIdle, thinkingPose, type IdleKind } from '../acting';
import { FACE_KEYS, LIDS_MEET, MOOD_OF, RESTING, blinkAt, fadeMood, faceFor, type Face } from '../emotion';
import { SEATED_HIP_Y, SIT_FORWARD, TABLE_EDGE_Z, TABLE_WRIST_Y, chinHand, drumming, gestureHand, idleHand, type HandPose } from '../hands';

/**
 * Um personagem na mesa. O modelo vem de `personagens.ts` (corpo contínuo com ossos e rosto em peças); este
 * componente o anima: andar até a cadeira contornando a mesa, sentar, respirar, gesticular, olhar e sentir.
 * As mãos seguem pontos do espaço (`hands.ts`) por cinemática inversa; o rosto segue `emotion.ts`; molas dão o
 * peso e o pequeno passar do ponto que um corpo tem. O modelo olha para -z local.
 */

export interface Pose {
  position: [number, number, number];
  rotationY: number;
}

interface CharacterProps {
  id: string;
  character: CharacterId;
  name: string;
  target: Pose;
  /** O alvo é uma cadeira: ao chegar, senta. */
  seatTarget: boolean;
  /** Começa já no alvo (quem já estava sentado quando a mesa apareceu). */
  startAtTarget: boolean;
  connected: boolean;
  ready: boolean;
  host: boolean;
  bot: boolean;
  isMe: boolean;
  /** Cartas na mão: as do próprio jogador com a frente virada para ele; as dos outros, só o verso. */
  hand: Card[] | number;
  handKey: number;
  /** Esconde o boneco quando ele estiver sentado (visão de perto, em primeira pessoa). */
  hideSeated: boolean;
  /** Gesto do último acontecimento público desta cadeira (canto ou vitória). */
  gesture: Gesture | undefined;
  /** É a vez de quem está aqui (destaca a etiqueta). */
  active: boolean;
  playing: boolean;
  focus: [number, number, number] | null;
  speakingAt: number | null;
  signal: { signal: SignalId; at: number } | undefined;
  /** Cadeira do parceiro (só em duplas): quem vai responder a um canto olha para ele antes. */
  partner: [number, number, number] | null;
  /** Instante (performance.now) do canto adversário que esta cadeira precisa responder. */
  challengeAt: number | null;
  /** Instante (performance.now) em que quem está aqui ergueu o copo numa frase de brinde. */
  cheerAt: number | null;
}

const WALK_SPEED = 3.4;
const SIT_SPEED = 1.7;
/** Raio de contorno: quem anda nunca atravessa a mesa nem as cadeiras. */
const AROUND = CHAIR_RADIUS + 0.65;
/** Segmentos que passam mais perto do centro que isto cruzariam a mesa ou as cadeiras. */
const BLOCK = CHAIR_RADIUS + 0.35;
/** Copo na beira da mesa, à direita de quem senta (local da cadeira; a mesa fica em -z). */
const CUP_REST = new THREE.Vector3(CUP_SIDE, TABLE_HEIGHT, -(CHAIR_RADIUS - CUP_RADIUS));
/** Intervalo entre ações ociosas de um mesmo personagem, em segundos. */
const IDLE_GAP: readonly [number, number] = [7, 19];
const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const v3 = new THREE.Vector3();
const q1 = new THREE.Quaternion();
const q2 = new THREE.Quaternion();
const e1 = new THREE.Euler();
const RIGHT = new THREE.Vector3(1, 0, 0);
/** Corpo e cabeça de um quadro: gesto + ação ociosa + pensar, antes das molas. */
const BODY_KEYS = ['lean', 'twist', 'nod', 'shake', 'bounce', 'shrug', 'sway'] as const;

/** Leva `target` (e a palma) na direção do ponto de um gesto. */
function reachFor(target: THREE.Vector3, palm: number, h: HandPose): number {
  if (h.w <= 0) return palm;
  target.lerp(v3.set(h.x, h.y, h.z), h.w);
  return palm + (h.palm - palm) * h.w;
}

/**
 * Caminho até o destino, calculado uma vez por destino. Entre dois pontos fora do anel com o trecho
 * livre, vai direto; senão vai até o anel de contorno, gira por ele pelo lado mais curto e entra em
 * linha reta (radial) até a cadeira.
 */
function planPath(start: THREE.Vector3, goal: THREE.Vector3): THREE.Vector3[] {
  const outside = (p: THREE.Vector3) => Math.hypot(p.x, p.z) >= AROUND - 0.01;
  const d = goal.clone().sub(start);
  const len2 = d.lengthSq();
  const t = len2 > 1e-8 ? THREE.MathUtils.clamp(-start.dot(d) / len2, 0, 1) : 0;
  if (outside(start) && outside(goal) && start.clone().addScaledVector(d, t).length() >= BLOCK) return [goal];
  const a0 = Math.atan2(start.x, start.z);
  const turn = Math.atan2(Math.sin(Math.atan2(goal.x, goal.z) - a0), Math.cos(Math.atan2(goal.x, goal.z) - a0));
  const steps = Math.max(1, Math.ceil(Math.abs(turn) / 0.35));
  const path: THREE.Vector3[] = [];
  for (let i = 0; i <= steps; i++) path.push(new THREE.Vector3(...polar(a0 + (turn * i) / steps, AROUND)));
  path.push(goal);
  return path;
}

function angleLerp(from: number, to: number, k: number): number {
  const d = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  return from + d * k;
}

export function Character(props: CharacterProps) {
  const { character, target, seatTarget, startAtTarget } = props;
  const destination = useMemo(() => new THREE.Vector3(...target.position), [target.position[0], target.position[1], target.position[2]]);
  const model = useCharacterModel(character);
  const root = useRef<THREE.Group>(null);
  const cards = useRef<THREE.Group>(null);
  const label = useRef<THREE.Group>(null);
  const tableCup = useRef<THREE.Group>(null);
  const cupOnTable = useCupModel();
  const cupInHand = useCupModel();
  // Copo na mão direita: gira em torno do meio dele, encostado na palma.
  const handCup = useMemo(() => {
    const grip = new THREE.Group();
    cupInHand.position.set(0, -0.075, 0);
    grip.add(cupInHand);
    grip.position.set(-0.048, -PALM, -0.006);
    grip.visible = false;
    return grip;
  }, [cupInHand]);
  useEffect(() => {
    model.rig.hand[1]!.add(handCup);
    return () => void handCup.removeFromParent();
  }, [model, handCup]);
  const springs = useRef({
    lean: new Spring(0, 1.9, 0.62), twist: new Spring(0, 1.7, 0.62), sway: new Spring(0, 1.5, 0.6),
    pitch: new Spring(0, 2.1, 0.6), yaw: new Spring(0, 1.7, 0.72), roll: new Spring(0, 1.6, 0.6),
    shrug: new Spring(0, 3, 0.6), drop: new Spring(0, 2.6, 0.5),
    // Pulso esquerdo e direito: x, y, z e palma.
    wrists: [0, 1].map(() => [new Spring(0, 3.4, 0.74), new Spring(0, 3.4, 0.72), new Spring(0, 3.4, 0.74), new Spring(0, 2.6, 0.8)]),
  });
  const anim = useRef({
    pos: new THREE.Vector3(...(startAtTarget ? target.position : DOOR)),
    rot: startAtTarget ? target.rotationY : Math.PI / 2,
    sit: startAtTarget && seatTarget ? 1 : 0,
    path: [] as THREE.Vector3[],
    /** Destino para o qual `path` foi calculado. */
    planned: startAtTarget ? destination : null as THREE.Vector3 | null,
    walk: 0,
    stride: 0,
    speed: 0,
    gaze: 0,
    seed: Math.random() * 100,
    idle: null as { kind: IdleKind; at: number } | null,
    nextIdle: 3 + Math.random() * 8,
    cheerSeen: 0,
    activeSince: 0,
    think: 0,
    mood: 0,
    moodSeen: 0,
    face: { ...RESTING[character] } as Face,
    blink: -9,
    nextBlink: 1 + Math.random() * 3,
    /** Para onde os olhos estão desviados agora (radianos) e quando mudam de novo. */
    dart: [0, 0] as [number, number],
    nextDart: 0,
    /** Olhar distraído: rosto virado para um lado por alguns segundos. */
    wander: [0, 0] as [number, number],
    nextWander: 2,
    eyes: [0, 0] as [number, number],
    settled: false,
  });

  useFrame(({ clock }, rawDt) => {
    // Até 0,1 s por quadro: em aparelho fraco (10 qps) o andar não fica em câmera lenta.
    const dt = Math.min(rawDt, 0.1);
    const a = anim.current;
    if (!a.planned?.equals(destination)) {
      a.planned = destination;
      a.path = planPath(a.pos, destination);
    }
    const far = a.path.length > 0;
    // Para sair da cadeira, levanta primeiro; para sentar, chega primeiro.
    const wantSit = seatTarget && !far ? 1 : 0;
    if (a.sit > 0.02 && far) a.sit = Math.max(0, a.sit - SIT_SPEED * dt);
    else a.sit = THREE.MathUtils.clamp(a.sit + Math.sign(wantSit - a.sit) * SIT_SPEED * dt, 0, 1);

    let moving = false;
    if (far && a.sit <= 0.02) {
      const distanceToGoal = a.pos.distanceTo(destination);
      a.speed = THREE.MathUtils.damp(a.speed, Math.min(WALK_SPEED, 0.6 + distanceToGoal * 2), 7, dt);
      let budget = a.speed * dt;
      let traveled = 0;
      let heading: THREE.Vector3 | null = null;
      while (budget > 0 && a.path.length > 0) {
        const step = a.path[0]!.clone().sub(a.pos);
        const dist = step.length();
        if (dist <= budget) {
          a.pos.copy(a.path.shift()!);
          budget -= dist;
          traveled += dist;
        } else {
          traveled += budget;
          a.pos.addScaledVector(step.normalize(), budget);
          budget = 0;
        }
        if (dist > 1e-4) heading = step;
      }
      a.stride += traveled * 4.1;
      if (heading) {
        a.rot = angleLerp(a.rot, Math.atan2(-heading.x, -heading.z), Math.min(1, dt * 12));
        moving = true;
      }
    } else {
      a.speed = THREE.MathUtils.damp(a.speed, 0, 10, dt);
      a.rot = angleLerp(a.rot, target.rotationY, Math.min(1, dt * 8));
    }
    a.walk = THREE.MathUtils.damp(a.walk, moving ? 1 : 0, 8, dt);
    if (props.isMe) {
      // A câmera em terceira pessoa segue este boneco.
      localAvatar.ready = true;
      localAvatar.pos.copy(a.pos);
      localAvatar.rot = a.rot;
      localAvatar.sit = a.sit;
    }

    // Gestos são poses aditivas, com antecipação e retorno; não deixam articulações presas.
    const now = performance.now();
    const cue = props.gesture && now < props.gesture.at ? props.gesture.previous : props.gesture;
    const age = cue ? (now - cue.at) / 1000 : 99;
    const body = characterGesture(character, cue?.kind, age);
    const gesturing = !!cue && age > -0.2 && age < 1.6;
    const clockNow = clock.elapsedTime;
    const hasCards = typeof props.hand === 'number' ? props.hand > 0 : props.hand.length > 0;
    // Vida entre jogadas: sorteio local, só sentado, conectado, fora da vez e sem gesto em curso.
    const calm = seatTarget && a.sit > 0.95 && a.walk < 0.05 && props.connected && !props.active && !gesturing &&
      props.speakingAt === null && !props.signal;
    if (a.idle && (clockNow - a.idle.at >= IDLE_DURATION[a.idle.kind] || gesturing || props.active || a.sit < 0.9)) a.idle = null;
    if (!a.idle && clockNow >= a.nextIdle) {
      if (calm) {
        a.idle = { kind: pickIdle(character, hasCards, Math.random()), at: clockNow };
        idleSound(a.idle.kind, localAvatar.ready ? a.pos.distanceTo(localAvatar.pos) : 2);
      }
      a.nextIdle = clockNow + (calm ? IDLE_GAP[0] + Math.random() * (IDLE_GAP[1] - IDLE_GAP[0]) : 2 + Math.random() * 2);
    }
    // Brinde pedido por frase rápida: o gole começa já, se estiver sentado e fora da vez.
    if (props.cheerAt !== null && props.cheerAt !== a.cheerSeen) {
      a.cheerSeen = props.cheerAt;
      if (seatTarget && a.sit > 0.9 && !props.active && now - props.cheerAt < 1500) {
        a.idle = { kind: 'gole', at: clockNow };
        idleSound('gole', localAvatar.ready ? a.pos.distanceTo(localAvatar.pos) : 2);
        a.nextIdle = clockNow + IDLE_GAP[0] + Math.random() * (IDLE_GAP[1] - IDLE_GAP[0]);
      }
    }
    const idleAge = a.idle ? clockNow - a.idle.at : 0;
    const idle = idlePose(a.idle?.kind, idleAge);
    // Quem tem a vez pensa (depois de um instante, para não estalar em decisões rápidas).
    if (props.active) a.activeSince ||= now;
    else a.activeSince = 0;
    a.think = THREE.MathUtils.damp(a.think, props.active && !gesturing && now - a.activeSince > 700 ? 1 : 0, 4, dt);
    const t = clockNow + a.seed;
    const thinking = thinkingPose(a.think, t);
    for (const key of BODY_KEYS) {
      if (key in idle) body[key as keyof typeof body] += idle[key as keyof typeof idle];
      if (key in thinking) body[key as keyof typeof body] += thinking[key as keyof typeof thinking];
    }
    const signalAge = props.signal ? (now - props.signal.at) / 1000 : 99;
    const signal = signalPose(props.signal?.signal, signalAge);
    const signaling = signalAge >= 0 && signalAge < SIGNAL_DURATION_MS / 1000;
    const speechAge = props.speakingAt !== null ? (now - props.speakingAt) / 1000 : -1;
    const challengeAge = props.challengeAt !== null ? (now - props.challengeAt) / 1000 : -1;
    // O que aconteceu deixa um humor, que passa aos poucos.
    if (cue && age > 0 && cue.at !== a.moodSeen) {
      a.moodSeen = cue.at;
      if (age < 3) a.mood = MOOD_OF[cue.kind] ?? a.mood;
    }
    a.mood = fadeMood(a.mood, dt);

    const { rig, build } = model;
    const sp = springs.current;
    const s = smooth(a.sit);
    const settled = s * (1 - a.walk);
    const standing = (1 - s) * (1 - a.walk);
    const phase = a.stride;
    const sardinha = character === 'sardinha';
    const asleep = props.connected ? 0 : 1;
    // Cada um respira no seu ritmo; quem acabou de se exaltar respira mais fundo.
    const breath = Math.sin(t * (1.5 + 0.25 * Math.sin(a.seed)));
    const breathing = breath * (0.010 + 0.006 * Math.abs(a.mood));

    if (root.current) {
      root.current.position.copy(a.pos);
      root.current.rotation.y = a.rot;
      root.current.visible = !(props.hideSeated && s > 0.9);
    }

    // ---- quadril: passo com balanço, peso que muda de perna, corpo que se ajeita na cadeira
    const bob = (1 - Math.abs(Math.cos(phase))) * 0.045 * a.walk;
    const weight = drift(t * 0.7, a.seed);
    rig.hips.position.set(
      Math.sin(phase) * 0.022 * a.walk + weight * 0.030 * standing,
      THREE.MathUtils.lerp(0.915, SEATED_HIP_Y, s) + bob + sp.drop.to(body.bounce * settled, dt),
      -SIT_FORWARD * s,
    );
    rig.hips.rotation.set(0, Math.sin(phase) * 0.12 * a.walk, Math.cos(phase) * 0.035 * a.walk + weight * 0.045 * standing);

    // ---- pernas
    const seatTap = Math.max(0, Math.sin(t * 7.5)) * 0.10 * Math.max(0, drift(t * 0.35, a.seed * 3) - 0.35) * settled;
    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? -1 : 1;
      const cycle = phase + (i === 0 ? 0 : Math.PI);
      const thighWalk = Math.sin(cycle) * 0.58 * a.walk;
      const kneeWalk = -(0.10 + Math.max(0, Math.cos(cycle)) * 0.95) * a.walk;
      const relax = -0.10 * standing * (side * weight > 0 ? 1 : 0.2);
      const thigh = THREE.MathUtils.lerp(thighWalk - relax * 0.5, 1.475, s);
      const knee = THREE.MathUtils.lerp(kneeWalk + relax, -1.475 + side * 0.08, s);
      rig.thigh[i]!.rotation.set(thigh, 0, THREE.MathUtils.lerp(side * 0.03, side * 0.16, s) - rig.hips.rotation.z);
      rig.shin[i]!.rotation.set(knee, 0, 0);
      // O pé procura o chão; no ar, a ponta cai um pouco.
      rig.foot[i]!.rotation.set(-(thigh + knee) * (1 - 0.35 * a.walk) + (i === 1 ? seatTap : 0), -side * 0.12, 0);
    }

    // ---- tronco: gestos com mola, respiração e uma deriva lenta que nunca para
    const lean = sp.lean.to(-0.10 * s + body.lean * settled - 0.05 * a.walk - (props.active ? 0.04 * settled : 0) - a.mood * -0.035 * settled - asleep * 0.12 * s, dt);
    const twist = sp.twist.to(body.twist * settled - Math.sin(phase) * 0.20 * a.walk + a.gaze * 0.22 * settled, dt);
    const sway = sp.sway.to((body.sway + (sardinha ? signal.tilt : 0)) * settled + drift(t * 0.6, a.seed + 2) * 0.030 * (1 - a.walk), dt);
    rig.chest.rotation.set(lean + breathing * 0.6, twist, sway - rig.hips.rotation.z * 0.8);
    rig.chest.position.y = CHEST_Y + breathing * 0.25;
    const shrug = sp.shrug.to(body.shrug * settled, dt) + breathing * 0.45;

    // ---- cabeça e olhar: os olhos chegam primeiro, a cabeça acompanha
    const listenPartner = props.partner && props.active && challengeAge > 0.25 && challengeAge < 1.5;
    const focus = listenPartner ? props.partner : props.focus;
    if (clockNow > a.nextWander) {
      a.wander = Math.random() < 0.35 ? [0, -0.32] : [(Math.random() - 0.5) * 1.5, (Math.random() - 0.6) * 0.2];
      a.nextWander = clockNow + 1.8 + Math.random() * 4.5;
    }
    let lookYaw = a.wander[0];
    let lookPitch = a.wander[1];
    if (focus) {
      const heading = Math.atan2(-(focus[0] - a.pos.x), -(focus[2] - a.pos.z)) - a.rot;
      lookYaw = Math.atan2(Math.sin(heading), Math.cos(heading));
      lookPitch = 0;
    }
    if (a.think > 0.3 && !listenPartner) {
      // Decidindo: cartas, mesa, cartas de novo.
      const table = Math.sin(t * 0.9) > 0.25;
      lookYaw = table ? 0 : 0.35;
      lookPitch = table ? -0.38 : -0.55;
    }
    if (a.walk > 0.3) lookYaw = lookPitch = 0;
    lookYaw = THREE.MathUtils.clamp(lookYaw, -1.15, 1.15);
    const headYaw = lookYaw * 0.68;
    a.gaze = THREE.MathUtils.damp(a.gaze, THREE.MathUtils.clamp(headYaw, -0.75, 0.75), 4, dt);
    const yaw = sp.yaw.to(sardinha ? 0 : THREE.MathUtils.clamp(headYaw, -0.75, 0.75) * (1 - asleep), dt);
    const pitch = sp.pitch.to(sardinha ? 0 : asleep ? -0.5 : lookPitch * 0.5 + body.nod * settled + a.mood * 0.05 + (speechAge >= 0 ? Math.sin(speechAge * 6.3) * 0.045 : 0) + drift(t, a.seed + 5) * 0.025, dt);
    const roll = sp.roll.to(sardinha ? 0 : signal.tilt * settled + body.sway * 0.5 * settled + drift(t * 0.8, a.seed + 9) * 0.05 + a.think * 0.10, dt);
    // A cabeça compensa o tronco: o rosto fica virado para as pessoas, não para o forro.
    const level = sardinha ? 0 : 1;
    rig.head.rotation.set(pitch - lean * 0.75 * level + (sardinha ? -lean : 0), yaw - twist * 0.8 * level + body.shake * settled, roll - sway * 0.7 * level);

    if (clockNow > a.nextDart) {
      a.dart = [(Math.random() - 0.5) * 0.16, (Math.random() - 0.5) * 0.10];
      a.nextDart = clockNow + 0.5 + Math.random() * 2;
      if (Math.random() < 0.25) a.nextBlink = Math.min(a.nextBlink, clockNow + 0.03);
    }
    const eyeYaw = THREE.MathUtils.clamp(lookYaw - yaw, -0.42, 0.42) + a.dart[0];
    const eyePitch = THREE.MathUtils.clamp(lookPitch - pitch, -0.34, 0.26) + a.dart[1];
    a.eyes[0] = THREE.MathUtils.damp(a.eyes[0], eyeYaw, 26, dt);
    a.eyes[1] = THREE.MathUtils.damp(a.eyes[1], eyePitch, 26, dt);

    // ---- rosto
    if (clockNow > a.nextBlink) {
      a.blink = clockNow;
      // De vez em quando, uma piscada dupla.
      a.nextBlink = clockNow + (Math.random() < 0.15 ? 0.32 : 1.6 + Math.random() * 3.6);
    }
    const want = faceFor({
      character, mood: a.mood, gesture: cue?.kind, gestureAge: age, idle: a.idle?.kind, idleAge, think: a.think,
      challengeAge: props.active ? challengeAge : -1, speechAge, connected: props.connected,
    });
    const face = a.face;
    for (const key of FACE_KEYS) {
      // No sinal da dupla o rosto se acalma, para o gesto combinado aparecer.
      const goal = signaling ? (key === 'lidUp' ? 0.7 : key === 'lidLow' ? -0.6 : key === 'smile' ? 0.15 : 0) : want[key];
      face[key] = THREE.MathUtils.damp(face[key], goal, key === 'open' && speechAge >= 0 ? 28 : 12, dt);
    }
    const blink = signaling ? 0 : blinkAt(clockNow - a.blink);
    for (let i = 0; i < 2; i++) {
      const winked = 1 - (i === 0 ? signal.leftEye : signal.rightEye);
      const shut = Math.max(blink, Math.min(1, winked / 0.93));
      // O olho de peixe do Sardinha: sempre baixo, preso à estampa da blusa.
      const fishEye = sardinha && i === 1;
      // A pálpebra acompanha o olhar para cima e para baixo.
      const follow = fishEye ? 0 : a.eyes[1] * 0.55;
      model.lidUp[i]!.node.rotation.x = THREE.MathUtils.lerp(face.lidUp + follow, LIDS_MEET, shut);
      model.lidLow[i]!.node.rotation.x = THREE.MathUtils.lerp(fishEye ? Math.min(face.lidLow, -0.95) : face.lidLow + follow * 0.5, LIDS_MEET, shut);
      if (fishEye) model.iris[i]!.node.rotation.set(-0.5, 0.22, 0);
      else model.iris[i]!.node.rotation.set(a.eyes[1], a.eyes[0], 0, 'YXZ');
      const brow = model.brow[i]!;
      const side = i === 0 ? -1 : 1;
      brow.node.position.y = brow.rest.y + face.browY + signal.brow + (i === 0 ? 1 : -0.3) * face.browAsym - shut * 0.004;
      // Triste: ponta de dentro para cima; bravo: para baixo.
      brow.node.rotation.z = -side * face.browTilt;
    }
    model.nose.node.position.y = model.nose.rest.y + signal.nose + Math.max(0, face.smile) * 0.002;
    const mouthPose = {
      smile: face.smile, open: Math.max(face.open, signal.opening * 0.8), round: Math.max(face.round, signal.mouthWidth < 1 ? 0.8 * (1 - signal.mouthWidth) / 0.48 : 0),
      width: signal.mouthHeight < 1 ? 0.55 + 0.45 * signal.mouthHeight : 1, shift: signal.mouthX * 1.3,
    };
    model.mouth.update(mouthPose);
    if (model.moustache) {
      const m = model.moustache;
      m.node.position.set(m.rest.x + mouthPose.shift * 0.6, m.rest.y + face.smile * 0.004 - face.open * 0.003 + signal.mouthY * 0.5, m.rest.z);
      m.node.rotation.z = Math.sin(t * 9) * 0.02 * Math.max(0, face.open - 0.3);
    }
    if (model.tail) {
      // Rabo de gato: chicoteia quando se anima.
      const excited = 1 + Math.abs(a.mood) * 2;
      model.tail.rotation.set(Math.sin(t * 0.9) * 0.06, Math.sin(t * 1.1 * Math.min(2, excited)) * 0.22 * Math.min(2, excited), Math.sin(t * 0.7 + 1) * 0.10);
    }

    // ---- braços: cada pulso tem um destino no espaço do corpo
    const frame = build;
    rig.hips.updateMatrixWorld(true);
    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? -1 : 1;
      const holding = i === 0 && hasCards;
      const target = v1;
      let palm: number;
      // De pé, soltos ao lado do corpo; andando, balançam ao contrário das pernas.
      const swing = Math.sin(phase + (i === 0 ? Math.PI : 0)) * a.walk;
      v2.set(side * (build.sx + 0.085), 0.075 + Math.abs(swing) * 0.045 + drift(t, a.seed + i * 7) * 0.008, -0.035 - swing * 0.20);
      // Sentado: a esquerda guarda as cartas junto ao peito; a outra descansa no tampo.
      if (holding) target.set(-0.115 + drift(t * 0.8, a.seed + 3) * 0.010, 0.335 + breathing * 0.5, -0.30);
      else target.set(side * (build.sx + 0.03 + drift(t * 0.4, a.seed + i * 5) * 0.03), TABLE_WRIST_Y, TABLE_EDGE_Z + 0.055 + drift(t * 0.3, a.seed + i * 11) * 0.02);
      palm = (holding ? 0.1 : 1) * s;
      target.lerpVectors(v2, target.clone(), s);
      if (i === 1) {
        palm = reachFor(target, palm, chinHand(a.think * settled * (gesturing ? 0 : 1), frame));
        const idling = idleHand(a.idle?.kind, idleAge, frame);
        idling.w *= settled;
        palm = reachFor(target, palm, idling);
        target.y += drumming(a.idle?.kind, idleAge) * settled;
      } else if (!holding && (a.idle?.kind === 'espreguicar')) {
        const both = idleHand(a.idle.kind, idleAge, frame);
        both.x *= -1;
        both.w *= settled;
        palm = reachFor(target, palm, both);
      }
      if (i === 1 || (cue?.kind === 'vitoria' && !holding)) {
        const h = gestureHand(character, cue?.kind, age, frame);
        h.x *= side;
        h.w *= settled;
        palm = reachFor(target, palm, h);
      } else if (holding && cue?.kind === 'vitoria') target.y += 0.10 * settled * Math.max(0, Math.sin(Math.min(1, age / 1.5) * Math.PI));
      const [wx, wy, wz, wp] = sp.wrists[i]!;
      if (!a.settled) {
        wx!.reset(target.x); wy!.reset(target.y); wz!.reset(target.z); wp!.reset(palm);
      }
      target.set(wx!.to(target.x, dt), wy!.to(target.y, dt), wz!.to(target.z, dt));
      // Nem a mola atravessa o tampo.
      if (s > 0.95 && target.z < TABLE_EDGE_Z + 0.09) target.y = Math.max(target.y, TABLE_WRIST_Y - 0.008);
      palm = wp!.to(palm, dt);
      // Do corpo para o peito, onde o ombro mora.
      q1.copy(rig.chest.quaternion).invert();
      target.sub(rig.chest.position).applyQuaternion(q1);
      const arm = rig.arm[i]!;
      arm.position.y = SHOULDER_Y - CHEST_Y + shrug;
      // O cotovelo cai para baixo e para fora; de mão erguida, abre mais.
      v2.set(side * (0.55 + Math.max(0, target.y - 0.45) * 1.6), -0.75, 0.38);
      rig.fore[i]!.rotation.set(solveArm(arm.position, target, v2, arm.quaternion), 0, 0);
      const flat = palm > 0.8 && s > 0.5 ? (palm - 0.8) / 0.2 : 0;
      // Pousada na mesa, a mão se deita; no ar, cai de leve com o próprio peso.
      e1.set(-0.10 - 0.22 * (1 - Math.min(1, palm)) * s + flat * 0.10, side * palm * 1.35, 0);
      rig.hand[i]!.quaternion.setFromEuler(e1);
    }
    a.settled = true;

    // ---- o que as mãos seguram
    const held = a.idle?.kind === 'gole' && idleAge >= GOLE_HELD[0] && idleAge < GOLE_HELD[1] && s > 0.9;
    rig.hips.updateMatrixWorld(true);
    if (root.current && cards.current) {
      cards.current.visible = s > 0.9;
      // Na palma esquerda, com o leque virado para o dono e um pouco deitado.
      cards.current.position.copy(root.current.worldToLocal(rig.hand[0]!.localToWorld(v1.set(0.012, -PALM - 0.012, -0.012))));
      cards.current.rotation.set(-0.42 + lean * 0.5, -0.30 + twist, -0.10 + sway);
    }
    if (root.current) {
      // Fica de pé apesar do braço; no gole, a boca do copo vai para o rosto.
      handCup.visible = held;
      rig.hand[1]!.getWorldQuaternion(q1).invert();
      root.current.getWorldQuaternion(q2);
      handCup.quaternion.copy(q1).multiply(q2).multiply(q1.setFromAxisAngle(RIGHT, idle.tilt));
    }
    if (tableCup.current && root.current) {
      tableCup.current.visible = seatTarget && s > 0.9 && !held;
      tableCup.current.position.copy(CUP_REST);
      if (idle.cup > 0.001) {
        // O copo encontra a mão no caminho, sem sair do tampo.
        root.current.worldToLocal(handCup.getWorldPosition(v1));
        v1.y = Math.max(TABLE_HEIGHT, v1.y - 0.075);
        tableCup.current.position.lerp(v1, Math.min(1, idle.cup));
      }
    }
    if (label.current) label.current.position.set(0, rig.hips.position.y + 0.83 + 2 * build.r, rig.hips.position.z);
  });

  // Saindo da mesa, a câmera deixa de seguir este boneco.
  useEffect(() => {
    if (!props.isMe) return;
    return () => {
      localAvatar.ready = false;
    };
  }, [props.isMe]);
  return (
    <group ref={root} dispose={null}>
      <group ref={tableCup} visible={false}>
        <primitive object={cupOnTable} />
      </group>
      <primitive object={model.rig.hips} />
      {model.rig.skins.map((skin) => <primitive key={skin.uuid} object={skin} />)}
      <group ref={cards} visible={false}>
        <group position-y={0.075}>
          <HeldCards hand={props.hand} handKey={props.handKey} faceUp={props.isMe} />
        </group>
      </group>
      <group ref={label}>
          {!props.isMe && (
            <Html center distanceFactor={4} eps={0.5} zIndexRange={[20, 0]} portal={htmlLayer}>
              <div title={`${props.name} · ${CHARACTERS[character].name}`} className={`etiqueta${props.playing ? ' compacta' : ''}${props.connected ? '' : ' caiu'}${props.active ? ' na-vez' : ''}${props.speakingAt !== null ? ' falando' : ''}`}>
                <Portrait character={character} size={44} />
                <div>
                  <strong>{props.name}</strong>
                  <span>
                    {CHARACTERS[character].name}
                    {props.host && ' · anfitrião'}
                  </span>
                  {props.speakingAt !== null && <em className="voz-ativa">Falando</em>}
                  {props.bot ? (
                    <em className="computador">computador</em>
                  ) : !props.connected ? (
                    <em>reconectando…</em>
                  ) : (
                    props.ready && <em className="pronto">pronto</em>
                  )}
                </div>
              </div>
            </Html>
          )}
      </group>
    </group>
  );
}
