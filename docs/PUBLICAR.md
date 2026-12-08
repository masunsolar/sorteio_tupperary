# Como publicar o site

Leva umas 1h na primeira vez. São 4 partes: **banco (Supabase)** → **login da organizadora** →
**hospedagem (seu computador)** → **testes finais**.

> 🔐 Regra de ouro: a **chave secreta** (`sb_secret_...`), a senha do banco e o `TUNNEL_TOKEN`
> nunca vão para o GitHub, para print ou para o WhatsApp. Ficam só no arquivo `.env.producao`.

---

## Parte 1: banco de dados (Supabase, grátis)

1. Crie uma conta em supabase.com → **New project**.
   - Region: **South America (São Paulo)** (mais perto = mais rápido).
   - Database password: gere uma forte e guarde num gerenciador de senhas.
2. No seu computador, dentro da pasta do projeto:
   ```bash
   npx supabase login
   npx supabase link --project-ref SEU_PROJECT_REF   # o "ref" está na URL do painel
   npx supabase db push                              # aplica as 4 migrations
   ```
   Isso cria tudo: tabelas, regras, funções, permissões, o bucket de fotos e a limpeza
   automática (pg_cron).
3. **Authentication → Sign In / Providers**:
   - **Desligue "Allow new users to sign up".** Importante: ninguém pode criar conta sozinho.
   - Senha mínima: 10 caracteres.
4. **Authentication → URL Configuration → Site URL**: o endereço final do site
   (ex.: `https://rifas.seudominio.com.br`).
5. **Project Settings → Data API → Exposed schemas**: confira que aparece só `public`
   (e `graphql_public`). O schema `app` **não** pode estar na lista.

## Parte 2: login da organizadora

1. **Authentication → Users → Add user → Create new user**
   - E-mail dela e uma senha forte (10+ caracteres, letras e números). Marque **Auto Confirm User**.
2. **SQL Editor**, rode (trocando o e-mail):
   ```sql
   insert into app.admins (user_id)
   select id from auth.users where email = 'email-da-aryadne@exemplo.com';
   ```
   Só quem está nessa tabela entra no painel. Estar logado não basta.

## Parte 3: hospedar em casa (Docker + Cloudflare Tunnel)

**Por que túnel?** Ele faz o seu computador sair para a Cloudflare, em vez de a internet entrar
na sua casa. Você **não abre portas no roteador**, funciona mesmo com CGNAT (comum em internet
residencial no Brasil), o IP da sua casa não aparece, e vem HTTPS e proteção contra DDoS de graça.
Você só precisa de um **domínio** (um `.com.br` custa uns R$ 40/ano no registro.br) apontado para a Cloudflare.

### 3.1 Pré-requisitos
- Docker instalado (no Windows: Docker Desktop com WSL2).
- O computador precisa ficar ligado. Se desligar, o site sai do ar, mas **nenhum dado se perde**,
  porque tudo fica no Supabase.

### 3.2 Criar o túnel
1. Cloudflare → **Zero Trust → Networks → Tunnels → Create a tunnel** (tipo *Cloudflared*).
2. Copie o **token** que aparece no comando de instalação (o texto longo depois de `--token`).
3. Em **Public Hostname**: subdomínio `rifas`, seu domínio, Service `HTTP` → `site:3000`.

### 3.3 Configurar e subir
```bash
cp .env.example .env.producao
```
Preencha o `.env.producao`:

| Variável | Valor |
|---|---|
| `SUPABASE_URL` | Project Settings → API → URL |
| `SUPABASE_PUBLISHABLE_KEY` | Project Settings → API Keys → `sb_publishable_...` |
| `SUPABASE_SECRET_KEY` | Project Settings → API Keys → `sb_secret_...` |
| `RATE_LIMIT_SALT` | `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |
| `SITE_URL` | `https://rifas.seudominio.com.br` (sem `/` no final) |
| `TRUSTED_PROXY_COUNT` | `1` |
| `IP_HEADER` | `cf-connecting-ip` ← **obrigatório com Cloudflare** |

Por que `IP_HEADER`: o limite de tentativas (anti força bruta, anti "travar a cartela") é por IP.
Atrás da Cloudflare, o IP real da pessoa vem nesse cabeçalho; sem ele, todo mundo pareceria ser
a mesma pessoa.

Suba tudo:
```bash
echo "TUNNEL_TOKEN=cole_o_token_aqui" > .env      # lido só pelo docker compose
docker compose --profile tunel up -d --build
docker compose ps                                  # os dois devem ficar "running/healthy"
```
O `docker-compose.yml` já vem endurecido: o app escuta só em `127.0.0.1` (ninguém da sua rede acessa
direto), roda como usuário sem privilégios, com o sistema de arquivos somente-leitura.

### 3.4 Atualizar depois
```bash
git pull && docker compose --profile tunel up -d --build
```
Se vier migration nova: `npx supabase db push` **antes**.

### Alternativas, se não quiser hospedar em casa
- **Vercel / Netlify**: conecte o repositório, cole as mesmas variáveis (sem `IP_HEADER`). Atenção:
  o plano grátis da Vercel (Hobby) é para **uso não comercial**. Leia os termos antes.
- **Caddy + port forwarding**: funciona se sua internet **não** for CGNAT. Use `TRUSTED_PROXY_COUNT=1`
  e não defina `IP_HEADER`.

> ⚠️ Nunca exponha a porta 3000 diretamente na internet. O app precisa de um proxy na frente
> (túnel, Caddy, Vercel) para saber o IP real de quem acessa.

## Parte 4: antes de divulgar (checklist)

- [ ] Entrar em `/admin` com o login da Aryadne.
- [ ] **Configurações**: chave Pix, nome (como aparece no banco) e cidade. Salvar.
- [ ] **Teste seu Pix (R$ 0,01)**: pagar de verdade pelo app do banco e conferir se o nome que aparece
      é o dela e se o dinheiro caiu. **Isso eu não consegui testar daqui** (precisa de banco real).
- [ ] Criar uma rifa de teste, reservar pelo **celular no 4G**, ver o QR, tocar em "Já paguei",
      confirmar no painel, sortear. Depois excluir.
- [ ] GitHub → Settings → Secrets and variables → Actions → **Variables** → `SITE_URL` = endereço do site.
      Ativa o "manter-ativo", porque o Supabase grátis **pausa o projeto após 7 dias sem uso**.
- [ ] Ver se a aba **Actions** do GitHub ficou verde (testes automáticos).

## Backup

O plano grátis do Supabase não tem backup que você possa baixar. Depois de cada rifa:
```bash
npx supabase db dump --data-only -f backup-$(date +%F).sql
```
Guarde o arquivo fora do GitHub (ele tem telefones). Ou use o botão **Apagar dados pessoais (LGPD)**
no painel depois do sorteio, que mantém só o primeiro nome e a inicial.
