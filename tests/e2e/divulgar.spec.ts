import { test, expect } from "@playwright/test";
import sharp from "sharp";
import { configurarPix, criarRifa, entrarAdmin, limparRateLimit, pagar, pool, reservar, sessaoNaoAdmin, telefone } from "./util";

test.beforeEach(async () => {
  await limparRateLimit();
  await configurarPix();
});

test("imagem para divulgar: só a organizadora gera, e sai um PNG de status (1080×1920)", async ({ page, browser, playwright }) => {
  const r = await criarRifa({ premios: 3 });
  const a = await reservar(r.slug, [1, 2], telefone(1), "Joana Souza");
  await pagar(a.token);
  await reservar(r.slug, [3], telefone(2)); // pendente: aparece como "reservado"
  const rota = `/admin/rifas/${r.id}/imagem`;

  // Visitante sem login: o proxy manda para o login, sem gerar nada
  const anon = await playwright.request.newContext({ baseURL: "http://localhost:3100" });
  const semLogin = await anon.get(rota, { maxRedirects: 0 });
  expect(semLogin.status()).toBe(307);
  expect(semLogin.headers()["location"]).toContain("/admin/login");
  await anon.dispose();

  // Logada, mas sem ser admin: a própria rota recusa
  const outra = await sessaoNaoAdmin(browser);
  expect((await outra.request.get(rota, { maxRedirects: 0 })).status()).toBe(401);
  await outra.close();

  // A organizadora gera pela tela
  await entrarAdmin(page);
  await page.goto(`/admin/rifas/${r.id}`);
  const secao = page.locator("section", { has: page.getByRole("heading", { name: "Imagem para divulgar" }) });
  await secao.getByRole("button", { name: "Gerar imagem para divulgar" }).click();
  await expect(secao.getByRole("img", { name: /Prévia da imagem/ })).toBeVisible({ timeout: 20_000 });
  const baixar = secao.getByRole("link", { name: "Baixar imagem" });
  await expect(baixar).toHaveAttribute("download", `rifa-${r.slug}.png`);
  await expect(baixar).toHaveAttribute("href", /^blob:/);

  const res = await page.request.get(rota);
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toBe("image/png");
  expect(res.headers()["cache-control"]).toContain("no-store"); // tem nomes: não fica em cache compartilhado
  const meta = await sharp(await res.body()).metadata();
  expect([meta.width, meta.height]).toEqual([1080, 1920]);

  // Rascunho não tem imagem (ninguém consegue abrir o link ainda)
  const rasc = await criarRifa({ status: "rascunho" });
  expect((await page.request.get(`/admin/rifas/${rasc.id}/imagem`)).status()).toBe(409);
  await page.goto(`/admin/rifas/${rasc.id}`);
  await expect(page.getByText("Publique a rifa para gerar a imagem")).toBeVisible();
});

test("excluir rifa de teste com reservas: pede o nome da rifa e apaga tudo", async ({ page }) => {
  const r = await criarRifa();
  const a = await reservar(r.slug, [5, 6], telefone(3));
  await pagar(a.token);
  await reservar(r.slug, [7], telefone(4));

  await entrarAdmin(page);
  await page.goto(`/admin/rifas/${r.id}`);
  const secao = page.locator("section", { has: page.getByRole("heading", { name: "Excluir rifa" }) });
  await secao.getByRole("button", { name: "Excluir rifa…" }).click();
  await expect(secao.getByText("Esta rifa tem 2 reservas")).toBeVisible();

  const confirmar = secao.getByRole("button", { name: "Excluir de vez" });
  await expect(confirmar).toBeDisabled();
  await secao.getByRole("textbox").fill("Rifa de");
  await expect(confirmar).toBeDisabled();
  await secao.getByRole("textbox").fill("  RIFA DE TESTE ");
  await expect(confirmar).toBeEnabled();
  await confirmar.click();
  await page.waitForURL(/\/admin$/);

  const { rows } = await pool.query("select count(*)::int c from app.rifas where id = $1", [r.id]);
  expect(rows[0].c).toBe(0);
  // Com loading.tsx a página já começou a ser enviada, então o Next responde 200 + noindex
  // (documentado em loading.md). O que importa: a página diz que não existe mais.
  await page.goto(`/r/${r.slug}`);
  await expect(page.getByRole("heading", { name: "Página não encontrada" })).toBeVisible();
  await page.goto(`/meus/${a.token}`);
  await expect(page.getByRole("heading", { name: "Link não encontrado" })).toBeVisible();
});
