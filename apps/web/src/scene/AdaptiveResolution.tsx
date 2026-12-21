import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { nextResolution, resolutionBounds, type GraphicsQuality } from './renderBudget';

/** Ajusta só o framebuffer. A interface HTML, o turno e a velocidade das animações não mudam. */
export function AdaptiveResolution({ quality }: { quality: GraphicsQuality }) {
  const { size, setDpr } = useThree();
  const state = useRef({ elapsed: 0, frames: 0, warmup: 6, fastWindows: 0, dpr: 1 });
  const bounds = resolutionBounds(quality, size.width, size.height, window.devicePixelRatio);
  useEffect(() => {
    state.current = { elapsed: 0, frames: 0, warmup: 6, fastWindows: 0, dpr: bounds.max };
    setDpr(bounds.max);
  }, [bounds.max, quality, setDpr]);
  useFrame(({ viewport }, dt) => {
    const s = state.current;
    // Canvas reaplica seu DPR inicial ao reconfigurar (resize/cenário).
    // Preserva o alvo adaptado mesmo quando o teto de pixels continua igual.
    if (viewport.dpr !== s.dpr) setDpr(s.dpr);
    if (document.visibilityState !== 'visible' || dt > 2) {
      s.elapsed = 0; s.frames = 0; s.warmup = 3; s.fastWindows = 0;
      return;
    }
    if (s.warmup > 0) { s.warmup -= dt; return; }
    s.elapsed += dt; s.frames++;
    if (s.elapsed < 3) return;
    const next = nextResolution(s.dpr, s.frames / s.elapsed, s.fastWindows, bounds);
    if (next.dpr !== s.dpr) setDpr(next.dpr);
    s.dpr = next.dpr; s.fastWindows = next.fastWindows; s.elapsed = 0; s.frames = 0;
  });
  return null;
}
