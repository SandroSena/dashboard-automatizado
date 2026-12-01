# Parecer de design: foto de perfil

Revisão de 01/12/2026, no branch `feat/foto-perfil`. Olhei as 12 capturas de
`apps/web/e2e/.capturas/foto-perfil/` (fora do git): Preferências sem foto e com foto, e o menu
da conta com foto, em 1440 e 360, claro e escuro. Também li o código de:

- `components/ui/avatar.tsx`;
- `components/layout/account-menu.tsx`;
- `features/couple/components/couple-hero.tsx` e `members-panel.tsx`;
- `features/preferences/components/avatar-field.tsx`.

Não fiz capturas do espaço do casal. O casal usa o mesmo `Avatar` `sm` (32px), que já aparece
nas capturas do menu. Por isso revisei o casal pelo código.

## Veredito: **APROVADO COM AJUSTES (ajustes aplicados)**

Os dois ajustes eram só de classes. Já estão no código (A1 e A2, abaixo). Não sobra nada que
impeça a publicação. Refazer as capturas do 360 com `CAPTURE=1` é opcional e serve só para
o arquivo.

## O que está certo

- **Tokens.** Só tokens semânticos: `bg-member-a/b`, `text-on-member`, `outline-border`,
  `text-label`/`text-body-sm`/`text-section`, e transição pelo `transition-fast`, que usa
  `--motion-duration-hover` e `--motion-easing-gentle`. Nenhum valor fixo de cor, sombra ou
  espaço.
- **Hierarquia.** "Foto de perfil" usa o mesmo estilo de rótulo de "Como podemos te chamar?".
  A dica fica em `text-subtle`. "Adicionar/Trocar foto" é secundário com câmera e "Remover" é
  ghost: ação de apoio sem competir com o botão principal da seção. O texto do botão segue a
  decisão do coordenador ("Adicionar foto" sem foto, "Trocar foto" com foto, "Enviando foto…"
  durante o envio) e os testes `avatar.test.tsx` e `foto-perfil.spec.ts` já cobrem isso.
- **Contorno.** O contorno de 1px `outline-border` fica por dentro (`-outline-offset-1`). Ele
  aparece nos dois temas sem pesar: separa a foto clara do papel e a escura da tinta. Também
  esconde a borda da cor do membro que poderia escapar pelo antialiasing em volta da foto.
- **Carregamento e erro.** As iniciais ficam sempre por baixo. A foto só aparece depois do
  `onLoad`. Se falhar, ela sai do DOM e as iniciais continuam (nunca um ícone quebrado). Com
  `key={src}`, uma foto nova recomeça o estado. O `preload` do `avatar-field` evita que as
  iniciais pisquem entre a prévia (blob) e a foto final.
- **Cache.** Quando a imagem já está na memória, o `ref` vê `complete && naturalWidth > 0` e
  atualiza o estado antes da primeira pintura. Sem estilo calculado antes, o navegador não anima:
  a foto aparece direto, sem piscar as iniciais. No cabeçalho o avatar não é remontado ao trocar
  de rota.
- **Menos movimento.** A foto só ganha opacidade, sem nenhum deslocamento nem escala, e isso
  continua com "menos movimento" ligado. Esse esmaecimento de 150ms é aceito pela regra do
  sistema (ADR 0026 §5), que tira o movimento mas mantém a troca de estado.
- **Leitor de tela.** O `Avatar` é `aria-hidden` e a imagem tem `alt=""`. O nome está sempre
  escrito ao lado, na identidade do menu, no casal e em Preferências. O botão tem
  `aria-describedby` apontando para a dica. O `input file` fica fora do Tab, com rótulo
  próprio. Depois de "Remover", o foco volta para "Adicionar foto". Depois do envio, também
  volta ao botão (o foco não cai no começo da página).
- **Alinhamento no menu e no casal.** No menu (folha e dropdown), o avatar de 40px fica
  centrado entre o nome e o e-mail. No painel de membros, a regra da auditoria B12 continua:
  topo no celular, centro no tablet.
- **Privacidade.** A foto mostrada é sempre a de quem está na sessão ou a dos membros do
  casal ativo, vinda de `me.households[].members`. Isso vale como o nome, e a dica diz isso
  ("para o seu par no espaço do casal").

## Ajustes

| #   | Onde                                                        | Problema                                                                                                                                        | Ajuste                                                                                                                                                                                           | Estado       |
| --- | ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------ |
| A1  | `features/preferences/components/avatar-field.tsx` (botões) | No 360, "Adicionar/Trocar foto" e "Remover" tinham 36px (`--size-control-md`). O critério do celular é 44px, como no rodapé do Previsto do mês. | `className="max-desktop:h-11"` nos dois botões (44px abaixo de 1024px; 36px no desktop, igual aos outros botões da página).                                                                      | **Aplicado** |
| A2  | `features/preferences/components/avatar-field.tsx` (bloco)  | No 360 a dica quebra em 3 linhas. O círculo de 64px, centrado no bloco todo, ficava solto no meio, abaixo do rótulo.                            | `flex items-center gap-4` → `flex items-start gap-4 tablet:items-center`. No celular, o topo do círculo alinha com "Foto de perfil". Do tablet para cima, continua centrado (o bloco tem ~80px). | **Aplicado** |

## Observações (não bloqueiam)

- **O1.** Quando a imagem vem do disco (não da memória), ela ainda não está `complete` na
  montagem. As iniciais aparecem um instante e a foto entra com o esmaecimento. Isso só acontece
  quando o avatar do casal ou do membro é montado pela primeira vez na sessão, e as fotos têm
  até 100 KB. Não vale complicar o código por isso.
- **O2.** O botão do cabeçalho, no 360, continua com o tamanho que já tinha. A foto não muda o
  alvo de toque.

## Verificação

- `pnpm exec eslint --max-warnings 0` em `avatar-field.tsx` e `avatar.tsx`: ok.
- `pnpm --filter @repo/web typecheck`: ok.
- Prettier em `avatar-field.tsx`: ok.
- `pnpm --filter @repo/web test -- avatar preferences account-menu couple`: 55 arquivos, 566
  testes, todos passaram.

## Revisão 2 (01/12/2026): foto mais nítida e atalho no menu da conta

Pedido do usuário depois de testar o preview: (a) mais qualidade na foto ao lado do nome; (b)
trocar a foto direto pelo menu da conta. Olhei as 16 capturas novas de
`apps/web/e2e/.capturas/foto-perfil/` (com destaque para `menu-conta-sem-foto-*` e
`menu-conta-com-foto-*`, 1440 e 360, claro e escuro) e o diff de `account-menu.tsx`,
`avatar.tsx` e `lib/avatar-image.ts`.

### Veredito: **APROVADO COM AJUSTES (ajustes aplicados)**

### O que está certo

- **Nitidez.** O arquivo agora tem 512×512, e a redução é de boa qualidade
  (`resizeQuality: 'high'` ou passos de metade). Com `width`/`height` iguais à caixa, o navegador
  reduz direto para o tamanho do círculo × densidade da tela. Assim a foto fica nítida no
  cabeçalho (40px; 80–120 px reais em tela 2x–3x) e no 64px de Preferências. Nas capturas, o
  círculo do cabeçalho não tem serrilhado nem borrão.
- **Hierarquia no menu.** "Adicionar foto"/"Trocar foto" (câmera) e "Remover foto"
  (`ImageMinus`) usam o mesmo item dos outros links: texto `body`, ícone `text-subtle` de 20px,
  sem cor de destaque nem botão. Eles ficam logo abaixo da identidade, como ações "sobre mim".
  Não competem com o segmentado de Tema, as amostras de cor, "Todas as preferências" ou "Sair",
  que continuam em grupos próprios separados por fio. Sem foto, só aparece "Adicionar foto". O
  texto é o mesmo de Preferências (lá o botão "Remover" fica ao lado da foto e por isso dispensa
  o "foto").
- **Rótulo do grupo.** O grupo não tem rótulo visível. Ele seria a terceira linha em caixa alta
  do menu e ficaria redundante logo abaixo do próprio avatar. O nome do grupo vai só para o
  leitor de tela (`aria-label="Foto de perfil"`).
- **Envio.** O menu fecha ao escolher o arquivo. O botão da conta mostra a prévia esmaecida
  (`opacity-70`, `transition-fast`) com `aria-busy`, e os itens ficam desabilitados
  (`text-subtle`, `cursor-not-allowed`). O seletor de arquivo fica fora do menu, fora do Tab e
  com rótulo próprio.

### Ajustes

| #   | Onde                                                                                                                       | Problema                                                                                                                                                                                                  | Ajuste                                                                                                                                                                                              | Estado       |
| --- | -------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ |
| A3  | `components/layout/account-menu.tsx`, folha do celular (grupo da foto)                                                     | No computador, a foto fica junto da identidade, sem fio (ver captura 1440). Na folha havia um `hairline-t` entre as duas, o que isolava a foto como se fosse uma seção nova. Os dois formatos não batiam. | `className="hairline-t py-2"` → `role="group" aria-label="Foto de perfil" className="pb-2"`. Os dois formatos ficam iguais e a folha ganha o mesmo nome de grupo do dropdown para o leitor de tela. | **Aplicado** |
| A4  | `components/layout/account-menu.tsx`, todos os itens da folha (foto, Todas as preferências, Tokens, Espaço do casal, Sair) | Os itens tinham 40px (`min-h-10` do `itemClass`), abaixo dos 44px pedidos no celular. Mudar só os itens novos quebraria o ritmo da lista.                                                                 | `cn(itemClass, 'focus-ring')` → `cn(itemClass, 'focus-ring min-h-11')` em todos os itens da folha. O dropdown do computador continua com 40px.                                                      | **Aplicado** |

As capturas não foram refeitas depois de A3/A4. A folha do 360 fica 24px mais alta (6 itens × 4px)
e cabe com folga em 360×760. Refazer com `CAPTURE=1` é opcional.

### Observação (não bloqueia)

- **O3.** Escolher "Remover foto" pelo menu apaga a foto na hora, sem confirmar, como em
  Preferências. Subir outra foto desfaz, e o aviso "Foto removida" confirma. Está coerente.

### Verificação

- `pnpm exec eslint --max-warnings 0` e `prettier --write` em `account-menu.tsx`: ok.
- `pnpm --filter @repo/web typecheck`: ok.
- `pnpm --filter @repo/web test -- avatar preferences account-menu couple app-shell`: 56
  arquivos, 578 testes, todos passaram.
