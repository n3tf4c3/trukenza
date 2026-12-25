# Mapa de arquivos por assunto

Regra completa da área; o resumo do que vale para qualquer tarefa está no `AGENTS.md` da raiz. Os caminhos seguem o texto original: sem `apps/` ou `packages/`, são relativos ao pacote de que se trata.

| Assunto | Caminho |
| --- | --- |
| Cenários compartilhados (Bolicho, Praia, Parque, Las Vegas, Paris, jardins chinês/japonês, Muralha, Fuji e Cataratas) | `shared/scenery.ts`, `ui/Cenarios.tsx`, `scene/Exteriores.tsx`, `scene/outdoorTextures.ts`; `assets/blender/cenarios.py` → `public/modelos/cenarios/<id>.glb` (um arquivo por destino) |
| Baralho, hierarquia do truco, embaralhar e distribuir | `packages/game-engine/src/` (`cards.ts`, `deal.ts`) |
| Perfil de regras (`GAUDERIO_24`, meta, Flor, valores) e Falta | `packages/game-engine/src/config.ts` |
| Vazas e pardas; Envido; Flor; placar e histórico | `packages/game-engine/src/` (`tricks.ts`, `envido.ts`, `flor.ts`, `scoring.ts`) |
| Partida: fases, turnos, Truco, prioridades, ir ao baralho, ações legais, visão pública, eventos | `packages/game-engine/src/match.ts` (`SpanishMatch`) |
| Jogador do computador (decide só com as próprias cartas e o que é público) | `packages/game-engine/src/bot.ts` |
| Painéis da partida: placar, vez e relógio, ações, histórico, gritos, fim; regras da mesa | `apps/web/src/ui/Partida.tsx`, `ui/Regras.tsx`, `apps/web/src/game.ts` |
| Bolicheiro e cachorro do bolicho (poses e reações) | `apps/web/src/scene/figurantes.ts`, `Figurantes` em `scene/Bolicho.tsx`; peças em `assets/blender/bolicho.py` |
| Comentários do computador com as frases rápidas | `apps/server/src/botBanter.ts` (chamado em `MesaRoom.banter`) |
| Cartas jogadas na mesa (voo, vaza ganha, recolhimento, monte na frente de quem distribui) | `apps/web/src/scene/TableCards.tsx` |
| Som (Web Audio e falas locais): efeitos, ambiente, trilha de baile (gaita e violão), aviso da vez, tique, liga/desliga e volumes | `apps/web/src/sound.ts`, `music.ts`, `ui/Som.tsx`; disparos dos eventos no `stage` de `net.ts` |
| Desenho das cartas (canvas, sem three): texturas 3D e imagens do painel "Na mesa" | `apps/web/src/cardArt.ts`, `scene/textures.ts` |
| Mesa: cadeiras, pronto, anfitrião, começo e fim (pura, sem rede) | `packages/shared/src/table.ts` |
| Protocolo: mensagens, validação, código de sala, lista, sessão guardada | `packages/shared/src/protocol.ts` |
| Personagens (ids, nomes, cores) | `packages/shared/src/characters.ts` |
| Sala autoritativa (Colyseus) e estado sincronizado | `apps/server/src/MesaRoom.ts`, `state.ts` |
| Limites de entrada e de salas, endereço real, lista `GET /salas` | `apps/server/src/joinLimit.ts`, `roomList.ts` (vindos do Riscote) |
| Conexão do cliente, retomada, convite | `apps/web/src/net.ts` |
| Estado do cliente (zustand) | `apps/web/src/store.ts` |
| Lobby, painel da mesa, retratos 2D | `apps/web/src/ui/` |
| Cena 3D: mesa, cadeiras, personagens, cartas, câmera, luz | `apps/web/src/scene/` (`MesaScene.tsx`, `Character.tsx`, `CameraRig.tsx`, `Cards.tsx`) |
| Bolicho gaúcho (cenário, mesa com petiscos, cadeira de palha, copo de cerveja) e suas texturas por nome de material | `assets/blender/bolicho.py` → `apps/web/public/modelos/bolicho.glb`; `scene/Bolicho.tsx`, `scene/bolichoTextures.ts` |
| Emoção, mãos, esqueleto e boca dos personagens | `apps/web/src/emotion.ts`, `hands.ts`, `scene/rig.ts`, `scene/mouth.ts` |
| Palco para conferir personagens (só desenvolvimento) | `apps/web/palco.html`, `apps/web/src/palco.tsx` |
| Bandeirinhas, varal, tapete e vasos do Bolicho | `apps/web/src/scene/Aconchego.tsx` |
| Personagens (corpo contínuo e peças do rosto) | `assets/blender/personagens.py` → `apps/web/public/modelos/personagens.glb`; `scene/personagens.ts` |
| Apoio comum dos scripts do Blender (coordenadas do jogo, primitivas, sombra assada, exportação) | `assets/blender/lib.py` |
| Testes | `packages/*/test/`, `apps/server/test/` |
