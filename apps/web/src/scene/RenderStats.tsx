import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';

/** Painel opt-in de diagnóstico: soma todas as passagens, incluindo sombra e HUD. */
export function RenderStats() {
  const gl = useThree(s => s.gl);
  const panel = useRef<HTMLOutputElement | null>(null);
  const sample = useRef({ seconds: 0, frames: 0, calls: 0, triangles: 0 });
  useEffect(() => {
    const el = document.createElement('output');
    el.setAttribute('aria-label', 'Desempenho da cena');
    el.style.cssText = 'position:fixed;left:12px;bottom:12px;z-index:1000;padding:8px;background:#15232eed;color:#fff;font:12px monospace;pointer-events:none;border-radius:8px';
    document.body.append(el);
    panel.current = el;
    const previous = gl.info.autoReset;
    gl.info.autoReset = false;
    return () => { gl.info.autoReset = previous; el.remove(); panel.current = null; };
  }, [gl]);
  useFrame((_, dt) => {
    const s = sample.current;
    if (document.visibilityState === 'visible') {
      s.seconds += dt; s.frames++; s.calls += gl.info.render.calls; s.triangles += gl.info.render.triangles;
      if (s.seconds >= 2 && panel.current) {
        panel.current.textContent = `${(s.frames / s.seconds).toFixed(1)} fps · ${Math.round(s.calls / s.frames)} chamadas · ${Math.round(s.triangles / s.frames).toLocaleString('pt-BR')} triângulos · DPR ${gl.getPixelRatio().toFixed(2)} · ${gl.domElement.width}×${gl.domElement.height}`;
        sample.current = { seconds: 0, frames: 0, calls: 0, triangles: 0 };
      }
    }
    gl.info.reset();
  }, -100);
  return null;
}
