import { exigir } from "@/lib/auth";
import { NOMES_ENTIDADE, tiposDocumento } from "@/lib/dados/documentos";
import { FormTipoDocumento } from "@/components/FormsObras";

/** BACKOFFICE > Tipos de documento: de quem é cada tipo, se tem validade, com quantos dias de aviso e se é obrigatório. */
export default async function TiposDocumentoPage() {
  await exigir("tipos_documento", "gerir");
  const tipos = await tiposDocumento(true);
  const grupos = Object.entries(NOMES_ENTIDADE);
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Tipos de documento</h1>
      <p className="text-sm text-muted">
        Os obrigatórios aparecem em falta na ficha do trabalhador ou do subempreiteiro enquanto não houver um documento válido.
        O aviso marca o documento como “a expirar” esse número de dias antes da validade.
      </p>
      {grupos.map(([k, nome]) => (
        <div key={k} className="cartao space-y-2">
          <h2 className="font-semibold">{nome}</h2>
          {tipos.filter((t) => t.aplica_a === k).map((t) => (
            <FormTipoDocumento key={t.codigo} t={t} aplica={NOMES_ENTIDADE} />
          ))}
        </div>
      ))}
      <div className="cartao space-y-2">
        <h2 className="font-semibold">Novo tipo</h2>
        <FormTipoDocumento aplica={NOMES_ENTIDADE} />
      </div>
    </div>
  );
}
