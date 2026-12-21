import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BufferGeometry, Float32BufferAttribute, Frustum, Group, Matrix4, Mesh, MeshBasicMaterial, OrthographicCamera, SpotLight, Vector3 } from 'three';
import { BOLICHO_SHADOW, bolichoShadowVolume, outdoorShadowVolume, pruneStaticShadows } from '../src/scene/shadowBudget.ts';

const cube = () => new Frustum().setFromProjectionMatrix(new Matrix4());
function triangle(points: number[], indexed = true) {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(points, 3));
  if (indexed) geometry.setIndex([0, 1, 2]);
  const mesh = new Mesh(geometry, new MeshBasicMaterial()); mesh.castShadow = true; mesh.receiveShadow = true;
  return mesh;
}

test('preserva triângulo que cruza a luz mesmo com todos os vértices fora', () => {
  for (const indexed of [true, false]) {
    const mesh = triangle([-2, -2, 0, 2, -2, 0, 0, 2, 0], indexed);
    const volume = cube();
    for (const p of [[-2, -2, 0], [2, -2, 0], [0, 2, 0]]) assert.equal(volume.containsPoint(new Vector3(...p)), false);
    assert.equal(pruneStaticShadows(mesh, volume), 0);
    assert.equal(mesh.castShadow, true);
  }
});

test('poda material espalhado fora da luz mesmo quando sua esfera abrange a mesa', () => {
  const mesh = triangle([-4, -1, 0, -3, -1, 0, -4, 1, 0]);
  mesh.geometry.setAttribute('position', new Float32BufferAttribute([-4, -1, 0, -3, -1, 0, -4, 1, 0, 3, -1, 0, 4, -1, 0, 4, 1, 0], 3));
  mesh.geometry.setIndex([0, 1, 2, 3, 4, 5]);
  const volume = cube();
  mesh.updateMatrixWorld();
  assert.equal(mesh.intersectsFrustum(volume), true, 'a esfera usada pelo Three deixa passar');
  const before = mesh.geometry.getAttribute('position').array.slice();
  assert.equal(pruneStaticShadows(mesh, volume), 1);
  assert.equal(mesh.visible, true);
  assert.equal(mesh.receiveShadow, true);
  assert.deepEqual(mesh.geometry.getAttribute('position').array, before);
});

test('considera transformação dos ancestrais e conserva objetos elevados que projetam na mesa', () => {
  const root = new Group(); root.position.set(8, 10, 0);
  const mesh = triangle([-.1, -.1, 0, .1, -.1, 0, 0, .1, 0]); root.add(mesh);
  const camera = new OrthographicCamera(-2, 2, 2, -2, .1, 40);
  camera.position.set(16, 20, 0); camera.lookAt(0, 0, 0); camera.updateMatrixWorld();
  const volume = new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  assert.equal(pruneStaticShadows(root, volume), 0, 'não basta distância horizontal ao centro');
  root.position.set(30, 10, 0);
  assert.equal(pruneStaticShadows(root, volume), 1, 'cache distingue a nova posição');
});

test('margem mantém folhas que podem entrar no volume ao oscilar', () => {
  const geometry = triangle([1.04, -.1, 0, 1.04, .1, 0, 1.04, 0, .1]).geometry;
  const fixed = new Mesh(geometry, new MeshBasicMaterial()); fixed.castShadow = true;
  const moving = fixed.clone();
  assert.equal(pruneStaticShadows(fixed, cube()), 1);
  assert.equal(pruneStaticShadows(moving, cube(), .06), 0, 'cache distingue a margem');
  assert.equal(moving.castShadow, true);
});

test('cache distingue volumes e não liga sombras desativadas nem remove objetos deformáveis', () => {
  const mesh = triangle([2, 0, 0, 2.1, 0, 0, 2, .1, 0]);
  assert.equal(pruneStaticShadows(mesh, cube()), 1);
  const expanded = cube(); expanded.planes.forEach(p => { p.constant += 2; });
  mesh.castShadow = true;
  assert.equal(pruneStaticShadows(mesh, expanded), 0);
  mesh.castShadow = false;
  pruneStaticShadows(mesh, expanded); assert.equal(mesh.castShadow, false);
  mesh.castShadow = true; mesh.morphTargetInfluences = [0];
  assert.equal(pruneStaticShadows(mesh, cube()), 0);
});

test('volume do Bolicho coincide com a sombra real do Three, inclusive distance prevalecendo sobre far', () => {
  const light = new SpotLight();
  light.position.fromArray(BOLICHO_SHADOW.position); light.angle = BOLICHO_SHADOW.angle; light.distance = BOLICHO_SHADOW.distance;
  light.shadow.camera.near = BOLICHO_SHADOW.near; light.shadow.camera.far = BOLICHO_SHADOW.far;
  light.updateMatrixWorld(); light.target.updateMatrixWorld(); light.shadow.updateMatrices(light);
  assert.equal(light.shadow.camera.far, BOLICHO_SHADOW.distance);
  assert.deepEqual(bolichoShadowVolume.planes, light.shadow.getFrustum().planes);
  assert.equal(outdoorShadowVolume('parque'), outdoorShadowVolume('paris'));
  assert.notEqual(outdoorShadowVolume('parque'), outdoorShadowVolume('muralha'));
});
