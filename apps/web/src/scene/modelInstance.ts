import type { Object3D } from 'three';

/** O cache GLTF é um molde: cada montagem possui seus nós, mas compartilha geometria e materiais. */
export function modelInstance(source: Object3D): Object3D {
  const instance = source.clone();
  // Suspense pode ter escondido a raiz de uma montagem anterior do modelo.
  instance.visible = true;
  return instance;
}
