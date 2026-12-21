import { DirectionalLight, SpotLight, Vector3, type BufferGeometry, type Frustum, type Mesh, type Object3D } from 'three';

/** Mesmos limites usados pela luz e pela poda estática; nenhuma malha visível é simplificada aqui. */
export const BOLICHO_SHADOW = {
  position: [0, 2.3, 0] as [number, number, number],
  angle: 1.02, distance: 11, near: 0.5, far: 8,
};
export const OUTDOOR_SHADOW = { left: -6, right: 6, top: 6, bottom: -6, near: 0.5, far: 32 };
export const outdoorSunPosition = (scenery: string): [number, number, number] =>
  scenery === 'parque' || scenery === 'paris' ? [-7, 8, 4] : [5, 10, 6];

function indoorVolume(): Frustum {
  const light = new SpotLight();
  light.position.fromArray(BOLICHO_SHADOW.position);
  light.angle = BOLICHO_SHADOW.angle; light.distance = BOLICHO_SHADOW.distance;
  light.shadow.camera.near = BOLICHO_SHADOW.near; light.shadow.camera.far = BOLICHO_SHADOW.far;
  light.updateMatrixWorld(); light.target.updateMatrixWorld();
  // O Three usa light.distance como far efetivo do spot, quando diferente de zero.
  light.shadow.updateMatrices(light);
  return light.shadow.getFrustum().clone();
}

export const bolichoShadowVolume = indoorVolume();
const outdoorVolumes = new Map<string, Frustum>();
export function outdoorShadowVolume(scenery: string): Frustum {
  const position = outdoorSunPosition(scenery);
  const key = position.join(',');
  let volume = outdoorVolumes.get(key);
  if (!volume) {
    const light = new DirectionalLight();
    light.position.fromArray(position);
    Object.assign(light.shadow.camera, OUTDOOR_SHADOW);
    light.shadow.camera.updateProjectionMatrix();
    light.updateMatrixWorld(); light.target.updateMatrixWorld();
    light.shadow.updateMatrices(light);
    volume = light.shadow.getFrustum().clone();
    outdoorVolumes.set(key, volume);
  }
  return volume;
}

const overlapCache = new WeakMap<BufferGeometry, Map<string, boolean>>();

/**
 * O Three rejeita sombras pela esfera do mesh. Malhas unidas por material podem ter uma esfera enorme,
 * embora todos os triângulos estejam fora da luz. Só descartamos a sombra se cada triângulo estiver
 * inteiramente fora de algum plano do frustum. Cruzamentos e casos duvidosos continuam desenhando.
 * A margem, em metros, conserva a pequena oscilação das folhas. Não usar em personagens articulados.
 */
export function pruneStaticShadows(root: Object3D, volume: Frustum, margin = 0): number {
  root.updateWorldMatrix(true, true);
  const volumeKey = `${margin}/${volume.planes.flatMap(p => [...p.normal.toArray(), p.constant]).join(',')}`;
  const a = new Vector3(), b = new Vector3(), c = new Vector3();
  let removed = 0;
  root.traverse(object => {
    const mesh = object as Mesh;
    if (!mesh.isMesh || !mesh.castShadow || 'isSkinnedMesh' in mesh || 'isInstancedMesh' in mesh || mesh.morphTargetInfluences?.length) return;
    const geometry = mesh.geometry;
    const position = geometry.getAttribute('position');
    if (!position) return;
    let cache = overlapCache.get(geometry);
    if (!cache) overlapCache.set(geometry, cache = new Map());
    const key = `${volumeKey}/${mesh.matrixWorld.elements.join(',')}`;
    let overlaps = cache.get(key);
    if (overlaps === undefined) {
      overlaps = false;
      const index = geometry.index;
      const count = index?.count ?? position.count;
      for (let i = 0; i + 2 < count; i += 3) {
        a.fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(mesh.matrixWorld);
        b.fromBufferAttribute(position, index ? index.getX(i + 1) : i + 1).applyMatrix4(mesh.matrixWorld);
        c.fromBufferAttribute(position, index ? index.getX(i + 2) : i + 2).applyMatrix4(mesh.matrixWorld);
        const outside = volume.planes.some(p => p.distanceToPoint(a) < -margin - 1e-5 &&
          p.distanceToPoint(b) < -margin - 1e-5 && p.distanceToPoint(c) < -margin - 1e-5);
        if (!outside) { overlaps = true; break; }
      }
      cache.set(key, overlaps);
    }
    if (!overlaps) { mesh.castShadow = false; removed++; }
  });
  return removed;
}
