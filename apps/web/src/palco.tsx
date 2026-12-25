import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Canvas, useThree } from '@react-three/fiber';
import { Suspense } from 'react';
import * as THREE from 'three';
import { CHARACTER_IDS, type CharacterId } from '@trukenza/shared';
import { Bolicho } from './scene/Bolicho';
import { Aconchego } from './scene/Aconchego';
import { Character } from './scene/Character';
import { Lights, Reflections } from './scene/MesaScene';
import { CHAIR_RADIUS, polar } from './scene/layout';
import type { GestureKind } from './performance';
import './styles.css';

/**
 * Palco de conferência do elenco, só no servidor de desenvolvimento (`/palco.html`; o build não o inclui).
 * `?quem=tiba,negon` escolhe; `&modo=mesa|pe|andar`; `&rosto` aproxima. No console, `palco({ gesto: 'canto' })`
 * dispara gesto, `falar`, `vez`, `brinde` ou `desafio` em todos.
 * `&manual` troca o relógio por um próprio: `await tira({ gesto: 'canto' }, [250, 480], [0.1, 0.7])` desenha os
 * instantes pedidos (ms) lado a lado, igual em qualquer máquina e mesmo com a janela escondida.
 */
interface Cue { gesto?: GestureKind; falar?: boolean; vez?: boolean; brinde?: boolean; desafio?: boolean }

const query = new URLSearchParams(location.search);
const cast = (query.get('quem')?.split(',') ?? [...CHARACTER_IDS]) as CharacterId[];
const mode = query.get('modo') ?? 'mesa';
const face = query.has('rosto');

function Camera() {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  useEffect(() => {
    const [x, y, z, tx, ty, tz] = (query.get('camera') ?? (mode === 'mesa' ? (face ? '0,1.5,0.9,0,1.42,2.1' : '0,1.75,-0.4,0,1.0,2.1') : '-1.4,1.6,-0.2,-4,0.95,0')).split(',').map(Number) as [number, number, number, number, number, number];
    camera.position.set(x, y, z);
    camera.lookAt(tx, ty, tz);
  }, [camera]);
  return null;
}

const manual = query.has('manual');
let clock = 1000;
if (manual) performance.now = () => clock;

function Ticker() {
  const advance = useThree((s) => s.advance);
  const gl = useThree((s) => s.gl);
  useEffect(() => {
    if (!manual) return;
    const run = (ms: number) => {
      for (let left = ms; left > 0; left -= 25) {
        clock += Math.min(25, left);
        // Só o último passo precisa chegar à tela, mas o avanço desenha todos: por isso passos de 25 ms.
        advance(clock / 1000);
      }
    };
    const pause = () => new Promise((done) => setTimeout(done, 60));
    Object.assign(window, {
      passo: run,
      tira: async (cue: Cue, times: number[], [top, height]: [number, number] = [0, 1], cols = 2) => {
        document.getElementById('tira')?.remove();
        const sheet = document.createElement('canvas');
        sheet.id = 'tira';
        sheet.style.cssText = 'position:fixed;inset:0;width:100%;z-index:9999;background:#000';
        const { width, height: full } = gl.domElement;
        const w = 1024 / cols, h = Math.round((w * full * height) / width);
        sheet.width = 1024;
        sheet.height = h * Math.ceil(times.length / cols);
        const start = clock;
        (window as unknown as { palco: (c: Cue) => void }).palco(cue);
        await pause();
        times.forEach((at, i) => {
          run(start + at - clock);
          sheet.getContext('2d')!.drawImage(gl.domElement, 0, full * top, width, full * height, (i % cols) * w, Math.floor(i / cols) * h, w, h);
        });
        document.body.append(sheet);
      },
    });
    const timer = setTimeout(() => run(1500), 1500);
    return () => clearTimeout(timer);
  }, [advance, gl]);
  return null;
}

function Stage() {
  const [cue, setCue] = useState<Cue & { at: number }>({ at: 0 });
  useEffect(() => {
    (window as unknown as { palco: (c: Cue) => void }).palco = (c) => setCue({ ...c, at: performance.now() });
  }, []);
  return (
    <>
      <Camera />
      <Ticker />
      <Bolicho />
      <Aconchego />
      {cast.map((character, i) => {
        const k = i - (cast.length - 1) / 2;
        const seated = mode === 'mesa';
        const a = seated ? (cast.length > 3 ? (i / cast.length) * Math.PI * 2 : k * 0.42) : -Math.PI / 2 + k * 0.24;
        return (
          <Character
            key={character} id={character} character={character} name={character} target={{ position: polar(a, seated ? CHAIR_RADIUS : 3.4), rotationY: a }}
            seatTarget={seated} startAtTarget={mode !== 'andar'} connected ready={false} host={false} bot={false}
            isMe={false} hand={seated ? 3 : 0} handKey={1} hideSeated={false} active={!!cue.vez} playing focus={null} partner={null} signal={undefined}
            gesture={cue.gesto ? { kind: cue.gesto, at: cue.at } : undefined} speakingAt={cue.falar ? cue.at : null}
            challengeAt={cue.desafio ? cue.at : null} cheerAt={cue.brinde ? cue.at : null}
          />
        );
      })}
    </>
  );
}

createRoot(document.getElementById('root')!).render(
  <Canvas frameloop={manual ? 'never' : 'always'} shadows="percentage" dpr={1} gl={{ antialias: true, toneMapping: THREE.NeutralToneMapping, preserveDrawingBuffer: true }} camera={{ fov: 45, near: 0.05 }}>
    <color attach="background" args={['#2a1a10']} />
    <Lights high />
    <Suspense fallback={null}><Reflections /><Stage /></Suspense>
  </Canvas>,
);
