import { test, expect } from "@playwright/test";
import { lerTlv, validarCrc } from "../../src/lib/pix";
import {
  admin, configurarPix, criarRifa, encerrarVendas, limparRateLimit, pagar, pool, reservar, telefone,
} from "./util";

test.beforeEach(async () => {
  await limparRateLimit();
  await configurarPix();
});

test("cliente reserva 3 números, recebe Pix com o valor certo e avisa que pagou", async ({ page }) => {
  const r = await criarRifa({ preco: 1000 });
  await page.goto(`/r/${r.slug}`);
  for (const n of [3, 14, 27]) await page.getByRole("button", { name: new RegExp(`^Número ${n}, livre`) }).click();
  await expect(page.getByText("3 números · R$ 30,00")).toBeVisible();

  await page.getByRole("button", { name: "Reservar", exact: true }).click();
  await page.getByLabel("Seu nome").fill("Cliente Teste Final");
  await page.getByLabel("Seu WhatsApp").pressSequentially("18991112233");
  await page.getByRole("checkbox", { name: /Concordo/ }).check();
  await page.getByRole("button", { name: /Reservar e pagar R\$ 30,00/ }).click();
  await page.waitForURL(/\/meus\/[A-Za-z0-9_-]{43}$/);

  await expect(page.getByText("Falta pagar")).toBeVisible();
  const codigo = await page.getByLabel("Pix copia e cola").inputValue();
  expect(validarCrc(codigo)).toBe(true);
  const f = lerTlv(codigo);
  expect(f["54"]).toBe("30.00");
  expect(lerTlv(f["26"])["01"]).toBe("+5518981242910");
  await expect(page.getByAltText("QR Code do Pix")).toBeVisible();

  await page.getByRole("button", { name: "Já paguei ✓" }).click();
  await page.getByRole("button", { name: "Sim, paguei" }).click();
  await expect(page.getByText("Recebemos seu aviso!")).toBeVisible();

  const { rows } = await pool.query("select status, valor_centavos from app.reservas where rifa_id = $1", [r.id]);
  expect(rows).toEqual([{ status: "aguardando", valor_centavos: 3000 }]);

  // A reserva fica salva neste celular
  await page.goto(`/r/${r.slug}`);
  await expect(page.getByText("Suas reservas neste celular")).toBeVisible();
});

test("se outra pessoa pega o número enquanto a cliente preenche, ela é avisada e nada fica pela metade", async ({ page }) => {
  const r = await criarRifa();
  await page.goto(`/r/${r.slug}`);
  await page.getByRole("button", { name: /^Número 10, livre/ }).click();
  await page.getByRole("button", { name: /^Número 11, livre/ }).click();
  await page.getByRole("button", { name: "Reservar", exact: true }).click();
  await page.getByLabel("Seu nome").fill("Lenta Demais");
  await page.getByLabel("Seu WhatsApp").pressSequentially("18991112244");
  await page.getByRole("checkbox", { name: /Concordo/ }).check();

  await reservar(r.slug, [10], telefone(4242), "Mais Rapida"); // outra pessoa, no mesmo instante

  await page.getByRole("button", { name: /Reservar e pagar/ }).click();
  await expect(page.locator('p[role="alert"]')).toContainText("10 acabou de ser reservado");
  const { rows } = await pool.query("select count(*)::int c from app.reserva_numeros where rifa_id = $1 and numero = 11", [r.id]);
  expect(rows[0].c).toBe(0); // o 11 NÃO ficou preso
});

test("depois do sorteio: 'Você ganhou!' para quem ganhou e 'Não foi dessa vez' para os demais", async ({ page }) => {
  const r = await criarRifa({ premios: 1 });
  const a = await reservar(r.slug, [1], telefone(1), "Ganhadora Teste");
  const b = await reservar(r.slug, [2], telefone(2), "Outra Pessoa");
  await pagar(a.token);
  await pagar(b.token);
  await encerrarVendas(r.id);
  const res = await admin<{ numero: number }>("select public.admin_sortear($1)", [r.premios[0]]);
  const [ganhou, perdeu] = res.numero === 1 ? [a, b] : [b, a];

  await page.goto(`/meus/${ganhou.token}`);
  await expect(page.getByRole("heading", { name: "Você ganhou!" })).toBeVisible();
  await page.goto(`/meus/${perdeu.token}`);
  await expect(page.getByRole("heading", { name: "Não foi dessa vez" })).toBeVisible();

  await page.goto(`/r/${r.slug}`);
  await expect(page.getByRole("heading", { name: /Ganhadores/ })).toBeVisible();
  await expect(page.getByText(/As vendas estão encerradas/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Reservar", exact: true })).toHaveCount(0);
});

test("telefone e sobrenome completo nunca aparecem nas páginas públicas", async ({ page }) => {
  const r = await criarRifa();
  const a = await reservar(r.slug, [33], telefone(8080), "Joaquina Bernardes Albuquerque");
  await pagar(a.token);
  for (const url of [`/r/${r.slug}`, "/"]) {
    const res = await page.goto(url);
    const html = await res!.text();
    expect(html).not.toContain(telefone(8080));
    expect(html).not.toContain(telefone(8080).slice(2)); // sem o 55
    expect(html).not.toContain("Bernardes");
    expect(html).not.toContain("Albuquerque");
  }
  await page.goto(`/r/${r.slug}`);
  await expect(page.getByText("Joaquina A.").first()).toBeVisible();
});

// ---------------------------------------------------------------- Resposta ao toque (Lei de Doherty)
/** Atrasa as respostas do servidor (simula 4G ruim). Prefetch não é atrasado, como na vida real ele já aconteceu. */
async function servidorLento(page: import("@playwright/test").Page, ms: number) {
  await page.route("**/*", async (r) => {
    const h = r.request().headers();
    const navegacao = (h["rsc"] && !h["next-router-prefetch"]) || h["next-action"];
    if (navegacao) await new Promise((s) => setTimeout(s, ms));
    await r.continue();
  });
}

test("com servidor lento, tocar numa rifa mostra resposta na hora (esqueleto), sem parecer travado", async ({ page }) => {
  const r = await criarRifa();
  await page.goto("/");
  const link = page.locator(`a[href="/r/${r.slug}"]`).first();
  await link.scrollIntoViewIfNeeded(); // o prefetch acontece quando o link aparece na tela
  await page.waitForTimeout(1500);
  await servidorLento(page, 3000);
  const t0 = Date.now();
  await link.click();
  await page.locator('main[aria-busy="true"]').waitFor({ timeout: 2000 });
  // A tela muda muito antes dos 3 s do servidor
  expect(Date.now() - t0).toBeLessThan(1000);
  await expect(page.getByRole("heading", { name: /Escolha seu número/ })).toBeVisible({ timeout: 10_000 });
});

test("com servidor lento, os botões mostram que estão trabalhando e a confirmação fica à vista", async ({ page }) => {
  const r = await criarRifa();
  await page.goto(`/r/${r.slug}`);
  await page.getByRole("button", { name: /^Número 5, livre/ }).click();
  await page.getByRole("button", { name: "Reservar", exact: true }).click();
  await page.getByLabel("Seu nome").fill("Cliente Paciente");
  await page.getByLabel("Seu WhatsApp").pressSequentially("18991113355");
  await page.getByRole("checkbox", { name: /Concordo/ }).check();
  await servidorLento(page, 1500);

  await page.getByRole("button", { name: /Reservar e pagar/ }).click();
  await expect(page.locator('button[aria-busy="true"]')).toContainText("Guardando seus números");
  await page.waitForURL(/\/meus\//, { timeout: 15_000 });
  await expect(page.getByText("Falta pagar")).toBeInViewport();

  await page.getByRole("button", { name: "Já paguei ✓" }).click();
  await page.getByRole("button", { name: "Sim, paguei" }).click();
  await expect(page.locator('button[aria-busy="true"]')).toContainText("Avisando");
  // A confirmação aparece onde a cliente está olhando (a página sobe até ela)
  await expect(page.getByText("Recebemos seu aviso!")).toBeInViewport({ timeout: 15_000 });
});
