import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { CHAIR_RADIUS, polar, seatAngle } from './layout';

/** Sombras suaves pintadas, sem câmera extra: assentam a mesa e as cadeiras também no modo leve. */
export function Grounding({ seats }: { seats: number }) {
  const map = useMemo(() => {
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    const gradient = ctx.createRadialGradient(32, 32, 6, 32, 32, 32);
    gradient.addColorStop(0, 'rgba(24,19,17,0.34)');
    gradient.addColorStop(0.45, 'rgba(24,19,17,0.18)');
    gradient.addColorStop(1, 'rgba(24,19,17,0)');
    ctx.fillStyle = gradient; ctx.fillRect(0, 0, 64, 64);
    const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }, []);
  useEffect(() => () => map.dispose(), [map]);
  // A roda da Muralha tem piso a 2 cm; esta camada também fica acima dela.
  const positions = [[0, 0.026, 0], ...Array.from({ length: seats }, (_, i) => {
    const [x, , z] = polar(seatAngle(i, seats), CHAIR_RADIUS);
    return [x, 0.027, z];
  })];
  return <group>{positions.map((p, i) => <mesh key={i} position={p as [number, number, number]} rotation-x={-Math.PI / 2} raycast={() => {}}>
    <planeGeometry args={i === 0 ? [3.8, 3.8] : [1.45, 1.45]} />
    <meshBasicMaterial map={map} transparent depthWrite={false} toneMapped={false} />
  </mesh>)}</group>;
}
