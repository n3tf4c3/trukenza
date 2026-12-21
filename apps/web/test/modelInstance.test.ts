import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Scene } from 'three';
import { modelInstance } from '../src/scene/modelInstance.ts';

test('sair e voltar ao cenário conserva o molde e cria nós visíveis sem duplicar recursos da GPU', () => {
  const geometry = new BoxGeometry();
  const material = new MeshStandardMaterial();
  const cached = new Group();
  cached.add(new Mesh(geometry, material));
  const cacheScene = new Scene(); cacheScene.add(cached);
  const scene = new Scene();
  const first = modelInstance(cached); scene.add(first);
  // O Suspense esconde a cena enquanto outro destino carrega e depois a desmonta.
  first.visible = false; scene.remove(first);
  const second = modelInstance(cached); scene.add(second);
  assert.equal(cached.parent, cacheScene);
  assert.equal(cached.visible, true);
  assert.equal(second.visible, true);
  assert.notEqual(second.children[0], first.children[0]);
  const mesh = second.children[0] as Mesh;
  assert.equal(mesh.geometry, geometry);
  assert.equal(mesh.material, material);
  // Também recupera um molde escondido por uma versão anterior durante hot reload.
  cached.visible = false;
  assert.equal(modelInstance(cached).visible, true);
  geometry.dispose(); material.dispose();
});
