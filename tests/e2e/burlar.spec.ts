/**
 * Tentativas de burlar o sistema, como um atacante faria: abrindo páginas
 * sem login, reenviando requisições capturadas, adulterando dados.
 */
import { test, expect } from "@playwright/test";
import sharp from "sharp";
import {
  admin, adminUserId, capturarAcao, reenviarComSessao, sessaoNaoAdmin, configurarPix, criarRifa, encerrarVendas, entrarAdmin, limparRateLimit,
  pagar, pool, reenviar, reservar, telefone,
} from "./util";

test.beforeEach(async () => {
  await limparRateLimit();
  await configurarPix();
  await adminUserId();
});

test("área admin sem login: todas as páginas mandam para o login e não vazam dados", async ({ page }) => {
  const r = await criarRifa();
  await reservar(r.slug, [5], telefone(5150), "Vazamento Teste");
  for (const url of ["/admin", "/admin/config", "/admin/rifas/nova", `/admin/rifas/${r.id}`, `/admin/rifas/${r.id}/reservas`, `/admin/rifas/${r.id}/sorteio`]) {
    const res = await page.request.get(url, { maxRedirects: 0 });
    expect(res.status(), url).toBe(307);
    expect(res.headers()["location"], url).toContain("/admin/login");
    expect(await res.text()).not.toContain(telefone(5150));
  }
});

test("reenviar 'confirmar pagamento' sem login ou sem ser admin não marca como pago", async ({ page, browser }) => {
  const r = await criarRifa();
  await reservar(r.slug, [7], telefone(7001), "Golpista Tentando");
  await entrarAdmin(page);
  await page.goto(`/admin/rifas/${r.id}/reservas`);
  await page.getByRole("tab", { name: /Aguardando pagamento/ }).click();
  page.on("dialog", (d) => d.accept());
  const cap = await capturarAcao(page, () => page.getByRole("button", { name: /Confirmar pagamento/ }).click());

  // 1) Reenvio direto, sem cookies: o proxy barra antes de chegar na ação
  const direto = await reenviar(cap);
  expect(direto.texto).toContain("/admin/login");
  // 2) Truque: chamar a ação por uma página que o proxy deixa passar sem
  //    login. Em "/" o Next nem executa (a página não importa a ação); já
  //    "/admin/login" é pública e importa o módulo de ações. Quem barra ali
  //    é a checagem dentro da própria ação (e, por trás dela, o banco).
  const raiz = await reenviar(cap, { url: new URL("/", cap.url).toString() });
  expect(raiz.texto).not.toContain('"ok":true');
  // 3) Usuário logado mas SEM permissão de admin: o proxy deixa passar,
  //    a checagem dentro da ação barra.
  const intruso = await sessaoNaoAdmin(browser);
  const comSessao = await reenviarComSessao(intruso, cap);
  expect(comSessao.texto).toContain("Sua sessão expirou");
  // ...e a página de reservas também não abre para ele
  const pagina = await intruso.request.get(`/admin/rifas/${r.id}/reservas`, { maxRedirects: 0 });
  expect(await pagina.text()).not.toContain(telefone(7001));
  await intruso.close();
  const { rows } = await pool.query("select status from app.reservas where rifa_id = $1", [r.id]);
  expect(rows[0].status).toBe("pendente");
});

test("refazer o sorteio é impossível: pela requisição reenviada, sem ser admin e sendo admin", async ({ page, browser }) => {
  const r = await criarRifa({ premios: 1 });
  const a = await reservar(r.slug, [1, 2, 3, 4, 5], telefone(1));
  await pagar(a.token);
  await encerrarVendas(r.id);
  await entrarAdmin(page);
  await page.goto(`/admin/rifas/${r.id}/sorteio`);
  await page.getByRole("button", { name: /Sortear 1º prêmio/ }).click();

  // Captura a requisição real do sorteio e aborta; depois sorteia de verdade.
  const cap = await capturarAcao(page, () => page.getByRole("button", { name: /Confirmar: sortear agora/ }).click());
  await admin("select public.admin_sortear($1)", [r.premios[0]]);
  const antes = (await pool.query("select numero from app.sorteios where rifa_id = $1", [r.id])).rows;

  expect((await reenviar(cap)).texto).toContain("/admin/login"); // sem login: proxy barra
  const intruso = await sessaoNaoAdmin(browser);
  expect((await reenviarComSessao(intruso, cap)).texto).toContain("Sua sessão expirou");
  await intruso.close();

  // Com a sessão da própria admin (reenviando pelo navegador logado)
  const comLogin = await page.evaluate(async (c) => {
    const res = await fetch(c.url, { method: "POST", headers: { "next-action": c.headers["next-action"], "content-type": c.headers["content-type"], accept: "text/x-component" }, body: c.body });
    return res.text();
  }, cap);
  expect(comLogin).toContain("já foi sorteado");

  const depois = (await pool.query("select numero from app.sorteios where rifa_id = $1", [r.id])).rows;
  expect(depois).toEqual(antes);
  expect(depois).toHaveLength(1);
});

test("adulterar a reserva (preço, valor, status) não tem efeito: o banco decide", async ({ page }) => {
  const r = await criarRifa({ preco: 1000 });
  await page.goto(`/r/${r.slug}`);
  await page.getByRole("button", { name: /^Número 20, livre/ }).click();
  await page.getByRole("button", { name: "Reservar", exact: true }).click();
  await page.getByLabel("Seu nome").fill("Esperta Demais");
  await page.getByLabel("Seu WhatsApp").pressSequentially("18991113355");
  await page.getByRole("checkbox", { name: /Concordo/ }).check();
  const cap = await capturarAcao(page, () => page.getByRole("button", { name: /Reservar e pagar/ }).click());

  expect(cap.body).toContain('"numeros":[20]');
  const adulterado = cap.body
    .replace('"numeros":[20]', '"numeros":[20,21,22],"preco_centavos":1,"valor_centavos":1,"status":"paga"');
  const res = await reenviar(cap, { body: adulterado });
  expect(res.status).toBe(200);

  const { rows } = await pool.query("select status, valor_centavos, numeros from app.reservas where rifa_id = $1", [r.id]);
  expect(rows).toEqual([{ status: "pendente", valor_centavos: 3000, numeros: [20, 21, 22] }]);
});

test("CSRF: requisição vinda de outro site é recusada", async ({ page }) => {
  const r = await criarRifa();
  await page.goto(`/r/${r.slug}`);
  await page.getByRole("button", { name: /^Número 30, livre/ }).click();
  await page.getByRole("button", { name: "Reservar", exact: true }).click();
  await page.getByLabel("Seu nome").fill("Vitima Csrf");
  await page.getByLabel("Seu WhatsApp").pressSequentially("18991114466");
  await page.getByRole("checkbox", { name: /Concordo/ }).check();
  const cap = await capturarAcao(page, () => page.getByRole("button", { name: /Reservar e pagar/ }).click());

  const res = await reenviar(cap, { origin: "https://site-malicioso.example" });
  expect(res.status).not.toBe(200);
  const { rows } = await pool.query("select count(*)::int c from app.reservas where rifa_id = $1", [r.id]);
  expect(rows[0].c).toBe(0);
});

test("XSS: nome com HTML é recusado e link 'javascript:' na live também", async ({ page }) => {
  const r = await criarRifa();
  await page.goto(`/r/${r.slug}`);
  await page.getByRole("button", { name: /^Número 40, livre/ }).click();
  await page.getByRole("button", { name: "Reservar", exact: true }).click();
  await page.getByLabel("Seu nome").fill('<img src=x onerror="alert(1)">');
  await page.getByLabel("Seu WhatsApp").pressSequentially("18991115577");
  await page.getByRole("checkbox", { name: /Concordo/ }).check();
  await page.getByRole("button", { name: /Reservar e pagar/ }).click();
  await expect(page.locator('p[role="alert"]')).toContainText("Use apenas letras");

  await entrarAdmin(page);
  await page.goto(`/admin/rifas/${r.id}`);
  const link = page.getByLabel(/Link da live/);
  await link.evaluate((el) => el.setAttribute("type", "text")); // contorna a validação do navegador
  await link.fill("javascript:alert(document.cookie)");
  await page.getByRole("button", { name: "Salvar alterações" }).click();
  await expect(page.locator('p[role="alert"]')).toContainText("https://");
  const { rows } = await pool.query("select link_live from app.rifas where id = $1", [r.id]);
  expect(rows[0].link_live).toBeNull();
});

test("link 'meus números' inventado não mostra nada", async ({ page }) => {
  await page.goto(`/meus/${"A".repeat(43)}`);
  await expect(page.getByRole("heading", { name: "Link não encontrado" })).toBeVisible();
  await page.goto("/meus/curto");
  await expect(page.getByRole("heading", { name: "Link não encontrado" })).toBeVisible();
});

test("rate limit: força bruta no login é bloqueada", async ({ page }) => {
  await page.goto("/admin/login");
  for (let i = 0; i < 5; i++) {
    await page.getByLabel("E-mail").fill("admin-teste@exemplo.com");
    await page.getByLabel("Senha").fill(`chute-${i}`);
    await page.getByRole("button", { name: "Entrar" }).click();
    await expect(page.getByText("E-mail ou senha incorretos.")).toBeVisible();
  }
  await page.getByLabel("Senha").fill("chute-final");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByText(/Muitas tentativas/)).toBeVisible();
});

test("cabeçalhos de segurança presentes", async ({ page }) => {
  const res = await page.request.get("/");
  const h = res.headers();
  expect(h["content-security-policy"]).toMatch(/script-src 'self' 'nonce-[^']+' 'strict-dynamic'/);
  expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(h["content-security-policy"]).not.toContain("unsafe-eval");
  expect(h["x-frame-options"]).toBe("DENY");
  expect(h["x-content-type-options"]).toBe("nosniff");
  expect(h["x-powered-by"]).toBeUndefined();
  const meus = await page.request.get(`/meus/${"A".repeat(43)}`);
  expect(meus.headers()["referrer-policy"]).toBe("no-referrer");
});

test("upload: arquivo que não é imagem é recusado; foto vira WebP sem EXIF/GPS", async ({ page }) => {
  const r = await criarRifa({ status: "rascunho", premios: 0 });
  await entrarAdmin(page);
  await page.goto(`/admin/rifas/${r.id}`);

  const novo = page.locator("form").filter({ hasText: "Adicionar prêmio" });
  await novo.getByLabel("Nome do prêmio").fill("Prêmio com arquivo falso");
  await novo.locator('input[type="file"]').setInputFiles({ name: "foto.jpg", mimeType: "image/jpeg", buffer: Buffer.from("<html><script>alert(1)</script></html>") });
  await novo.getByRole("button", { name: "Adicionar prêmio" }).click();
  await expect(novo.locator('p[role="alert"]')).toContainText("não é uma imagem válida");

  // JPEG real com EXIF (inclui GPS) -> deve sair WebP limpo
  const jpeg = await sharp({ create: { width: 2000, height: 1500, channels: 3, background: "#8e2de2" } })
    .jpeg()
    .withExif({ IFD0: { Make: "CelularDaTia" }, IFD3: { GPSLatitudeRef: "S", GPSLatitude: "22/1 7/1 0/1" } })
    .toBuffer();
  expect((await sharp(jpeg).metadata()).exif).toBeDefined();
  await novo.getByLabel("Nome do prêmio").fill("Kit de Teste");
  await novo.locator('input[type="file"]').setInputFiles({ name: "foto.jpg", mimeType: "image/jpeg", buffer: jpeg });
  await novo.getByRole("button", { name: "Adicionar prêmio" }).click();
  await expect(page.getByRole("button", { name: "Salvar prêmio" })).toBeVisible();

  const { rows } = await pool.query("select foto_path from app.premios where rifa_id = $1", [r.id]);
  expect(rows[0].foto_path).toMatch(/\.webp$/);
  const img = await fetch(`http://127.0.0.1:54321/storage/v1/object/public/premios/${rows[0].foto_path}`);
  const buf = Buffer.from(await img.arrayBuffer());
  const meta = await sharp(buf).metadata();
  expect(meta.format).toBe("webp");
  expect(meta.exif).toBeUndefined();
  expect(Math.max(meta.width!, meta.height!)).toBeLessThanOrEqual(1200);
});
