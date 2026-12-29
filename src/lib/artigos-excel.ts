// Listas de artigos em Excel: leitura das colunas e comparação com o que já existe. Sem acesso à BD: serve a app e os testes.

export const MAX_LINHAS_ARTIGOS = 5000;
export const MAX_BYTES_ARTIGOS = 4 * 1024 * 1024;

type Campo = "referencia" | "referencia_fornecedor" | "designacao" | "familia" | "unidade" | "marca" | "preco_custo" | "preco1" | "preco2" | "preco3"
  | "visivel" | "estado" | "preco" | "desconto";

const sem = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
export const chaveRef = (t: string) => t.trim().toLowerCase();

const COMUNS: Partial<Record<Campo, string[]>> = {
  designacao: ["designacao", "descricao", "nome", "artigo"], familia: ["familia", "fam", "codigofamilia"], unidade: ["unidade", "un", "unid"],
};
/** Títulos aceites. Os primeiros são os do Excel que a app descarrega. */
const COLUNAS = {
  geral: {
    ...COMUNS, referencia: ["referencia", "ref", "codigo", "referenciah2p"], marca: ["marca"], preco_custo: ["precodecusto", "precocusto", "ultprecocusto", "custo"],
    preco1: ["preco1"], preco2: ["preco2"], preco3: ["preco3"], visivel: ["nasrequisicoes", "visivel"], estado: ["estado", "ativo"],
  },
  fornecedor: {
    ...COMUNS, referencia: ["referenciah2p", "referencia", "refh2p", "ref", "codigo"],
    referencia_fornecedor: ["referenciadofornecedor", "referenciafornecedor", "reffornecedor", "refdofornecedor", "refforn"],
    preco: ["preco", "precounitario", "precounit", "precotabela", "precodetabela", "pvp", "pu"], desconto: ["desconto", "desc", "descontopct"],
  },
} satisfies Record<string, Partial<Record<Campo, string[]>>>;
export type TipoLista = keyof typeof COLUNAS;

export type LinhaArtigo = { linha: number } & Partial<Record<Campo, unknown>>;

/** Encontra os cabeçalhos (nas primeiras 10 linhas) e devolve as linhas preenchidas, só com as colunas que o ficheiro traz. */
export function lerListaArtigos(folha: readonly (readonly unknown[])[], tipo: TipoLista): { linhas: LinhaArtigo[]; erro?: string } {
  const nomes = Object.entries(COLUNAS[tipo]) as [Campo, string[]][];
  for (let r = 0; r < Math.min(folha.length, 10); r++) {
    const titulos = folha[r].map((c) => sem(String(c ?? "")));
    const idx = nomes.map(([campo, aceites]) => [campo, aceites.map((n) => titulos.indexOf(n)).find((i) => i >= 0) ?? -1] as const).filter(([, i]) => i >= 0);
    const tem = new Set(idx.map(([c]) => c));
    if (!(tem.has("referencia") || tem.has("referencia_fornecedor")) || (tipo === "fornecedor" ? !tem.has("preco") : tem.size < 2)) continue;
    const linhas = folha.slice(r + 1)
      .map((row, i) => ({ linha: r + 2 + i, ...Object.fromEntries(idx.map(([c, k]) => [c, row[k]])) }) as LinhaArtigo)
      .filter((l) => idx.some(([c]) => texto(l[c])));
    if (!linhas.length) return { linhas, erro: "O ficheiro não tem artigos." };
    if (linhas.length > MAX_LINHAS_ARTIGOS) return { linhas: [], erro: `O ficheiro tem ${linhas.length} linhas: o máximo é ${MAX_LINHAS_ARTIGOS}.` };
    return { linhas };
  }
  return { linhas: [], erro: tipo === "fornecedor" ? "Não encontrei os títulos das colunas: são precisas a Referência e o Preço." : "Não encontrei os títulos das colunas: são precisas a Referência e pelo menos mais uma." };
}

const texto = (v: unknown) => String(v ?? "").trim().replace(/\s+/g, " ");

/** Célula vazia = null; o que não for um número válido = undefined. */
export function lerNumero(v: unknown): number | null | undefined {
  if (typeof v === "number") return Number.isFinite(v) ? v : undefined;
  let t = texto(v).replace(/[\s€%]/g, "");
  if (!t) return null;
  const [virgula, ponto] = [t.lastIndexOf(","), t.lastIndexOf(".")];
  t = virgula > ponto ? t.replace(/\./g, "").replace(",", ".") : t.replace(/,/g, "");
  return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : undefined;
}

class ErroLinha extends Error {}
const falha = (m: string): never => { throw new ErroLinha(m); };

function valor(v: unknown, nome: string, max: number, casas: number): number | null {
  const n = lerNumero(v);
  if (n === null) return null;
  if (n === undefined || n < 0 || n > max) return falha(`${nome} inválido («${texto(v)}»).`);
  return Math.round(n * 10 ** casas) / 10 ** casas;
}
function curto(v: unknown, nome: string, max: number): string | null {
  const t = texto(v);
  return t.length > max ? falha(`${nome} com mais de ${max} caracteres.`) : t || null;
}
function escolha(v: unknown, nome: string, sim: string[], nao: string[]): boolean | null {
  const t = sem(texto(v));
  return !t ? null : v === true || sim.includes(t) ? true : v === false || nao.includes(t) ? false : falha(`${nome}: escreva ${sim[0]} ou ${nao[0]}.`);
}

export type Tabelas = { familias: { codigo: string; nome: string }[]; unidades: string[] };
export type ArtigoBase = {
  referencia: string; designacao: string; familia_codigo: string | null; unidade: string; marca: string | null;
  preco_custo: number | null; preco1: number | null; preco2: number | null; preco3: number | null; visivel_app: boolean; ativo: boolean;
};
export type ErroLista = { linha: number; erro: string };

function leitores(t: Tabelas) {
  const familias = new Map(t.familias.flatMap((f) => [[sem(f.nome), f.codigo], [f.codigo.toLowerCase(), f.codigo]] as const));
  const unidades = new Map(t.unidades.map((u) => [u.toLowerCase(), u]));
  return {
    familia: (v: unknown) => {
      const s = texto(v);
      return s ? familias.get(s.toLowerCase()) ?? familias.get(sem(s)) ?? falha(`a família «${s}» não existe. Crie-a primeiro em Famílias.`) : null;
    },
    unidade: (v: unknown) => {
      const s = texto(v);
      return s ? unidades.get(s.toLowerCase()) ?? falha(`a unidade «${s}» não existe. Crie-a primeiro em Unidades de medida.`) : null;
    },
  };
}

function porLinha(linhas: LinhaArtigo[], fn: (l: LinhaArtigo) => void): ErroLista[] {
  const erros: ErroLista[] = [];
  for (const l of linhas) {
    try { fn(l); } catch (e) {
      if (!(e instanceof ErroLinha)) throw e;
      erros.push({ linha: l.linha, erro: e.message.charAt(0).toUpperCase() + e.message.slice(1) });
    }
  }
  return erros;
}

/** Lista geral: a referência decide se é artigo novo ou existente. Uma célula vazia nunca apaga o que já está na app. */
export function planoGeral(linhas: LinhaArtigo[], existentes: ArtigoBase[], tabelas: Tabelas) {
  const atuais = new Map(existentes.map((a) => [chaveRef(a.referencia), a]));
  const vistos = new Set<string>();
  const ler = leitores(tabelas);
  const novos: ArtigoBase[] = [], alterados: ArtigoBase[] = [];
  let iguais = 0;
  const erros = porLinha(linhas, (l) => {
    const referencia = curto(l.referencia, "Referência", 50) ?? falha("falta a referência.");
    const k = chaveRef(referencia);
    if (vistos.has(k)) falha(`a referência ${referencia} está repetida no ficheiro.`);
    vistos.add(k);
    const a = atuais.get(k);
    const r: ArtigoBase = {
      referencia: a?.referencia ?? referencia,
      designacao: curto(l.designacao, "Designação", 300) ?? a?.designacao ?? falha("artigo novo sem designação."),
      familia_codigo: ler.familia(l.familia) ?? a?.familia_codigo ?? null,
      unidade: ler.unidade(l.unidade) ?? a?.unidade ?? "un",
      marca: curto(l.marca, "Marca", 100) ?? a?.marca ?? null,
      preco_custo: valor(l.preco_custo, "Preço de custo", 1_000_000, 4) ?? a?.preco_custo ?? null,
      preco1: valor(l.preco1, "Preço 1", 1_000_000, 4) ?? a?.preco1 ?? null,
      preco2: valor(l.preco2, "Preço 2", 1_000_000, 4) ?? a?.preco2 ?? null,
      preco3: valor(l.preco3, "Preço 3", 1_000_000, 4) ?? a?.preco3 ?? null,
      visivel_app: escolha(l.visivel, "Nas requisições", ["sim", "visivel", "true", "s", "1"], ["nao", "escondido", "false", "n", "0"]) ?? a?.visivel_app ?? true,
      ativo: escolha(l.estado, "Estado", ["ativo", "sim", "true", "s", "1"], ["inativo", "nao", "false", "n", "0"]) ?? a?.ativo ?? true,
    };
    if (!a) novos.push(r);
    else if ((Object.keys(r) as (keyof ArtigoBase)[]).some((c) => r[c] !== a[c])) alterados.push(r);
    else iguais++;
  });
  return { novos, alterados, iguais, erros };
}

export type PrecoBase = { referencia_fornecedor: string | null; preco: number; desconto_pct: number };
export type PrecoAtual = PrecoBase & { referencia: string };
export type PrecoLido = PrecoBase & { referencia: string; mudou_preco: boolean };

/**
 * Lista de um fornecedor. Procura o artigo pela referência da H2P e, se não a encontrar, pela do fornecedor.
 * Num artigo que já existe só mexe no preço deste fornecedor; o que não existir é criado na lista geral.
 */
export function planoFornecedor(linhas: LinhaArtigo[], existentes: { referencia: string }[], precos: PrecoAtual[], tabelas: Tabelas, familiaNovos: string | null, podeCriar = true) {
  const atuais = new Map(existentes.map((a) => [chaveRef(a.referencia), a.referencia]));
  const porRef = new Map(precos.map((p) => [chaveRef(p.referencia), p]));
  const porForn = new Map<string, string | null>(); // null = a mesma referência do fornecedor em mais do que um artigo
  for (const p of precos) if (p.referencia_fornecedor) porForn.set(chaveRef(p.referencia_fornecedor), porForn.has(chaveRef(p.referencia_fornecedor)) ? null : p.referencia);
  const vistos = new Set<string>();
  const ler = leitores(tabelas);
  const artigos: ArtigoBase[] = [], novos: PrecoLido[] = [], alterados: PrecoLido[] = [];
  let iguais = 0, semPreco = 0;
  const erros = porLinha(linhas, (l) => {
    const daH2P = curto(l.referencia, "Referência H2P", 50), doForn = curto(l.referencia_fornecedor, "Referência do fornecedor", 50);
    const alvo = daH2P ?? doForn ?? falha("falta a referência.");
    let ref = daH2P ? atuais.get(chaveRef(daH2P)) : undefined;
    // Quem usa o Excel do próprio fornecedor pode trazer a referência dele na coluna Referência.
    for (const x of [doForn, daH2P]) {
      if (ref || !x || (x === doForn && daH2P)) continue;
      const achado = porForn.get(chaveRef(x));
      if (achado === null) falha(`a referência ${x} do fornecedor está em mais do que um artigo. Preencha a Referência H2P.`);
      ref = achado ?? undefined;
    }
    const outro = !ref && daH2P && doForn ? porForn.get(chaveRef(doForn)) : undefined;
    if (outro) falha(`a referência ${doForn} do fornecedor já está no artigo ${outro}, e não existe nenhum artigo ${daH2P}.`);
    const preco = valor(l.preco, "Preço", 1_000_000, 4) || null; // 0 € = sem preço
    const desconto = valor(l.desconto, "Desconto", 100, 2);
    const p = ref ? porRef.get(chaveRef(ref)) : undefined;
    if (!preco && !p) { semPreco++; return; }
    if (!ref && atuais.has(chaveRef(alvo))) falha(`a referência ${alvo} já é de outro artigo da H2P. Preencha a Referência H2P.`);
    const k = chaveRef(ref ?? alvo);
    if (vistos.has(k)) falha(`o artigo ${ref ?? alvo} está repetido no ficheiro.`);
    if (!ref) {
      if (!podeCriar) falha(`o artigo ${alvo} não existe e não tem permissão para criar artigos.`);
      artigos.push({
        referencia: alvo, designacao: curto(l.designacao, "Designação", 300) ?? falha("artigo novo sem designação."),
        familia_codigo: ler.familia(l.familia) ?? familiaNovos ?? falha("artigo novo sem família."), unidade: ler.unidade(l.unidade) ?? "un",
        marca: null, preco_custo: null, preco1: null, preco2: null, preco3: null, visivel_app: true, ativo: true,
      });
    }
    vistos.add(k);
    const r: PrecoLido = {
      referencia: ref ?? alvo, referencia_fornecedor: doForn ?? p?.referencia_fornecedor ?? null,
      preco: preco ?? p!.preco, desconto_pct: desconto ?? p?.desconto_pct ?? 0, mudou_preco: true,
    };
    r.mudou_preco = !p || r.preco !== p.preco || r.desconto_pct !== p.desconto_pct;
    if (!p) novos.push(r);
    else if (r.mudou_preco || r.referencia_fornecedor !== p.referencia_fornecedor) alterados.push(r);
    else iguais++;
  });
  return { artigos, novos, alterados, iguais, semPreco, erros };
}

export const precoLiquido = (p: { preco: number; desconto_pct: number }) => Math.round(p.preco * (1 - p.desconto_pct / 100) * 10000) / 10000;
