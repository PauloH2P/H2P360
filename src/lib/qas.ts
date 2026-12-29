import { nomeComparavel } from "@/lib/documentos";

// Documentos de obras, empresas e trabalhadores: reconhecer de quem é um ficheiro e que documento é. Sem acesso à BD nem à rede.

export type EntidadeDoc = "obra" | "subempreiteiro" | "trabalhador";
export type DonoDoc = { entidade: EntidadeDoc; id: string; nome: string; nif?: string | null };
type Tipo = { codigo: string; aplica_a: string };

/** O Vercel recusa pedidos acima de 4,5 MB. */
export const MAX_BYTES_QAS = 4 * 1024 * 1024;
export const MAX_FICHEIROS_QAS = 50;
export const EXTENSOES_QAS = ".pdf,.jpg,.jpeg,.png,.webp,.docx,.xlsx";
export const eLegivel = (nome: string) => /\.(pdf|jpe?g|png|webp)$/i.test(nome);

/** Palavras de um texto, sem acentos, "_" nem maiúsculas; "LucasMetzner" conta como duas. */
export const palavras = (t: string): string[] =>
  t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

// Do mais específico para o mais geral: vale o primeiro que acertar.
const PISTAS: [string, RegExp][] = [
  ["certidao_permanente", /certidao permanente/],
  ["seguro_obra", /(seguro|apolice) (da |de )?obra/],
  ["seguro_rc", /responsabilidade civil|seguro rc/],
  ["seguro_at", /acidentes (de )?trabalho|(seguro|apolice) (de )?at\b/],
  ["nd_seg_social", /(nao divida|certidao|declaracao|contributiva).*(seg(uranca)? social|\bss\b)/],
  ["nd_financas", /(nao divida|certidao|declaracao).*(financas|\bat\b)|situacao tributaria/],
  ["folha_ss", /folha.*remuneracoes|declaracao.*remuneracoes|\bdmr\b/],
  ["ficha_epi", /\bepis?\b/],
  ["ficha_aptidao", /aptidao|\bfam\b/],
  ["comunicacao_previa", /comunicacao previa/],
  ["pss", /\bd?pss\b|plano (de )?seguranca/],
  ["formacao_sst", /formacao|acolhimento/],
  ["titulo_residencia", /residencia|\bar\b/],
  ["passaporte", /passaporte/],
  ["cartao_cidadao", /\bcc\b|cartao (de )?cidadao/],
  ["certificado_profissional", /carteira profissional|certificado profissional|\bcap\b/],
  ["alvara", /alvara|\bimpic\b/],
  ["licenca", /licenca/],
  ["contrato", /contrato|adjudicacao/],
];

/** Pessoa com esse nome: igual, ou todas as palavras de um nome (2 ou mais) dentro do outro. Só se houver uma. */
export function acharPorNome<T extends { nome: string }>(lista: readonly T[], nome: string | null): T | null {
  if (!nome) return null;
  const alvo = palavras(nome);
  const junto = nomeComparavel(alvo.join(" ")).replace(/ /g, "");
  if (junto.length < 2) return null;
  const iguais = lista.filter((x) => nomeComparavel(palavras(x.nome).join(" ")).replace(/ /g, "") === junto);
  if (iguais.length) return iguais.length === 1 ? iguais[0] : null;
  const dentro = (a: string[], b: string[]) => a.filter((p) => p.length > 2).length >= 2 && a.every((p) => b.includes(p));
  const parecidos = lista.filter((x) => { const p = palavras(x.nome); return dentro(p, alvo) || dentro(alvo, p); });
  return parecidos.length === 1 ? parecidos[0] : null;
}

/** Pasta de uma empresa ou pessoa: as pastas podem ter número à frente ("026_Francisco_Fernandes"). */
export const acharPasta = (pastas: readonly string[], nome: string): string | null =>
  acharPorNome(pastas.map((p) => ({ nome: p.replace(/^\d+[\s._-]+/, ""), pasta: p })), nome)?.pasta ?? null;

/** Procura no nome do ficheiro o tipo de documento e de quem é (ex.: "EPI_Lucas_Metzner.pdf"). */
export function sugerirPorFicheiro<D extends DonoDoc>(ficheiro: string, donos: readonly D[], tipos: readonly Tipo[]): { dono: D | null; tipo: string | null } {
  const p = palavras(ficheiro.replace(/\.[a-z0-9]+$/i, ""));
  const texto = p.join(" ");
  const entidades = new Set(donos.map((d) => d.entidade));
  const possiveis = tipos.filter((t) => entidades.has(t.aplica_a as EntidadeDoc));
  const cod = PISTAS.find(([c, r]) => r.test(texto) && possiveis.some((t) => t.codigo === c))?.[0] ?? null;
  const ent = cod && possiveis.find((t) => t.codigo === cod)?.aplica_a;
  const candidatos = ent ? donos.filter((d) => d.entidade === ent) : donos;
  if (candidatos.length === 1 && donos.length === 1) return { dono: candidatos[0], tipo: cod };

  // Pessoas: o maior número de palavras do nome no ficheiro (pelo menos 2, sem empates).
  const pontos = candidatos.filter((d) => d.entidade === "trabalhador")
    .map((d) => ({ d, n: new Set(palavras(d.nome).filter((x) => x.length > 2 && p.includes(x))).size })).filter((x) => x.n >= 2).sort((a, b) => b.n - a.n);
  if (pontos.length && pontos[0].n !== pontos[1]?.n) return { dono: pontos[0].d, tipo: cod };
  const junto = p.join("");
  const outros = candidatos.filter((d) => {
    if (d.entidade === "obra") return new RegExp(`${palavras(d.nome.split(" · ")[0]).join("")}(?!\\d)`).test(junto);
    if (d.entidade !== "subempreiteiro") return false;
    const c = nomeComparavel(palavras(d.nome).join(" ")).replace(/ /g, "");
    return c.length >= 5 && junto.includes(c);
  });
  return { dono: outros.length === 1 ? outros[0] : null, tipo: cod };
}

/** Nome de ficheiro ou pasta aceite pelo SharePoint. */
export const nomeSeguro = (t: string, max = 120) => {
  const limpo = t.replace(/["*:<>?/\\|#%\u0000-\u001f]/g, "-").replace(/\s+/g, " ").trim();
  const ext = limpo.match(/\.[a-z0-9]{1,5}$/i)?.[0] ?? "";
  return (limpo.slice(0, limpo.length - ext.length).slice(0, max - ext.length) + ext).replace(/^[. ~]+|[. ]+$/g, "") || "sem nome";
};

// ---------- Dados do documento que preenchem a ficha do trabalhador ----------

export const CAMPOS_LIDOS = {
  nif: "NIF", niss: "N.º Segurança Social", num_utente: "N.º utente", data_nascimento: "Data de nascimento", nacionalidade: "Nacionalidade",
  cc_numero: "Cartão de cidadão", cc_validade: "Cartão de cidadão expira a", passaporte_numero: "Passaporte", passaporte_validade: "Passaporte expira a",
  tr_numero: "Título de residência", tr_validade: "Título de residência expira a", morada: "Morada", codigo_postal: "Código postal", localidade: "Localidade",
  telefone: "Telemóvel", email_pessoal: "Email pessoal", categoria: "Categoria profissional", data_admissao: "Data de admissão", iban: "IBAN",
} as const;
export type CampoLido = keyof typeof CAMPOS_LIDOS;
export type DadoFicha = { campo: CampoLido; valor: string; atual: string | null; sugerido: boolean };
export const eDataLida = (c: string) => c.startsWith("data_") || c.endsWith("_validade");
