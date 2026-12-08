import { describe, it, expect, beforeAll } from "vitest";
import {
  pool, svc, admin, erro, configurarPix, criarRifa, reservar, telefone, pagar,
} from "./helpers";

beforeAll(async () => {
  await configurarPix();
});

describe("Reserva de números", () => {
  it("reserva e calcula o valor no banco (preço vem da rifa, não do cliente)", async () => {
    const r = await criarRifa({ preco: 1000 });
    const res = await reservar(r.slug, [7, 3, 15]);
    expect(res.valor_centavos).toBe(3000);
    expect(res.numeros).toEqual([3, 7, 15]); // normalizado e ordenado
    expect(res.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(res.codigo).toMatch(/^[A-Z2-9]{8}$/);

    const pub = await svc<any>("select public.pub_rifa($1)", [r.slug]);
    expect(pub.reservados).toEqual([3, 7, 15]);
    expect(pub.pagos).toEqual([]);
  });

  it("guarda só o hash do token, nunca o token", async () => {
    const r = await criarRifa();
    const res = await reservar(r.slug, [1]);
    const { rows } = await pool.query("select token_hash from app.reservas where codigo = $1", [res.codigo]);
    expect(Buffer.from(rows[0].token_hash).toString("utf8")).not.toContain(res.token);
    expect(rows[0].token_hash.length).toBe(32);
  });

  it("recusa números fora da faixa, repetidos, vazios", async () => {
    const r = await criarRifa({ total: 60 });
    expect((await erro(reservar(r.slug, [0]))).message).toBe("NUMEROS_INVALIDOS");
    expect((await erro(reservar(r.slug, [61]))).message).toBe("NUMEROS_INVALIDOS");
    expect((await erro(reservar(r.slug, [5, 5]))).message).toBe("NUMEROS_INVALIDOS");
    expect((await erro(reservar(r.slug, []))).message).toBe("NUMEROS_INVALIDOS");
  });

  it("recusa nome e telefone inválidos (inclusive tentativa de HTML)", async () => {
    const r = await criarRifa();
    expect((await erro(reservar(r.slug, [1], telefone(1), "<script>x</script>"))).message).toBe("NOME_INVALIDO");
    expect((await erro(reservar(r.slug, [1], telefone(1), "A"))).message).toBe("NOME_INVALIDO");
    expect((await erro(reservar(r.slug, [1], "123", "Maria"))).message).toBe("TELEFONE_INVALIDO");
  });

  it("número ocupado não pode ser reservado por outra pessoa", async () => {
    const r = await criarRifa();
    await reservar(r.slug, [10], telefone(1));
    const e = await erro(reservar(r.slug, [9, 10, 11], telefone(2)));
    expect(e.message).toBe("NUMERO_INDISPONIVEL");
    expect(e.detail).toBe("10");
    // tudo-ou-nada: 9 e 11 NÃO ficaram presos
    const pub = await svc<any>("select public.pub_rifa($1)", [r.slug]);
    expect(pub.reservados).toEqual([10]);
  });

  it("não aceita reserva em rifa encerrada, em rascunho ou com prazo vencido", async () => {
    const enc = await criarRifa({ status: "encerrada" });
    expect((await erro(reservar(enc.slug, [1]))).message).toBe("VENDAS_ENCERRADAS");

    const rasc = await criarRifa({ status: "rascunho" });
    expect((await erro(reservar(rasc.slug, [1]))).message).toBe("RIFA_NAO_ENCONTRADA");
    expect(await svc("select public.pub_rifa($1)", [rasc.slug])).toBeNull();

    const venc = await criarRifa();
    await pool.query("update app.rifas set fim_vendas = now() - interval '1 second', data_sorteio = now() where id = $1", [venc.id]);
    expect((await erro(reservar(venc.slug, [1]))).message).toBe("VENDAS_ENCERRADAS");
  });

  it("sem Pix configurado não aceita reserva", async () => {
    const r = await criarRifa();
    await pool.query("update app.configuracoes set pix_chave = null where id = 1");
    try {
      expect((await erro(reservar(r.slug, [1]))).message).toBe("PIX_NAO_CONFIGURADO");
    } finally {
      await configurarPix();
    }
  });
});

describe("Expiração e 'já paguei'", () => {
  it("reserva pendente vencida libera o número (expiração preguiçosa)", async () => {
    const r = await criarRifa();
    const a = await reservar(r.slug, [20], telefone(1));
    await pool.query("update app.reservas set expira_em = now() - interval '1 second' where codigo = $1", [a.codigo]);

    // Já aparece livre para o público, mesmo antes de qualquer limpeza
    const pub = await svc<any>("select public.pub_rifa($1)", [r.slug]);
    expect(pub.reservados).toEqual([]);

    // E outra pessoa consegue pegar
    const b = await reservar(r.slug, [20], telefone(2));
    expect(b.numeros).toEqual([20]);
    const { rows } = await pool.query("select status from app.reservas where codigo = $1", [a.codigo]);
    expect(rows[0].status).toBe("expirada");
  });

  it("depois de 'já paguei' a reserva não expira mais; só a admin libera", async () => {
    const r = await criarRifa();
    const a = await reservar(r.slug, [30], telefone(1));
    const st = await svc<any>("select public.pub_informar_pagamento($1)", [a.token]);
    expect(st.status).toBe("aguardando");

    // Mesmo passando muito tempo, continua presa
    await pool.query("select app.expirar_reservas(null)");
    expect((await erro(reservar(r.slug, [30], telefone(2)))).message).toBe("NUMERO_INDISPONIVEL");

    // Clicar de novo é inofensivo
    expect((await svc<any>("select public.pub_informar_pagamento($1)", [a.token])).status).toBe("aguardando");

    // Admin libera
    const { rows } = await pool.query("select id from app.reservas where codigo = $1", [a.codigo]);
    await admin("select public.admin_cancelar_reserva($1, 'recusada')", [rows[0].id]);
    const b = await reservar(r.slug, [30], telefone(2));
    expect(b.numeros).toEqual([30]);
  });

  it("'já paguei' depois do prazo é recusado", async () => {
    const r = await criarRifa();
    const a = await reservar(r.slug, [31]);
    await pool.query("update app.reservas set expira_em = now() - interval '1 second' where codigo = $1", [a.codigo]);
    expect((await erro(svc("select public.pub_informar_pagamento($1)", [a.token]))).message).toBe("RESERVA_EXPIRADA");
  });

  it("token inválido não encontra nada", async () => {
    expect(await svc("select public.pub_minha_reserva($1)", ["x".repeat(43)])).toBeNull();
    expect(await svc("select public.pub_minha_reserva($1)", ["curto"])).toBeNull();
  });

  it("pg_cron limpa reservas vencidas", async () => {
    const r = await criarRifa();
    const a = await reservar(r.slug, [40]);
    await pool.query("update app.reservas set expira_em = now() - interval '1 second' where codigo = $1", [a.codigo]);
    const qtd = await pool.query("select app.expirar_reservas(null) as q");
    expect(qtd.rows[0].q).toBeGreaterThanOrEqual(1);
    const { rows } = await pool.query("select count(*)::int c from app.reserva_numeros where rifa_id = $1", [r.id]);
    expect(rows[0].c).toBe(0);
  });
});

describe("Limite de pendentes por pessoa", () => {
  it("bloqueia quem tenta travar a cartela", async () => {
    await configurarPix({ max: 5 });
    try {
      const r = await criarRifa();
      await reservar(r.slug, [1, 2, 3], telefone(7));
      const e = await erro(reservar(r.slug, [4, 5, 6], telefone(7)));
      expect(e.message).toBe("LIMITE_PENDENTES");
      // Outra pessoa não é afetada
      await reservar(r.slug, [4, 5, 6], telefone(8));
      // Pedir mais que o limite de uma vez também é recusado
      expect((await erro(reservar(r.slug, [10, 11, 12, 13, 14, 15], telefone(9)))).message).toBe("LIMITE_PENDENTES");
    } finally {
      await configurarPix();
    }
  });

  it("números pagos não contam no limite", async () => {
    await configurarPix({ max: 3 });
    try {
      const r = await criarRifa();
      const a = await reservar(r.slug, [1, 2, 3], telefone(10));
      await pagar(a.token);
      const b = await reservar(r.slug, [4, 5, 6], telefone(10));
      expect(b.numeros).toEqual([4, 5, 6]);
    } finally {
      await configurarPix();
    }
  });
});

describe("Consulta 'meus números'", () => {
  it("mostra status, Pix enquanto pendente e esconde Pix depois de pago", async () => {
    const r = await criarRifa();
    const a = await reservar(r.slug, [12, 13]);
    const v1 = await svc<any>("select public.pub_minha_reserva($1)", [a.token]);
    expect(v1.status).toBe("pendente");
    expect(v1.valor_centavos).toBe(2000);
    expect(v1.pix.chave).toBe("+5518981242910");

    await pagar(a.token);
    const v2 = await svc<any>("select public.pub_minha_reserva($1)", [a.token]);
    expect(v2.status).toBe("paga");
    expect(v2.pix).toBeNull();
  });

  it("dados públicos nunca expõem telefone nem nome completo", async () => {
    const r = await criarRifa();
    const a = await reservar(r.slug, [50], telefone(55), "Valéria Gama Souza");
    await pagar(a.token);
    const pub = await svc<any>("select public.pub_rifa($1)", [r.slug]);
    const texto = JSON.stringify(pub);
    expect(texto).not.toContain(telefone(55));
    expect(texto).not.toContain("Gama");
    expect(texto).not.toContain("Souza");
    expect(pub.pagos).toEqual([{ n: 50, nome: "Valéria S." }]);
    expect(pub.participantes).toEqual([{ nome: "Valéria S.", qtd: 1 }]);
  });
});
