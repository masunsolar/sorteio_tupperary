import { describe, it, expect, beforeAll } from "vitest";
import {
  pool, svc, admin, erro, configurarPix, criarRifa, reservar, telefone, pagar, encerrarVendas,
} from "./helpers";

beforeAll(async () => {
  await configurarPix({ max: 50 });
});

describe("Sorteio", () => {
  it("não sorteia com vendas em andamento", async () => {
    const r = await criarRifa();
    const a = await reservar(r.slug, [1]);
    await pagar(a.token);
    expect((await erro(admin("select public.admin_sortear($1)", [r.premios[0]]))).message).toBe("VENDAS_EM_ANDAMENTO");
  });

  it("só números PAGOS concorrem (pendente e 'já paguei' ficam de fora)", async () => {
    const r = await criarRifa({ premios: 1 });
    const pago = await reservar(r.slug, [5], telefone(1), "Ana Paula");
    await pagar(pago.token);
    await reservar(r.slug, [6], telefone(2)); // pendente
    const ag = await reservar(r.slug, [7], telefone(3));
    await svc("select public.pub_informar_pagamento($1)", [ag.token]); // aguardando
    await encerrarVendas(r.id);

    const painel = await admin<any>("select public.admin_painel_sorteio($1)", [r.id]);
    expect(painel.numeros_pagos).toEqual([5]);
    expect(painel.aguardando_confirmacao).toBe(1);

    const res = await admin<any>("select public.admin_sortear($1)", [r.premios[0]]);
    expect(res.numero).toBe(5);
    expect(res.nome).toBe("Ana P.");
    expect(res.qtd_concorrentes).toBe(1);
  });

  it("número premiado sai dos próximos sorteios; rifa vira 'sorteada' no fim", async () => {
    const r = await criarRifa({ premios: 3 });
    const a = await reservar(r.slug, [1, 2, 3], telefone(1));
    await pagar(a.token);
    await encerrarVendas(r.id);

    const ganhadores = new Set<number>();
    for (const p of r.premios) {
      const res = await admin<any>("select public.admin_sortear($1)", [p]);
      expect(ganhadores.has(res.numero)).toBe(false);
      ganhadores.add(res.numero);
    }
    expect([...ganhadores].sort()).toEqual([1, 2, 3]);
    const { rows } = await pool.query("select status from app.rifas where id = $1", [r.id]);
    expect(rows[0].status).toBe("sorteada");

    // Resultado aparece no "meus números"
    const minha = await svc<any>("select public.pub_minha_reserva($1)", [a.token]);
    expect(minha.premios_ganhos).toHaveLength(3);
  });

  it("não dá para refazer: segundo sorteio do mesmo prêmio é recusado", async () => {
    const r = await criarRifa({ premios: 1 });
    const a = await reservar(r.slug, [1, 2, 3, 4]);
    await pagar(a.token);
    await encerrarVendas(r.id);
    await admin("select public.admin_sortear($1)", [r.premios[0]]);
    expect((await erro(admin("select public.admin_sortear($1)", [r.premios[0]]))).message).toBe("JA_SORTEADO");
  });

  it("dois cliques simultâneos em 'sortear' geram UM resultado só", async () => {
    const r = await criarRifa({ premios: 1 });
    const a = await reservar(r.slug, Array.from({ length: 20 }, (_, i) => i + 1));
    await pagar(a.token);
    await encerrarVendas(r.id);
    const res = await Promise.allSettled(
      Array.from({ length: 10 }, () => admin("select public.admin_sortear($1)", [r.premios[0]])),
    );
    expect(res.filter((x) => x.status === "fulfilled").length).toBe(1);
    const { rows } = await pool.query("select count(*)::int c from app.sorteios where rifa_id = $1", [r.id]);
    expect(rows[0].c).toBe(1);
  });

  it("resultado é imutável até para o dono do banco (UPDATE/DELETE/TRUNCATE bloqueados)", async () => {
    const r = await criarRifa({ premios: 1 });
    const a = await reservar(r.slug, [1, 2]);
    await pagar(a.token);
    await encerrarVendas(r.id);
    await admin("select public.admin_sortear($1)", [r.premios[0]]);

    expect((await erro(pool.query("update app.sorteios set numero = 2 where rifa_id = $1", [r.id]))).message).toBe("SORTEIO_IMUTAVEL");
    expect((await erro(pool.query("delete from app.sorteios where rifa_id = $1", [r.id]))).message).toBe("SORTEIO_IMUTAVEL");
    expect((await erro(pool.query("truncate app.sorteios cascade"))).message).toBe("SORTEIO_IMUTAVEL");
  });

  it("depois que o sorteio começa: sem novas confirmações, sem remover pagos, sem mexer em prêmios", async () => {
    const r = await criarRifa({ premios: 2 });
    const a = await reservar(r.slug, [1], telefone(1));
    await pagar(a.token);
    const b = await reservar(r.slug, [2], telefone(2));
    await svc("select public.pub_informar_pagamento($1)", [b.token]);
    await encerrarVendas(r.id);
    await admin("select public.admin_sortear($1)", [r.premios[0]]);

    const idB = (await pool.query("select id from app.reservas where codigo = $1", [b.codigo])).rows[0].id;
    const idA = (await pool.query("select id from app.reservas where codigo = $1", [a.codigo])).rows[0].id;
    expect((await erro(admin("select public.admin_confirmar_pagamento($1)", [idB]))).message).toBe("SORTEIO_INICIADO");
    expect((await erro(admin("select public.admin_cancelar_reserva($1, 'liberada')", [idA]))).message).toBe("SORTEIO_INICIADO");
    expect((await erro(admin("select public.admin_remover_premio($1)", [r.premios[1]]))).message).toBe("SORTEIO_INICIADO");
    expect((await erro(admin("select public.admin_venda_manual($1, $2, 'X Y', null)", [r.id, [9]]))).message).toBe("SORTEIO_INICIADO");
  });

  it("guarda histórico auditável (lista de concorrentes + hash)", async () => {
    const r = await criarRifa({ premios: 1 });
    const a = await reservar(r.slug, [3, 9, 27]);
    await pagar(a.token);
    await encerrarVendas(r.id);
    const res = await admin<any>("select public.admin_sortear($1)", [r.premios[0]]);
    const { rows } = await pool.query("select numeros_concorrentes, hash_lista from app.sorteios where rifa_id = $1", [r.id]);
    expect(rows[0].numeros_concorrentes).toEqual([3, 9, 27]);
    const { createHash } = await import("node:crypto");
    expect(rows[0].hash_lista).toBe(createHash("sha256").update("3,9,27").digest("hex"));
    expect(res.hash_lista).toBe(rows[0].hash_lista);
    const aud = await pool.query("select count(*)::int c from app.auditoria where rifa_id = $1 and acao = 'sorteio'", [r.id]);
    expect(aud.rows[0].c).toBe(1);
  });
});

describe("Aleatoriedade (app.random_int)", () => {
  it("distribuição uniforme: média do qui-quadrado em 100 rodadas de 7.000 sorteios (n=7)", async () => {
    // Um único qui-quadrado falha por azar de vez em quando (teste instável).
    // Para um gerador uniforme com 6 graus de liberdade, o qui-quadrado tem
    // média 6 e variância 12; a média de 100 rodadas tem desvio ≈ 0,35.
    // Aceitamos 6 ± 1,5 (≈ 4 desvios): falso alarme praticamente impossível,
    // mas um viés real (ex.: "%" sem rejection sampling com n grande) seria pego.
    const { rows } = await pool.query(`
      with s as (select r, app.random_int(7) v from generate_series(1,100) r, generate_series(1,7000) i),
           c as (select r, v, count(*) n from s group by r, v),
           x as (select r, sum((n - 1000.0)^2 / 1000.0) chi, count(*) baldes from c group by r)
      select avg(chi)::float media, min(baldes)::int min_baldes from x`);
    expect(rows[0].min_baldes).toBe(7);
    expect(rows[0].media).toBeGreaterThan(4.5);
    expect(rows[0].media).toBeLessThan(7.5);
  });

  it("todos os índices são alcançáveis e nenhum fica fora da faixa (n=60)", async () => {
    const { rows } = await pool.query(
      "select min(v) mi, max(v) ma, count(distinct v)::int d from (select app.random_int(60) v from generate_series(1, 20000)) s",
    );
    expect(rows[0]).toEqual({ mi: 0, ma: 59, d: 60 });
  });

  it("n=1 sempre 0; n inválido falha", async () => {
    const { rows } = await pool.query("select app.random_int(1) v");
    expect(rows[0].v).toBe(0);
    await expect(pool.query("select app.random_int(0)")).rejects.toThrow();
  });
});
