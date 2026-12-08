import type { Browser, BrowserContext, Page, Request } from "@playwright/test";
import { ADMIN_EMAIL, ADMIN_SENHA, COMUM_EMAIL, COMUM_SENHA, adminUserId, comumUserId, pool } from "../db/helpers";

export * from "../db/helpers";

export async function limparRateLimit() {
  await pool.query("delete from app.rate_limits");
}

export async function entrarAdmin(page: Page) {
  await adminUserId();
  await page.goto("/admin/login");
  await page.getByLabel("E-mail").fill(ADMIN_EMAIL);
  await page.getByLabel("Senha").fill(ADMIN_SENHA);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL("**/admin");
}

export interface Capturada {
  url: string;
  headers: Record<string, string>;
  body: string;
}

/**
 * Captura a PRÓXIMA chamada de server action (cabeçalho Next-Action) e a
 * ABORTA, para podermos reenviá-la depois como um atacante faria.
 */
export async function capturarAcao(page: Page, gatilho: () => Promise<void>): Promise<Capturada> {
  let resolver!: (c: Capturada) => void;
  const pronto = new Promise<Capturada>((r) => (resolver = r));
  await page.route("**/*", async (route) => {
    const req: Request = route.request();
    const h = await req.allHeaders();
    if (req.method() === "POST" && h["next-action"]) {
      resolver({ url: req.url(), headers: h, body: req.postData() ?? "" });
      await route.abort();
    } else {
      await route.continue();
    }
  });
  await gatilho();
  const c = await pronto;
  await page.unroute("**/*");
  return c;
}

/** Reenvia uma server action capturada, SEM cookies (como um visitante qualquer). */
export async function reenviar(c: Capturada, mudar: { body?: string; origin?: string; url?: string } = {}) {
  const headers: Record<string, string> = {
    "next-action": c.headers["next-action"],
    "content-type": c.headers["content-type"],
    accept: "text/x-component",
    origin: mudar.origin ?? c.headers["origin"],
  };
  if (c.headers["next-router-state-tree"]) headers["next-router-state-tree"] = c.headers["next-router-state-tree"];
  const res = await fetch(mudar.url ?? c.url, { method: "POST", headers, body: mudar.body ?? c.body, redirect: "manual" });
  return { status: res.status, texto: await res.text() };
}

/**
 * Sessão de um usuário LOGADO que NÃO é admin (ex.: alguém que perdeu o
 * acesso). O proxy deixa passar (há login), então quem precisa barrar é a
 * checagem dentro da ação/página e o banco.
 */
export async function sessaoNaoAdmin(browser: Browser): Promise<BrowserContext> {
  const id = await comumUserId();
  await pool.query("insert into app.admins(user_id) values ($1) on conflict do nothing", [id]);
  const ctx = await browser.newContext();
  const p = await ctx.newPage();
  await p.goto("/admin/login");
  await p.getByLabel("E-mail").fill(COMUM_EMAIL);
  await p.getByLabel("Senha").fill(COMUM_SENHA);
  await p.getByRole("button", { name: "Entrar" }).click();
  await p.waitForURL("**/admin");
  await pool.query("delete from app.admins where user_id = $1", [id]); // acesso revogado
  return ctx;
}

/** Reenvia a ação capturada usando os cookies de outro contexto. */
export async function reenviarComSessao(ctx: BrowserContext, c: Capturada) {
  const res = await ctx.request.post(c.url, {
    headers: {
      "next-action": c.headers["next-action"],
      "content-type": c.headers["content-type"],
      accept: "text/x-component",
      origin: c.headers["origin"],
      ...(c.headers["next-router-state-tree"] ? { "next-router-state-tree": c.headers["next-router-state-tree"] } : {}),
    },
    data: c.body,
    maxRedirects: 0,
  });
  return { status: res.status(), texto: await res.text() };
}
