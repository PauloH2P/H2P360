import { exigir } from "@/lib/auth";
import { lerFatores } from "@/lib/dados/horas";
import { FormFatores } from "@/components/FormsObras";

export default async function FatoresHoras() {
  await exigir("fatores_horas", "gerir");
  const fatores = await lerFatores();
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold">Acréscimos das horas</h1>
        <p className="mt-1 text-sm text-muted">
          Quanto vale cada tipo de hora sobre o valor/hora da pessoa. Ex.: 1,38 = mais 38 %. O custo fica gravado no lançamento,
          por isso uma alteração vale só para as horas lançadas a partir daí.
        </p>
      </div>
      <div className="cartao"><FormFatores fatores={fatores} /></div>
    </div>
  );
}
