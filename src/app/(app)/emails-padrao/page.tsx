import { exigir } from "@/lib/auth";
import { listarEmailsPadrao } from "@/lib/dados/emails";
import { CAMPOS_EMAIL } from "@/lib/emails";
import { dataPt } from "@/lib/tipos";
import { Campo } from "@/components/Campos";
import { FormAcao } from "@/components/FormAcao";
import { guardarEmailPadrao } from "../compras-acoes";

/** BACKOFFICE > Emails padrão: textos usados nos rascunhos de email que a app cria. */
export default async function EmailsPadraoPage() {
  await exigir("emails_padrao", "gerir");
  const emails = await listarEmailsPadrao();
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Emails padrão</h1>
      {emails.map((e) => (
        <section key={e.codigo} className="cartao space-y-3">
          <h2 className="font-semibold">{e.nome}</h2>
          <p className="text-sm text-muted">{e.ajuda}</p>
          <FormAcao acao={guardarEmailPadrao} botao="Guardar email" className="grid gap-3">
            <input type="hidden" name="codigo" value={e.codigo} />
            <Campo nome="assunto" id={`assunto-${e.codigo}`} rotulo="Assunto *" valor={e.assunto} maxLength={200} required />
            <div>
              <label className="rotulo" htmlFor={`corpo-${e.codigo}`}>Texto *</label>
              <textarea id={`corpo-${e.codigo}`} name="corpo" rows={18} maxLength={5000} required defaultValue={e.corpo} className="campo" />
            </div>
          </FormAcao>
          <p className="text-xs text-muted">
            Campos que a app preenche: {Object.entries(CAMPOS_EMAIL).map(([k, v], i) => <span key={k}>{i > 0 && " · "}<code>{`{${k}}`}</code> {v}</span>)}
          </p>
          {e.atualizado_em && <p className="text-xs text-muted">Alterado a {dataPt(e.atualizado_em)}{e.autor && ` por ${e.autor}`}</p>}
        </section>
      ))}
    </div>
  );
}
