# Gráficos e orçamento de renderização

## Perfis

| Perfil | Resolução máxima | Acabamento |
| --- | --- | --- |
| Automático (padrão) | 1,8 milhão de pixels, DPR até 1,25 | Luz, reflexos e uma sombra dinâmica 1024; sem pós-processamento |
| Caprichado | 2,6 milhões de pixels, DPR até 1,5 | Mesmo conjunto de luzes, N8AO baixo em meia resolução, bloom discreto, MSAA 2 e atmosfera |
| Leve | 1,1 milhão de pixels, DPR até 1 | Sem sombra dinâmica, reflexos de ambiente ou pós-processamento; mantém personagens completos e sombras pintadas no chão |

`renderBudget.ts` também limita o DPR à densidade real do aparelho. `AdaptiveResolution` espera a carga inicial, mede janelas de três segundos e reduz a resolução quando a taxa sustentada fica abaixo de 43 quadros/s. Só aumenta após três janelas consecutivas acima de 57 quadros/s. A faixa intermediária mantém a resolução. Abas escondidas e pausas longas não contam. O limite inferior é DPR 0,7 ou o próprio teto de pixels, quando menor. A interface HTML conserva sua resolução.

Ao reconfigurar o Canvas (resize ou cenário), Fiber pode reaplicar o DPR inicial. O controlador restaura seu alvo antes de renderizar. O compositor acompanha o framebuffer; com ele ativo, HUD de cartas usa prioridade 2, e sem ele usa prioridade 1.

## Carregamento e custo por quadro

`useFinish.ts` carrega `Finish.tsx` e as bibliotecas de pós-processamento somente ao escolher Caprichado. Durante o download a mesa continua desenhada, sem suspender a cena ou remontar personagens/cartas. A prioridade do HUD muda quando o compositor está disponível. Se o download falhar, o jogo retorna ao Automático com aviso.

No build desta revisão, o JavaScript comprimido da entrada na cena caiu de 410,36 para 308,95 kB (−24,7%). O acabamento opcional ocupa 103,88 kB comprimidos, carregados separadamente. `graphics-bundle.test.ts` monta o build e verifica que os efeitos não entram nas dependências estáticas da cena. O chunk principal 3D ficou em 1.115,32 kB sem compressão, abaixo do limite de aviso de 1.200 kB.

A câmera reutiliza vetores e os personagens reutilizam o destino da caminhada e as chaves das poses. As etiquetas HTML ignoram deslocamentos menores que meio pixel. O painel da mesa assina somente os campos de estado que utiliza, evitando renderizações por alterações de outros campos.

`shadowBudget.ts` descarta a projeção de sombra de meshes estáticos apenas quando todos os seus triângulos estão fora do volume da luz. Não altera a malha visível nem a recepção de sombra. A conferência acontece na preparação do cenário, com cache por geometria, transformação e volume; não roda por quadro. Folhas mantêm margem de 6 cm para a oscilação. Personagens, figurantes articulados, meshes com morph targets, skinning e instâncias ficam fora da poda.

Os limites da luz e da poda vêm das mesmas constantes. No spot do Bolicho, o Three usa `distance=11` como alcance efetivo, mesmo com `shadow.camera.far=8`; o volume reproduz esse comportamento usando `updateMatrices` da própria biblioteca.

Medição nos GLBs reais decodificados, **somente na passagem de sombra do cenário estático**, sem personagens e sem o desenho principal:

| Cenário | Chamadas antes → depois | Triângulos antes → depois |
| --- | ---: | ---: |
| Bolicho | 24 → 15 | 91.964 → 43.748 (−52,4%) |
| Muralha | 17 → 8 | 30.324 → 18.016 |
| Cataratas | 14 → 12 | 65.474 → 47.358 |

`shadowBudget.test.ts` cobre triângulos que cruzam o volume, malhas unidas por material, transformações, objetos elevados, margem de folhas, cache e correspondência com o frustum real da luz.

## Modelos e materiais

O elenco foi simplificado no gerador Blender: primitivas pequenas menos densas e simplificação somente da pele unida por voxels. Olhos, estampas, aparelho, pivôs e peças usadas pelos sinais continuam separados. Geometria e materiais permanecem compartilhados entre instâncias.

| Medida do elenco | Antes | Depois |
| --- | ---: | ---: |
| Triângulos únicos | 338.408 | 186.801 (−44,8%) |
| GLB em bytes | 1.445.948 | 1.014.828 (−29,8%) |
| Peças articuladas | 99 | 99 |
| Primitivas | 251 | 251 |

Os testes de modelos limitam tamanho e geometria, incluindo os membros duplicados na cena. A simplificação reduz triângulos, não o número de materiais/chamadas de desenho.

Piso e tampo usam mapas 512 em vez de 1024 (um quarto dos texels por mapa), com veios, nós e emendas mais discretos. Superfícies e roupas têm menos reflexo. A luz principal do Bolicho continua quente, com preenchimento frio para os rostos e menos fontes simultâneas. As sombras pintadas usam uma textura radial de 64 pixels, acima inclusive do piso elevado da Muralha.

## Troca de cenários

`modelInstance.ts` clona os nós do Bolicho e dos figurantes a cada montagem, compartilhando geometria e materiais. Não montar os nós originais de `useGLTF`: o Suspense pode escondê-los e removê-los sem restaurar `visible`, deixando o cache invisível na volta ao cenário. O teste `modelInstance.test.ts` protege essa separação.

## Conferência

Em desenvolvimento, acrescentar `&perf` à URL que já possui `?servidor=…` (ou `?perf` sozinho). O painel mostra quadros/s, chamadas, triângulos somados em todas as passagens e dimensões reais do framebuffer. Não é incluído em produção.

Comparar sempre a mesma câmera, personagens, cenário, perfil e viewport, depois da carga inicial. Animações e sombra mudam as contagens. A automação desta revisão mostrou taxa frequentemente limitada a 1 quadro/s, inclusive antes das alterações; portanto ela não é evidência de ganho de FPS em hardware real. Os ganhos geométricos e de arquivo acima são medidos diretamente nos GLBs.

Conferência visual realizada no Edge: três perfis, cartas no HUD e no tampo, seleção/confirmação de jogada, viewport 390×844, resize preservando DPR e cenários Bolicho, Praia, Muralha e Cataratas. O retorno ao Bolicho foi conferido após carregar um destino novo e também com destinos em cache. Capturas ficam em `C:/Codes/relatorios/trukenza/2026-12-12/`.

Validação: testes do motor, compartilhado, servidor e web aprovados na primeira etapa. Após as otimizações de carregamento, CPU e sombras, os 64 testes web, typecheck e build passaram novamente. A versão compilada foi conferida no Edge com troca de qualidade, visita à Muralha, retorno ao Bolicho e seleção/confirmação de carta, sem erros no console. A cena continua carregada sob demanda, fora do lobby; o build já não emite o aviso de chunk acima de 1.200 kB.

Publicado em `https://trukenza.win` em 12/12/2026 às 21:47 UTC, na imagem ARM64 `trukenza-client:graficos-20261212`. Somente o serviço `client` foi recriado, com `--no-deps`; servidor e túnel permaneceram rodando. JavaScript, CSS e modelo dos personagens servidos pelo domínio tiveram SHA256 conferido contra a imagem construída. O HTML aponta para os novos arquivos e recebe o script de estatísticas da Cloudflare. Cena e carregamento do Caprichado conferidos no Edge, sem erros no console; mesa privada de teste encerrada. A imagem anterior permanece no Pi como `trukenza-client:pre-graficos-20261212` para reversão.
