# Número da Sorte 🍀

Site de rifas da **Aryadne Froio** (produtos Tupperware). Substitui a arte que era editada à mão:
a cliente abre o link no WhatsApp, escolhe os números, recebe o Pix na hora e acompanha tudo por um
link próprio. A organizadora confirma os pagamentos e faz o sorteio na live com uma roleta.

| Documento | Para quem |
|---|---|
| [docs/GUIA-DA-ARYADNE.md](docs/GUIA-DA-ARYADNE.md) | A organizadora: como usar o painel, sem termos técnicos |
| [docs/PUBLICAR.md](docs/PUBLICAR.md) | Quem vai colocar o site no ar (Supabase + hospedagem em casa) |
| [docs/RELATORIO-DE-TESTES.md](docs/RELATORIO-DE-TESTES.md) | O que foi testado, resultados, revisão de segurança e pendências |

## Tecnologias

- **Next.js 16 + TypeScript** (App Router, Server Actions, React 19, Tailwind 4)
- **Supabase**: Postgres (regras de negócio e travas), Auth (login da organizadora), Storage (fotos)
- **Docker** (build `standalone`) + **Cloudflare Tunnel** para hospedar em casa
- Testes: **Vitest** (unitários e banco) e **Playwright** (navegador, celular emulado)

## Como as peças se encaixam

```
Celular da cliente ──► Next.js (servidor) ──chave secreta──► funções pub_*  ┐
                          │                                                  ├─► schema "app" (privado)
Celular da organizadora ──┘ ──sessão de login──────────► funções admin_* ┘     RLS ligado, sem acesso direto
```

- As tabelas ficam num schema `app` que a API do Supabase **não expõe**. Ninguém lê tabela direto.
- Tudo passa por funções SQL: `pub_*` (só o servidor do site chama) e `admin_*` (só quem está em
  `app.admins`). Por isso, mesmo que a chave secreta vazasse, ela **não** confirma pagamento nem sorteia.
- "Um número nunca vai para duas pessoas" é garantido pela **chave primária** `(rifa_id, numero)`,
  não por código JavaScript. Testado com 50 pessoas clicando no mesmo número ao mesmo tempo.
- O sorteio roda **no banco**, com `gen_random_bytes` (criptográfico). A roleta só anima o resultado
  que já foi gravado, e um gatilho impede alterar ou apagar o resultado.

## Rodar no seu computador

Precisa de Node 22 e Docker.

```bash
npm install
npm run db:start          # sobe Postgres/Auth/Storage locais (Docker)
cp .env.example .env.local
npx supabase status -o env   # copie API_URL, PUBLISHABLE_KEY e SECRET_KEY para o .env.local
npm run dev:seed          # rifa de exemplo + login admin@local.test / SenhaLocal123
npm run dev               # http://localhost:3000  (painel em /admin)
```

## Testes

```bash
npm run lint && npm run typecheck
npm run test:unit         # Pix (BR Code), validações
npm run test:db           # regras, concorrência, sorteio, permissões (precisa do db:start)
npm run test:e2e          # navegador: fluxo da cliente, da organizadora e tentativas de burlar
```

O GitHub roda tudo isso sozinho a cada push (`.github/workflows/testes.yml`).

## Estrutura

```
supabase/migrations/   banco: tabelas, regras, funções, permissões, pg_cron
src/app/r/[slug]/      página da rifa (cartela, reserva)
src/app/meus/[token]/  "meus números" da cliente (Pix, status, resultado)
src/app/admin/         painel da organizadora (login, rifas, reservas, sorteio)
src/lib/               Pix, validação, rate limit, acesso ao Supabase
src/proxy.ts           CSP com nonce, proteção do /admin, cabeçalhos
tests/                 unit/, db/, e2e/
```
