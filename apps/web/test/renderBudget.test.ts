import assert from 'node:assert/strict';
import { test } from 'node:test';
import { nextResolution, resolutionBounds } from '../src/scene/renderBudget.ts';

test('telas densas e grandes respeitam o orçamento de pixels em todos os modos', () => {
  for (const [quality, budget] of [['auto', 1_800_000], ['alta', 2_600_000], ['baixa', 1_100_000]] as const) {
    for (const [w, h, dpr] of [[390, 844, 3], [1920, 1080, 2], [3840, 2160, 2], [7680, 4320, 1]]) {
      const bounds = resolutionBounds(quality, w!, h!, dpr!);
      assert.ok(w! * h! * bounds.max ** 2 <= budget + 1);
      assert.ok(bounds.min > 0 && bounds.min <= bounds.max && bounds.max <= dpr!);
    }
  }
});

test('quedas sustentadas reduzem a resolução até um limite legível', () => {
  const bounds = resolutionBounds('auto', 1920, 1080, 1);
  let state = { dpr: bounds.max, fastWindows: 0 };
  state = nextResolution(state.dpr, 30, state.fastWindows, bounds);
  assert.ok(state.dpr < bounds.max);
  for (let i = 0; i < 30; i++) state = nextResolution(state.dpr, 25, state.fastWindows, bounds);
  assert.equal(state.dpr, bounds.min);
});

test('recuperação exige três janelas boas consecutivas e não oscila na faixa estável', () => {
  const bounds = { min: 0.7, max: 1 };
  let state = { dpr: 0.8, fastWindows: 0 };
  for (let i = 0; i < 2; i++) state = nextResolution(state.dpr, 60, state.fastWindows, bounds);
  assert.equal(state.dpr, 0.8);
  state = nextResolution(state.dpr, 50, state.fastWindows, bounds);
  assert.equal(state.fastWindows, 0);
  for (let i = 0; i < 3; i++) state = nextResolution(state.dpr, 60, state.fastWindows, bounds);
  assert.ok(state.dpr > 0.8 && state.dpr < bounds.max);
  for (let i = 0; i < 60; i++) state = nextResolution(state.dpr, 60, state.fastWindows, bounds);
  assert.equal(state.dpr, bounds.max);
});
