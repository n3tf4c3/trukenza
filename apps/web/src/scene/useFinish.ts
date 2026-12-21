import { useEffect, useState } from 'react';
import { useStore } from '../store';

type FinishModule = typeof import('./Finish');

/** Carrega efeitos opcionais sem suspender/remontar a mesa nem interromper a mão. */
export function useFinish(enabled: boolean): FinishModule['Finish'] | null {
  const [module, setModule] = useState<FinishModule | null>(null);
  useEffect(() => {
    if (!enabled || module) return;
    let active = true;
    void import('./Finish').then(loaded => {
      if (active) setModule(loaded);
    }).catch(() => {
      if (!active) return;
      const store = useStore.getState();
      if (store.quality !== 'alta') return;
      store.setQuality('auto');
      store.toast('Não foi possível carregar o acabamento. O jogo continua no modo Automático.');
    });
    return () => { active = false; };
  }, [enabled, module]);
  return enabled && module ? module.Finish : null;
}
