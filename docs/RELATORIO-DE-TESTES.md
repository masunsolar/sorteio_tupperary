# Relatório de testes e segurança

**Data:** 08/12/2026 · **Ambiente:** Supabase local (CLI 3.5) em Docker, Next.js 16.5.1 (build de
produção), Chromium emulando um Pixel 7.

Tudo abaixo marcado ✅ **foi executado** e o resultado é o que está escrito. O que não pôde ser
executado está em [Pendências](#pendências), com o motivo.

## Resumo

| Verificação | Comando | Resultado |
|---|---|---|
| Lint (ESLint + regras do React Compiler) | `npx eslint .` | ✅ 0 erros |
| Tipos | `npx tsc --noEmit` | ✅ 0 erros |
| Unitários (Pix) | `npm run test:unit` | ✅ 13/13 |
| Banco (regras, concorrência, sorteio, permissões) | `npm run test:db` | ✅ 54/54 (os 50 originais rodaram 3× seguidas sem falha intermitente; +4 da exclusão de rifa em 10/12) |
| E2E no navegador | `npm run test:e2e` | ✅ 19/19 contra `next start` (os 15 originais também passaram contra o **container Docker**) |
| Auditoria de dependências | `npm audit` | ✅ 0 vulnerabilidades |
| Imagem Docker | `docker build` + subir com sistema de arquivos somente-leitura | ✅ sobe, healthcheck ok, roda como usuário `node` (não root) |
| Build de produção | `next build` | ✅ |

## O que cada grupo prova

### Pix (unitários)
- CRC16 bate com o **exemplo oficial do manual do Banco Central**, e qualquer alteração no código é detectada.
- Valor em centavos vira `30.00`, sem erro de arredondamento. Valor zero, negativo ou fracionado é recusado.
- Acentos e caracteres que os bancos recusam são limpos. O txid sai alfanumérico, com no máximo 25 caracteres.
- Os 5 tipos de chave funcionam (CPF/CNPJ com dígito verificador, telefone, e-mail, aleatória).
- **O QR Code gerado é lido de volta por um leitor de QR (jsQR) e devolve exatamente o mesmo texto.**

### Regras de negócio (banco)
- O valor da reserva é calculado **no banco** a partir do preço da rifa. Um preço enviado de fora é ignorado.
- O token do "meus números" é guardado só como **hash**.
- Números fora da faixa, repetidos ou vazios são recusados, e nome/telefone inválidos também (inclusive HTML).
- Não há reserva em rifa encerrada, em rascunho, com prazo vencido ou sem Pix configurado.
- Uma reserva pendente vencida libera o número. Depois de "já paguei" ela não expira mais, e só a admin libera.
- "Já paguei" depois do prazo é recusado. O pg_cron limpa as reservas vencidas.
- O limite de números pendentes por pessoa funciona, e números pagos não contam nele.

### Concorrência (o requisito "o mesmo número nunca para duas pessoas")
- ✅ **50 pessoas clicam no MESMO número ao mesmo tempo: só 1 consegue.**
- ✅ 30 pedidos simultâneos pelo **caminho real** (API HTTP do Supabase): só 1 consegue.
- ✅ Pedidos sobrepostos em ordens diferentes não geram número duplicado, reserva pela metade nem deadlock.
- ✅ Mesma pessoa com 10 pedidos simultâneos: o limite é respeitado.
- ✅ Número que expira no meio da disputa: só 1 dos que tentam pegar consegue.

### Sorteio
- Não sorteia com as vendas abertas. **Só números pagos concorrem** ("já paguei" ainda não confirmado fica de fora).
- O número premiado sai dos próximos sorteios, e a rifa vira "sorteada" no final.
- ✅ **Não dá para refazer**: o segundo sorteio do mesmo prêmio é recusado. Dois cliques simultâneos geram um único resultado.
- ✅ O resultado é imutável **até para o dono do banco** (UPDATE/DELETE/TRUNCATE bloqueados por gatilho).
- Fica um histórico auditável: a lista de concorrentes e o hash SHA-256 de cada sorteio.
- Aleatoriedade: média do qui-quadrado em 100 rodadas de 7.000 sorteios ≈ 6,0, que é o valor teórico (distribuição uniforme).
  Todos os números da faixa são alcançáveis.

### Permissões (banco)
- Os papéis `anon`, `authenticated` e `service_role` **não leem nem alteram nenhuma tabela**.
- A chave pública não executa nenhuma função.
- ✅ **A chave secreta NÃO consegue confirmar pagamento nem sortear**: só o login de admin consegue.
- Um usuário logado que não é admin é barrado dentro da função. O cadastro público está desligado.
- Pela API HTTP real: o schema `app` não existe para a chave pública, e um usuário comum não vê telefones.
- Storage: anônimo e usuário comum não enviam arquivos, e a admin não consegue enviar nada que não seja WebP (ex.: HTML).

### No navegador (E2E)

**Cliente**
- Reserva 3 números e recebe o Pix com `54=30.00` e a chave certa, com CRC válido. O QR aparece. "Já paguei" marca a reserva como `aguardando`.
- Se outra pessoa pega o número enquanto ela preenche, ela é avisada, e o outro número escolhido **não** fica preso.
- Depois do sorteio aparece "Você ganhou!" ou "Não foi dessa vez" para a pessoa certa, e o botão de reservar some.
- O HTML das páginas públicas **não contém** telefone nem sobrenome completo.

**Organizadora:** fluxo completo pela interface. Criar a rifa, adicionar prêmios com foto, publicar, a
cliente reservar, venda manual, confirmar o Pix, encerrar, sortear os 2 prêmios (o 2º sorteio tem um
concorrente a menos) e apagar os dados pessoais (LGPD).

**Tentativas de burlar** (todas barradas ✅)

| Ataque | Resultado |
|---|---|
| Abrir as páginas do `/admin` sem login | Redireciona para o login, sem vazar dados |
| Reenviar a requisição "confirmar pagamento" sem cookies | Barrada no proxy |
| Reenviar a mesma requisição com uma sessão de usuário que não é admin | "Sua sessão expirou", sem efeito no banco |
| Refazer o sorteio pela requisição reenviada, sem ser admin **e sendo admin** | Recusado nos dois casos |
| Adulterar preço, valor ou status no corpo da reserva | Sem efeito: o banco decide |
| CSRF: requisição vinda de outro site (Origin falso) | Recusada pelo Next |
| XSS: nome com `<script>` e link de live `javascript:` | Recusados |
| Link "meus números" inventado | Não mostra nada |
| Força bruta no login | Bloqueada pelo rate limit |
| Upload de arquivo que não é imagem | Recusado. Uma foto válida vira WebP **sem EXIF/GPS** |
| Cabeçalhos | CSP com nonce, X-Frame-Options DENY, nosniff, Referrer-Policy, Permissions-Policy, COOP |

### Excluir rifa e imagem para divulgar (atualização de 10/12/2026)

**Banco (4 testes):**
- Um rascunho sem reservas é excluído sem confirmação, e a função devolve as fotos para apagar do Storage.
- Uma rifa publicada com reservas (pagas e pendentes) só é excluída digitando o título.
  - Os valores errados `null`, `""`, `"outra rifa"` e `"Rifa de"` são recusados e não apagam nada.
  - Maiúsculas e espaços extras no título não importam.
  - Depois da exclusão não sobra nada em reservas, números ou prêmios.
  - A auditoria registra quantas reservas e quantas pagas havia.
- Uma rifa sorteada é recusada com `SORTEIO_INICIADO`.
- A chave secreta é recusada com o erro `42501`, e um usuário comum é recusado com `NAO_AUTORIZADO`.

**Navegador (2 testes):**
- Imagem para divulgar:
  - Sem login, o pedido é redirecionado para o login.
  - Logada sem ser admin, a resposta é `401`.
  - A organizadora gera a imagem pela tela: aparece a prévia e o botão de baixar (`rifa-<slug>.png`). O PNG tem 1080×1920 e `Cache-Control: no-store`.
  - Em rascunho, a rota responde `409` e a tela explica que é preciso publicar.
- Excluir uma rifa com 2 reservas:
  - O botão fica desligado até o nome estar certo.
  - Depois de excluir, a página da rifa e o link "meus números" dizem que não existem mais.

**A imagem só usa dados públicos.** Ela é montada a partir de `pub_rifa`, a mesma função da página
pública, que já é testada para nunca devolver telefone nem sobrenome. Ela também não tem chave Pix:
o pagamento é sempre pelo link.

**Desempenho.** A primeira versão levava **~3,7 s** para gerar cada imagem.
- O perfil mostrou que quase todo o tempo ia na rasterização do SVG.
- A causa era o `overflow: hidden` das casinhas da cartela, que gerava ~150 máscaras.
- Troquei por um corte do nome feito no código. Agora leva **~0,6 s**, medido no build standalone, que é o mesmo do Docker.

> Observação: desde as telas de carregamento (`loading.tsx`), uma rifa ou link que não existe responde
> **200 com `noindex`**, e não mais 404. A página continua dizendo "não encontrada". É o comportamento
> documentado do Next ao fazer streaming (`loading.md`) e não afeta as clientes.

### Resposta ao toque (atualização de 10/12/2026)
Medido com o servidor atrasado de propósito (simulando 4G ruim), tocando numa rifa na página inicial:

| | Até a tela reagir |
|---|---|
| Antes | **2.406 ms** sem nenhuma mudança (parecia travado) |
| Depois | **~170 ms** (média de 3 medições): aparece o esqueleto da página |

Dois testes novos garantem que isso não volta:
- Com o servidor atrasado 3 s, tocar numa rifa precisa mudar a tela em menos de 1 s. Conferi que o teste
  **falha** quando o esqueleto é removido.
- Com o servidor lento, os botões mostram o que estão fazendo ("Guardando seus números…", "Avisando…"), e a
  confirmação depois de "Já paguei" aparece **dentro da tela**, sem precisar rolar.

## Revisão de segurança

| Ponto | Como está |
|---|---|
| Acesso aos dados | Tabelas em schema privado, RLS ligado, nenhum grant. Acesso só por funções `SECURITY DEFINER` com `search_path` vazio |
| Admin | 3 camadas: proxy (precisa de login) → `comoAdmin` em toda ação → `assert_admin()` dentro de cada função SQL |
| Entradas | Todas as 17 server actions conferidas: as de admin usam `comoAdmin` + validação de UUID/zod, e as públicas usam rate limit + zod. Só `sair` não tem guarda (é o logout) |
| Imagem de divulgação | Rota `GET /admin/rifas/[id]/imagem`: proxy exige login, a rota confere `sessaoAdmin()` (401) e valida o UUID. Depois de achar a rifa, usa só os dados públicos (`pub_rifa`). Resposta `private, no-store`. Fotos baixadas com timeout de 4 s e limite de pixels no `sharp` |
| Excluir rifa | `admin_excluir_rifa` só para `authenticated` + `assert_admin()`. Com reservas exige o título digitado. Recusa rifa sorteada. Grava auditoria |
| XSS | Nenhum `dangerouslySetInnerHTML`/`eval`. React escapa tudo, a CSP com nonce + `strict-dynamic` bloqueia scripts injetados, e links `javascript:` são recusados |
| CSRF | Proteção de Origin nativa das Server Actions (testada) + cookies `SameSite` |
| Segredos | Nenhuma variável `NEXT_PUBLIC_`. Bundle do navegador verificado: sem chave secreta nem salt. Nada de `.env` no git e nada embutido na imagem Docker |
| Dados pessoais (LGPD) | Público vê só "Nome I.". Consentimento no checkout, página de privacidade e botão de anonimizar depois do sorteio. Link "meus números" com `Referrer-Policy: no-referrer` e `noindex` |
| Rate limit | Por HMAC do IP (o IP não fica gravado). **Exige proxy confiável na frente** (ver abaixo) |
| Uploads | Reprocessados com sharp (WebP, ≤1200px, sem metadados, limite de pixels contra "bomba de descompressão"), e o bucket só aceita WebP |

**Achado corrigido durante a revisão:** sem proxy na frente, o cabeçalho `X-Forwarded-For` pode ser
inventado pelo visitante, o que contornaria o rate limit. Corrigido com `TRUSTED_PROXY_COUNT` e
`IP_HEADER` (ex.: `cf-connecting-ip`). O guia de publicação exige túnel ou proxy, e o
`docker-compose.yml` só expõe a porta em `127.0.0.1`.

**Achado 2:** o script de demonstração e os testes tinham fixa no código a chave de exemplo do Supabase
local. Ela é pública (a mesma em toda instalação), mas o *push protection* do GitHub bloqueou o envio, e
chave no código é mau hábito. Agora tudo lê do `.env.local`, e a chave foi removida de **todo** o histórico do git.

## Pendências

| Item | Por que não foi feito aqui | Quem/quando |
|---|---|---|
| **Pagar o Pix de R$ 0,01 num banco real** | Precisa de conta bancária. O código foi validado contra o manual do BC e o QR foi lido de volta, mas a confirmação final é o app do banco | Você, na Parte 4 do PUBLICAR.md |
| Testar no Supabase **na nuvem** | Precisa de conta (os testes rodaram no Supabase local, que usa as mesmas imagens) | Você, ao publicar |
| Testar em celulares reais (iPhone/Safari) | Só tenho Chromium aqui | Você, no checklist final |
| HawkScan (scan dinâmico/DAST) | Precisa de `HAWK_API_KEY` da StackHawk, que não está configurada | Opcional: crie a conta grátis e rode `hawk scan` |
| `manter-ativo.yml` (ping diário) | Só roda depois de definir a variável `SITE_URL` no GitHub. O `testes.yml` já rodou no GitHub e passou em todas as etapas | Você, ao publicar |
| Termos de uso da hospedagem | A Vercel Hobby proíbe uso comercial. Hospedando em casa isso não se aplica | Ao escolher |
| **Questão legal** | No Brasil, rifa com fins lucrativos sem autorização pode ser enquadrada como loteria não autorizada (Decreto-Lei 6.259/1944). Não sou advogado. Vale se informar, principalmente se o volume crescer | Vocês |
