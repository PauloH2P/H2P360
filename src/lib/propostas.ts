import type { LinhaXls } from "@/lib/documentos";

type LinhaCasar = { id: string; artigo: string | null; descricao: string; quantidade: number };
const chave = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "");
/** O leitor de Excel corta a designação aos 500 caracteres: corta-se igual dos dois lados. */
const descricao = (t: string) => chave(t.trim().slice(0, 500));
const r4 = (v: number) => Math.round(v * 10000) / 10000;

/**
 * Preços de uma proposta em Excel → linhas do mapa. Primeiro pela descrição igual (o artigo desempata);
 * depois pelo n.º de artigo, só quando existe uma única vez de cada lado. O que não casa vai em `extras`.
 */
export function casarPrecos(mapa: readonly LinhaCasar[], lidas: readonly LinhaXls[]) {
  const precos: Record<string, number> = {};
  const avisos: string[] = [];
  const livres = new Set(mapa);
  const porCasar = new Set(lidas);
  const casar = (m: LinhaCasar, l: LinhaXls) => {
    livres.delete(m); porCasar.delete(l);
    const p = r4(l.preco_unitario * (1 - l.desconto_pct / 100));
    if (p <= 0) return;
    precos[m.id] = p;
    if (Math.abs(l.quantidade - m.quantidade) > 0.001) avisos.push(`${m.artigo ?? m.descricao.slice(0, 40)}: a proposta tem quantidade ${String(l.quantidade).replace(".", ",")} e o mapa ${String(m.quantidade).replace(".", ",")}.`);
  };
  const ref = (t: string | null) => (t ?? "").trim().toLowerCase();
  for (const l of lidas) {
    const iguais = [...livres].filter((m) => descricao(m.descricao) === descricao(l.designacao));
    const m = iguais.find((x) => ref(x.artigo) && ref(x.artigo) === ref(l.referencia)) ?? iguais[0];
    if (m) casar(m, l);
  }
  for (const l of [...porCasar]) {
    if (!ref(l.referencia)) continue;
    const ms = mapa.filter((m) => ref(m.artigo) === ref(l.referencia));
    if (ms.length === 1 && livres.has(ms[0]) && lidas.filter((x) => ref(x.referencia) === ref(l.referencia)).length === 1) casar(ms[0], l);
  }
  return { precos, avisos, extras: [...porCasar].filter((l) => l.preco_unitario > 0).map((l) => l.designacao) };
}
