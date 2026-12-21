export type GraphicsQuality = 'auto' | 'alta' | 'baixa';

/** Orçamento de pixels independente da densidade do monitor: 4K não vira um framebuffer 8K. */
export function resolutionBounds(quality: GraphicsQuality, width: number, height: number, deviceDpr: number) {
  const pixels = quality === 'alta' ? 2_600_000 : quality === 'auto' ? 1_800_000 : 1_100_000;
  const ceiling = quality === 'alta' ? 1.5 : quality === 'auto' ? 1.25 : 1;
  const max = Math.min(deviceDpr || 1, ceiling, Math.sqrt(pixels / Math.max(1, width * height)));
  return { min: Math.min(max, 0.7), max };
}

export function nextResolution(current: number, fps: number, fastWindows: number, bounds: { min: number; max: number }) {
  if (fps < 43) return { dpr: Math.max(bounds.min, current - 0.1), fastWindows: 0 };
  const fast = fps > 57 ? fastWindows + 1 : 0;
  return { dpr: fast >= 3 ? Math.min(bounds.max, current + 0.05) : current, fastWindows: fast >= 3 ? 0 : fast };
}
