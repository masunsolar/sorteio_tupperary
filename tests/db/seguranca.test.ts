/**
 * Tentativas de burlar, direto no banco e pela API HTTP real do Supabase.
 */
import { describe, it, expect, beforeAll } from "vitest";
import {
  pool, asRole, svc, erro, configurarPix, criarRifa, reservar, telefone, pagar, encerrarVendas,
  anonClient, serviceClient, loginClient, comumUserId, adminUserId,
  COMUM_EMAIL, COMUM_SENHA, ADMIN_EMAIL, ADMIN_SENHA,
} from "./helpers";

let rifa: Awaited<ReturnType<typeof criarRifa>>;
let reservaId: string;
let token: string;

beforeAll(async () => {
  await configurarPix();
  await adminUserId();
  await comumUserId();
  rifa = await criarRifa();
  const a = await reservar(rifa.slug, [1, 2], telefone(77), "Fulana de Tal");
  token = a.token;
  reservaId = (await pool.query("select id from app.reservas where codigo = $1", [a.codigo])).rows[0].id;
});

const TABELAS = ["admins", "configuracoes", "rifas", "premios", "reservas", "reserva_numeros", "sorteios", "auditoria", "rate_limits"];

describe("Tabelas inacessíveis para os papéis da API", () => {
  for (const role of ["anon", "authenticated", "service_role"] as const) {
    it(`${role} não lê nem altera nenhuma tabela`, async () => {
      for (const t of TABELAS) {
        const e = await erro(asRole(role, `select * from app.${t} limit 1`));
        expect(e.code).toBe("42501"); // permission denied
      }
      expect((await erro(asRole(role, "update app.reservas set status = 'paga'"))).code).toBe("42501");
    });
  }
});

describe("Funções: cada papel só executa o que deve", () => {
  it("anon (chave pública) não executa NENHUMA função", async () => {
    for (const sql of [
      "select public.pub_rifa('x')",
      "select public.pub_reservar('x', array[1], 'Ab', '5518999999999')",
      "select public.admin_confirmar_pagamento(gen_random_uuid())",
      "select public.admin_sortear(gen_random_uuid())",
    ]) {
      expect((await erro(asRole("anon", sql))).code).toBe("42501");
    }
  });

  it("service_role (chave secreta) NÃO consegue confirmar pagamento nem sortear", async () => {
    for (const sql of [
      `select public.admin_confirmar_pagamento('${reservaId}')`,
      `select public.admin_reservas('${rifa.id}')`,
      `select public.admin_sortear('${rifa.premios[0]}')`,
    ]) {
      expect((await erro(asRole("service_role", sql))).code).toBe("42501");
    }
  });

  it("usuário logado que NÃO é admin é barrado dentro da função", async () => {
    const id = await comumUserId();
    const e1 = await erro(asRole("authenticated", "select public.admin_confirmar_pagamento($1)", [reservaId], id));
    expect(e1.message).toBe("NAO_AUTORIZADO");
    const e2 = await erro(asRole("authenticated", "select public.admin_reservas($1)", [rifa.id], id));
    expect(e2.message).toBe("NAO_AUTORIZADO");
    const e3 = await erro(asRole("authenticated", "select public.admin_salvar_config('{}'::jsonb)", [], id));
    expect(e3.message).toBe("NAO_AUTORIZADO");
  });

  it("'authenticated' sem usuário (JWT sem sub) é barrado", async () => {
    const e = await erro(asRole("authenticated", "select public.admin_rifas()"));
    expect(e.message).toBe("NAO_AUTORIZADO");
  });
});

describe("Pela API HTTP real (PostgREST)", () => {
  it("chave pública: não lê reservas, não chama RPC, schema app não existe para ela", async () => {
    const sb = anonClient();
    const rpc = await sb.rpc("pub_rifa", { p_slug: rifa.slug });
    expect(rpc.error).not.toBeNull();
    const conf = await sb.rpc("admin_confirmar_pagamento", { p_reserva: reservaId });
    expect(conf.error).not.toBeNull();
    const tab = await sb.schema("app").from("reservas").select("*");
    expect(tab.error).not.toBeNull();
    const tab2 = await sb.from("reservas").select("*");
    expect(tab2.error).not.toBeNull();
  });

  it("usuário comum logado não confirma pagamento nem vê telefones", async () => {
    const sb = await loginClient(COMUM_EMAIL, COMUM_SENHA);
    const conf = await sb.rpc("admin_confirmar_pagamento", { p_reserva: reservaId });
    expect(conf.error?.message).toBe("NAO_AUTORIZADO");
    const lista = await sb.rpc("admin_reservas", { p_rifa: rifa.id });
    expect(lista.error?.message).toBe("NAO_AUTORIZADO");
    expect(JSON.stringify(lista.data ?? "")).not.toContain(telefone(77));
  });

  it("cadastro público está desligado (ninguém vira usuário sozinho)", async () => {
    const { error } = await anonClient().auth.signUp({ email: "intruso@exemplo.com", password: "SenhaForte123" });
    expect(error).not.toBeNull();
  });

  it("admin de verdade consegue (controle positivo)", async () => {
    const sb = await loginClient(ADMIN_EMAIL, ADMIN_SENHA);
    const lista = await sb.rpc("admin_reservas", { p_rifa: rifa.id });
    expect(lista.error).toBeNull();
    expect(JSON.stringify(lista.data)).toContain(telefone(77));
  });

  it("pub_rifa via service role não contém telefone", async () => {
    await pagar(token);
    const { data } = await serviceClient().rpc("pub_rifa", { p_slug: rifa.slug });
    expect(JSON.stringify(data)).not.toContain(telefone(77));
    expect(JSON.stringify(data)).not.toContain("token");
  });
});

describe("Storage (fotos dos prêmios)", () => {
  const png = Buffer.from("52494646000000005745425056503820", "hex"); // cabeçalho WebP mínimo
  it("anônimo não envia arquivo", async () => {
    const { error } = await anonClient().storage.from("premios").upload(`x/${Date.now()}.webp`, png, { contentType: "image/webp" });
    expect(error).not.toBeNull();
  });
  it("usuário comum não envia arquivo", async () => {
    const sb = await loginClient(COMUM_EMAIL, COMUM_SENHA);
    const { error } = await sb.storage.from("premios").upload(`x/${Date.now()}.webp`, png, { contentType: "image/webp" });
    expect(error).not.toBeNull();
  });
  it("admin não consegue enviar tipo diferente de WebP (ex.: HTML)", async () => {
    const sb = await loginClient(ADMIN_EMAIL, ADMIN_SENHA);
    const { error } = await sb.storage.from("premios").upload(`x/${Date.now()}.html`, Buffer.from("<script>alert(1)</script>"), { contentType: "text/html" });
    expect(error).not.toBeNull();
  });
  it("admin envia WebP (controle positivo)", async () => {
    const sb = await loginClient(ADMIN_EMAIL, ADMIN_SENHA);
    const path = `teste/${Date.now()}.webp`;
    const { error } = await sb.storage.from("premios").upload(path, png, { contentType: "image/webp" });
    expect(error).toBeNull();
    await sb.storage.from("premios").remove([path]);
  });
});

describe("Integridade de dados", () => {
  it("valor da reserva não pode ser forjado: função ignora qualquer preço externo", async () => {
    // pub_reservar não recebe preço; a assinatura só aceita (slug, números, nome, telefone)
    const e = await erro(svc("select public.pub_reservar($1, $2, $3, $4, 1)", [rifa.slug, [9], "Fulana", telefone(1)]));
    expect(e.code).toBe("42883"); // função com esse formato não existe
  });

  it("resultado do sorteio aparece com nome curto, sem telefone", async () => {
    const r = await criarRifa({ premios: 1 });
    const a = await reservar(r.slug, [4], telefone(88), "Gislaine Pereira Lima");
    await pagar(a.token);
    await encerrarVendas(r.id);
    const { rows } = await pool.query("select id from app.premios where rifa_id = $1", [r.id]);
    const adminId = await adminUserId();
    await asRole("authenticated", "select public.admin_sortear($1)", [rows[0].id], adminId);
    const pub = await svc<any>("select public.pub_rifa($1)", [r.slug]);
    expect(pub.resultados[0]).toMatchObject({ numero: 4, nome: "Gislaine L." });
    expect(JSON.stringify(pub)).not.toContain(telefone(88));
  });
});
