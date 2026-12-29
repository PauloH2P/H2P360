"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { exigir, getSessao } from "@/lib/auth";
import { ACOES_DOC, CODIGOS_PERFIL, NOMES_ACAO, PERFIS, ePerfil, podeTodos, type Acao, type Ambito, type Modulo } from "@/lib/permissoes";
import { guardarNiveisBD, type PermissaoDoc } from "@/lib/dados/permissoes";
import { listarTipos } from "@/lib/dados/docs";
import { terminarSessaoAtual } from "@/lib/seguranca/sessao";
import { registarEvento } from "@/lib/seguranca/registo";
import { dentroDoLimite } from "@/lib/seguranca/limites";
import { mensagemErro } from "@/lib/dados/erros";
import { guardarColaboradorBD, mudarEmpresaBD, obterColaborador } from "@/lib/dados/colaboradores";
import { empresasDeTrabalhadores } from "@/lib/dados/empresas";
import { atualizarFerramenta, criarFerramenta, movimentarFerramentaBD } from "@/lib/dados/ferramentas";
import { atualizarViatura, criarViatura, registarEventoBD, trocarViaturaBD } from "@/lib/dados/viaturas";
import { ESTADOS } from "@/lib/tipos";
import { PAGINAS, defPagina, eModulo, ePagina, moduloDaPagina, type Pagina } from "@/lib/menu";
import { guardarAreaBD, guardarItemBD } from "@/lib/dados/menus";
import { guardarEscolhaBD } from "@/lib/dados/dashboard";
import { eIndicador, indicadoresPermitidos } from "@/lib/indicadores";
import { ESTADOS_VIATURA, TIPOS_EVENTO } from "@/lib/frota";
import { dataOpc, emailOpc, enumDe, euroOpc, ibanValido, kmOpc, lerForm, nifOpc, textoObrig, textoOpc, uuid, uuidOpc } from "@/lib/validacao";

export type Resultado = { ok?: string; erro?: string };

/** Limite geral para ações de escrita: 60 por minuto por pessoa. */
async function limiteEscrita(colaboradorId: string): Promise<Resultado | null> {
  if (await dentroDoLimite(`escrita:${colaboradorId}`, 60, 60)) return null;
  await registarEvento("limite_excedido", "aviso", { colaboradorId, detalhe: { acao: "escrita" } });
  return { erro: "Demasiados pedidos seguidos. Aguarde um minuto." };
}

export async function sair() {
  const s = await getSessao().catch(() => null);
  await terminarSessaoAtual();
  if (s) await registarEvento("logout", "info", { colaboradorId: s.colaborador.id, email: s.colaborador.email });
  redirect("/login");
}

// ---------- Ferramentas ----------

const esquemaMovimento = z.object({ ferramenta_id: uuid, para: uuidOpc, notas: textoOpc(500) });

/** Transferir / atribuir / devolver uma ferramenta. "" = armazém. */
export async function movimentarFerramenta(_: Resultado, formData: FormData): Promise<Resultado> {
  // O âmbito (todas ou só as que tem consigo) é verificado em movimentarFerramentaBD.
  const s = await exigir("equipamentos", "editar", "proprio");
  const lim = await limiteEscrita(s.colaborador.id);
  if (lim) return lim;
  const v = lerForm(esquemaMovimento, formData);
  if (!v.ok) return { erro: v.erro };
  try {
    await movimentarFerramentaBD(s, v.dados.ferramenta_id, v.dados.para, v.dados.notas);
  } catch (e) {
    return { erro: mensagemErro(e) };
  }
  revalidatePath("/ferramentas");
  return { ok: "Movimento registado." };
}

const esquemaFerramenta = z.object({
  id: uuidOpc,
  nome: textoObrig(200, "O nome é obrigatório."),
  n_inventario: textoOpc(50),
  marca: textoOpc(100),
  categoria: textoOpc(100).transform((c) => c?.toUpperCase() ?? null),
  n_serie: textoOpc(100),
  ref_produto: textoOpc(100),
  garantia: textoOpc(100),
  data_compra: dataOpc,
  notas: textoOpc(2000),
  estado: enumDe(Object.keys(ESTADOS) as [string, ...string[]], "ativa"),
});

export async function guardarFerramenta(_: Resultado, formData: FormData): Promise<Resultado> {
  const s = await exigir("equipamentos", formData.get("id") ? "editar" : "criar");
  const lim = await limiteEscrita(s.colaborador.id);
  if (lim) return lim;
  const v = lerForm(esquemaFerramenta, formData);
  if (!v.ok) return { erro: v.erro };
  const { id, ...dados } = v.dados;
  let novo: string;
  try {
    if (id) {
      await atualizarFerramenta(id, dados);
      revalidatePath(`/ferramentas/${id}`);
      return { ok: "Ferramenta atualizada." };
    }
    novo = await criarFerramenta(dados, s.colaborador.id);
  } catch (e) {
    return { erro: mensagemErro(e).replace("registo com esse valor", "ferramenta com esse n.º de inventário") };
  }
  redirect(`/ferramentas/${novo}`);
}

// ---------- Colaboradores / trabalhadores ----------

const vazio = (v: unknown) => { const t = typeof v === "string" ? v.trim() : v; return t === "" || t === undefined ? null : t; };
const caixa = z.preprocess((v) => v === "on" || v === "1" || v === "sim", z.boolean());

const esquemaColaborador = z.object({
  id: uuidOpc,
  empresa_id: uuid,
  nome: textoObrig(150, "O nome é obrigatório."),
  email: emailOpc,
  telefone: z.preprocess((v) => (typeof v === "string" ? v.trim() : ""),
    z.string().max(30).regex(/^[0-9 +()-]*$/, "Telefone inválido.")).transform((t) => t || null),
  perfil: enumDe(CODIGOS_PERFIL, "COLABORADOR"),
  nif: nifOpc,
  categoria: textoOpc(80),
  // Ficha do trabalhador (0015)
  morada: textoOpc(300), localidade: textoOpc(100),
  codigo_postal: z.preprocess(vazio, z.string().regex(/^[0-9]{4}-[0-9]{3}$/, "Código postal no formato 0000-000.").nullable()),
  niss: z.preprocess((v) => vazio(typeof v === "string" ? v.replace(/\s/g, "") : v), z.string().regex(/^[0-9]{11}$/, "N.º de Segurança Social: 11 algarismos.").nullable()),
  funcao: textoOpc(100), num_utente: textoOpc(30),
  cc_numero: textoOpc(30), cc_validade: dataOpc,
  passaporte_numero: textoOpc(30), passaporte_validade: dataOpc,
  tr_numero: textoOpc(30), tr_validade: dataOpc,
  nacionalidade: textoOpc(60), data_nascimento: dataOpc,
  email_pessoal: emailOpc,
  iban: z.preprocess((v) => vazio(typeof v === "string" ? v.replace(/\s/g, "").toUpperCase() : v),
    z.string().refine(ibanValido, "IBAN inválido.").nullable()),
  contacto_emergencia: textoOpc(100), parentesco: textoOpc(40), num_mecanografico: textoOpc(20),
  hab_9ano: caixa, hab_12ano: caixa, hab_ens_superior: caixa,
  curso: textoOpc(150), estado_civil: textoOpc(30), cargo: textoOpc(100),
  data_admissao: dataOpc, data_saida: dataOpc,
  email_empresa: emailOpc,
  contacto_empresa: z.preprocess((v) => (typeof v === "string" ? v.trim() : ""),
    z.string().max(30).regex(/^[0-9 +()-]*$/, "Contacto da empresa inválido.")).transform((t) => t || null),
  custo_hora: z.preprocess((v) => { const t = String(v ?? "").replace(/\s/g, "").replace(",", "."); return t === "" ? null : Number(t); },
    z.number({ error: "Valor/hora inválido." }).min(0, "Valor/hora negativo.").max(1000, "Valor/hora demasiado alto.").nullable()),
  notas: textoOpc(2000),
}).refine((c) => !c.data_admissao || !c.data_saida || c.data_saida >= c.data_admissao, { message: "A data de saída é anterior à admissão." });

/**
 * Quem gere trabalhadores altera todos; quem edita empresas, só os dos subempreiteiros.
 * O perfil, o email (o login) e o IBAN só mudam com Utilizadores > gerir.
 */
export async function guardarColaborador(_: Resultado, formData: FormData): Promise<Resultado> {
  const gerirTodos = podeTodos(await getSessao(), "trabalhadores", "gerir");
  const s = await exigir(gerirTodos ? "trabalhadores" : "empresas", gerirTodos ? "gerir" : "editar");
  const lim = await limiteEscrita(s.colaborador.id);
  if (lim) return lim;
  const v = lerForm(esquemaColaborador, formData);
  if (!v.ok) return { erro: v.erro };
  const { id, ...resto } = v.dados;
  // Ativo enquanto não houver data de saída (ou ela ainda não chegou).
  const dados = { ...resto, ativo: !resto.data_saida || resto.data_saida > new Date().toISOString().slice(0, 10) };
  const gerirContas = podeTodos(s, "utilizadores", "gerir");
  const atual = id ? await obterColaborador(id) : null;
  if (id && !atual) return { erro: "Trabalhador não encontrado." };
  if (!id && !dados.nif) return { erro: "O NIF é obrigatório." };
  const destino = (await empresasDeTrabalhadores()).find((e) => e.id === dados.empresa_id);
  if (!destino) return { erro: "Escolha a empresa (a H2P ou um subempreiteiro ativo)." };
  if (!gerirTodos && (destino.e_propria || atual?.empresa_propria)) return { erro: "Só quem gere trabalhadores altera os colaboradores da H2P." };
  if (!gerirContas) {
    dados.perfil = atual?.perfil ?? "COLABORADOR";
    dados.email = atual?.email ?? null;
    dados.iban = atual?.iban ?? null;
  }
  if (id === s.colaborador.id && (dados.perfil !== s.colaborador.perfil || !dados.ativo)) {
    return { erro: "Não pode alterar o seu próprio perfil nem desativar-se." };
  }
  let novo: string;
  try {
    novo = await guardarColaboradorBD(id, dados);
  } catch (e) {
    return { erro: mensagemErro(e).replace("registo com esse valor", "trabalhador com esse email ou com esse NIF nesta empresa") };
  }
  revalidatePath("/colaboradores");
  revalidatePath(`/empresas/${dados.empresa_id}`);
  if (atual && atual.empresa_id !== dados.empresa_id) revalidatePath(`/empresas/${atual.empresa_id}`);
  if (!id) redirect(`/colaboradores/${novo}`);
  revalidatePath(`/colaboradores/${novo}`);
  return { ok: "Trabalhador atualizado." };
}

/** Mudar vários trabalhadores de empresa de uma vez (lista de Trabalhadores). */
export async function mudarEmpresaVarios(_: Resultado, formData: FormData): Promise<Resultado> {
  const s = await exigir("trabalhadores", "gerir");
  const lim = await limiteEscrita(s.colaborador.id);
  if (lim) return lim;
  const v = lerForm(z.object({ empresa_id: uuid }), formData);
  if (!v.ok) return { erro: v.erro };
  const ids = formData.getAll("ids").map(String);
  if (!ids.length) return { erro: "Escolha pelo menos um trabalhador." };
  if (ids.length > 500 || !ids.every((i) => z.guid().safeParse(i).success)) return { erro: "Seleção inválida." };
  const destino = (await empresasDeTrabalhadores()).find((e) => e.id === v.dados.empresa_id);
  if (!destino) return { erro: "Escolha a empresa (a H2P ou um subempreiteiro ativo)." };
  let n: number;
  try {
    n = await mudarEmpresaBD(ids, destino.id);
  } catch (e) {
    return { erro: mensagemErro(e) };
  }
  await registarEvento("trabalhadores_empresa", "info", { colaboradorId: s.colaborador.id, email: s.colaborador.email, detalhe: { empresa: destino.nome, n } });
  revalidatePath("/colaboradores");
  return { ok: `${n} trabalhador${n === 1 ? "" : "es"} passa${n === 1 ? "" : "m"} para ${destino.e_propria ? "a H2P" : destino.nome}.` };
}

// ---------- Frota ----------

const esquemaEvento = z.object({
  viatura_id: uuid,
  tipo: enumDe(Object.keys(TIPOS_EVENTO) as [string, ...string[]], "km"),
  data: dataOpc,
  km: kmOpc,
  custo: euroOpc,
  descricao: textoOpc(1000),
}).refine((e) => e.tipo !== "km" || e.km != null, { message: "Indique os km." })
  .refine((e) => !e.data || e.data <= new Date(Date.now() + 86400000).toISOString().slice(0, 10), { message: "A data não pode ser no futuro." });

export async function registarEventoViatura(_: Resultado, formData: FormData): Promise<Resultado> {
  const s = await exigir("frota", "editar", "proprio");
  const lim = await limiteEscrita(s.colaborador.id);
  if (lim) return lim;
  const v = lerForm(esquemaEvento, formData);
  if (!v.ok) return { erro: v.erro };
  const d = v.dados;
  try {
    await registarEventoBD(s, {
      viaturaId: d.viatura_id, tipo: d.tipo, data: d.data, km: d.km, custo: d.custo, descricao: d.descricao,
    });
  } catch (e) {
    return { erro: mensagemErro(e) };
  }
  revalidatePath("/viaturas");
  revalidatePath(`/viaturas/${d.viatura_id}`);
  return { ok: "Registado. Obrigado!" };
}

const LOCAIS = ["Escritório", "Oficina", "Armazém"] as const;
const esquemaTroca = z.object({
  viatura_id: uuid,
  destino: z.preprocess((v) => (typeof v === "string" ? v.trim() : v), z.string().min(1, "Indique o colaborador ou o local.").max(60)),
  km: kmOpc,
  notas: textoOpc(500),
});

export async function trocarViatura(_: Resultado, formData: FormData): Promise<Resultado> {
  const s = await exigir("frota", "editar", "proprio");
  const lim = await limiteEscrita(s.colaborador.id);
  if (lim) return lim;
  const v = lerForm(esquemaTroca, formData);
  if (!v.ok) return { erro: v.erro };
  const d = v.dados;
  const local = d.destino.startsWith("local:") ? d.destino.slice(6) : null;
  if (local && !(LOCAIS as readonly string[]).includes(local)) return { erro: "Local inválido." };
  const para = local ? null : uuid.safeParse(d.destino);
  if (para && !para.success) return { erro: "Colaborador de destino inválido." };
  try {
    await trocarViaturaBD(s, {
      viaturaId: d.viatura_id, para: para ? para.data : null, local, km: d.km, notas: d.notas,
    });
  } catch (e) {
    return { erro: mensagemErro(e) };
  }
  revalidatePath("/viaturas");
  revalidatePath(`/viaturas/${d.viatura_id}`);
  // O colaborador deixa de ter acesso à viatura que passou: volta à lista.
  if (!podeTodos(s, "frota", "ver")) redirect("/viaturas");
  return { ok: "Troca registada." };
}

const esquemaViatura = z.object({
  id: uuidOpc,
  matricula: z.preprocess((v) => (typeof v === "string" ? v.trim().toUpperCase() : v),
    z.string().min(1, "A matrícula é obrigatória.").max(15).regex(/^[A-Z0-9 -]+$/, "Matrícula inválida.")),
  marca: textoOpc(60),
  modelo: textoOpc(100),
  data_matricula: dataOpc,
  mes_iuc: z.preprocess((v) => (v === "" || v == null ? null : Number(v)), z.number().int().min(1).max(12, "Mês inválido.").nullable()),
  data_aquisicao: dataOpc,
  km_aquisicao: kmOpc,
  km_atual: kmOpc,
  km_proxima_revisao: kmOpc,
  data_proxima_ipo: dataOpc,
  data_seguro: dataOpc,
  estado: enumDe(Object.keys(ESTADOS_VIATURA) as [string, ...string[]], "ativa"),
  notas: textoOpc(2000),
});

export async function guardarViatura(_: Resultado, formData: FormData): Promise<Resultado> {
  const s = await exigir("frota", formData.get("id") ? "editar" : "criar");
  const lim = await limiteEscrita(s.colaborador.id);
  if (lim) return lim;
  const v = lerForm(esquemaViatura, formData);
  if (!v.ok) return { erro: v.erro };
  const { id, ...dados } = v.dados;
  let novo: string;
  try {
    if (id) {
      await atualizarViatura(id, dados);
      revalidatePath(`/viaturas/${id}`);
      return { ok: "Viatura atualizada." };
    }
    novo = await criarViatura(dados);
  } catch (e) {
    return { erro: mensagemErro(e).replace("registo com esse valor", "viatura com essa matrícula") };
  }
  redirect(`/viaturas/${novo}`);
}

// ---------------- Menus (BACKOFFICE > Menus) ----------------
const esquemaArea = z.object({
  nova: z.preprocess((v) => v === "1", z.boolean()),
  codigo: z.preprocess((v) => (typeof v === "string" ? v.trim().toLowerCase() : v),
    z.string().regex(/^[a-z][a-z0-9-]{1,30}$/, "Código: letras minúsculas, números e hífen (ex.: compras).")),
  rotulo: textoObrig(30, "Indique o nome no topo."),
  titulo: textoObrig(80, "Indique o título."),
  ordem: z.coerce.number({ error: "Ordem inválida." }).int().min(0).max(9999),
  visivel: z.preprocess((v) => v === "on" || v === "1", z.boolean()),
});

const esquemaItem = z.object({
  id: uuidOpc,
  area_codigo: z.preprocess((v) => (typeof v === "string" ? v.trim() : v), z.string().regex(/^[a-z][a-z0-9-]{1,30}$/, "Área inválida.")),
  rotulo: textoObrig(60, "Indique o nome do submenu."),
  pagina: z.preprocess((v) => (v === "" || v === undefined ? null : v), z.string().refine(ePagina, "Página inválida.").nullable()),
  modulo: z.string().refine(eModulo, "Permissão inválida.").catch("utilizadores"),
  ordem: z.coerce.number({ error: "Ordem inválida." }).int().min(0).max(9999),
  visivel: z.preprocess((v) => v === "on" || v === "1", z.boolean()),
});

export async function guardarArea(_: Resultado, formData: FormData): Promise<Resultado> {
  const s = await exigir("menus", "gerir");
  const lim = await limiteEscrita(s.colaborador.id);
  if (lim) return lim;
  const v = lerForm(esquemaArea, formData);
  if (!v.ok) return { erro: v.erro };
  const { nova, ...a } = v.dados;
  try {
    await guardarAreaBD(nova, { ...a, rotulo: a.rotulo.toUpperCase() });
  } catch (e) {
    return { erro: mensagemErro(e).replace("registo com esse valor", "área com esse código") };
  }
  await registarEvento("menu_alterado", "info", { colaboradorId: s.colaborador.id, email: s.colaborador.email, detalhe: { area: a.codigo } });
  revalidatePath("/", "layout");
  return { ok: nova ? "Área criada." : "Área guardada." };
}

export async function guardarItem(_: Resultado, formData: FormData): Promise<Resultado> {
  const s = await exigir("menus", "gerir");
  const lim = await limiteEscrita(s.colaborador.id);
  if (lim) return lim;
  const v = lerForm(esquemaItem, formData);
  if (!v.ok) return { erro: v.erro };
  const { id, ...i } = v.dados;
  // Um item com página usa a permissão da página.
  const modulo = i.pagina ? moduloDaPagina(i.pagina as Pagina) : i.modulo;
  const perfis = CODIGOS_PERFIL.filter((p) => formData.getAll("perfis").includes(p));
  if (i.pagina === "menus" && (!i.visivel || !perfis.includes("ADMIN"))) return { erro: "O submenu Menus tem de ficar visível para o ADMIN." };
  try {
    await guardarItemBD(id, { ...i, modulo, perfis });
  } catch (e) {
    return { erro: mensagemErro(e).replace("registo com esse valor", "submenu para essa página") };
  }
  await registarEvento("menu_alterado", "info", { colaboradorId: s.colaborador.id, email: s.colaborador.email, detalhe: { item: id ?? "novo", rotulo: i.rotulo } });
  revalidatePath("/", "layout");
  return { ok: id ? "Submenu guardado." : "Submenu acrescentado." };
}

export async function guardarIndicadores(_: Resultado, formData: FormData): Promise<Resultado> {
  const s = await getSessao();
  const lim = await limiteEscrita(s.colaborador.id);
  if (lim) return lim;
  const perm = indicadoresPermitidos(s);
  const escolhidos = formData.getAll("indicador").filter(eIndicador).filter((i) => perm.includes(i));
  try {
    await guardarEscolhaBD(s.colaborador.id, [...new Set(escolhidos)]);
  } catch (e) {
    if ((e as { code?: string }).code === "42P01") return { erro: "Ainda não é possível guardar a escolha (falta atualizar a base de dados)." };
    return { erro: mensagemErro(e) };
  }
  revalidatePath("/dashboard");
  return { ok: "Indicadores guardados." };
}

const AMBITOS_FORM: readonly unknown[] = ["", "proprio", "todos"];

/** Níveis de acesso de um perfil: páginas no menu, permissões por página e por tipo de documento. */
export async function guardarNiveis(_: Resultado, formData: FormData): Promise<Resultado> {
  const s = await exigir("niveis", "gerir");
  const lim = await limiteEscrita(s.colaborador.id);
  if (lim) return lim;
  const perfil = formData.get("perfil");
  if (!ePerfil(perfil)) return { erro: "Perfil inválido." };
  if (perfil === "ADMIN") return { erro: "O perfil ADMIN tem sempre acesso a tudo e não se altera aqui." };
  const ids = z.array(z.guid()).max(200).safeParse(formData.getAll("itens"));
  if (!ids.success) return { erro: "Página inválida." };

  // Um campo em falta é uma página aberta antes de uma atualização: não se grava, para não apagar permissões.
  const desatualizado = { erro: "A página está desatualizada. Atualize-a e volte a guardar." };
  const linhas: { modulo: Modulo; acao: Acao; ambito: Ambito }[] = [];
  for (const p of Object.keys(PAGINAS) as Pagina[]) {
    const { modulo, nome, acoes, proprio } = defPagina(p);
    if (!modulo) continue;
    const desta: typeof linhas = [];
    for (const acao of acoes) {
      const v = formData.get(`${modulo}.${acao}`);
      if (v === null) return desatualizado;
      if (!AMBITOS_FORM.includes(v) || (v === "proprio" && !proprio?.includes(acao))) return { erro: `Valor inválido em «${nome}».` };
      if (v) desta.push({ modulo, acao, ambito: v as Ambito });
    }
    if (desta.length && desta[0].acao !== acoes[0]) return { erro: `«${nome}» tem permissões sem «${NOMES_ACAO[acoes[0]]}»: sem ela a página não abre.` };
    linhas.push(...desta);
  }

  const ativos = formData.getAll("tipos");
  const docs: PermissaoDoc[] = [];
  for (const t of await listarTipos(true)) {
    const d: PermissaoDoc = { conf_documento_id: t.id, ativo: ativos.includes(t.id), ver: null, criar: null, editar: null, anular: null, exportar: null };
    for (const acao of ACOES_DOC) {
      const v = formData.get(`doc:${t.id}.${acao}`);
      if (v === null) return desatualizado;
      if (!AMBITOS_FORM.includes(v)) return { erro: `Valor inválido em «${t.nome}».` };
      d[acao] = (v || null) as Ambito | null;
    }
    if (d.ativo && !d.ver) return { erro: `«${t.nome}» está ativo mas sem «Ver». Escolha «Ver» ou desative-o.` };
    docs.push(d);
  }
  try {
    await guardarNiveisBD(perfil, ids.data, linhas, docs);
  } catch (e) {
    return { erro: mensagemErro(e) };
  }
  await registarEvento("permissoes_alteradas", "aviso", {
    colaboradorId: s.colaborador.id, email: s.colaborador.email, detalhe: { perfil, n: linhas.length, paginas: ids.data.length, documentos: docs.filter((d) => d.ativo).length },
  });
  revalidatePath("/", "layout");
  return { ok: `Acessos de ${PERFIS[perfil]} guardados. Valem já no próximo pedido de cada pessoa.` };
}
