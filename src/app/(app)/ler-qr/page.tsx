import { redirect } from "next/navigation";
import { getSessao } from "@/lib/auth";
import { pode } from "@/lib/permissoes";
import { Cabecalho } from "@/components/Campos";
import { LeitorQr } from "@/components/LeitorQr";

export default async function LerQrPage() {
  const s = await getSessao();
  if (!pode(s, "equipamentos", "ver") && !pode(s, "frota", "ver")) redirect("/");
  return (
    <div className="space-y-4">
      <Cabecalho titulo="Ler QR code" />
      <p className="text-sm text-muted">Aponte a câmara à etiqueta da ferramenta ou da viatura para abrir a ficha.</p>
      <LeitorQr />
    </div>
  );
}
