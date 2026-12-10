import { describe, it, expect, beforeAll } from "vitest";
import {
  pool, svc, admin, erro, asRole, comumUserId, configurarPix, criarRifa, reservar, telefone, pagar, encerrarVendas,
} from "./helpers";

beforeAll(async () => {
  await configurarPix({ max: 50 });
});

const existe = async (id: string) =>
  (await pool.query("select count(*)::int c from app.rifas where id = $1", [id])).rows[0].c === 1;

describe("Excluir rifa", () => {
  it("rascunho sem reservas: exclui sem pedir confirmação e devolve as fotos para apagar", async () => {
    const r = await criarRifa({ status: "rascunho" });
    await pool.query("update app.premios set foto_path = 'teste/foto.webp' where id = $1", [r.premios[0]]);
    const fotos = await admin<string[]>("select public.admin_excluir_rifa($1)", [r.id]);
    expect(fotos).toEqual(["teste/foto.webp"]);
    expect(await existe(r.id)).toBe(false);
  });

  it("rifa publicada COM reservas (inclusive pagas): só exclui digitando o título", async () => {
    const r = await criarRifa();
    const a = await reservar(r.slug, [1, 2], telefone(1));
    await pagar(a.token);
    await reservar(r.slug, [3], telefone(2)); // pendente

    for (const errado of [null, "", "outra rifa", "Rifa de"]) {
      expect((await erro(admin("select public.admin_excluir_rifa($1, $2)", [r.id, errado]))).message).toBe("CONFIRMACAO_INVALIDA");
    }
    expect(await existe(r.id)).toBe(true); // nada foi apagado pela metade

    await admin("select public.admin_excluir_rifa($1, $2)", [r.id, "  rifa DE teste "]); // espaços/maiúsculas não importam
    expect(await existe(r.id)).toBe(false);
    const sobras = await pool.query(
      `select (select count(*) from app.reservas where rifa_id = $1)::int res,
              (select count(*) from app.reserva_numeros where rifa_id = $1)::int nums,
              (select count(*) from app.premios where rifa_id = $1)::int prem`, [r.id]);
    expect(sobras.rows[0]).toEqual({ res: 0, nums: 0, prem: 0 });
    const log = await pool.query("select detalhes from app.auditoria where acao = 'rifa_excluida' and rifa_id = $1", [r.id]);
    expect(log.rows[0].detalhes).toMatchObject({ reservas: 2, pagas: 1 });
  });

  it("rifa já sorteada NUNCA é excluída (senão daria para 'refazer' o sorteio)", async () => {
    const r = await criarRifa({ premios: 1 });
    const a = await reservar(r.slug, [1]);
    await pagar(a.token);
    await encerrarVendas(r.id);
    await admin("select public.admin_sortear($1)", [r.premios[0]]);
    expect((await erro(admin("select public.admin_excluir_rifa($1, $2)", [r.id, "Rifa de teste"]))).message).toBe("SORTEIO_INICIADO");
    expect(await existe(r.id)).toBe(true);
  });

  it("só a admin exclui: chave secreta e usuário comum são barrados", async () => {
    const r = await criarRifa({ status: "rascunho" });
    expect((await erro(svc("select public.admin_excluir_rifa($1)", [r.id]))).code).toBe("42501");
    const comum = await comumUserId();
    expect((await erro(asRole("authenticated", "select public.admin_excluir_rifa($1)", [r.id], comum))).message).toBe("NAO_AUTORIZADO");
    expect(await existe(r.id)).toBe(true);
  });
});
