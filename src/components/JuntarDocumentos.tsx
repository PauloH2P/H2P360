"use client";

import Link from "next/link";
import { useId, useRef, useState } from "react";
import { guardarDocumento } from "@/app/(app)/acoes-obras";
import type { Resultado } from "@/app/(app)/acoes";
import type { RespostaLeitura } from "@/app/(app)/documentos/ler/route";
import { FormDocumento, type Dono } from "@/components/FormsObras";
import { Pesquisa } from "@/components/NovoDocumento";
import { dataPt } from "@/lib/tipos";
import { CAMPOS_LIDOS, EXTENSOES_QAS, MAX_BYTES_QAS, MAX_FICHEIROS_QAS, eLegivel, eDataLida, sugerirPorFicheiro, type DadoFicha } from "@/lib/qas";

// Juntar documentos de obras, empresas e trabalhadores: largam-se vários ficheiros, a app preenche o que conseguir
// (pelo nome do ficheiro e, se ligada, pela leitura do Claude) e a pessoa confirma antes de guardar.

type Tipo = { codigo: string; nome: string; aplica_a: string; tem_validade: boolean };
type Linha = {
  k: number; ficheiro: File; dono: string; tipo: string; descricao: string; emissao: string; validade: string;
  leitura: "" | "espera" | "a_ler" | "lido" | "falhou"; nota: string; avisos: string[]; mexido: boolean;
  estado: "" | "a_guardar" | "guardado"; erro: string; feito: string;
  substituir: boolean; ficha: { de: string; campos: (DadoFicha & { usar: boolean })[] } | null;
};

const chave = (d: { entidade: string; id: string }) => `${d.entidade}:${d.id}`;
const PREFIXO = { obra: "Obra", subempreiteiro: "Empresa", trabalhador: "Trabalhador" } as const;
const PARALELO = 3;
let seq = 0;

/** Fotografias grandes do telemóvel: reduz para caberem no envio, mantendo o texto legível. */
async function reduzirFoto(f: File): Promise<File> {
  if (f.size < 1.5 * 1024 * 1024 || !/^image\/(jpeg|png|webp)$/.test(f.type)) return f;
  try {
    const img = await createImageBitmap(f, { imageOrientation: "from-image" });
    const e = Math.min(1, 2400 / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * e); c.height = Math.round(img.height * e);
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0, c.width, c.height);
    const b = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/jpeg", 0.85));
    return b && b.size < f.size ? new File([b], f.name.replace(/\.\w+$/, ".jpg"), { type: "image/jpeg" }) : f;
  } catch { return f; }
}

export function JuntarDocumentos({ tipos, donos, leituraAtiva, guardaFicheiros, inicial = "", abrirManual = false }: {
  tipos: Tipo[]; donos: Dono[]; leituraAtiva: boolean; guardaFicheiros: boolean; inicial?: string; abrirManual?: boolean;
}) {
  const uid = useId();
  const unico = donos.length === 1 ? chave(donos[0]) : inicial;
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [arrastar, setArrastar] = useState(false);
  const [ler, setLer] = useState(true);
  const [recusados, setRecusados] = useState<string[]>([]);
  const [aGuardar, setAGuardar] = useState(false);
  const [resumo, setResumo] = useState("");
  const entrada = useRef<HTMLInputElement>(null);
  const fila = useRef<{ k: number; f: File }[]>([]);
  const ativos = useRef(0);
  /** Dono e tipo já guardados neste lote: dois ficheiros do mesmo tipo largados juntos não se anulam um ao outro. */
  const guardados = useRef(new Set<string>());

  const mudar = (k: number, x: Partial<Linha> | ((l: Linha) => Partial<Linha>)) =>
    setLinhas((ls) => ls.map((l) => (l.k === k ? { ...l, ...(typeof x === "function" ? x(l) : x) } : l)));
  const nomeDono = (d: Dono) => `${PREFIXO[d.entidade]} · ${d.nome}`;
  const repetidos = new Set(donos.map(nomeDono).filter((n, i, a) => a.indexOf(n) !== i));
  const opcoes = donos.map((d) => ({ id: chave(d), rotulo: repetidos.has(nomeDono(d)) ? `${nomeDono(d)} [${d.id.slice(0, 4)}]` : nomeDono(d) }));
  const tiposDe = (dono: string) => tipos.filter((t) => t.aplica_a === dono.split(":")[0]);

  async function lerUm(k: number, f: File) {
    mudar(k, { leitura: "a_ler" });
    let r: RespostaLeitura;
    try {
      const fd = new FormData();
      fd.set("ficheiro", f);
      r = await (await fetch("/documentos/ler", { method: "POST", body: fd })).json();
    } catch { r = { erro: "A leitura falhou. Preencha à mão." }; }
    mudar(k, (l) => {
      if ("erro" in r) return { leitura: "falhou", nota: r.erro };
      const avisos = [...r.avisos];
      const lido = r.entidade && r.entidade_id ? `${r.entidade}:${r.entidade_id}` : "";
      const conhecido = donos.some((d) => chave(d) === lido);
      if (lido && unico && lido !== unico) avisos.unshift(`O documento parece ser de ${r.lido_de}. Confirme de quem é.`);
      else if (!lido && r.lido_de && !unico) avisos.unshift(`Não encontrei "${r.lido_de}" na app. Escolha à mão ou crie a ficha primeiro.`);
      const nota = r.lido_de ? `Lido no documento: ${r.lido_de}` : "Dados lidos do documento";
      const ficha = lido && r.ficha.length ? { de: lido, campos: r.ficha.map((c) => ({ ...c, usar: c.sugerido })) } : null;
      // O que a pessoa já alterou não é substituído pela leitura.
      if (l.mexido) return { leitura: "lido", nota, avisos, ficha };
      const dono = unico || (conhecido ? lido : l.dono);
      const tipo = tiposDe(dono).some((t) => t.codigo === r.tipo_codigo) ? r.tipo_codigo! : tiposDe(dono).some((t) => t.codigo === l.tipo) ? l.tipo : "";
      return { leitura: "lido", nota, avisos, ficha, dono, tipo, descricao: r.descricao ?? "", emissao: r.data_emissao ?? "", validade: r.data_validade ?? "" };
    });
  }
  function andarFila() {
    while (ativos.current < PARALELO && fila.current.length) {
      const { k, f } = fila.current.shift()!;
      ativos.current++;
      void lerUm(k, f).finally(() => { ativos.current--; andarFila(); });
    }
  }

  async function juntar(lista: FileList | null | undefined) {
    if (!lista?.length) return;
    setResumo("");
    const mas: string[] = [], novas: Linha[] = [];
    const ext = new RegExp(`(${EXTENSOES_QAS.replaceAll(".", "\\.").replaceAll(",", "|")})$`, "i");
    for (const original of Array.from(lista)) {
      if (linhas.length + novas.length >= MAX_FICHEIROS_QAS) { mas.push(`${original.name}: máximo de ${MAX_FICHEIROS_QAS} ficheiros de cada vez.`); continue; }
      if (!ext.test(original.name)) { mas.push(`${original.name}: formato não suportado.`); continue; }
      const f = await reduzirFoto(original);
      if (f.size > MAX_BYTES_QAS) { mas.push(`${original.name}: tem mais de 4 MB. Guarde-o no SharePoint e registe-o com o link.`); continue; }
      if (linhas.some((l) => l.ficheiro.name === f.name && l.ficheiro.size === f.size)) { mas.push(`${original.name}: já está na lista.`); continue; }
      const s = sugerirPorFicheiro(f.name, unico ? donos.filter((d) => chave(d) === unico) : donos, tipos);
      const vaiLer = leituraAtiva && ler && eLegivel(f.name);
      novas.push({ k: ++seq, ficheiro: f, dono: unico || (s.dono ? chave(s.dono) : ""), tipo: s.dono || unico ? s.tipo ?? "" : "", descricao: "", emissao: "", validade: "",
        leitura: vaiLer ? "espera" : "", nota: "", avisos: [], mexido: false, estado: "", erro: "", feito: "", substituir: true, ficha: null });
    }
    setRecusados(mas);
    if (!linhas.some((l) => l.estado !== "guardado")) guardados.current.clear();
    setLinhas((ls) => [...ls.filter((l) => l.estado !== "guardado"), ...novas]);
    fila.current.push(...novas.filter((l) => l.leitura === "espera").map((l) => ({ k: l.k, f: l.ficheiro })));
    andarFila();
    if (entrada.current) entrada.current.value = "";
  }

  const falta = (l: Linha) => !l.dono ? "Escolha de quem é o documento." : !l.tipo ? "Escolha o tipo de documento."
    : tipos.find((t) => t.codigo === l.tipo)?.tem_validade && !l.validade ? "Este documento tem validade: indique a data." : "";

  async function guardarUm(l: Linha, comFicheiro: boolean): Promise<boolean> {
    mudar(l.k, { estado: "a_guardar", erro: "" });
    const fd = new FormData();
    const [entidade, id] = l.dono.split(":");
    for (const [k, v] of Object.entries({ entidade, entidade_id: id, tipo_codigo: l.tipo, descricao: l.descricao, data_emissao: l.emissao, data_validade: l.validade, nome_ficheiro: l.ficheiro.name })) fd.set(k, v);
    if (comFicheiro) fd.set("ficheiro", l.ficheiro);
    const par = `${l.dono}|${l.tipo}`;
    if (l.substituir && !guardados.current.has(par)) fd.set("substituir", "1");
    const campos = l.ficha?.de === l.dono ? l.ficha.campos.filter((c) => c.usar) : [];
    if (campos.length) fd.set("ficha", JSON.stringify(Object.fromEntries(campos.map((c) => [c.campo, c.valor]))));
    const r: Resultado = await guardarDocumento({}, fd).catch(() => ({ erro: "Sem resposta do servidor. Confirme na lista se o documento ficou registado antes de repetir." }));
    if (r.erro) { mudar(l.k, { estado: "", erro: r.erro }); return false; }
    guardados.current.add(par);
    mudar(l.k, { estado: "guardado", erro: "", feito: (r.ok ?? "").replace("Documento registado.", "").trim() });
    return true;
  }
  async function guardarTodos() {
    setAGuardar(true); setResumo("");
    let ok = 0, mal = 0;
    for (const l of linhas.filter((x) => x.estado !== "guardado")) {
      const f = falta(l);
      if (f) { mudar(l.k, { erro: f }); mal++; continue; }
      if (await guardarUm(l, guardaFicheiros)) ok++; else mal++;
    }
    setResumo(`${ok} ${ok === 1 ? "documento guardado" : "documentos guardados"}${mal ? `, ${mal} por resolver` : ""}.`);
    setAGuardar(false);
  }

  const porGuardar = linhas.filter((l) => l.estado !== "guardado");
  const aLer = linhas.filter((l) => l.leitura === "espera" || l.leitura === "a_ler").length;
  const editar = (l: Linha, x: Partial<Linha>) => mudar(l.k, { ...x, mexido: true, erro: "" });
  const mudarDono = (l: Linha, dono: string) => editar(l, { dono, tipo: tiposDe(dono).some((t) => t.codigo === l.tipo) ? l.tipo : "" });

  return (
    <div className="space-y-3">
      <div
        onDragOver={(e) => { e.preventDefault(); setArrastar(true); }}
        onDragLeave={() => setArrastar(false)}
        onDrop={(e) => { e.preventDefault(); setArrastar(false); if (!aGuardar) void juntar(e.dataTransfer.files); }}
        className={`rounded-md border-2 border-dashed p-4 text-center transition ${arrastar ? "border-brand bg-brand-tint" : "border-line-strong"}`}
      >
        <p className="font-semibold">Largue aqui os documentos, vários de uma vez</p>
        <p className="text-sm text-muted">PDF, fotografia, Word ou Excel, até 4 MB cada. Confirma os dados antes de guardar.</p>
        <button type="button" className="btn-sec mt-2" disabled={aGuardar} onClick={() => entrada.current?.click()}>Escolher ficheiros ou tirar foto</button>
        <input ref={entrada} type="file" multiple accept={EXTENSOES_QAS} className="hidden" aria-label="Ficheiros a juntar" onChange={(e) => void juntar(e.target.files)} />
        {leituraAtiva && (
          <label className="mt-3 flex items-center justify-center gap-2 text-sm">
            <input type="checkbox" checked={ler} onChange={(e) => setLer(e.target.checked)} /> Ler os dados automaticamente (envia o ficheiro para a API do Claude)
          </label>
        )}
        {!guardaFicheiros && <p className="mt-2 text-sm text-warning">A ligação ao SharePoint não está configurada: ficam registados os dados, mas não o ficheiro.</p>}
      </div>

      {recusados.length > 0 && <ul role="alert" className="rounded-md bg-negative-tint px-3 py-2 text-sm text-negative">{recusados.map((r) => <li key={r}>{r}</li>)}</ul>}

      {porGuardar.length > 1 && !unico && (
        <div className="flex flex-wrap items-end gap-3 rounded-md bg-surface-100 p-3">
          <div className="min-w-0 flex-1 sm:max-w-md">
            <label className="rotulo" htmlFor={`${uid}-todos`}>São todos de</label>
            <Pesquisa id={`${uid}-todos`} name="todos" opcoes={opcoes} valor="" placeholder="Obra, empresa ou trabalhador"
              onChange={(v) => { if (v) setLinhas((ls) => ls.map((l) => l.estado === "guardado" ? l : { ...l, dono: v, tipo: tiposDe(v).some((t) => t.codigo === l.tipo) ? l.tipo : "", mexido: true, erro: "" })); }} />
          </div>
        </div>
      )}

      {linhas.map((l) => {
        const id = `${uid}-${l.k}`;
        const t = tipos.find((x) => x.codigo === l.tipo);
        if (l.estado === "guardado") return <p key={l.k} className="rounded-md bg-positive-tint px-3 py-2 text-sm text-positive">✓ {l.ficheiro.name} guardado{l.feito && `. ${l.feito}`}</p>;
        return (
          <fieldset key={l.k} disabled={aGuardar || l.estado === "a_guardar"} className="space-y-2 rounded-md border border-line p-3" data-ficheiro={l.ficheiro.name}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate font-medium">{l.ficheiro.name}</p>
                <p className="text-xs text-muted" role="status">
                  {l.estado === "a_guardar" ? "A guardar…" : l.leitura === "espera" ? "À espera de leitura…" : l.leitura === "a_ler" ? "A ler o documento…" : l.nota}
                </p>
              </div>
              <button type="button" className="shrink-0 text-xs text-negative hover:underline" onClick={() => { fila.current = fila.current.filter((x) => x.k !== l.k); setLinhas((ls) => ls.filter((x) => x.k !== l.k)); }}>Retirar</button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {!unico && (
                <div>
                  <label className="rotulo" htmlFor={`${id}-dono`}>De quem *</label>
                  <Pesquisa id={`${id}-dono`} name="dono" opcoes={opcoes} valor={l.dono} onChange={(v) => mudarDono(l, v)} placeholder="Obra, empresa ou trabalhador" />
                </div>
              )}
              <div>
                <label className="rotulo" htmlFor={`${id}-tipo`}>Tipo de documento *</label>
                <select id={`${id}-tipo`} value={l.tipo} onChange={(e) => editar(l, { tipo: e.target.value })} className="campo" disabled={!l.dono}>
                  <option value="">{l.dono ? "Escolha…" : "Escolha primeiro de quem é"}</option>
                  {tiposDe(l.dono).map((x) => <option key={x.codigo} value={x.codigo}>{x.nome}</option>)}
                </select>
              </div>
              <div>
                <label className="rotulo" htmlFor={`${id}-validade`}>{t?.tem_validade ? "Válido até *" : "Válido até"}</label>
                <input id={`${id}-validade`} type="date" value={l.validade} onChange={(e) => editar(l, { validade: e.target.value })} className="campo" />
              </div>
              <div>
                <label className="rotulo" htmlFor={`${id}-emissao`}>Emissão</label>
                <input id={`${id}-emissao`} type="date" value={l.emissao} onChange={(e) => editar(l, { emissao: e.target.value })} className="campo" />
              </div>
              <div>
                <label className="rotulo" htmlFor={`${id}-descricao`}>Descrição</label>
                <input id={`${id}-descricao`} value={l.descricao} maxLength={300} onChange={(e) => editar(l, { descricao: e.target.value })} className="campo" placeholder="Ex.: apólice n.º …" />
              </div>
            </div>
            {l.ficha && l.ficha.de === l.dono && (
              <fieldset className="rounded-md bg-surface-100 p-3">
                <legend className="sr-only">Dados para a ficha do trabalhador</legend>
                <p className="mb-2 text-sm font-medium">Passar para a ficha do trabalhador</p>
                <div className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-2">
                  {l.ficha.campos.map((c) => {
                    const ver = (v: string) => (eDataLida(c.campo) ? dataPt(v) : v);
                    return (
                      <label key={c.campo} className="flex items-start gap-2">
                        <input type="checkbox" className="mt-1" checked={c.usar} onChange={(e) => mudar(l.k, (x) => ({ ficha: x.ficha && { ...x.ficha, campos: x.ficha.campos.map((y) => (y.campo === c.campo ? { ...y, usar: e.target.checked } : y)) } }))} />
                        <span><span className="text-muted">{CAMPOS_LIDOS[c.campo]}:</span> {ver(c.valor)}{c.atual && <span className="block text-xs text-warning">na ficha está {ver(c.atual)}</span>}</span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            )}
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={l.substituir} onChange={(e) => mudar(l.k, { substituir: e.target.checked })} /> Se já houver um deste tipo, o antigo passa a Inativo
            </label>
            {l.avisos.length > 0 && <ul className="text-xs text-warning">{l.avisos.map((a) => <li key={a}>{a}</li>)}</ul>}
            {l.erro && (
              <div className="flex flex-wrap items-center gap-3">
                <p role="alert" className="text-sm text-negative">{l.erro}</p>
                {guardaFicheiros && !falta(l) && <button type="button" className="text-xs text-brand-ink hover:underline" onClick={() => void guardarUm(l, false)}>Registar só os dados, sem o ficheiro</button>}
              </div>
            )}
          </fieldset>
        );
      })}

      {(porGuardar.length > 0 || resumo) && (
        <div className="flex flex-wrap items-center gap-3">
          {porGuardar.length > 0 && (
            <button type="button" className="btn" disabled={aGuardar || aLer > 0} onClick={() => void guardarTodos()}>
              {aGuardar ? "A guardar…" : aLer ? `A ler ${aLer}…` : `Guardar ${porGuardar.length} ${porGuardar.length === 1 ? "documento" : "documentos"}`}
            </button>
          )}
          {resumo && <p role="status" className="text-sm">{resumo}</p>}
        </div>
      )}

      <details open={abrirManual}>
        <summary className="cursor-pointer text-sm text-brand-ink">Registar sem ficheiro ou com um link do SharePoint</summary>
        <div className="mt-3"><FormDocumento tipos={tipos} donos={donos} /></div>
      </details>
      {!unico && <p className="text-xs text-muted">Falta a empresa ou o trabalhador? Crie a ficha em <Link href="/empresas" className="text-brand-ink hover:underline">Empresas</Link>.</p>}
    </div>
  );
}
