import { readFileSync } from "node:fs";
/**
 * Dados de DEMONSTRAÇÃO para o ambiente local (npm run dev:seed).
 * Recria a rifa da arte original: 60 números, R$ 10,00, 5 prêmios.
 * NÃO rode em produção.
 */
import pg from "pg";
import { createClient } from "@supabase/supabase-js";

const DB = process.env.TEST_DB_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const API = "http://127.0.0.1:54321";
const SECRET = lerEnvLocal("SUPABASE_SECRET_KEY");
if (!DB.includes("127.0.0.1") && !DB.includes("localhost")) throw new Error("Seed só roda no banco local!");

const pool = new pg.Pool({ connectionString: DB });
const sb = createClient(API, SECRET, { auth: { persistSession: false } });

const email = "admin@local.test", senha = "SenhaLocal123";
let { rows } = await pool.query("select id from auth.users where email=$1", [email]);
let adminId = rows[0]?.id;
if (!adminId) {
  const { data, error } = await sb.auth.admin.createUser({ email, password: senha, email_confirm: true });
  if (error) throw error;
  adminId = data.user.id;
}
await pool.query("insert into app.admins(user_id) values($1) on conflict do nothing", [adminId]);
await pool.query(`update app.configuracoes set pix_tipo='telefone', pix_chave='+5518981242910',
  recebedor_nome='Aryadne Froio', recebedor_cidade='Pres Prudente', whatsapp_contato='5518981242910' where id=1`);

await pool.query("delete from app.rifas where slug='natal-tupperware' and not exists (select 1 from app.reservas r where r.rifa_id = rifas.id)");
({ rows } = await pool.query("select id from app.rifas where slug='natal-tupperware'"));
let rifaId = rows[0]?.id;
if (!rifaId) {
  ({ rows } = await pool.query(`insert into app.rifas (slug,titulo,descricao,total_numeros,preco_centavos,fim_vendas,data_sorteio,link_live,status)
    values ('natal-tupperware','Número da Sorte de Natal','Concorra a 5 kits Tupperware edição de Natal! 🎄',60,1000,
            now()+interval '3 days', now()+interval '3 days 2 hours','https://www.instagram.com/','aberta') returning id`));
  rifaId = rows[0].id;
  const premios = [
    ["Kit 3 Tigelas Vermelhas", "600 ml, 1 L e 1,2 L", 21470],
    ["Kit Potes Natalinos", "1,1 L e 2,4 L", 17580],
    ["Kit Biscoiteira + Pote", "500 ml e 2,4 L", 16480],
    ["Kit Tigelas Verdes", "550 ml e 2,5 L", 14580],
    ["Dupla de Tigelinhas", "2 x 550 ml", 10180],
  ];
  for (const [i, [t, d, v]] of premios.entries()) {
    await pool.query("insert into app.premios(rifa_id,colocacao,titulo,descricao,valor_centavos) values($1,$2,$3,$4,$5)", [rifaId, i + 1, t, d, v]);
  }
  const pessoas = [
    ["Ana Paula Souza", [3, 26], true], ["Valéria Gama", [7, 15, 17], true], ["Ellen Pereira", [8, 9, 23], true],
    ["Sumaha Lima", [13, 49], true], ["Zilda Barros", [25], true], ["Gislaine Costa", [27], false], ["Paschoa Regina", [37], false],
  ];
  for (const [k, [nome, nums, paga]] of pessoas.entries()) {
    const { data, error } = await sb.rpc("pub_reservar", { p_slug: "natal-tupperware", p_numeros: nums, p_nome: nome, p_telefone: `55189900000${k}`.padEnd(13, "0") });
    if (error) throw error;
    if (paga) await pool.query("update app.reservas set status='paga', confirmado_em=now(), expira_em=null where codigo=$1", [data.codigo]);
  }
}
console.log(`Pronto! Rifa: http://localhost:3000/r/natal-tupperware\nAdmin: http://localhost:3000/admin  (${email} / ${senha})`);
await pool.end();

/** Lê uma variável do .env.local (as chaves locais vêm de `npx supabase status -o env`). */
function lerEnvLocal(nome) {
  const linha = readFileSync(".env.local", "utf8").split("\n").find((l) => l.startsWith(nome + "="));
  if (!linha) throw new Error(`${nome} não está no .env.local (veja o README).`);
  return linha.slice(nome.length + 1).trim().replace(/^"|"$/g, "");
}
