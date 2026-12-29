import correcoes from "./correcoes-familias.json";
import { expressao } from "./expressao";

// Sigla (família) de cada artigo de um mapa de quantidades. São as regras da equipa de orçamentação, passadas da skill
// "orcamento-h2p" (mqt_para_orc.ps1 e correcoes_familias.tsv, v4 de 22/12/2026) pela mesma ordem: ganha a primeira que servir.
// Sem regra devolve "??", para uma pessoa decidir.

export type Contexto = {
  /** Título de cada capítulo ou secção, pelo código normalizado. */
  titulos: ReadonlyMap<string, string>;
  /** Último título de topo sem número ("F | ITED - INFRAESTRUTURAS…"). */
  topo: string;
};

const tem = (t: string, padrao: string) => expressao(padrao).test(t);
/** Distingue maiúsculas de minúsculas. */
const temC = (t: string, padrao: string) => expressao(padrao, false).test(t);
export const l1 = (t: string) => t.split(/\r?\n/)[0];

/** Serviços que vão para IE: telas finais, assessorias, ensaios, vistorias, licenças, certificação. */
const SERVICOS_IE = String.raw`telas\s+finais|^[-.\s]*((execu..o|realiza..o|elabora..o|presta..o)\s+d[eoa]s?\s+)?(ensaios?|testes?|vistorias?|assessorias?|apoio\s+t.cnico|assist.ncia\s+t.cnica|licen[cç]as?|licenciamento|certifica..o|inspe..o)\b`;

/** Correções que a equipa registou em obras anteriores: valem antes das regras. "(vazio)" = sem sigla. */
function correcao(d1: string, contexto: string): string | null {
  const c = correcoes.find(([padrao, ctx]) => tem(d1, padrao) && (!ctx || tem(contexto, ctx)));
  return c ? c[2] : null;
}

/** Objeto de uma descrição em frase: "Fornecimento e colocação em serviço de cabo …" → "cabo …". */
const objeto = (t: string) => expressao(String.raw`^(Fornecimento|Montagem)\b[^.]{0,80}?\bde\s+(o |a |um |uma )?(?<o>.+)$`).exec(t)?.groups?.o ?? "";

/** Material do título mais próximo quando é uma frase: "Fornecimento e montagem…, de tubagem do tipo VD LH" → TU. Vale o primeiro da frase. */
function materialDoCabecalho(anc: readonly string[]): string {
  if (!anc.length) return "";
  const h = l1(anc[0]).trim();
  if (tem(h, "^Abrir vala")) return "TC";
  if (tem(h, String.raw`^Cablagem\b`)) return "CA";
  if (!tem(h, String.raw`^Fornecimento\b`)) return "";
  const m = expressao(String.raw`\bde (?<m>tubagem|tubos?\b|cabos?\b|chicotes de cabo|caixas? (de (deriva|aparelhagem|passagem|pavimento)|salientes)|esteiras?\b|calhas?\b)`, false).exec(h)?.groups?.m;
  if (!m) return "";
  return /^tub/.test(m) ? "TU" : /^(cabo|chicote)/.test(m) ? "CA" : /^caixa/.test(m) ? "CX" : "CC";
}

const ESPECIALIDADE = "INSTALA|TELECOMUNICA|ITED|ITUR|SEGURAN|INC.NDIO|SCIE|AUTOMA|GEST.O T|ESTALEIRO|DIVERSOS|AVAC|ELECTROMEC|ELETROMEC|HIDR";
const MISTO = "EL.C?TRICAS E TELECOMUNICA";

/**
 * @param code código normalizado do artigo
 * @param d1 primeira linha da descrição
 * @param anc títulos acima do artigo, do mais próximo para o capítulo
 */
export function familiaDe(code: string, d1: string, un: string, anc: readonly string[], ctx: Contexto): string {
  const hdr = (c: string) => ctx.titulos.get(c.toUpperCase()) ?? "";
  if (!code || tem(code, "^(OM|EO|TM)$")) return "OU";
  const parts = code.split(".");
  let chapter = hdr(parts[0]);
  const h2 = parts.length >= 2 ? hdr(`${parts[0]}.${parts[1]}`) : "";
  let section = h2;
  // Mapas por fases ou blocos ("2 FASE I" > "2.7 INSTALAÇÕES ELÉTRICAS" > "2.7.5 Iluminação"): a especialidade está no 2.º nível
  if (!tem(chapter, ESPECIALIDADE) && parts.length >= 3 && tem(h2, ESPECIALIDADE) && temC(h2, "^[A-ZÇÃÕÁÉÍÓÚÂÊ]{5,}")) {
    chapter = h2;
    let k = 2;
    section = hdr(parts.slice(0, k + 1).join("."));
    while (tem(section, String.raw`^Piso\b`) && k + 1 < parts.length - 1) { k++; section = hdr(parts.slice(0, k + 1).join(".")); }
  }
  // Capítulo-letra de topo com numeração que recomeça em 1: só o título de topo diz que é Telecomunicações
  if (!tem(chapter, "TELECOMUNICA|ITED|ITUR") && tem(ctx.topo, String.raw`TELECOMUNICA|\bITED\b|\bITUR\b`)) chapter = ctx.topo;
  let path = anc.map(l1).join(" | ");
  // Capítulo misto "INSTALAÇÕES ELÉTRICAS E TELECOMUNICAÇÕES": a regra do ITED só vale nas secções de telecomunicações
  if (tem(chapter, "TELECOMUNICA") && tem(chapter, "EL.C?TRIC")) {
    path = anc.map(l1).filter((h) => !tem(h, MISTO)).join(" | ");
    chapter = tem(path, String.raw`REDE ESTRUTURADA|TELECOMUNICA|\bITED\b|\bITUR\b|\bANTENAS\b|TOMADAS (RJ45|COAXIAIS|FIBRA)|\bATI\.|LIGA..O DE FIBRA`) ? "TELECOMUNICAÇÕES" : "INSTALAÇÕES ELÉTRICAS";
    // Secção = o título de sistema mais alto, saltando edifícios, frações e zonas
    const sistemas = anc.map((h) => l1(h).trim())
      .filter((h) => temC(h, "^[A-ZÇÃÕÁÉÍÓÚÂÊ]") && !tem(h, String.raw`${MISTO}|^(NAVE|FRA..O|ADMINISTRATIVO|ZONAS T.CNICAS|PORTARIA|CASA DAS M.QUINAS|EXTERIORES|FA\.\d)`));
    if (sistemas.length) section = sistemas[sistemas.length - 1];
    if (tem(section, "DETE..O DE INC")) chapter = `SEGURANÇA - ${section}`;
  }
  const cf = correcao(d1, `${chapter} | ${section} | ${path} | ${ctx.topo}`);
  if (cf) return cf === "(vazio)" ? "" : cf;
  if (!tem(chapter, "TELECOMUNICA|ITED|ITUR") && tem(d1, SERVICOS_IE)) return "IE";
  if (tem(chapter, `^ESTALEIRO`) || tem(section, `^ESTALEIRO`)) return "ET";
  // capítulos de outras especialidades (arquitetura, estruturas…) -> OU
  if (tem(`${chapter}|${hdr(parts[0])}|${ctx.topo}`, String.raw`(^|\|)(ARQUITECT|ESTRUTUR|FUNDA|ACABAMENT|CONSTRU)`)) return "OU";
  const obj = objeto(d1);
  const aobj = anc.map((h) => objeto(l1(h).trim())).find(Boolean) ?? "";
  if (tem(chapter, `TELECOMUNICA|ITED|ITUR`)) {
    if (tem(d1, `^Abertura`)) return "TC"; // valas
    if (tem(d1, `^(Esteira|Calha|Caminhos? de cabos)`) || tem(obj, String.raw`^(esteiras?|calhas?|caminhos? de cabos)\b`)) return "CC";
    if (tem(d1, String.raw`^Tubo\b`) || tem(obj, String.raw`^tubos?\b`)) return "TU";
    // caixas do ITED (aparelhagem, passagem, I1, CVM/câmaras de visita) -> CX
    if (tem(d1, String.raw`^\W*(\d+ - )?(Execu..o de )?(Caixas?\b|CVM\b|C.maras? de visita|I\d \(caixa)`) || tem(obj, String.raw`^(caixas?|CVM|c.maras? de visita)\b`)) return "CX";
    for (const h of anc) {
      const h1 = l1(h).trim();
      if (tem(h1, String.raw`^(Tubage[mn]s?|Tubos?)\b`)) return "TU";
      if (tem(h1, String.raw`^Caixas?\b`)) return "CX";
      if (tem(h1, String.raw`^(Esteiras?|Caminhos? de cabos|Calhas?|Calha t.cnica)\b`)) return "CC";
    }
    if (tem(section, `^CAMINHOS? DE CABOS`)) return "CC";
    // cabeçalho em frase "Fornecimento e montagem, incluíndo abertura de roços, de tubagem do tipo VD LH…" > "20"
    const hm = materialDoCabecalho(anc);
    if (hm === "TU" || hm === "CC") return hm;
    if (tem(d1, `^Abrir vala`) || hm === "TC") return "TC";
    return "RE";
  }
  // 1) Infraestrutura por material, nos restantes capítulos
  // pára-raios: cabo ISO DC/ISOBP, cabo de teste IONIFLASH, caixa de visita da terra -> TP
  if (tem(section, `TERRAS|P.RA.RAIOS`) && tem(d1, `ISO ?(BP|DC)|IONIFLASH|^Caixa de visita`)) return "TP";
  // designação de cabo no início da descrição prevalece sobre o título ("JY(ST)Y 2x2x0,8" debaixo de "Tubagem"; "4x RV-K kV 1x120")
  if (tem(d1, String.raw`^-?\s*(\d+\s*x\s*)?(XG|XV|L?XZ1|LXV|H07|H05|H1Z2Z2|H1XV|H1XG|H1NXH1|JY|J-Y|LiYCY|LiYCT|RZ1|RV|EIB Y|UTP)\b|^.LFLEX|^Olflex`)) return "CA";
  // cabeçalho em frase com o material no fim: "Fornecimento e montagem, incluíndo abertura e fecho de roços…, de tubagem do tipo VD LH, nos
  // diâmetros indicados:" > "32"; "… de caixas de derivação…" > "Estanques"; "… de esteira metálica…" > "60x200mm"
  const hm = materialDoCabecalho(anc);
  if (hm) return hm;
  if (anc.length && tem(l1(anc[0]), `de kits? de emerg.ncia`)) return "ILS";
  if (tem(d1, String.raw`^Abertura\b.{0,60}\bvalas?\b`)) return "TC"; // "Abertura, preparação de fundo e fecho de valas"
  // botoneira manual do SADI é equipamento do sistema, não aparelhagem
  if (tem(chapter, `SEGURAN|INC.NDIO|SCIE`) && tem(section, `DETE?C..O DE INC|SADI`) && tem(obj, `^botoneira`)) return "SIN";
  if (obj) {
    if (tem(obj, String.raw`^(cabos?|condutor(es)?)\b`)) return "CA";
    if (tem(obj, String.raw`^tubos?\b`)) return "TU";
    if (tem(obj, String.raw`^(caminhos? de cabos|esteiras?|calhas?)\b`)) return "CC";
    if (tem(obj, `^caixas? de visita`)) return "TC";
    if (tem(obj, String.raw`^caixas?\b`)) return "CX";
    if (tem(obj, String.raw`^(tomadas?|interruptor|comutador|bot.o de press|(conjunto de )?botoneira|coluna vertical equipada com \d+ tomadas)`)) return "AP";
  }
  for (const h of anc) {
    const h1 = l1(h).trim();
    if (tem(h1, String.raw`^(Tubage[mn]s?|Tubos?)\b`)) return "TU";
    if (tem(h1, String.raw`^(Cabos?|Condutor(es)?)\b`)) return "CA";
    if (tem(h1, String.raw`^(Esteiras?|Caminhos? de cabos|Calhas?|Calha t.cnica)\b`)) return "CC";
    if (tem(h1, String.raw`^Caixas\b`)) { if (tem(d1, String.raw`^(\S+\s*-\s*)?Caixa`) && !tem(d1, `Portinhola`)) return "CX"; else break; }
  }
  if (tem(section, `^CAMINHOS? DE CABOS`)) return "CC";
  if (tem(d1, String.raw`^(Tubo|Tubagem)\b`)) return "TU"; // "Tubagem do tipo Corrugado Ø90"
  if (tem(d1, String.raw`^(Cabo|Condutor)\b`) && un === "MT") return "CA";
  if (tem(d1, String.raw`^BAE\b`)) return "ILS";
  if (tem(d1, `^Caixa (de )?contador`)) return "QE";
  // Descrições curtas só com a designação (MQT CANDYXLS: "XG 3G2,5", ". VD20 JSL", "PEAD Ø110mm", "Caminho de Cabos - 100x50")
  if (tem(d1, `^Abertura e (Tapamento|reposi)`)) return "TC"; // valas
  if (tem(d1, `^(Caminhos? de cabos|Esteira|Calha)`)) return "CC";
  if (tem(d1, String.raw`^-?\s*(Cabo|XG|XV|XZ1|H07|H05|H1Z2Z2|H1XV|JY|J-Y|LiYCY|RZ1|FVV|VV)\b`)) return "CA";
  if (tem(d1, String.raw`^[.\s]*(VD|VRM|ERM|ERFE|PEAD|ERM/Isogris|\(ERM)`)) return "TU";
  if (tem(d1, String.raw`^(Quadro|QAC\b|Caixa Portinhola|Portinhola)`)) return "QE";
  if (tem(d1, `^(Caixa|Deriva..o)`) && !tem(section, `^Lumin`)) return "CX"; // "CAIXA SALIENTE T32 D80 35W" em Luminárias = corpo de luminária
  if (tem(d1, `^Liga..es de terra|^Rede de Terras|^Execu..o de terra`)) return "TP";
  if (tem(d1, `^Inversor`) && tem(`${section} ${path}`, `FOTOVOLT`)) return "PF";
  if (tem(d1, `^(Tomada|Interruptor|Comutador|Inversor|Bot.o de press|Detec?tor de movimento|Comando de estor|Sensor de (movimento|arm.rio))`)) return "AP";
  const near = l1(anc[0] ?? "").trim();
  if (tem(chapter, `SEGURAN|INC.NDIO|SCIE`) && !tem(chapter, `^INSTALA..ES (DE EQUIPAMENTOS )?EL`)) { // "INSTALAÇÕES DE EQUIPAMENTOS ELÉTRICOS Execução de rede eléctrica e segurança" é IE
    if (tem(`${near} | ${path}`, `[Ee]xtintor`)) return "SE"; // "Equipamentos de 1ª intervenção" > "Fornecimento e instalação de extintor"
    if (tem(section, `MEDIDAS PASSIVAS|SINAL.TICA|SINALIZA..O DE SEGURAN|EXTIN..O|EXTINTOR`)) { // "EXTINÇÃO PORTÁTIL" > "Fornecimento e colocação de extintor…"
      if (tem(`${near} | ${path}`, `Sinal|Sinais|Meios de Extin|Extintor|Extin..o (contra|port)`) || tem(d1, `^(Extintor|Sinal|Marca..o de caminhos)`) || tem(obj, `^(extintor|sinaliza)`) || tem(d1, String.raw`^Fornecimento[^.]{0,40}\bextintor`)) return "SE"; else return "OU";
    }
    if (tem(d1, `selage|obtura|corta.fogo`)) return "OU";
    if (tem(section, `DIVERSOS`)) return "SS";
    if (tem(d1, `mon.xido de carbono|atmosfera perigosa`)) return "SMC"; // central/detetores de CO dentro do SADI
    if (tem(section, `DESENFUMAGEM|DETE?C..O DE INC|DETE?.{1,2}O E ALARME|SADI|INC.NDIO`)) return "SIN";
    if (tem(section, `ILUMINA`)) return "ILS";
    if (tem(section, `RESIST.NCIA AO FOGO`)) return "OU";
    if (tem(section, `ASCENSOR`)) return "SE";
    if (tem(section, `KNX|GEST.O T.CNICA|DOM.TICA`)) return "GT";
    if (tem(section, String.raw`^SOM\b|SONORIZA`)) return "SV";
    if (tem(section, String.raw`MON.XIDO|\bCO\b`)) return "SMC";
    if (tem(section, `VIDEOVIGIL|CCTV`)) return "SCT";
    if (tem(section, `INTRUS|ALARMES T.CNICOS|ALARME`)) return "SIT";
    if (tem(section, `CONTROLO DE ACESSO`)) return "SCA";
    if (tem(section, `EXTIN..O AUTOM`)) return "SEX";
    return "SS";
  }
  // 4) Instalações elétricas (e restantes capítulos)
  if (tem(chapter, `AUTOMA|GEST.O T`)) { if (tem(d1, `^Quadros`)) return "QE"; return "GT"; }
  // subgrupos sem código: "Quadros Elétricos de Baixa Tensão" > "- Q.E.S.T.", "- UPS…", "- Grupo electrogéneo…"
  if (tem(near, `^Quadros`)) {
    if (tem(d1, `^UPS`)) return "UP";
    if (tem(d1, String.raw`Bateria Compensa|^B\.C\.F\.P`)) return "BC";
    if (tem(d1, `^Grupo (electr|eletr|gerador)|Escape`)) return "GG";
    return "QE";
  }
  if (tem(near, `KNX`)) return "GT";
  if (tem(near, `^Blocos Aut`) || tem(section, `SINALIZA..O DE SA`)) return "ILS";
  if (tem(section, `CHAMADA`)) return "SS";
  if (tem(section, `DETE?.{1,2}O (AUTOM.TICA )?DE INC`)) return "SIN";
  // equipamento pelo objeto da frase (do artigo, senão do título acima)
  const o = obj || d1;
  if (tem(o, `^posto de transforma`)) return "PT";
  if (tem(o, `^bateria de condensadores`)) return "BC";
  if (tem(o, `^grupo (electr|eletr|gerador)`)) return "GG";
  if (tem(o, `^transformador de isolamento`)) return "TI";
  if (tem(o, String.raw`^(Quadro|QGBT)\b`)) return "QE";
  if (tem(o, `^(Liga..es equipotenciais|rede de terras|P.ra.Raios)`)) return "TP";
  if (tem(o, `^lumin.ria de (emerg|seguran)|^bloco aut`)) return "ILS";
  if (tem(o, `^(multicaptor|painel (de )?comando|sistema de controlo de ilumina)`)) return "GT";
  if (tem(o, `^(detec?tor de movimento|interruptor)`)) return "AP";
  if (tem(o, String.raw`^(central|sistema)\s.*fotovolt`)) return "PF";
  if (tem(o, `^sistema de videoporteiro`)) return "VP";
  if (tem(o, `^sistema de chamada`)) return "SS";
  if (!obj && aobj) {
    if (tem(aobj, String.raw`^(Quadro|QGBT)\b`)) return "QE";
    if (tem(aobj, `^rede de terras`)) return "TP";
    if (tem(aobj, String.raw`^lumin.rias?\b`)) { if (tem(d1, `coluna`)) return "ILE"; return "ILN"; }
  }
  if (tem(section, `TOMADAS`)) return "AP";
  if (tem(section, `ARRANJOS EXTERIORES`)) { // sub-secções do exterior: Colunas/Luminárias -> ILE; Fotovoltaico -> PF; Descargas atmosféricas -> TP; Postos de transformação -> PT
    if (tem(path, `FOTOVOLT`)) return "PF";
    if (tem(path, `DESCARGAS ATMOSF|P.RA.RAIOS`)) return "TP";
    if (tem(path, `POSTOS? DE (SECCIONAMENTO|TRANSFORMA)`)) return "PT";
    if (tem(path, `Colunas|Lumin`)) return "ILE";
    return "OU";
  }
  if (tem(section, `emerg.ncia`) && tem(section, `Lumin`)) return "ILS";
  if (tem(section, `^Lumin`)) return "ILN";
  if (tem(section, `Equipotencializa`)) return "TP";
  if (tem(section, `Cortes gerais|Aparelhagem|^Equipamentos`)) return "AP";
  if (tem(section, `^Esteiras`)) return "CC";
  if (tem(section, `Caixas e quadro`)) return "QE";
  if (tem(section, `Rece[pç].{0,3}o de Obra|Garantia`)) return "OU";
  if (tem(section, `ILUMINA`)) {
    if (tem(near, `^Equipamentos`)) return "AP";
    if (tem(section, `SEGURAN|EMERG`)) return "ILS";
    if (tem(section, `EXTERIOR`) || tem(chapter, `PAISAG|EXTERIOR|ARRANJOS`)) return "ILE";
    return "ILN";
  }
  if (tem(section, `FOTOVOLT`)) return "PF";
  if (tem(section, `CARREGAMENTO|VE.CULOS`)) return "OU";
  if (tem(section, `TERRAS|P.RA.RAIOS`)) return "TP";
  if (tem(section, `DOM.TICA|GEST.O T.CNICA|KNX`)) return "GT";
  if (tem(section, `PORTEIRO|INTERCOMUNICA`)) return "VP";
  if (tem(section, String.raw`AUDIOVISU|\bSOM\b|SONORIZA`)) return "SV";
  if (tem(section, `QUADROS`)) return "QE";
  if (tem(section, String.raw`\bUPS\b|ININTERRUP`)) return "UP";
  if (tem(section, `GERADOR`)) return "GG";
  if (tem(section, `POSTO DE TRANSFORMA`)) return "PT";
  if (tem(section, `BATERIA`)) return "BC";
  if (tem(section, `REDE ESTRUTURADA|REDE DE DADOS`)) return "RE";
  if (tem(section, `DISTRIBUI|ENTRADA|BAIXA TENS|ALIMENTA`)) {
    if (tem(d1, `^(Portinhola|Quadro|Arm.rio)`)) return "QE";
    if (tem(d1, `^UPS`)) return "UP";
    return "AP";
  }
  if (tem(section, `DIVERSOS`) || tem(chapter, `^DIVERSOS|ELECTROMEC|ELETROMEC|AVAC|HIDR`)) return "OU";
  if (tem(chapter, `FOTOVOLT`)) return "PF"; // estrutura, contador, telegestão da UPAC
  return "??";
}
