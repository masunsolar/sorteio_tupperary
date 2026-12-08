import { exigirAdmin } from "@/lib/admin";
import { FormRifa } from "../../componentes";

export default async function NovaRifa() {
  await exigirAdmin();
  return (
    <div className="flex flex-col gap-4">
      <h1 className="font-titulo text-3xl font-bold text-roxo-800">Nova rifa</h1>
      <p className="text-roxo-900/75">Ela começa como <strong>rascunho</strong>: ninguém vê até você publicar. Depois de criar, cadastre os prêmios.</p>
      <section className="rounded-3xl bg-white p-5 shadow-sm ring-1 ring-roxo-100">
        <FormRifa />
      </section>
    </div>
  );
}
