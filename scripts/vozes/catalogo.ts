/**
 * Grava o catálogo de falas (`node scripts/vozes/catalogo.ts <arquivo>`) em UTF-8, direto no arquivo.
 * Não passe este JSON pela saída do PowerShell 5.1: ele a lê como CP850 e "é" chega ao sintetizador como
 * "├®", que é lido em voz alta ("símbolo de registrado"). Foi assim que as falas de 2026-11 saíram soletradas.
 */
import { writeFileSync } from 'node:fs';
import { VOICE_CAST, VOICE_LINES } from '../../apps/web/src/performance.ts';

const target = process.argv[2];
if (!target) throw new Error('Informe o arquivo de saída.');
writeFileSync(target, JSON.stringify({ lines: VOICE_LINES, cast: VOICE_CAST, challenges: ['truco', 'retruco', 'vale-quatro', 'previa'] }), 'utf8');
