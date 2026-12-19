import { getSessao } from "@/lib/auth";
import { PERFIS } from "@/lib/permissoes";
import { PASSWORD_MIN } from "@/lib/seguranca/password";
import { FormMudarPassword } from "./form";

export default async function ContaPage() {
  const s = await getSessao();
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">A minha conta</h1>
      <div className="cartao text-sm">
        <p><strong>{s.colaborador.nome}</strong> · {s.colaborador.email}</p>
        <p className="text-slate-500">{PERFIS[s.colaborador.perfil]}</p>
      </div>
      <div className="cartao">
        <h2 className="mb-3 font-semibold">Mudar password</h2>
        <FormMudarPassword email={s.colaborador.email} minimo={PASSWORD_MIN} />
      </div>
    </div>
  );
}
