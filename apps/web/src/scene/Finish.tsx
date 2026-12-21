import { Bloom, EffectComposer, N8AO, ToneMapping } from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';

/** Só o modo Caprichado baixa este módulo e suas dependências de pós-processamento. */
export function Finish({ indoor }: { indoor: boolean }) {
  return (
    <EffectComposer multisampling={2}>
      <N8AO halfRes quality="low" aoRadius={0.35} distanceFalloff={0.8} intensity={1.2} color="#35313b" />
      <Bloom resolutionScale={0.5} luminanceThreshold={1.3} luminanceSmoothing={0.3} intensity={indoor ? 0.2 : 0.15} />
      <ToneMapping mode={ToneMappingMode.NEUTRAL} />
    </EffectComposer>
  );
}
