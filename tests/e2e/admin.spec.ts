import { test, expect } from "@playwright/test";
import sharp from "sharp";
import { configurarPix, entrarAdmin, limparRateLimit, pool, slugUnico } from "./util";

test.beforeEach(async () => {
  await limparRateLimit();
  await configurarPix();
});

test("fluxo completo da organizadora: criar, publicar, confirmar, encerrar e sortear", async ({ page, browser }) => {
  page.on("dialog", (d) => d.accept());
  await entrarAdmin(page);

  // Criar rifa
  const slug = slugUnico("e2e");
  await page.getByRole("link", { name: "+ Nova rifa" }).click();
  await page.getByLabel("Título").fill("Rifa E2E Completa");
  await page.getByLabel(/Endereço do link/).fill(slug);
  await page.getByLabel("Quantidade de números").fill("20");
  await page.getByLabel(/Preço de cada número/).fill("5,50");
  const amanha = new Date(Date.now() + 86400_000 - 3 * 3600_000).toISOString().slice(0, 16);
  await page.getByLabel(/Fim das vendas/).fill(amanha);
  await page.getByLabel(/Data e hora do sorteio/).fill(amanha);
  await page.getByRole("button", { name: "Criar rifa" }).click();
  await page.waitForURL(/\/admin\/rifas\/[0-9a-f-]{36}$/);
  const rifaId = page.url().split("/").pop()!;

  // Dois prêmios (um com foto)
  const foto = await sharp({ create: { width: 800, height: 600, channels: 3, background: "#c2187a" } }).png().toBuffer();
  for (const [titulo, valor] of [["Kit Tigelas", "214,70"], ["Pote Natal", "101,80"]]) {
    const form = page.locator("form").filter({ hasText: "Adicionar prêmio" });
    await form.getByLabel("Nome do prêmio").fill(titulo);
    await form.getByLabel("Valor (R$)").fill(valor);
    if (titulo === "Kit Tigelas") await form.locator('input[type="file"]').setInputFiles({ name: "kit.png", mimeType: "image/png", buffer: foto });
    await form.getByRole("button", { name: "Adicionar prêmio" }).click();
    await expect(page.getByRole("button", { name: "Salvar prêmio" })).toHaveCount(titulo === "Kit Tigelas" ? 1 : 2);
  }

  // Publicar
  await page.getByRole("button", { name: "Publicar e abrir vendas" }).click();
  await expect(page.getByText("Aberta para vendas")).toBeVisible();

  // Uma cliente reserva em outro celular
  const cli = await browser.newPage();
  await cli.goto(`/r/${slug}`);
  await expect(cli.getByRole("img", { name: "Kit Tigelas" })).toBeVisible();
  await cli.getByRole("button", { name: /^Número 7, livre/ }).click();
  await cli.getByRole("button", { name: /^Número 8, livre/ }).click();
  await expect(cli.getByText("2 números · R$ 11,00")).toBeVisible();
  await cli.getByRole("button", { name: "Reservar", exact: true }).click();
  await cli.getByLabel("Seu nome").fill("Cliente Da Silva");
  await cli.getByLabel("Seu WhatsApp").pressSequentially("18997770000");
  await cli.getByRole("checkbox", { name: /Concordo/ }).check();
  await cli.getByRole("button", { name: /Reservar e pagar/ }).click();
  await cli.waitForURL(/\/meus\//);
  await cli.getByRole("button", { name: "Já paguei ✓" }).click();
  await cli.getByRole("button", { name: "Sim, paguei" }).click();
  await expect(cli.getByText("Recebemos seu aviso!")).toBeVisible();

  // Venda manual
  await page.goto(`/admin/rifas/${rifaId}/reservas`);
  await page.getByLabel(/Números \(ex/).fill("15");
  await page.getByLabel("Nome", { exact: true }).fill("Vizinha Pagou Dinheiro");
  await page.getByRole("button", { name: "Lançar venda paga" }).click();
  await expect(page.getByText("Link “meus números” gerado")).toBeVisible();

  // Confirmar o Pix
  await page.getByRole("tab", { name: /Conferir Pix/ }).click();
  await page.getByRole("button", { name: /Confirmar pagamento/ }).click();
  await expect(page.getByRole("tab", { name: /Pagas/ })).toContainText("2");

  // Encerrar e sortear os 2 prêmios
  await page.goto(`/admin/rifas/${rifaId}/sorteio`);
  await page.getByRole("button", { name: "Encerrar vendas agora" }).click();
  for (const col of [1, 2]) {
    await page.getByRole("button", { name: `Sortear ${col}º prêmio` }).click();
    await page.getByRole("button", { name: /Confirmar: sortear agora/ }).click();
    await expect(page.getByText(/Concorreram \d+ números pagos/)).toBeVisible({ timeout: 20_000 });
    if (col === 1) await page.getByRole("button", { name: "Próximo prêmio →" }).click();
  }

  const { rows } = await pool.query("select numero, qtd_concorrentes from app.sorteios where rifa_id = $1 order by sorteado_em", [rifaId]);
  expect(rows).toHaveLength(2);
  expect(rows[0].qtd_concorrentes).toBe(3); // 7, 8, 15
  expect(rows[1].qtd_concorrentes).toBe(2); // o premiado saiu
  expect(rows[0].numero).not.toBe(rows[1].numero);

  await cli.reload();
  await expect(cli.getByRole("heading", { name: /Você ganhou!|Não foi dessa vez/ })).toBeVisible();
  const st = await pool.query("select status from app.rifas where id = $1", [rifaId]);
  expect(st.rows[0].status).toBe("sorteada");

  // LGPD: apagar telefones depois do sorteio
  await page.goto(`/admin/rifas/${rifaId}`);
  await page.getByRole("button", { name: "Apagar dados pessoais (LGPD)" }).click();
  await expect(async () => {
    const d = await pool.query("select count(*)::int c from app.reservas where rifa_id = $1 and telefone is not null", [rifaId]);
    expect(d.rows[0].c).toBe(0);
  }).toPass();
  const nomes = await pool.query("select nome from app.reservas where rifa_id = $1 order by nome", [rifaId]);
  expect(nomes.rows.map((x) => x.nome)).toEqual(["Cliente S.", "Vizinha D."]);
});
