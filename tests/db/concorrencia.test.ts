/**
 * O teste mais importante: várias pessoas ao MESMO TEMPO.
 * Cada tentativa usa uma conexão própria ao banco (como requisições reais
 * chegando em paralelo), e no fim conferimos as invariantes direto nas tabelas.
 */
import { describe, it, expect, beforeAll } from "vitest";
import { pool, configurarPix, criarRifa, reservar, telefone, serviceClient } from "./helpers";

beforeAll(async () => {
  await configurarPix({ max: 20 });
});

async function invariantes(rifaId: string) {
  // 1) Nenhuma reserva ativa ficou "pela metade"
  const parcial = await pool.query(
    `select rv.codigo, array_length(rv.numeros,1) pedidos, count(rn.numero) obtidos
       from app.reservas rv left join app.reserva_numeros rn on rn.reserva_id = rv.id
      where rv.rifa_id = $1 and rv.status in ('pendente','aguardando','paga')
      group by rv.id having count(rn.numero) <> array_length(rv.numeros,1)`,
    [rifaId],
  );
  expect(parcial.rows).toEqual([]);
  // 2) Nenhuma reserva falhada deixou rastros
  const orfaos = await pool.query(
    `select count(*)::int c from app.reserva_numeros rn join app.reservas rv on rv.id = rn.reserva_id
      where rn.rifa_id = $1 and rv.status not in ('pendente','aguardando','paga')`,
    [rifaId],
  );
  expect(orfaos.rows[0].c).toBe(0);
}

describe("Concorrência", () => {
  it("50 pessoas clicam no MESMO número ao mesmo tempo: só 1 consegue", async () => {
    const r = await criarRifa();
    const tentativas = Array.from({ length: 50 }, (_, i) => reservar(r.slug, [23], telefone(100 + i), `Pessoa ${i}`));
    const res = await Promise.allSettled(tentativas);

    const ok = res.filter((x) => x.status === "fulfilled");
    const falhas = res.filter((x) => x.status === "rejected") as PromiseRejectedResult[];
    expect(ok.length).toBe(1);
    expect(falhas.length).toBe(49);
    for (const f of falhas) expect(f.reason.message).toBe("NUMERO_INDISPONIVEL");

    const { rows } = await pool.query("select count(*)::int c from app.reservas where rifa_id = $1", [r.id]);
    expect(rows[0].c).toBe(1); // as 49 falhas não deixaram reserva fantasma
    await invariantes(r.id);
  });

  it("pedidos sobrepostos em ordens diferentes: sem número duplicado, sem reserva parcial, sem deadlock", async () => {
    const r = await criarRifa({ total: 30 });
    // 60 pedidos aleatórios de 1 a 4 números entre 1..30, em ordem embaralhada
    let seed = 42;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    const pedidos = Array.from({ length: 60 }, () => {
      const qtd = 1 + Math.floor(rnd() * 4);
      const s = new Set<number>();
      while (s.size < qtd) s.add(1 + Math.floor(rnd() * 30));
      return [...s];
    });
    const res = await Promise.allSettled(pedidos.map((p, i) => reservar(r.slug, p, telefone(300 + i), `P ${i}`)));

    const motivos = res
      .filter((x): x is PromiseRejectedResult => x.status === "rejected")
      .map((x) => x.reason.message as string);
    expect(motivos.every((m) => m === "NUMERO_INDISPONIVEL")).toBe(true); // nenhum deadlock

    // Cada número tem no máximo 1 dono, e os donos batem com os pedidos aceitos
    const donos = new Map<number, number>();
    res.forEach((x, i) => {
      if (x.status === "fulfilled") for (const n of pedidos[i]) {
        expect(donos.has(n)).toBe(false);
        donos.set(n, i);
      }
    });
    const { rows } = await pool.query("select count(*)::int c from app.reserva_numeros where rifa_id = $1", [r.id]);
    expect(rows[0].c).toBe(donos.size);
    await invariantes(r.id);
  });

  it("mesma pessoa dispara 10 pedidos simultâneos: o limite de pendentes é respeitado", async () => {
    await configurarPix({ max: 8 });
    try {
      const r = await criarRifa();
      const pedidos = Array.from({ length: 10 }, (_, i) => [i * 3 + 1, i * 3 + 2]); // 2 números cada
      const res = await Promise.allSettled(pedidos.map((p) => reservar(r.slug, p, telefone(999))));
      const ok = res.filter((x) => x.status === "fulfilled").length;
      expect(ok).toBe(4); // 4 x 2 = 8 = limite
      const { rows } = await pool.query("select count(*)::int c from app.reserva_numeros where rifa_id = $1", [r.id]);
      expect(rows[0].c).toBe(8);
    } finally {
      await configurarPix({ max: 20 });
    }
  });

  it("pelo caminho real (API HTTP do Supabase): 30 pedidos simultâneos do mesmo número", async () => {
    const r = await criarRifa();
    const sb = serviceClient();
    const res = await Promise.all(
      Array.from({ length: 30 }, (_, i) =>
        sb.rpc("pub_reservar", { p_slug: r.slug, p_numeros: [42], p_nome: `Pessoa ${i}`, p_telefone: telefone(500 + i) }),
      ),
    );
    expect(res.filter((x) => !x.error).length).toBe(1);
    expect(res.filter((x) => x.error?.message === "NUMERO_INDISPONIVEL").length).toBe(29);
    await invariantes(r.id);
  });

  it("número que expira no meio da disputa: só 1 dos que tentam pegar consegue", async () => {
    const r = await criarRifa();
    const a = await reservar(r.slug, [8], telefone(1));
    await pool.query("update app.reservas set expira_em = now() - interval '1 second' where codigo = $1", [a.codigo]);
    const res = await Promise.allSettled(
      Array.from({ length: 20 }, (_, i) => reservar(r.slug, [8], telefone(700 + i))),
    );
    expect(res.filter((x) => x.status === "fulfilled").length).toBe(1);
    await invariantes(r.id);
  });
});
