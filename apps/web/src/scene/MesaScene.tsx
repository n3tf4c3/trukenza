import { Suspense, useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Environment, Lightformer, Loader } from '@react-three/drei';
import * as THREE from 'three';
import { PHASE_PLAYING, PHASE_WAITING, SEAT_AWAY, SEAT_FREE, SEAT_TAKEN } from '@trukenza/shared';
import { selectCard, sit } from '../net';
import { selectMe, useStore } from '../store';
import { Atmosfera } from './Atmosfera';
import { Bolicho, FIRE } from './Bolicho';
import { CameraRig } from './CameraRig';
import { HandHud } from './Cards';
import { Character, type Pose } from './Character';
import { Chair, Deck } from './Furniture';
import { TableCards, deckPose } from './TableCards';
import { CHAIR_RADIUS, polar, seatAngle, standingSpot } from './layout';
import { Exterior, OutdoorLights, SKY_COLORS } from './Exteriores';
import { teamOfSeat } from '../game';
import { RenderStats } from './RenderStats';
import { AdaptiveResolution } from './AdaptiveResolution';
import { Grounding } from './Grounding';
import { Aconchego } from './Aconchego';
import { useFinish } from './useFinish';
import { BOLICHO_SHADOW } from './shadowBudget';

/** Fogo do fogão campeiro: luz laranja que tremula (sem sombra). */
function FireLight() {
  const light = useRef<THREE.PointLight>(null);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    if (light.current) light.current.intensity = 2.1 + 0.35 * Math.sin(t * 9.1) * Math.sin(t * 3.7 + 1) + 0.15 * Math.sin(t * 17);
  });
  return <pointLight ref={light} position={FIRE.toArray()} color="#ffb974" distance={5} decay={2} />;
}

/**
 * Luz do bolicho: o lampião sobre a mesa é a fonte principal (foco para baixo, com sombra macia, e um
 * pouco de luz para cima); um preenchimento claro e morno abre os rostos; o fogo esquenta a frente.
 */
export function Lights({ high }: { high: boolean }) {
  const target = useRef<THREE.Object3D>(new THREE.Object3D());
  // No gráfico baixo: preenchimento simples, sem sombra nem pós-processamento; mantém os rostos legíveis.
  // Automático e caprichado compartilham a iluminação e uma única sombra dinâmica.
  return (
    <>
      <hemisphereLight args={['#fff0dc', '#a8805a', high ? 1.45 : 1.6]} />
      <directionalLight position={[5, 4, 3]} intensity={1.3} color="#ffeedd" />
      <primitive object={target.current} position={[0, 0, 0]} />
      <spotLight
        position={BOLICHO_SHADOW.position}
        target={target.current}
        angle={BOLICHO_SHADOW.angle}
        penumbra={1}
        intensity={10}
        distance={BOLICHO_SHADOW.distance}
        decay={1.7}
        color="#fff0da"
        castShadow={high}
        shadow-mapSize={[1024, 1024]}
        shadow-camera-near={BOLICHO_SHADOW.near}
        shadow-camera-far={BOLICHO_SHADOW.far}
        shadow-bias={-0.00015}
        shadow-normalBias={0.015}
        shadow-radius={6}
      />
      <FireLight />
      {high && (
        <>
          {/* Preenchimento dos rostos, logo abaixo do lampião (não projeta a sombra dele nas cartas). */}
          <pointLight position={[0, 2.05, 0]} intensity={3.2} distance={6.5} decay={2} color="#fff4e7" />
        </>
      )}
    </>
  );
}

/** Reflexos para vidro, metal e verniz, montados na própria cena (nenhuma imagem baixada). */
export function Reflections() {
  return (
    <Environment resolution={64} frames={1} environmentIntensity={0.65}>
      <color attach="background" args={['#1c120c']} />
      <Lightformer form="circle" intensity={4} color="#ffcf8a" position={[0, 2.6, 0]} scale={1.2} rotation-x={Math.PI / 2} />
      <Lightformer form="rect" intensity={2.5} color="#dfeaff" position={[6, 1.6, 0]} scale={[2, 1.2, 1]} rotation-y={-Math.PI / 2} />
      <Lightformer form="rect" intensity={1.5} color="#dfeaff" position={[-6, 1.2, -3.2]} scale={[1.6, 2.2, 1]} rotation-y={Math.PI / 2} />
      <Lightformer form="rect" intensity={1.2} color="#ff9a4d" position={[0, 0.6, 6]} scale={[1.2, 0.6, 1]} rotation-y={Math.PI} />
    </Environment>
  );
}

function Mesa({ post }: { post: boolean }) {
  const table = useStore((s) => s.table)!;
  const me = useStore(selectMe);
  const hand = useStore((s) => s.hand);
  const camera = useStore((s) => s.camera);
  const game = useStore((s) => (s.table?.phase === PHASE_PLAYING ? s.game : null));
  const gestures = useStore((s) => s.gestures);
  const signals = useStore((s) => s.signals);
  const cheers = useStore((s) => s.cheers);
  const speaking = useStore((s) => s.speaking);
  const shouts = useStore((s) => s.shouts);
  const playableIds = useStore((s) => s.playable);
  const playable = useMemo(() => new Set(playableIds), [playableIds]);
  // Quem pode agir agora (vez ou resposta), enquanto a mão não acabou.
  const actors = new Set(game?.hand && !game.hand.ended && game.winner === null ? game.hand.actors : []);
  const handKey = game?.hand?.number ?? 0;
  // Quem já estava sentado quando a mesa apareceu não refaz a caminhada.
  const seenAtStart = useRef<Set<string> | null>(null);
  if (seenAtStart.current === null) {
    seenAtStart.current = new Set(table.seats.filter((s) => s.status === SEAT_TAKEN || s.status === SEAT_AWAY).map((s) => s.playerId));
  }
  const localSeat = me?.seat ?? -1;
  const waiting = table.phase === PHASE_WAITING;
  const standing = table.players.filter((p) => p.seat < 0);
  const focusSeat = speaking?.seat ?? shouts.at(-1)?.seat ?? actors.values().next().value;
  // Canto adversário em aberto: quem responde olha antes para o parceiro (em duplas).
  const challenge = game?.hand && !game.hand.ended ? shouts.filter((s) => s.big).at(-1) : undefined;
  const partnerOf = (seat: number) => (table.seatCount === 4 ? polar(seatAngle((seat + 2) % 4, 4), CHAIR_RADIUS) : null);
  const focusPosition = focusSeat !== undefined && focusSeat >= 0 ? polar(seatAngle(focusSeat, table.seatCount), CHAIR_RADIUS) : null;

  const seatPose = (seat: number): Pose => {
    const a = seatAngle(seat, table.seatCount);
    return { position: polar(a, CHAIR_RADIUS), rotationY: a };
  };

  return (
    <>
      {game?.hand && <Deck {...deckPose(game.hand.dealer, game.seats)} />}
      <Grounding seats={table.seatCount} />
      {game && <TableCards game={game} viewSeat={localSeat} />}
      {table.seats.map((seat, i) => {
        const pose = seatPose(i);
        return (
          <Chair
            key={i}
            position={pose.position}
            rotationY={pose.rotationY}
            status={seat.status}
            label={`Cadeira ${i + 1}${table.seatCount === 4 ? (i % 2 === 0 ? ' · dupla A' : ' · dupla B') : ''}`}
            // Livre, ou do computador (ele cede o lugar); cadeira de outra pessoa não.
            canSit={waiting && !!me && (seat.status === SEAT_FREE || !!table.players.find((p) => p.id === seat.playerId)?.bot)}
            onSit={() => sit(i)}
            team={game ? ((i % 2) as 0 | 1) : null}
            active={actors.has(i)}
          />
        );
      })}
      {table.players.map((p) => {
        const seated = p.seat >= 0;
        const target = seated ? seatPose(p.seat) : standingSpot(standing.indexOf(p));
        const isMe = p.id === me?.id;
        return (
          <Character
            // Só o jogador identifica o boneco: trocar de personagem troca a aparência sem recriá-lo,
            // então ele continua onde está (sentado continua sentado).
            key={p.id}
            id={p.id}
            character={p.character}
            name={p.name}
            target={target}
            seatTarget={seated}
            startAtTarget={seenAtStart.current!.has(p.id)}
            connected={p.connected}
            ready={p.ready}
            host={p.id === table.hostId}
            bot={p.bot}
            isMe={isMe}
            hand={isMe ? hand : p.cards}
            handKey={handKey}
            // Na visão de perto a câmera fica na cabeça do próprio personagem, já sentado.
            hideSeated={isMe && camera !== 'livre'}
            gesture={seated ? gestures[p.seat] : undefined}
            active={seated && actors.has(p.seat)}
            playing={!waiting}
            focus={seated && p.seat !== focusSeat ? focusPosition : null}
            speakingAt={seated && speaking?.seat === p.seat ? speaking.at : null}
            partner={seated ? partnerOf(p.seat) : null}
            challengeAt={seated && challenge && actors.has(p.seat) && teamOfSeat(challenge.seat) !== teamOfSeat(p.seat) ? challenge.at : null}
            signal={seated && signals[p.seat]?.hand === handKey && !game?.hand?.ended ? signals[p.seat] : undefined}
            cheerAt={seated ? cheers[p.seat] ?? null : null}
          />
        );
      })}
      <CameraRig mode={camera} />
      {/* Com o acabamento ligado, quem desenha a cena é o compositor (prioridade 1) e a mão vem depois. */}
      {hand.length > 0 && localSeat >= 0 && game?.winner == null && (
        <HandHud
          hand={hand}
          handKey={handKey}
          mode={camera}
          renderPriority={post ? 2 : 1}
          playable={playable}
          onPlay={selectCard}
        />
      )}
    </>
  );
}

export function MesaScene() {
  const quality = useStore((s) => s.quality);
  const scenery = useStore(s => s.table?.scenery ?? 'bolicho');
  const indoor = scenery === 'bolicho';
  const high = quality !== 'baixa';
  const Finish = useFinish(quality === 'alta');
  // Até o módulo chegar, a cena e as cartas continuam pelo caminho sem compositor.
  const post = Finish !== null;
  return (
    <>
      <Canvas
        shadows={high ? 'percentage' : false}
        dpr={1}
        gl={{ antialias: true, powerPreference: 'high-performance', toneMapping: THREE.NeutralToneMapping }}
        camera={{ position: [1.2, 2.2, 5.2], fov: 56, near: 0.05, far: 120 }}
      >
        {import.meta.env.DEV && new URLSearchParams(location.search).has('perf') && <RenderStats />}
        <AdaptiveResolution quality={quality} />
        <color attach="background" args={[SKY_COLORS[scenery]]} />
        <fog attach="fog" args={[indoor ? '#4a3020' : SKY_COLORS[scenery], indoor ? 10 : 28, indoor ? 22 : 90]} />
        {/* Luz e céu fora do Suspense: enquanto o cenário baixa, os personagens não ficam em silhueta. */}
        {indoor ? <Lights high={high} /> : <OutdoorLights key={scenery} scenery={scenery} high={high} />}
        <Suspense fallback={null}>
          {indoor ? <>{high && <Reflections />}<Bolicho /><Aconchego /><Atmosfera high={post} /></> : <Exterior scenery={scenery} />}
        </Suspense>
        <Suspense fallback={null}>
          <Mesa post={post} />
        </Suspense>
        {Finish && <Finish indoor={indoor} />}
      </Canvas>
      <Loader containerStyles={{ background: '#1c120c' }} dataInterpolation={(p) => `Arrumando o cenário… ${p.toFixed(0)}%`} />
    </>
  );
}
