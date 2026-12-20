import { exigir } from "@/lib/auth";
import { podeTodos } from "@/lib/permissoes";
import { listarEmpresas } from "@/lib/dados/empresas";
import { ListaEmpresas } from "@/components/ListaEmpresas";

export default async function Page({ searchParams }: PageProps<"/subempreiteiros">) {
  const s = await exigir("empresas", "ver");
  const sp = await searchParams;
  const texto = typeof sp.q === "string" ? sp.q.trim().slice(0, 60) : "";
  const inativas = sp.inativas === "1";
  const empresas = await listarEmpresas("subempreiteiro", { texto: texto || undefined, inativas });
  return <ListaEmpresas tipo="subempreiteiro" empresas={empresas} texto={texto} inativas={inativas} criar={podeTodos(s, "empresas", "criar")} />;
}
