"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { exigir, getSessao } from "@/lib/auth";
import { pode, podeTodos } from "@/lib/permissoes";
import { registarEvento } from "@/lib/seguranca/registo";
import { dentroDoLimite } from "@/lib/seguranca/limites";
import { ErroApp, mensagemErro } from "@/lib/dados/erros";
import { atribuirTrabalhador, atualizarObra, criarObra, juntarSubempreiteiro, obterObra, podeNaObra, retirarSubempreiteiro, retirarTrabalhador } from "@/lib/dados/obras";
import { apagarTrabalhoMaisBD, guardarTrabalhoMaisBD } from "@/lib/dados/trabalhos-mais";
import { atualizarEmpresa, criarEmpresa, obterEmpresa, podeNaEmpresa } from "@/lib/dados/empresas";
import { apagarDocumento, criarDocumento, eEntidade, guardarTipoBD, mudarAtivoBD, obterDocumento, tiposDocumento, type Entidade } from "@/lib/dados/documentos";
import { guardarFicheiroDocumento, sharepointConfigurado, type DestinoDocumento } from "@/lib/dados/sharepoint";
import { obterColaborador, podeAlterarFicha, preencherFichaBD } from "@/lib/dados/colaboradores";
import { tipoFicheiroQas } from "@/lib/leitura-ficheiro";
import { CAMPOS_LIDOS, MAX_BYTES_QAS, type CampoLido } from "@/lib/qas";
import { normalizarLido } from "@/lib/ficha-lida";
import { apagarRegisto, gravarFolhaObra, gravarRegisto, guardarFatoresBD, type NovoRegisto } from "@/lib/dados/horas";
import { CAMPOS_HORAS, ESTADOS_OBRA, ESTADOS_TM, TIPOS_REGISTO, camposDoDia, nifValido, totalHoras } from "@/lib/obras";
import { pastaOpc } from "@/lib/sharepoint";
import { dataOpc, decimalOpc, emailOpc, enumDe, lerForm, textoObrig, textoOpc, uuid, uuidOpc } from "@/lib/validacao";
import type { Resultado } from "./acoes";

async function limiteEscrita(colaboradorId: string): Promise<Resultado | null> {
  if (await dentroDoLimite(`escrita:${colaboradorId}`, 60, 60)) return null;
  await registarEvento("limite_excedido", "aviso", { colaboradorId, detalhe: { acao: "escrita" } });
  return { erro: "Demasiados pedidos seguidos. Aguarde um minuto." };
}

const limpar = (v: unknown) => (typeof v === "string" ? v.trim() : v);
const vazioNull = (v: unknown) => { const t = limpar(v); return t === "" || t === undefined ? null : t; };
const numero = (v: unknown) => { const s = String(v ?? "").replace(/\s/g, "").replace(",", "."); return s === "" ? null : Number(s); };

/** Valor em euros até 100 milhões, 2 casas decimais. */
const valorOpc = z.preprocess(numero, z.number({ error: "Valor inválido." }).min(0, "Não pode ser negativo.").max(100_000_000, "Valor demasiado alto.")
  .refine((n) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-6, "Use no máximo 2 casas decimais.").nullable());
const custoHoraOpc = z.preprocess(numero, z.number({ error: "Valor/hora inválido." }).min(0).max(1000, "Valor/hora demasiado alto.").nullable());
const nifOpc = z.preprocess((v) => { const t = vazioNull(v); return typeof t === "string" ? t.replace(/\s/g, "") : t; },
  z.string().refine(nifValido, "NIF inválido (9 dígitos com dígito de controlo).").nullable());
const linkOpc = z.preprocess(vazioNull, z.url({ protocol: /^https$/, error: "O link tem de começar por https://" }).max(2000).nullable());
const caixa = z.preprocess((v) => v === "on" || v === "1" || v === "sim", z.boolean());
const horasCampo = z.preprocess((v) => numero(v) ?? 0, z.number({ error: "Horas inválidas." }).min(0, "Horas negativas.").max(24, "Máximo 24 horas."));

// ---------- Obras ----------

const esquemaObra = z.object({
  id: uuidOpc,
  codigo: z.preprocess((v) => (typeof v === "string" ? v.trim().toUpperCase() : v),
    z.string().regex(/^[A-Z]{2}[0-9]{3,5}(\.[0-9]{1,2})?$/, "Código da obra inválido (ex.: IE117).")),
  nome: textoObrig(200, "O nome da obra é obrigatório."),
  estado: enumDe(Object.keys(ESTADOS_OBRA) as [string, ...string[]], "em_curso"),
  cliente_id: z.preprocess(vazioNull, z.guid("Escolha o cliente.")),
  dono_obra_id: uuidOpc,
  morada: textoOpc(300),
  localidade: textoObrig(100, "A localidade é obrigatória."),
  codigo_postal: z.preprocess((v) => (typeof v === "string" ? v.trim() : v) || null,
    z.string().regex(/^[0-9]{4}-[0-9]{3}$/, "Código postal: 0000-000.").nullable()),
  diretor_obra_id: z.preprocess(vazioNull, z.guid("Escolha o diretor de obra.")),
  encarregado_id: uuidOpc,
  data_adjudicacao: dataOpc, data_inicio: dataOpc, data_fim_prevista: dataOpc, data_fecho: dataOpc,
  valor_adjudicado: valorOpc,
  margem_prevista_pct: z.preprocess(numero, z.number({ error: "Margem inválida." }).min(-100).max(100, "Margem entre -100 e 100 %.").nullable()),
  pasta_sharepoint: pastaOpc,
  notas: textoOpc(4000),
}).refine((o) => o.estado !== "fechada" || o.data_fecho, { message: "Para fechar a obra indique a data de fecho." })
  .refine((o) => !o.data_inicio || !o.data_fim_prevista || o.data_fim_prevista >= o.data_inicio, { message: "O fim previsto é anterior ao início." });

export async function guardarObra(_: Resultado, fd: FormData): Promise<Resultado> {
  const editar = Boolean(fd.get("id"));
  const s = await exigir("obras", editar ? "editar" : "criar", editar ? "proprio" : "todos");
  const lim = await limiteEscrita(s.colaborador.id);
  if (lim) return lim;
  const v = lerForm(esquemaObra, fd);
  if (!v.ok) return { erro: v.erro };
  const { id, ...dados } = v.dados;
  let novo: string;
  try {
    if (id) {
      const o = await obterObra(id);
      if (!o || !podeNaObra(s, o, "editar")) return { erro: "Só pode alterar as obras em que é diretor de obra ou encarregado." };
      await atualizarObra(id, dados);
      revalidatePath(`/obras/${id}`);
      revalidatePath("/obras");
      return { ok: "Obra atualizada." };
    }
    novo = await criarObra(dados, s.colaborador.id);
  } catch (e) {
    return { erro: mensagemErro(e).replace("registo com esse valor", "obra com esse código") };
  }
  redirect(`/obras/${novo}`);
}

/** A atribuição faz-se em QAS > Empresas e vê-se nas fichas da obra, da empresa e do trabalhador. */
function revalidarEquipa() {
  for (const p of ["/obras", "/empresas", "/colaboradores"]) revalidatePath(p, "layout");
}

const esquemaSub = z.object({ obra_id: uuid, empresa_id: uuid, trabalhos: textoOpc(200), valor_contratado: valorOpc });

export async function juntarSubempreiteiroAcao(_: Resultado, fd: FormData): Promise<Resultado> {
  const s = await exigir("obras", "editar", "proprio");
  const lim = await limiteEscrita(s.colaborador.id);
  if (lim) return lim;
  const v = lerForm(esquemaSub, fd);
  if (!v.ok) return { erro: v.erro };
  const o = await obterObra(v.dados.obra_id);
  if (!o || !podeNaObra(s, o, "editar")) return { erro: "Sem permissão nesta obra." };
  try {
    // Quem não vê custos não vê nem altera o valor contratado.
    await juntarSubempreiteiro(o.id, v.dados.empresa_id, v.dados.trabalhos, podeTodos(s, "custos", "ver") ? v.dados.valor_contratado : undefined);
  } catch (e) {
    return { erro: mensagemErro(e) };
  }
  revalidarEquipa();
  return { ok: "Empresa atribuída à obra." };
}

export async function retirarSubempreiteiroAcao(_: Resultado, fd: FormData): Promise<Resultado> {
  const s = await exigir("obras", "editar", "proprio");
  const v = lerForm(z.object({ obra_id: uuid, empresa_id: uuid }), fd);
  if (!v.ok) return { erro: v.erro };
  const o = await obterObra(v.dados.obra_id);
  if (!o || !podeNaObra(s, o, "editar")) return { erro: "Sem permissão nesta obra." };
  await retirarSubempreiteiro(o.id, v.dados.empresa_id);
  revalidarEquipa();
  return { ok: "Retirado da obra." };
}

// ---------- Trabalhos a mais ----------

const esquemaTM = z.object({
  obra_id: uuid, id: uuidOpc, descricao: textoObrig(1000, "Descreva o trabalho a mais."),
  valor: decimalOpc(-100_000_000, 100_000_000, 2, "Valor").refine((v) => v !== null && v !== 0, "Indique o valor.").transform((v) => v!),
  data: dataOpc.refine((d) => d !== null, "Indique a data.").transform((d) => d!),
  estado: enumDe(Object.keys(ESTADOS_TM) as [string, ...string[]], "por_aprovar"), data_aprovacao: dataOpc, notas: textoOpc(2000),
});

async function naObra(fd: FormData, fn: (obraId: string, eu: string) => Promise<string>): Promise<Resultado> {
  const s = await exigir("obras", "editar", "proprio");
  const lim = await limiteEscrita(s.colaborador.id);
  if (lim) return lim;
  const id = uuid.safeParse(fd.get("obra_id"));
  const o = id.success ? await obterObra(id.data) : null;
  if (!o || !podeNaObra(s, o, "editar")) return { erro: "Sem permissão nesta obra." };
  let ok: string;
  try {
    ok = await fn(o.id, s.colaborador.id);
  } catch (e) {
    return { erro: mensagemErro(e) };
  }
  for (const c of [`/obras/${o.id}`, "/obras", "/custos", "/faturacao"]) revalidatePath(c);
  return { ok };
}

export async function guardarTrabalhoMais(_: Resultado, fd: FormData): Promise<Resultado> {
  const v = lerForm(esquemaTM, fd);
  if (!v.ok) return { erro: v.erro };
  const { obra_id: _o, id, ...d } = v.dados; // eslint-disable-line @typescript-eslint/no-unused-vars
  const data_aprovacao = d.estado === "aprovado" ? d.data_aprovacao ?? new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Lisbon" }) : null;
  return naObra(fd, async (obra, eu) => { await guardarTrabalhoMaisBD(obra, id, { ...d, data_aprovacao }, eu); return "Trabalho a mais guardado."; });
}

export async function apagarTrabalhoMais(_: Resultado, fd: FormData): Promise<Resultado> {
  const id = uuid.safeParse(fd.get("id"));
  if (!id.success) return { erro: "Trabalho a mais inválido." };
  return naObra(fd, async (obra) => { await apagarTrabalhoMaisBD(obra, id.data); return "Trabalho a mais apagado."; });
}

// ---------- Empresas ----------

const esquemaEmpresa = z.object({
  id: uuidOpc,
  nome: textoObrig(200, "O nome é obrigatório.").refine((n) => n.toLowerCase() !== "null", "Nome inválido."),
  nif: nifOpc,
  morada: textoOpc(300),
  codigo_postal: z.preprocess(vazioNull, z.string().regex(/^[0-9]{4}-[0-9]{3}$/, "Código postal no formato 0000-000.").nullable()),
  localidade: textoOpc(100),
  email: emailOpc,
  telefone: z.preprocess(vazioNull, z.string().max(30).regex(/^[0-9 +()-]*$/, "Telefone inválido.").nullable()),
  contacto: textoOpc(150),
  e_cliente: caixa, e_dono_obra: caixa, e_subempreiteiro: caixa,
  alvara: textoOpc(60),
  custo_hora: custoHoraOpc,
  ativa: z.preprocess((v) => v !== "nao", z.boolean()),
  notas: textoOpc(4000),
}).refine((e) => e.e_cliente || e.e_dono_obra || e.e_subempreiteiro, { message: "Escolha pelo menos um tipo: cliente, dono de obra ou subempreiteiro." })
  .refine((e) => !e.e_subempreiteiro || e.nif, { message: "O NIF é obrigatório nos subempreiteiros." });

export async function guardarEmpresa(_: Resultado, fd: FormData): Promise<Resultado> {
  const s = await getSessao();
  const lim = await limiteEscrita(s.colaborador.id);
  if (lim) return lim;
  const v = lerForm(esquemaEmpresa, fd);
  if (!v.ok) return { erro: v.erro };
  const { id, ...dados } = v.dados;
  const atual = id ? await obterEmpresa(id) : null;
  if (id && !atual) return { erro: "Empresa não encontrada." };
  // Conta o que a empresa já é e o que passa a ser: ninguém a tira nem a põe numa página que não pode alterar.
  if ((atual && !podeNaEmpresa(s, atual, "editar")) || !podeNaEmpresa(s, dados, id ? "editar" : "criar")) return { erro: "Sem permissão para este tipo de empresa." };
  let novo: string;
  try {
    if (id) {
      await atualizarEmpresa(id, dados);
      revalidatePath(`/empresas/${id}`);
      return { ok: "Empresa atualizada." };
    }
    novo = await criarEmpresa(dados, s.colaborador.id);
  } catch (e) {
    return { erro: mensagemErro(e).replace("registo com esse valor", "empresa com esse nome ou NIF") };
  }
  redirect(`/empresas/${novo}`);
}

// ---------- Trabalhadores na obra ----------

const esquemaObraTrab = z.object({ obra_id: uuid, colaborador_id: uuid, funcao: textoOpc(100) });

export async function atribuirTrabalhadorAcao(_: Resultado, fd: FormData): Promise<Resultado> {
  const s = await exigir("obras", "editar", "proprio");
  const lim = await limiteEscrita(s.colaborador.id);
  if (lim) return lim;
  const v = lerForm(esquemaObraTrab, fd);
  if (!v.ok) return { erro: v.erro };
  const o = await obterObra(v.dados.obra_id);
  if (!o || !podeNaObra(s, o, "editar")) return { erro: "Sem permissão nesta obra." };
  try {
    await atribuirTrabalhador(o.id, v.dados.colaborador_id, v.dados.funcao, s.colaborador.id);
  } catch (e) {
    return { erro: mensagemErro(e).replace("Já existe um registo com esse valor (duplicado).", "Esse trabalhador já está na obra.") };
  }
  revalidarEquipa();
  return { ok: "Trabalhador atribuído à obra." };
}

export async function retirarTrabalhadorAcao(_: Resultado, fd: FormData): Promise<Resultado> {
  const s = await exigir("obras", "editar", "proprio");
  const v = lerForm(z.object({ obra_id: uuid, colaborador_id: uuid }), fd);
  if (!v.ok) return { erro: v.erro };
  const o = await obterObra(v.dados.obra_id);
  if (!o || !podeNaObra(s, o, "editar")) return { erro: "Sem permissão nesta obra." };
  await retirarTrabalhador(o.id, v.dados.colaborador_id);
  revalidarEquipa();
  return { ok: "Retirado da obra." };
}

// ---------- Documentos ----------

const esquemaDocumento = z.object({
  tipo_codigo: z.string().regex(/^[a-z][a-z0-9_]{1,40}$/, "Escolha o tipo de documento."),
  entidade: z.string().refine(eEntidade, "Entidade inválida."),
  entidade_id: z.preprocess(vazioNull, z.guid("Escolha a quem pertence o documento.")),
  descricao: textoOpc(300),
  link: linkOpc,
  nome_ficheiro: textoOpc(255),
  data_emissao: dataOpc,
  data_validade: dataOpc,
  substituir: caixa,
  notas: textoOpc(2000),
}).refine((d) => !d.data_emissao || !d.data_validade || d.data_validade >= d.data_emissao, { message: "A validade é anterior à emissão." });

function revalidarDocumentos() {
  revalidatePath("/documentos");
  for (const p of ["/obras", "/empresas", "/colaboradores"]) revalidatePath(p, "layout");
}

/** Quem pode juntar documentos: módulo QAS a "todos"; o próprio trabalhador nos seus; quem edita a obra nos da obra. */
async function podeDocumento(s: Awaited<ReturnType<typeof exigir>>, ent: Entidade, id: string, acao: "criar" | "editar") {
  if (podeTodos(s, "qas", acao)) return true;
  if (ent === "trabalhador") return pode(s, "qas", acao, id);
  if (ent === "obra") { const o = await obterObra(id); return Boolean(o && podeNaObra(s, o, "editar")); }
  return false;
}

async function destinoDe(ent: Entidade, id: string): Promise<DestinoDocumento> {
  if (ent === "obra") {
    const o = await obterObra(id);
    if (!o) throw new ErroApp("Obra não encontrada.");
    return { entidade: ent, codigo: o.codigo, pasta: o.pasta_sharepoint };
  }
  if (ent === "subempreiteiro") {
    const e = await obterEmpresa(id);
    if (!e) throw new ErroApp("Empresa não encontrada.");
    if (e.e_propria) throw new ErroApp("Ainda não há uma pasta definida para os documentos da própria H2P. Registe-o com o link do ficheiro.");
    return { entidade: ent, empresa: e.nome };
  }
  const c = await obterColaborador(id);
  if (!c) throw new ErroApp("Trabalhador não encontrado.");
  return { entidade: ent, nome: c.nome, numero: c.num_mecanografico ?? null, empresa: c.empresa, propria: c.empresa_propria };
}

/** Dados do documento que a pessoa escolheu passar para a ficha do trabalhador (JSON { campo: valor }). */
async function preencherFicha(s: Awaited<ReturnType<typeof exigir>>, id: string, json: string): Promise<string> {
  try {
    const lido = z.record(z.string(), z.string().max(400)).parse(JSON.parse(json));
    const c = await obterColaborador(id);
    const pode = c && podeAlterarFicha(s, c);
    if (!pode) throw new ErroApp("não tem permissão para alterar esta ficha.");
    const campos: Partial<Record<CampoLido, string>> = {};
    for (const k of Object.keys(CAMPOS_LIDOS) as CampoLido[]) {
      if (lido[k] === undefined || (k === "iban" && pode !== "tudo")) continue;
      const valor = normalizarLido(k, lido[k]);
      if (valor) campos[k] = valor;
    }
    const n = Object.keys(campos).length;
    if (n) await preencherFichaBD(id, campos);
    return n ? ` Ficha atualizada (${n} ${n === 1 ? "campo" : "campos"}).` : "";
  } catch (e) {
    return ` A ficha não foi alterada: ${mensagemErro(e, "dados inválidos.").replace("registo com esse valor", "trabalhador com esse NIF nesta empresa")}`;
  }
}

export async function guardarDocumento(_: Resultado, fd: FormData): Promise<Resultado> {
  const s = await exigir("qas", "criar", "proprio");
  const lim = await limiteEscrita(s.colaborador.id);
  if (lim) return lim;
  const v = lerForm(esquemaDocumento, fd);
  if (!v.ok) return { erro: v.erro };
  const { substituir, ...lido } = v.dados;
  const d = { ...lido, entidade: lido.entidade as Entidade };
  let inativos = 0, aviso = "";
  // Com ficheiro, guarda-o primeiro no SharePoint: se falhar, nada fica registado e pode tentar-se outra vez.
  const f = fd.get("ficheiro");
  const ficheiro = f instanceof File && f.size ? f : null;
  if (ficheiro && ficheiro.size > MAX_BYTES_QAS) return { erro: "O ficheiro tem mais de 4 MB." };
  try {
    if (!(await podeDocumento(s, d.entidade, d.entidade_id, "criar"))) throw new ErroApp("Sem permissão para juntar documentos aqui.");
    const tipo = (await tiposDocumento()).find((t) => t.codigo === d.tipo_codigo);
    if (!tipo || tipo.aplica_a !== d.entidade) throw new ErroApp("Esse tipo de documento não se aplica aqui.");
    if (tipo.tem_validade && !d.data_validade) throw new ErroApp("Este documento tem validade: indique a data.");
    if (ficheiro) {
      if (!(await sharepointConfigurado())) throw new ErroApp("A ligação ao SharePoint não está configurada: o ficheiro não pode ser guardado.");
      const dados = Buffer.from(await ficheiro.arrayBuffer());
      const t = tipoFicheiroQas(dados, ficheiro.name);
      if ("erro" in t) throw new ErroApp(t.erro);
      const g = await guardarFicheiroDocumento(await destinoDe(d.entidade, d.entidade_id), { nome: ficheiro.name, mime: t.mime, dados });
      d.link = g.link; d.nome_ficheiro = g.nome.slice(0, 255);
    }
    inativos = await criarDocumento(d, s.colaborador.id, substituir);
  } catch (e) {
    return { erro: mensagemErro(e) };
  }
  const ficha = fd.get("ficha");
  if (d.entidade === "trabalhador" && typeof ficha === "string" && ficha) aviso = await preencherFicha(s, d.entidade_id, ficha);
  revalidarDocumentos();
  return { ok: `Documento registado.${inativos ? ` ${inativos === 1 ? "O anterior passou" : `Os ${inativos} anteriores passaram`} a inativo${inativos === 1 ? "" : "s"}.` : ""}${aviso}` };
}

export async function apagarDocumentoAcao(_: Resultado, fd: FormData): Promise<Resultado> {
  const s = await exigir("qas", "editar", "proprio");
  const v = lerForm(z.object({ id: uuid }), fd);
  if (!v.ok) return { erro: v.erro };
  const d = await obterDocumento(v.dados.id);
  if (!d) return { erro: "Documento não encontrado." };
  if (d.origem === "ficha") return { erro: "Este documento vem da ficha do trabalhador: altere-o lá." };
  if (!(await podeDocumento(s, d.entidade, d.entidade_id, "editar"))) return { erro: "Sem permissão para apagar este documento." };
  await apagarDocumento(d);
  revalidarDocumentos();
  return { ok: "Documento apagado." };
}

/** Caixa "Ativo" de cada registo: os inativos ficam no histórico, sem alertas. */
export async function mudarDocumentoAtivo(id: string, ativo: boolean): Promise<Resultado> {
  const s = await exigir("qas", "editar", "proprio");
  const lim = await limiteEscrita(s.colaborador.id);
  if (lim) return lim;
  const v = z.object({ id: uuid, ativo: z.boolean() }).safeParse({ id, ativo });
  if (!v.success) return { erro: "Pedido inválido." };
  const d = await obterDocumento(v.data.id);
  if (!d || d.origem === "ficha") return { erro: "Documento não encontrado." };
  if (!(await podeDocumento(s, d.entidade, d.entidade_id, "editar"))) return { erro: "Sem permissão para alterar este documento." };
  await mudarAtivoBD(d, v.data.ativo);
  revalidarDocumentos();
  return { ok: v.data.ativo ? "Ativo." : "Inativo." };
}

// ---------- Tipos de documento (BACKOFFICE) ----------

const esquemaTipo = z.object({
  novo: caixa,
  codigo: z.preprocess((v) => (typeof v === "string" ? v.trim().toLowerCase() : v),
    z.string().regex(/^[a-z][a-z0-9_]{1,40}$/, "Código: letras minúsculas, algarismos e _ (ex.: seguro_at).")),
  nome: textoObrig(120, "O nome é obrigatório."),
  aplica_a: z.string().refine(eEntidade, "Escolha a quem se aplica."),
  tem_validade: caixa,
  dias_aviso: z.preprocess((v) => numero(v) ?? 30, z.number({ error: "Dias de aviso inválidos." }).int("Dias inteiros.").min(0).max(365, "Máximo 365 dias.")),
  obrigatorio: caixa,
  ordem: z.preprocess((v) => numero(v) ?? 0, z.number().int().min(0).max(999)),
  ativo: z.preprocess((v) => v !== "nao", z.boolean()),
});

export async function guardarTipoDocumento(_: Resultado, fd: FormData): Promise<Resultado> {
  const s = await exigir("tipos_documento", "gerir");
  const lim = await limiteEscrita(s.colaborador.id);
  if (lim) return lim;
  const v = lerForm(esquemaTipo, fd);
  if (!v.ok) return { erro: v.erro };
  const { novo, ...d } = v.dados;
  try {
    await guardarTipoBD({ ...d, aplica_a: d.aplica_a as Entidade }, novo);
  } catch (e) {
    return { erro: mensagemErro(e).replace("registo com esse valor", "tipo com esse código") };
  }
  revalidatePath("/tipos-documento");
  return { ok: novo ? "Tipo de documento criado." : "Tipo de documento guardado." };
}

// ---------- Registo de horas ----------

const esquemaHoras = z.object({
  data: z.preprocess(vazioNull, z.string({ error: "Indique a data." }).regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida.")),
  tipo: enumDe(Object.keys(TIPOS_REGISTO) as [string, ...string[]], "obra"),
  obra_id: uuidOpc,
  colaborador_id: z.preprocess(vazioNull, z.guid("Escolha o trabalhador.")),
  ...Object.fromEntries(CAMPOS_HORAS.map((c) => [c.campo, horasCampo])) as Record<(typeof CAMPOS_HORAS)[number]["campo"], typeof horasCampo>,
  estadia: caixa,
  obs: textoOpc(500),
}).refine((r) => r.tipo !== "obra" || r.obra_id, { message: "Escolha a obra." })
  .refine((r) => r.data <= new Date(Date.now() + 86400000).toISOString().slice(0, 10), { message: "A data não pode ser no futuro." })
  .refine((r) => r.data >= `${new Date().getFullYear() - 2}-01-01`, { message: "Data demasiado antiga." })
  .refine((r) => totalHoras(r) <= 24, { message: "Mais de 24 horas no mesmo dia." })
  .refine((r) => r.tipo !== "obra" || totalHoras(r) > 0, { message: "Indique as horas." });

export async function lancarHoras(_: Resultado, fd: FormData): Promise<Resultado> {
  const s = await exigir("horas", "criar", "proprio");
  const lim = await limiteEscrita(s.colaborador.id);
  if (lim) return lim;
  const v = lerForm(esquemaHoras, fd);
  if (!v.ok) return { erro: v.erro };
  const r = v.dados;
  let alterou: boolean;
  try {
    alterou = await gravarRegisto(s, { ...r, obra_id: r.tipo === "obra" ? r.obra_id : null });
  } catch (e) {
    return { erro: mensagemErro(e).replace("Já existe um registo com esse valor (duplicado).", "Essa pessoa já tem horas nesse dia nessa obra.") };
  }
  revalidatePath("/horas", "layout");
  if (r.obra_id) revalidatePath(`/obras/${r.obra_id}`);
  return { ok: `${alterou ? "Registo alterado" : "Horas registadas"} (${totalHoras(r).toLocaleString("pt-PT")} h).` };
}

const dataHoras = z.preprocess(vazioNull, z.string({ error: "Indique a data." }).regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida."))
  .refine((d) => d <= new Date(Date.now() + 86400000).toISOString().slice(0, 10), "A data não pode ser no futuro.")
  .refine((d) => d >= `${new Date().getFullYear() - 2}-01-01`, "Data demasiado antiga.");

/**
 * Folha diária da obra: horas normais, extra e noturnas de cada trabalhador num dia.
 * Os campos chegam como n_<id>, x_<id>, t_<id> (e e_<id> para a estadia). Quem já tinha horas (j_<id>) fica alterado, ou apagado se vier a zero.
 */
export async function lancarFolhaObra(_: Resultado, fd: FormData): Promise<Resultado> {
  const s = await exigir("horas", "criar", "proprio");
  const lim = await limiteEscrita(s.colaborador.id);
  if (lim) return lim;
  const base = lerForm(z.object({ data: dataHoras, obra_id: uuid, obs: textoOpc(500) }), fd);
  if (!base.ok) return { erro: base.erro };
  const [normal, extra, noturna] = camposDoDia(base.dados.data);
  const ids = [...new Set([...fd.keys()].filter((k) => /^n_[0-9a-f-]{36}$/i.test(k)).map((k) => k.slice(2)))];
  const regs: NovoRegisto[] = [];
  const apagar: string[] = [];
  for (const id of ids) {
    const h = [fd.get(`n_${id}`), fd.get(`x_${id}`), fd.get(`t_${id}`)].map((v) => horasCampo.safeParse(v));
    const erro = h.find((x) => !x.success);
    if (erro && !erro.success) return { erro: erro.error.issues[0].message };
    const [hn, hx, ht] = h.map((x) => (x.success ? x.data : 0));
    if (hn + hx + ht === 0) { if (fd.get(`j_${id}`)) apagar.push(id); continue; }
    if (hn + hx + ht > 24) return { erro: "Mais de 24 horas no mesmo dia." };
    const zero = Object.fromEntries(CAMPOS_HORAS.map((c) => [c.campo, 0])) as Record<(typeof CAMPOS_HORAS)[number]["campo"], number>;
    regs.push({
      ...zero, [normal]: hn, [extra]: hx, [noturna]: ht,
      data: base.dados.data, tipo: "obra", obra_id: base.dados.obra_id, colaborador_id: id,
      estadia: fd.get(`e_${id}`) === "on", obs: base.dados.obs,
    });
  }
  if (!regs.length && !apagar.length) return { erro: "Indique as horas de pelo menos um trabalhador." };
  let alterados: number;
  try {
    alterados = await gravarFolhaObra(s, base.dados.obra_id, base.dados.data, regs, apagar);
  } catch (e) {
    return { erro: mensagemErro(e) };
  }
  revalidatePath("/horas", "layout");
  revalidatePath(`/obras/${base.dados.obra_id}`);
  const total = regs.reduce((t, r) => t + totalHoras(r), 0);
  return { ok: `Horas registadas: ${regs.length} trabalhador${regs.length === 1 ? "" : "es"}, ${total.toLocaleString("pt-PT")} h.${alterados ? ` Já tinham horas: ${alterados}.` : ""}${apagar.length ? ` Apagados: ${apagar.length}.` : ""}` };
}

export async function apagarHoras(_: Resultado, fd: FormData): Promise<Resultado> {
  const s = await exigir("horas", "editar", "proprio");
  const v = lerForm(z.object({ id: uuid }), fd);
  if (!v.ok) return { erro: v.erro };
  try {
    await apagarRegisto(s, v.dados.id);
  } catch (e) {
    return { erro: mensagemErro(e) };
  }
  revalidatePath("/horas", "layout");
  return { ok: "Registo apagado." };
}

// ---------- Acréscimos das horas (BACKOFFICE) ----------

const fator = z.preprocess(numero, z.number({ error: "Fator inválido." }).min(0, "Fator negativo.").max(5, "Fator máximo 5.")
  .refine((n) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-6, "Use no máximo 2 casas decimais."));
const esquemaFatores = z.object(Object.fromEntries(CAMPOS_HORAS.map((c) => [c.campo, fator])) as Record<(typeof CAMPOS_HORAS)[number]["campo"], typeof fator>);

export async function guardarFatores(_: Resultado, fd: FormData): Promise<Resultado> {
  const s = await exigir("fatores_horas", "gerir");
  const lim = await limiteEscrita(s.colaborador.id);
  if (lim) return lim;
  const v = lerForm(esquemaFatores, fd);
  if (!v.ok) return { erro: v.erro };
  try {
    await guardarFatoresBD(v.dados, s.colaborador.id);
  } catch (e) {
    return { erro: mensagemErro(e) };
  }
  await registarEvento("fatores_horas_alterados", "info", { colaboradorId: s.colaborador.id, email: s.colaborador.email, detalhe: v.dados });
  revalidatePath("/fatores-horas");
  return { ok: "Acréscimos guardados. Valem para as horas lançadas a partir de agora." };
}
