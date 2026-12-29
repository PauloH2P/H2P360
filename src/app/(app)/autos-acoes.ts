"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { exigir } from "@/lib/auth";
import { registarEvento } from "@/lib/seguranca/registo";
import { dentroDoLimite } from "@/lib/seguranca/limites";
import { chaveNome, diasDoPeriodo, type FuncionarioAuto } from "@/lib/autos-horas";
import {
  apagarAutoHorasBD, guardarAutoHorasBD, guardarOriginalBD, horasLancadas, trabalhadoresParaAuto, ultimosValores, validarAutoBD, type LinhaGravar,
} from "@/lib/dados/autos-horas";
import { obterEmpresa } from "@/lib/dados/empresas";
import { ErroApp, mensagemErro } from "@/lib/dados/erros";
import { arquivarMapaHoras, atualizarExcelAuto } from "@/lib/dados/excel-obra";
import { sharepointConfigurado } from "@/lib/dados/sharepoint";
import { ficheiroDeLeitura, folhaTexto, lerFolha, tipoFicheiro } from "@/lib/leitura-ficheiro";
import { leituraConfigurada, lerMapaHorasIA } from "@/lib/leitura-ia";
import { acharPorNome } from "@/lib/qas";
import { lerForm, textoOpc, uuid } from "@/lib/validacao";
import type { Resultado } from "./acoes";

async function limite(colaboradorId: string): Promise<Resultado | null> {
  if (await dentroDoLimite(`escrita:${colaboradorId}`, 60, 60)) return null;
  await registarEvento("limite_excedido", "aviso", { colaboradorId, detalhe: { acao: "escrita" } });
  return { erro: "Demasiados pedidos seguidos. Aguarde um minuto." };
}

const dia = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida.").refine((d) => !Number.isNaN(Date.parse(d)), "Data inválida.");
const casas = (n: number) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-6;
const duas = "Use no máximo 2 casas decimais.";
const original = z.number().min(0).max(10_000_000).nullable();
const esquemaAuto = z.object({
  obra_id: z.guid("Escolha a obra."), empresa_id: z.guid("Escolha o subempreiteiro."), inicio: dia, fim: dia,
  horas_original: original, valor_original: original, observacoes: textoOpc(2000),
  funcionarios: z.array(z.object({
    nome: z.string().trim().min(1, "Há um funcionário sem nome.").max(120), colaborador_id: z.guid().nullable(),
    valor_hora: z.number().positive("O valor/hora tem de ser maior do que zero.").max(500, "Valor/hora demasiado alto.").refine(casas, duas).nullable(),
    horas: z.record(dia, z.number().min(0, "As horas não podem ser negativas.").max(24, "Um dia não tem mais de 24 horas.").refine(casas, duas)),
  })).min(1, "Junte pelo menos um funcionário.").max(100),
});

function linhasDe(d: z.infer<typeof esquemaAuto>): LinhaGravar[] {
  const dias = new Set(diasDoPeriodo(d.inicio, d.fim));
  if (!dias.size) throw new ErroApp("O período não é válido: o fim tem de ser depois do início e o máximo são 63 dias.");
  const nomes = new Set<string>();
  const linhas = d.funcionarios.flatMap((f, ordem) => {
    if (nomes.has(chaveNome(f.nome))) throw new ErroApp(`${f.nome} aparece duas vezes.`);
    nomes.add(chaveNome(f.nome));
    const horas = Object.entries(f.horas).filter(([, h]) => h > 0);
    const fora = horas.find(([x]) => !dias.has(x));
    if (fora) throw new ErroApp(`${f.nome} tem horas em ${fora[0]}, fora do período.`);
    if (horas.length && f.valor_hora === null) throw new ErroApp(`Falta o valor/hora de ${f.nome}.`);
    return horas.map(([data, h]) => ({ data, funcionario: f.nome, colaborador_id: f.colaborador_id, ordem, horas: h, valor_hora: f.valor_hora! }));
  });
  if (!linhas.length) throw new ErroApp("O auto não tem horas.");
  return linhas;
}

/** Cria ou altera um auto; o mapa largado fica arquivado ao lado do Excel, na pasta da obra. */
export async function guardarAutoHoras(_: Resultado, fd: FormData): Promise<Resultado> {
  const id = fd.get("id") ? uuid.safeParse(fd.get("id")) : null;
  const s = await exigir("autos_horas", id ? "editar" : "criar");
  if (id && !id.success) return { erro: "Auto inválido." };
  const lim = await limite(s.colaborador.id);
  if (lim) return lim;
  let json: unknown;
  try { json = JSON.parse(String(fd.get("dados"))); } catch { return { erro: "Dados inválidos." }; }
  const v = esquemaAuto.safeParse(json);
  if (!v.success) return { erro: v.error.issues[0]?.message ?? "Dados inválidos." };
  const f = await ficheiroDeLeitura(fd.get("ficheiro"));
  if (f && "erro" in f) return f;
  let auto: string, aviso = "";
  try {
    const { obra_id, empresa_id, inicio, fim, horas_original, valor_original, observacoes } = v.data;
    auto = await guardarAutoHorasBD(id?.data ?? null, { obra_id, empresa_id, inicio, fim, horas_original, valor_original, observacoes }, linhasDe(v.data), s.colaborador.id);
  } catch (e) {
    return { erro: mensagemErro(e) };
  }
  // A partir daqui o auto está gravado: uma falha no SharePoint só se avisa.
  if (f && (await sharepointConfigurado())) {
    try {
      const a = await arquivarMapaHoras(auto, f);
      await guardarOriginalBD(auto, a.nome, a.link);
    } catch (e) {
      console.error("[autos-horas] mapa por arquivar:", e instanceof Error ? e.message : "erro");
      aviso = "?arquivo=erro";
    }
  }
  await atualizarExcelAuto(auto);
  revalidatePath("/autos-horas", "layout");
  redirect(`/autos-horas/${auto}${aviso}`);
}

async function noAuto(acao: "editar" | "aprovar", fd: FormData, fn: (id: string, eu: string) => Promise<string>): Promise<Resultado> {
  const s = await exigir("autos_horas", acao);
  const lim = await limite(s.colaborador.id);
  if (lim) return lim;
  const v = lerForm(z.object({ id: uuid }), fd);
  if (!v.ok) return { erro: v.erro };
  try {
    const ok = await fn(v.dados.id, s.colaborador.id);
    revalidatePath("/autos-horas", "layout");
    return { ok };
  } catch (e) {
    return { erro: mensagemErro(e) };
  }
}
const comExcel = async (ok: string, id: string) => {
  const erro = await atualizarExcelAuto(id);
  return erro ? `${ok} O Excel no SharePoint não foi atualizado: ${erro}` : ok;
};

export const validarAutoHoras = async (_: Resultado, fd: FormData) =>
  noAuto("aprovar", fd, async (id, eu) => { await validarAutoBD(id, eu); return comExcel("Auto validado.", id); });
export const reabrirAutoHoras = async (_: Resultado, fd: FormData) =>
  noAuto("aprovar", fd, async (id) => { await validarAutoBD(id, null); return comExcel("Auto reaberto.", id); });
export const atualizarExcelAutoHoras = async (_: Resultado, fd: FormData) =>
  noAuto("editar", fd, async (id) => {
    const erro = await atualizarExcelAuto(id, true);
    if (erro) throw new ErroApp(erro);
    return "Excel atualizado no SharePoint.";
  });

export async function apagarAutoHoras(_: Resultado, fd: FormData): Promise<Resultado> {
  const s = await exigir("autos_horas", "anular");
  const lim = await limite(s.colaborador.id);
  if (lim) return lim;
  const id = uuid.safeParse(fd.get("id"));
  if (!id.success) return { erro: "Auto inválido." };
  try { await apagarAutoHorasBD(id.data); } catch (e) { return { erro: mensagemErro(e) }; }
  revalidatePath("/autos-horas", "layout");
  redirect("/autos-horas");
}

// ---------- Preencher a grelha: mapa do subempreiteiro ou horas já lançadas. Nada é gravado. ----------

export type HorasLidas = { erro: string } | {
  funcionarios: FuncionarioAuto[]; inicio: string | null; fim: string | null; total_horas: number | null; total_valor: number | null; avisos: string[];
};

/** Liga cada nome a um trabalhador da empresa e preenche o valor/hora que faltar: ficha, empresa ou último auto. */
async function completar(empresaId: string, lidos: FuncionarioAuto[]): Promise<FuncionarioAuto[]> {
  const [pessoas, anteriores] = await Promise.all([trabalhadoresParaAuto(empresaId), ultimosValores(empresaId)]);
  return lidos.map((f) => {
    const p = pessoas.find((x) => x.id === f.colaborador_id) ?? acharPorNome(pessoas, f.nome);
    const nome = p?.nome ?? f.nome;
    const antes = anteriores.find((x) => chaveNome(x.funcionario) === chaveNome(nome));
    return { ...f, nome, colaborador_id: p?.id ?? null, valor_hora: f.valor_hora ?? antes?.valor_hora ?? p?.valor_hora ?? null };
  });
}

const dataValida = (d: string | null) => (d && dia.safeParse(d).success ? d : null);
const cent = (n: number) => Math.round(n * 100) / 100;

export async function lerMapaHoras(fd: FormData): Promise<HorasLidas> {
  const s = await exigir("autos_horas", "criar");
  const empresaId = uuid.safeParse(fd.get("empresa_id"));
  if (!empresaId.success) return { erro: "Escolha primeiro o subempreiteiro." };
  const empresa = await obterEmpresa(empresaId.data);
  if (!empresa?.e_subempreiteiro) return { erro: "Escolha um subempreiteiro." };
  const ficheiro = fd.get("ficheiro");
  const f = await ficheiroDeLeitura(ficheiro);
  if (!f) return { erro: "Largue ou escolha um ficheiro." };
  if ("erro" in f) return f;
  if (!(await leituraConfigurada())) return { erro: "A leitura automática ainda não está configurada: falta a chave da API do Claude em BACKOFFICE → Configurações. Pode preencher à mão." };
  if (!(await dentroDoLimite(`leitura-ia:${s.colaborador.id}`, 30, 3600))) return { erro: "Já leu muitos ficheiros na última hora. Tente mais tarde." };
  try {
    let pedido;
    if (/\.(xlsx|xlsm|csv)$/i.test(f.nome)) {
      const folha = await lerFolha(ficheiro as File);
      if ("erro" in folha) return folha;
      pedido = { tipo: "texto" as const, mime: "text/plain", dados: folhaTexto(folha.folha), nome: f.nome.slice(0, 120) };
    } else {
      const t = tipoFicheiro(f.dados);
      if ("erro" in t) return t;
      pedido = { ...t, dados: f.dados, nome: f.nome.slice(0, 120) };
    }
    const l = await lerMapaHorasIA(pedido, (await trabalhadoresParaAuto(empresa.id)).map((p) => p.nome));
    await registarEvento("leitura_documento", "info", { colaboradorId: s.colaborador.id, detalhe: { tipo: "mapa_horas", bytes: f.dados.length, linhas: l.funcionarios.length } }).catch(() => {});
    const avisos = [...l.avisos];
    if (l.empresa_nome && !acharPorNome([{ nome: empresa.nome }], l.empresa_nome)) avisos.unshift(`O mapa parece ser de outra empresa: ${l.empresa_nome}.`);
    if (l.obra) avisos.push(`Obra escrita no mapa: ${l.obra}.`);
    const porNome = new Map<string, FuncionarioAuto>();
    for (const x of l.funcionarios) {
      const nome = x.nome.trim().slice(0, 120);
      if (!nome) continue;
      const r = porNome.get(chaveNome(nome)) ?? { nome, colaborador_id: null, valor_hora: x.valor_hora && x.valor_hora > 0 ? cent(x.valor_hora) : null, horas: {} };
      for (const d of x.dias) {
        if (!dataValida(d.data) || !(d.horas > 0)) continue;
        const h = cent((r.horas[d.data] ?? 0) + d.horas);
        if (h > 24) { avisos.push(`${nome}, ${d.data}: ${h} horas num só dia. Corrija esse dia.`); continue; }
        r.horas[d.data] = h;
      }
      porNome.set(chaveNome(nome), r);
    }
    const funcionarios = await completar(empresa.id, [...porNome.values()]);
    if (!funcionarios.length) return { erro: "Não encontrei horas neste ficheiro." };
    const datas = funcionarios.flatMap((x) => Object.keys(x.horas)).sort();
    return {
      funcionarios, avisos, total_horas: l.total_horas, total_valor: l.total_valor,
      inicio: [dataValida(l.inicio), datas[0]].filter((x): x is string => !!x).sort()[0] ?? null,
      fim: [dataValida(l.fim), datas.at(-1)].filter((x): x is string => !!x).sort().at(-1) ?? null,
    };
  } catch (e) {
    return { erro: mensagemErro(e, "Não foi possível ler o ficheiro. Tente outra vez.") };
  }
}

export async function lerHorasLancadas(fd: FormData): Promise<HorasLidas> {
  await exigir("autos_horas", "criar");
  const v = lerForm(z.object({ obra_id: z.guid("Escolha a obra."), empresa_id: z.guid("Escolha o subempreiteiro."), inicio: dia, fim: dia }), fd);
  if (!v.ok) return { erro: v.erro };
  const { obra_id, empresa_id, inicio, fim } = v.dados;
  if (!diasDoPeriodo(inicio, fim).length) return { erro: "Indique um período válido (até 63 dias)." };
  const m = new Map<string, FuncionarioAuto>();
  for (const r of await horasLancadas(obra_id, empresa_id, inicio, fim)) {
    const x = m.get(r.colaborador_id) ?? { nome: r.nome, colaborador_id: r.colaborador_id, valor_hora: null, horas: {} };
    x.valor_hora = r.valor_hora || x.valor_hora;
    x.horas[r.data] = cent((x.horas[r.data] ?? 0) + r.horas);
    m.set(r.colaborador_id, x);
  }
  if (!m.size) return { erro: "Não há horas lançadas por esta empresa nesta obra e neste período." };
  return { funcionarios: await completar(empresa_id, [...m.values()]), inicio, fim, total_horas: null, total_valor: null, avisos: [] };
}
