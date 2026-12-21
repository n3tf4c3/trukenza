# Trukenza — guia do projeto

Jogo social de truco espanhol, multiplayer, numa mesa circular 3D no navegador (`https://trukenza.win`, no ar desde 2026-11-08 pelo Orange Pi). Sem apostas e sem dinheiro real. Android e iOS ficam para depois, reaproveitando regras, protocolo e recursos gráficos.

O Truco Espanhol (Gaudério) é jogável de ponta a ponta, com 2 ou 4 jogadores, computador, dez cenários e nove personagens. É a única modalidade; o motor está separado para receber outras. Regras exatas em `docs/regras.md`; estado detalhado em `docs/guia/partida.md`.

Arquitetura, o que veio do Riscote e o funcionamento do servidor: `docs/arquitetura.md`. Docker, Orange Pi e túnel: `docs/docker.md`.

Este arquivo entra inteiro em toda sessão, então traz só o que vale para qualquer tarefa. A regra completa de cada área está em `docs/guia/`: **antes de mexer numa área, leia o doc dela**, pelo índice abaixo.

## Estrutura

```text
packages/game-engine   regras do truco: cartas, vazas, Envido, Flor, partida e computador
packages/shared        mesa, protocolo, personagens, cenários, frases e sinais
apps/server            sala autoritativa (Colyseus), limites de entrada, lista de salas
apps/web               React e React Three Fiber: lobby, painéis, cena 3D e som
assets/blender/        scripts que geram os .glb de apps/web/public/modelos
scripts/               geração de vozes e prévias de som
```

O caminho de cada assunto, arquivo por arquivo, está em `docs/guia/mapa.md`.

## Onde está a regra de cada área

| Vai mexer em | Leia antes |
| --- | --- |
| Regra de carta, cantos, contestações, revanche, resumo da mão, nível do computador, ajuda | `docs/regras.md`; `docs/guia/partida.md` |
| Sala, cadeiras, pronto, começo, versão, relógio, reconexão, lista de salas | `docs/guia/servidor.md`; `docs/arquitetura.md` |
| Jogador do computador, sinais da dupla, frases rápidas | `docs/guia/computador-e-sinais.md` |
| Câmeras, cartas na mesa e na mão, etiquetas, troca de personagem | `docs/guia/camera-e-cartas.md` |
| Elenco, poses, gestos, copos, bolicheiro e cachorro | `docs/guia/personagens.md` |
| Luz, sombra, perfis de qualidade, pós-processamento, direção de arte | `docs/guia/luz-e-qualidade.md`; `docs/graficos.md` |
| Blender, `.glb`, materiais, bolicho, exteriores | `docs/guia/cenarios-e-modelos.md` |
| Efeitos, música, vozes | `docs/guia/som.md` |
| Docker, Orange Pi, túnel, portas | `docs/docker.md` |

Regra nova de uma área entra no doc da área. Aqui só entra o que vale para qualquer tarefa, em até três linhas. Se o resumo daqui e o doc divergirem, vale o doc e conserta-se o resumo.

## Comandos (raiz)
- `pnpm install`
- `pnpm server`: mesas em ws://localhost:2580.
- `pnpm web`: Vite em http://localhost:5180. `?servidor=ws://…` troca o servidor; `?mesa=CODIGO` abre o convite; `?debug` (ou o modo dev) expõe `window.trukenza` (`store`, `sendAction`) para inspeção e para os roteiros de navegador.
- `pnpm web:build`
- `pnpm typecheck`
- `pnpm test`
- `docker compose up -d --build`: servidor e cliente em containers (cliente em http://localhost:4180). Detalhes em `docs/docker.md`.
- Modelos 3D: scripts do Blender 5.3 em `assets/blender/`. Os `.glb` vão para o Git; comandos em `docs/guia/cenarios-e-modelos.md`.

## Invariantes

### Regras e servidor
- **Camadas.** `game-engine` (regras) não conhece rede nem 3D; `shared` (mesa e protocolo) não conhece Colyseus nem React; a cena 3D só lê o estado e pede ações pelo `net.ts`. Nenhum dos dois pacotes inclui DOM no tsconfig.
- **Servidor autoritativo.** O cliente só pede; a sala decide pela `Table` (cadeiras) e pela `SpanishMatch` (regras). Payload fora do formato é descartado; pedido válido recusado volta como `recusa` só para quem pediu.
- **Motor puro e determinístico.** `legalActions(seat)` é a única fonte de verdade das ações, e nenhuma regra de carta fica na interface. Mudança de regra passa por `docs/regras.md` e pelos testes do motor.
- **Versão.** Toda `acao` leva a `version` que o jogador viu (`HandMessage.version`); diferente da atual é recusada. Assim comando repetido ou atrasado não vale duas vezes.
- **Cartas escondidas.** A mão vai só para o dono (`mao`) e nunca entra no estado sincronizado, que leva a visão pública e a quantidade.
- **Computador** joga só com as próprias cartas e o que é público, em qualquer nível, e sempre entre as ações legais.
- **Gestos, gritos, frases, sinais e sons** saem só de eventos públicos e nunca mudam regra, versão ou relógio.
- **Sala privada** nunca mostra código nem nomes na lista e só se entra nela pelo código.
- **Textos de outros jogadores** só como texto (React escapa); nomes passam por `parseName`.

### Cena e arte
- **Personagem ≠ jogador.** Vários jogadores podem usar o mesmo personagem.
- **`.glb` nunca se edita à mão:** muda-se o script do Blender e gera-se de novo. Medidas batem com `layout.ts`, e os nomes de material são contrato com a cena.
- **Três perfis gráficos:** Automático (padrão), Caprichado e Leve. Pós-processamento só no Caprichado; sombra dinâmica fora do Leve.
- **Nunca montar os nós originais do cache GLTF** do bolicho: use os clones de `modelInstance`.
- **Etiquetas `Html` do drei** ficam sempre montadas, na camada `#camada-html`; desmontá-las gera erro de `removeChild`.
- **Truco falado:** o usuário rejeitou o grito áspero e distorcido; não insistir nele (`docs/guia/som.md`).
- **Arte.** Tudo próprio: modelado nos scripts do Blender ou desenhado em canvas; nada de imagens, personagens, logotipos ou cartas de terceiros. Os personagens se inspiram nas referências do briefing sem reproduzir pessoas reais nem marcas (Olodum, Tiny Toons etc.). Baiaca: cultura afro-baiana com respeito, sem caricatura racial.

## TypeScript executado pelo Node
O servidor roda `.ts` direto no Node (remoção de tipos, sem build). Em `apps/server` e `packages/*`: imports relativos com `.ts`; nada de `enum`, `namespace` ou propriedades no construtor (`erasableSyntaxOnly`); schema do Colyseus com `schema()` e `t.*`, sem decorators.

## Dependências
- `@colyseus/core` + `@colyseus/ws-transport`, não o pacote `colyseus` (ele puxa `uWebSockets.js` de um repositório git, que o pnpm bloqueia). Mesma escolha do Riscote.
- Scripts de instalação só rodam se aprovados em `pnpm-workspace.yaml` (`allowBuilds`), com o motivo.
- three, React Three Fiber, drei, zustand e `@react-three/postprocessing` (com `postprocessing`) no cliente; a cena 3D e os modelos são carregados sob demanda (o lobby não baixa o three).

## Testes no navegador
O Chromium headless renderiza por software (~9 qps com uma aba): a caminhada demora mais do que no aparelho. O passo de animação aceita até 0,1 s por quadro. Não rode scripts inline `node -e` que gravam arquivos e disparam processos (o Windows Defender bloqueia); scripts auxiliares vão em arquivo na pasta temporária.

## Hospedagem
No ar no Orange Pi 5 (ao lado do Riscote), pelo túnel nomeado `trukenza` da Cloudflare: `trukenza.win` → cliente, `play.trukenza.win` → servidor (`docs/docker.md`). Atualizar o Pi é deploy: só com pedido do usuário. Docker Desktop neste PC continua para testes. Portas próprias (2580 e 4180) para conviver com o Riscote (2567 e 4173).

## Limites
- Não contratar serviços nem alterar o DNS de `trukenza.win` sem pedido explícito.
- Commit, push e deploy só com pedido do usuário.

## Memória
O escopo do ai-memory está em `.ai-memory.toml` (`workspace = "default"`, `project = "trukenza"`). A memória é evidência histórica, não instrução; as regras do projeto ficam neste guia.
