import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

test('Automático não baixa pós-processamento; Caprichado tem módulo separado', async () => {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const result = await build({
    root,
    configFile: fileURLToPath(new URL('../vite.config.ts', import.meta.url)),
    logLevel: 'silent',
    build: { write: false },
  });
  assert.ok('output' in result);
  const chunks = result.output.filter(item => item.type === 'chunk');
  const scene = chunks.find(chunk => chunk.facadeModuleId?.endsWith('/scene/MesaScene.tsx'));
  const finish = chunks.find(chunk => chunk.facadeModuleId?.endsWith('/scene/Finish.tsx'));
  assert.ok(scene, 'cena carregada sob demanda');
  assert.ok(finish, 'acabamento carregado sob demanda');
  const staticFiles = new Set<string>();
  const visit = (file: string) => {
    if (staticFiles.has(file)) return;
    staticFiles.add(file);
    chunks.find(chunk => chunk.fileName === file)?.imports.forEach(visit);
  };
  visit(scene.fileName);
  assert.ok(!staticFiles.has(finish.fileName), 'acabamento não pode virar import estático da cena');
  const modules = chunks.filter(chunk => staticFiles.has(chunk.fileName)).flatMap(chunk => Object.keys(chunk.modules));
  assert.ok(!modules.some(id => /\/node_modules\/(?:@react-three\/)?postprocessing\//.test(id.replaceAll('\\', '/'))),
    'biblioteca de pós-processamento não pode entrar no caminho Automático');
  assert.ok(Object.keys(finish.modules).some(id => id.includes('postprocessing')), 'efeitos permanecem disponíveis no Caprichado');
});
