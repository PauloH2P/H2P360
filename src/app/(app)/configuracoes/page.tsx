import { exigir } from "@/lib/auth";
import { lerConfiguracoesEcra } from "@/lib/dados/tabelas";
import { dataPt } from "@/lib/tipos";
import { FormConfiguracao } from "@/components/FormsCompras";
import { TestarTOConline } from "@/components/TestarTOConline";

/** BACKOFFICE > Configurações: definições gerais da app. Os segredos nunca são mostrados depois de guardados. */
export default async function ConfiguracoesPage() {
  await exigir("configuracoes", "gerir");
  const cfg = await lerConfiguracoesEcra();
  const seccoes = [...new Set(cfg.map((c) => c.seccao))];
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Configurações</h1>
      {seccoes.map((sec) => (
        <section key={sec} className="cartao space-y-3">
          <h2 className="font-semibold">{sec}</h2>
          {cfg.filter((c) => c.seccao === sec).map((c) => (
            <div key={c.chave} className="space-y-1">
              <FormConfiguracao c={c} />
              {c.atualizado_em && <p className="text-xs text-muted">Alterada a {dataPt(c.atualizado_em)}{c.autor && ` por ${c.autor}`}</p>}
            </div>
          ))}
          {sec.endsWith("TOConline") && <TestarTOConline />}
        </section>
      ))}
    </div>
  );
}
