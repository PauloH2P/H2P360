"use client";

import { Fragment, startTransition, useActionState, useMemo, useRef, useState, type ReactNode } from "react";
import type { Resultado } from "@/app/(app)/acoes";
import { criarDocumentoCompleto, lerFicheiroDocumento, linhasExcelNovo, type ResultadoLeitura } from "@/app/(app)/docs-acoes";
import { precosParaDocumento, type PrecosDoc } from "@/app/(app)/compras-acoes";
import { chaveRef } from "@/lib/artigos-excel";
import { EXTENSOES_LEITURA, MAX_BYTES_LEITURA, seriePara, totaisDoc, totalLinha } from "@/lib/documentos";
import { euro, pct } from "@/lib/compras";
import { CamposTransporte, type SerieOpcao, type TipoOpcao } from "@/components/FormsDocs";

// Ecrã "Novo documento": cabeçalho, linhas editáveis e totais num só formulário.
// O número, o utilizador e a data/hora são registados no servidor ao guardar.
// A zona para largar ficheiros lê propostas, guias e faturas (PDF, foto ou Excel) e preenche o formulário para rever.

type Opcao = { id: string; nome: string };
type Artigo = { id: string; referencia: string; designacao: string; unidade: string; preco_custo: number | null };
type Linha = {
  k: number; artigo_id: string | null; referencia: string; designacao: string; quantidade: string; unidade: string;
  preco_unitario: string; desconto_pct: string; iva_pct: string; lida?: boolean;
  /** De onde veio o preço preenchido pela app; sai quando alguém o altera. */
  origem?: "fornecedor" | "custo";
};

const num = (t: string): number => {
  const s = t.trim().replace(/\s|€|%/g, "");
  if (!s) return 0;
  return Number(/,\d*$/.test(s) ? s.replace(/\./g, "").replace(",", ".") : s);
};
const dec = (v: number | null | undefined) => (v == null ? "" : String(v).replace(".", ","));
let seq = 0;
const novaLinha = (iva: string, x: Partial<Linha> = {}): Linha => ({
  k: ++seq, artigo_id: null, referencia: "", designacao: "", quantidade: "", unidade: "un", preco_unitario: "", desconto_pct: "0", iva_pct: iva, ...x,
});
const linhaVazia = (l: Linha) => !l.designacao.trim() && !l.referencia.trim() && !l.quantidade.trim();

function Campo({ id, rotulo, children, largo }: { id: string; rotulo: string; children: ReactNode; largo?: boolean }) {
  return (
    <div className={largo ? "sm:col-span-2" : undefined}>
      <label className="rotulo" htmlFor={id}>{rotulo}</label>
      {children}
    </div>
  );
}

/** Campo de pesquisa: escreve-se parte do nome e escolhe-se da lista; o id vai num campo escondido. */
export function Pesquisa({ id, name, opcoes, valor, onChange, required, placeholder }: {
  id: string; name: string; opcoes: { id: string; rotulo: string }[]; valor: string; onChange: (id: string) => void; required?: boolean; placeholder?: string;
}) {
  const atual = opcoes.find((o) => o.id === valor)?.rotulo ?? "";
  const [texto, setTexto] = useState(atual);
  const [ultimo, setUltimo] = useState(valor);
  if (ultimo !== valor) { setUltimo(valor); setTexto(atual); } // valor mudado por fora (ex.: leitura de um ficheiro)
  const escolher = (t: string) => {
    setTexto(t);
    const o = opcoes.find((x) => x.rotulo.toLowerCase() === t.trim().toLowerCase());
    const novo = o?.id ?? "";
    setUltimo(novo);
    if (novo !== valor) onChange(novo);
  };
  return (
    <>
      <input id={id} list={`${id}-lista`} value={texto} onChange={(e) => escolher(e.target.value)} required={required} placeholder={placeholder ?? "Escreva para pesquisar…"}
        autoComplete="off" className={`campo ${texto && !valor ? "border-warning" : ""}`} aria-invalid={!!texto && !valor} />
      <datalist id={`${id}-lista`}>{opcoes.map((o) => <option key={o.id} value={o.rotulo} />)}</datalist>
      <input type="hidden" name={name} value={valor} />
      {texto && !valor && <p className="mt-1 text-xs text-warning">Escolha uma opção da lista.</p>}
    </>
  );
}

export function NovoDocumento({ tipos, series, obras, fornecedores, clientes, moradas, responsaveis, artigos, unidades, inicial, leituraAtiva, matriculas }: {
  tipos: TipoOpcao[]; series: SerieOpcao[]; obras: { id: string; codigo: string; nome: string }[]; fornecedores: Opcao[]; clientes: Opcao[];
  moradas: { id: string; descricao: string; obra_id: string | null }[]; responsaveis: Opcao[]; artigos: Artigo[]; unidades: string[];
  inicial?: { tipo?: string; obra?: string; fornecedor?: string; precos?: PrecosDoc; eu?: string }; leituraAtiva: boolean; matriculas: string[];
}) {
  const [estado, acao, pendente] = useActionState<Resultado, FormData>(criarDocumentoCompleto, {});
  const hojeIso = new Date().toISOString().slice(0, 10);
  const [tipoId, setTipoId] = useState(inicial?.tipo ?? tipos[0]?.id ?? "");
  const [obraId, setObraId] = useState(inicial?.obra ?? "");
  const [data, setData] = useState(hojeIso);
  const [fornecedorId, setFornecedorId] = useState(inicial?.fornecedor ?? "");
  const [clienteId, setClienteId] = useState("");
  const [moradaId, setMoradaId] = useState("");
  const [cargaId, setCargaId] = useState("");
  const [respId, setRespId] = useState(inicial?.eu ?? "");
  const [obs, setObs] = useState("");
  const [ivaPadrao, setIvaPadrao] = useState("23");
  const [linhas, setLinhas] = useState<Linha[]>(() => [novaLinha("23")]);
  const [erroLocal, setErroLocal] = useState("");

  const tipo = tipos.find((t) => t.id === tipoId);
  const seriesTipo = useMemo(() => series.filter((s) => tipo?.series.includes(s.id) && s.ativo), [series, tipo]);
  const serieOmissao = seriePara(seriesTipo, data)?.id ?? "";
  const moradasObra = moradas.filter((m) => !m.obra_id || m.obra_id === obraId);
  const porRef = useMemo(() => new Map(artigos.map((a) => [a.referencia.toLowerCase(), a])), [artigos]);
  const unidadesSet = useMemo(() => new Map(unidades.map((u) => [u.toLowerCase(), u])), [unidades]);

  const validas = linhas.filter((l) => !linhaVazia(l));
  const totais = totaisDoc(validas.map((l) => ({ quantidade: num(l.quantidade), preco_unitario: num(l.preco_unitario), desconto_pct: num(l.desconto_pct), iva_pct: num(l.iva_pct) })));

  // ---------- Preços do fornecedor escolhido ----------
  const [precos, setPrecos] = useState<PrecosDoc>(inicial?.precos ?? []);
  const [aProcurar, setAProcurar] = useState(false);
  const pedido = useRef(0);
  const artigoDe = (ref: string, ps: PrecosDoc) => {
    const k = chaveRef(ref);
    if (!k) return undefined;
    const id = ps.find((p) => p.referencia_fornecedor && chaveRef(p.referencia_fornecedor) === k)?.artigo_id;
    return porRef.get(k) ?? (id ? artigos.find((a) => a.id === id) : undefined);
  };
  /** Preço para uma linha: o do fornecedor ou, se ele não tiver, o último preço de custo. */
  const precoDe = (a: Artigo, ps: PrecosDoc): Pick<Linha, "preco_unitario" | "desconto_pct" | "origem"> => {
    const p = ps.find((x) => x.artigo_id === a.id);
    return p ? { preco_unitario: dec(p.preco), desconto_pct: dec(p.desconto_pct), origem: "fornecedor" }
      : { preco_unitario: dec(a.preco_custo), desconto_pct: "0", origem: a.preco_custo != null ? "custo" : undefined };
  };
  /** Troca de fornecedor: atualiza os preços que a app preencheu e deixa os que foram escritos à mão ou lidos de um ficheiro. */
  async function mudarFornecedor(id: string) {
    setFornecedorId(id);
    const n = ++pedido.current;
    setAProcurar(!!id);
    const ps = id ? await precosParaDocumento(id).catch(() => [] as PrecosDoc) : [];
    if (n !== pedido.current) return;
    setAProcurar(false);
    setPrecos(ps);
    setLinhas((ls) => ls.map((l) => {
      const a = l.artigo_id ? artigos.find((x) => x.id === l.artigo_id) : artigoDe(l.referencia, ps);
      if (!a) return l;
      const ligada = { ...l, artigo_id: a.id, designacao: l.designacao || a.designacao, lida: l.artigo_id ? l.lida : false };
      return l.origem || !num(l.preco_unitario) ? { ...ligada, ...precoDe(a, ps) } : ligada;
    }));
  }

  const mudar = (k: number, x: Partial<Linha>) => setLinhas((ls) => ls.map((l) => (l.k === k ? { ...l, ...x } : l)));
  const mudarRef = (l: Linha, ref: string) => {
    const a = artigoDe(ref, precos);
    mudar(l.k, a
      ? { referencia: ref, artigo_id: a.id, designacao: l.designacao || a.designacao, unidade: a.unidade, ...(l.origem || !l.preco_unitario ? precoDe(a, precos) : {}) }
      : { referencia: ref, artigo_id: null });
  };
  /** Acrescenta linhas lidas de um ficheiro; se só houver a linha vazia inicial, substitui-a. */
  const acrescentar = (novas: { referencia: string | null; designacao: string; quantidade: number; unidade: string | null; preco_unitario: number; desconto_pct: number; iva_pct?: number | null }[], iva: string, lida: boolean) => {
    const conv = novas.map((n) => {
      const a = n.referencia ? artigoDe(n.referencia, precos) : undefined;
      return novaLinha(iva, {
        artigo_id: a?.id ?? null, referencia: n.referencia ?? "", designacao: n.designacao, quantidade: dec(n.quantidade),
        unidade: (n.unidade && unidadesSet.get(n.unidade.toLowerCase())) || a?.unidade || "un", preco_unitario: dec(n.preco_unitario),
        desconto_pct: dec(n.desconto_pct || 0), iva_pct: n.iva_pct != null ? dec(n.iva_pct) : iva, lida: lida && !a,
        ...(a && !n.preco_unitario ? precoDe(a, precos) : {}),
      });
    });
    setLinhas((ls) => [...ls.filter((l) => !linhaVazia(l)), ...conv]);
  };

  // ---------- Leitura de ficheiros ----------
  const [lendo, setLendo] = useState(false);
  const [arrastar, setArrastar] = useState(false);
  const [leitura, setLeitura] = useState<Extract<ResultadoLeitura, { linhas: unknown }> | null>(null);
  const [erroLeitura, setErroLeitura] = useState("");
  const entrada = useRef<HTMLInputElement>(null);

  async function ler(f: File) {
    setErroLeitura(""); setLeitura(null);
    if (f.size > MAX_BYTES_LEITURA) { setErroLeitura("O ficheiro tem mais de 10 MB."); return; }
    setLendo(true);
    try {
      const fd = new FormData();
      fd.set("ficheiro", f);
      const r = await lerFicheiroDocumento(fd);
      if ("erro" in r) { setErroLeitura(r.erro); return; }
      setLeitura(r);
      if (r.cliente_id && tipo?.tipo_entidade === "clientes") setClienteId(r.cliente_id);
      if (r.obra_id && !obraId) setObraId(r.obra_id);
      const extra = [r.numero_documento && `Doc. do fornecedor: ${r.numero_documento}${r.data ? ` de ${r.data.split("-").reverse().join("-")}` : ""}`, r.observacoes]
        .filter(Boolean).join("\n");
      if (extra) setObs((o) => (o ? `${o}\n${extra}` : extra).slice(0, 4000));
      acrescentar(r.linhas, ivaPadrao, true);
      // Depois das linhas, para as ligar também pelas referências deste fornecedor
      if (r.fornecedor_id && tipo?.tipo_entidade === "fornecedores") await mudarFornecedor(r.fornecedor_id);
    } catch {
      setErroLeitura("Não foi possível ler o ficheiro. Tente outra vez.");
    } finally {
      setLendo(false);
    }
  }

  // ---------- Importar linhas XLS ----------
  const [xlsAberto, setXlsAberto] = useState(false);
  const [xlsMsg, setXlsMsg] = useState("");
  const [xlsPendente, setXlsPendente] = useState(false);
  const xlsFicheiro = useRef<HTMLInputElement>(null);
  const [xlsIva, setXlsIva] = useState("23");
  async function importarXls() {
    const f = xlsFicheiro.current?.files?.[0];
    if (!f) { setXlsMsg("Escolha o ficheiro Excel."); return; }
    const iva = num(xlsIva);
    if (!(iva >= 0 && iva <= 100)) { setXlsMsg("Taxa de IVA inválida."); return; }
    setXlsPendente(true); setXlsMsg("");
    try {
      const fd = new FormData();
      fd.set("ficheiro", f);
      const r = await linhasExcelNovo(fd);
      if ("erro" in r) { setXlsMsg(r.erro); return; }
      acrescentar(r.linhas, dec(iva), false);
      setXlsMsg(`${r.linhas.length} linha(s) importada(s).`);
      setXlsAberto(false);
    } catch {
      setXlsMsg("Não foi possível ler o ficheiro.");
    } finally {
      setXlsPendente(false);
    }
  }

  function antesDeGuardar(e: React.FormEvent<HTMLFormElement>) {
    setErroLocal("");
    const fd = new FormData(e.currentTarget);
    e.preventDefault();
    if (!validas.length) { setErroLocal("Acrescente pelo menos uma linha com designação e quantidade."); return; }
    const out = [];
    for (const [i, l] of validas.entries()) {
      const q = num(l.quantidade), p = num(l.preco_unitario), d = num(l.desconto_pct), t = num(l.iva_pct);
      if (!l.designacao.trim() && !l.artigo_id) { setErroLocal(`Linha ${i + 1}: falta a designação.`); return; }
      if (!(q > 0)) { setErroLocal(`Linha ${i + 1}: quantidade inválida.`); return; }
      if (!(p >= 0) || !(d >= 0 && d <= 100) || !(t >= 0 && t <= 100)) { setErroLocal(`Linha ${i + 1}: preço, desconto ou IVA inválido.`); return; }
      out.push({ artigo_id: l.artigo_id, referencia: l.referencia.trim() || null, designacao: l.designacao.trim() || null, quantidade: q,
        unidade: l.unidade || null, preco_unitario: l.preco_unitario.trim() ? p : null, desconto_pct: d, iva_pct: t });
    }
    fd.set("linhas", JSON.stringify(out));
    startTransition(() => acao(fd));
  }

  const somaLida = leitura?.total_sem_iva;
  const diferenca = somaLida != null && Math.abs(somaLida - totais.base) > 0.02;
  const opObras = obras.map((o) => ({ id: o.id, rotulo: `${o.codigo} · ${o.nome}` }));
  const opForn = fornecedores.map((f) => ({ id: f.id, rotulo: f.nome }));
  const opCli = clientes.map((f) => ({ id: f.id, rotulo: f.nome }));
  const opMoradas = moradasObra.map((m) => ({ id: m.id, rotulo: m.descricao }));

  return (
    <form onSubmit={antesDeGuardar} className="space-y-4">
      {/* Zona para largar ficheiros */}
      <div
        onDragOver={(e) => { e.preventDefault(); setArrastar(true); }}
        onDragLeave={() => setArrastar(false)}
        onDrop={(e) => { e.preventDefault(); setArrastar(false); const f = e.dataTransfer.files?.[0]; if (f && !lendo) ler(f); }}
        className={`cartao border-2 border-dashed text-center transition ${arrastar ? "border-brand bg-brand-tint" : "border-line"}`}
      >
        <p className="font-semibold">{lendo ? "A ler o documento…" : "Largue aqui a proposta, guia ou fatura do fornecedor"}</p>
        <p className="text-sm text-muted">
          {leituraAtiva ? "PDF, fotografia ou Excel. O formulário fica preenchido para rever; nada é gravado sem carregar em Guardar." : "Excel com colunas Designação e Quantidade. Para PDF e fotografias falta configurar a chave da API do Claude em BACKOFFICE → Configurações."}
        </p>
        <div className="mt-2 flex flex-wrap justify-center gap-2">
          <button type="button" className="btn-sec" disabled={lendo} onClick={() => entrada.current?.click()}>{lendo ? "A ler…" : "Escolher ficheiro ou tirar foto"}</button>
          <a href="/documentos-emitidos/modelo" download className="btn-sec">Descarregar modelo Excel</a>
        </div>
        <input ref={entrada} type="file" className="hidden" accept={`${EXTENSOES_LEITURA},image/*`} aria-label="Ficheiro a ler"
          onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) ler(f); }} />
        {erroLeitura && <p className="mt-2 text-sm text-negative" role="alert">{erroLeitura}</p>}
      </div>

      {leitura && (
        <div className="cartao space-y-1 border-warning bg-warning-tint text-sm" role="status">
          <p className="font-semibold">
            {leitura.origem === "claude" ? "Lido pelo Claude" : "Lido do Excel"}: {leitura.linhas.length} linha(s)
            {leitura.entidade_nome && <> · {leitura.entidade_nome}{leitura.entidade_nif && ` (NIF ${leitura.entidade_nif})`}{leitura.fornecedor_id || leitura.cliente_id ? " ✓" : " · não encontrado"}</>}
            {leitura.obra_lida && <> · obra: {leitura.obra_lida}{leitura.obra_id ? " ✓" : " · não encontrada"}</>}
          </p>
          <p>Confirme tudo antes de guardar. As linhas a amarelo não têm artigo correspondente.</p>
          {diferenca && <p className="font-semibold text-negative">O total sem IVA do documento ({euro(somaLida)}) não bate com a soma das linhas ({euro(totais.base)}).</p>}
          {leitura.avisos.map((a, i) => <p key={i}>• {a}</p>)}
        </div>
      )}

      {/* Cabeçalho */}
      <section className="cartao grid gap-3 sm:grid-cols-2">
        <Campo id="tipo_documento_id" rotulo="Tipo de documento *">
          <select id="tipo_documento_id" name="tipo_documento_id" value={tipoId} onChange={(e) => setTipoId(e.target.value)} className="campo">
            {tipos.map((t) => <option key={t.id} value={t.id}>{t.codigo ? `${t.codigo} · ` : ""}{t.nome}</option>)}
          </select>
        </Campo>
        <Campo id="serie_id" rotulo="Série *">
          <select id="serie_id" name="serie_id" key={`${tipoId}-${serieOmissao}`} defaultValue={serieOmissao} className="campo">
            {!seriesTipo.length && <option value="">Sem séries para este tipo</option>}
            {seriesTipo.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}
          </select>
        </Campo>
        {tipo?.tipo_entidade === "fornecedores" && (
          <Campo id="fornecedor" rotulo="Fornecedor *">
            <Pesquisa id="fornecedor" name="fornecedor_id" opcoes={opForn} valor={fornecedorId} onChange={mudarFornecedor} required />
          </Campo>
        )}
        {tipo?.tipo_entidade === "clientes" && (
          <Campo id="cliente" rotulo="Cliente *">
            <Pesquisa id="cliente" name="cliente_id" opcoes={opCli} valor={clienteId} onChange={setClienteId} required />
          </Campo>
        )}
        <Campo id="obra" rotulo="Obra *">
          <Pesquisa id="obra" name="obra_id" opcoes={opObras} valor={obraId} onChange={(v) => { setObraId(v); setMoradaId(""); }} required placeholder="Código ou nome da obra…" />
        </Campo>
        {tipo?.natureza === "transporte" && (
          <>
            <Campo id="morada_carga" rotulo="Morada de carga *">
              <Pesquisa id="morada_carga" name="morada_carga_id" opcoes={moradas.map((m) => ({ id: m.id, rotulo: m.descricao }))} valor={cargaId} onChange={setCargaId} required
                placeholder={moradas.length ? "Escreva para pesquisar…" : "Crie primeiro a morada em Moradas de Descarga"} />
            </Campo>
            <CamposTransporte matriculas={matriculas} />
          </>
        )}
        <Campo id="morada" rotulo={`Morada de descarga${tipo?.obriga_morada_descarga ? " *" : ""}`}>
          <Pesquisa id="morada" name="morada_descarga_id" opcoes={opMoradas} valor={moradaId} onChange={setMoradaId} required={tipo?.obriga_morada_descarga} placeholder={opMoradas.length ? "Escreva para pesquisar…" : "Sem moradas para esta obra"} />
        </Campo>
        <Campo id="responsavel_id" rotulo="Responsável da obra *">
          <select id="responsavel_id" name="responsavel_id" required value={respId} onChange={(e) => setRespId(e.target.value)} className="campo">
            <option value="" disabled>Escolha…</option>
            {responsaveis.map((r) => <option key={r.id} value={r.id}>{r.nome}</option>)}
          </select>
        </Campo>
        <Campo id="data" rotulo="Data">
          <input id="data" name="data" type="date" value={data} onChange={(e) => setData(e.target.value)} className="campo" />
        </Campo>
        <Campo id="observacoes" rotulo="Observações" largo>
          <textarea id="observacoes" name="observacoes" rows={2} value={obs} onChange={(e) => setObs(e.target.value)} maxLength={4000} className="campo" />
        </Campo>
      </section>

      {/* Linhas */}
      <section className="cartao space-y-3 p-0">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-4">
          <h2 className="font-semibold">Linhas</h2>
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1 text-sm" htmlFor="iva-padrao">IVA das linhas novas
              <input id="iva-padrao" value={ivaPadrao} onChange={(e) => setIvaPadrao(e.target.value)} inputMode="decimal" className="campo w-16" />%</label>
            <button type="button" className="btn-sec" onClick={() => setXlsAberto((v) => !v)}>Importar linhas XLS</button>
            <button type="button" className="btn-sec" onClick={() => setLinhas((ls) => [...ls, novaLinha(ivaPadrao)])}>+ Adicionar linha</button>
          </div>
        </div>
        {xlsAberto && (
          <div className="mx-4 flex flex-wrap items-end gap-3 rounded border border-line p-3">
            <div>
              <label className="rotulo" htmlFor="xls-ficheiro">Ficheiro Excel *</label>
              <input id="xls-ficheiro" ref={xlsFicheiro} type="file" accept=".xlsx,.xlsm,.csv" className="campo" />
            </div>
            <div className="w-36">
              <label className="rotulo" htmlFor="xls-iva">Taxa de IVA a aplicar (%) *</label>
              <input id="xls-iva" value={xlsIva} onChange={(e) => setXlsIva(e.target.value)} inputMode="decimal" className="campo" />
            </div>
            <button type="button" className="btn-sec" disabled={xlsPendente} onClick={importarXls}>{xlsPendente ? "A importar…" : "Importar"}</button>
            <p className="w-full text-xs text-muted">Colunas reconhecidas: Referência, Designação, Quantidade, Unidade, Preço unitário, Desconto %. Até 5 MB e 500 linhas.</p>
          </div>
        )}
        {xlsMsg && <p className="px-4 text-sm">{xlsMsg}</p>}
        <datalist id="artigos-ref">{artigos.map((a) => <option key={a.id} value={a.referencia}>{a.designacao}</option>)}</datalist>
        <div className="overflow-x-auto">
          <table className="tabela">
            <thead>
              <tr><th>Referência</th><th>Designação *</th><th>Qtd. *</th><th>Un.</th><th>Preço unit.</th><th>Desc. %</th><th>IVA %</th><th className="text-right">Total líquido</th><th /></tr>
            </thead>
            <tbody>
              {linhas.map((l, i) => {
                const tl = totalLinha(num(l.quantidade), num(l.preco_unitario), num(l.desconto_pct));
                return (
                  <tr key={l.k} className={l.lida ? "bg-warning-tint" : undefined}>
                    <td><input aria-label={`Referência da linha ${i + 1}`} list="artigos-ref" value={l.referencia} onChange={(e) => mudarRef(l, e.target.value)} className="campo w-28 font-mono text-xs" autoComplete="off" /></td>
                    <td><input aria-label={`Designação da linha ${i + 1}`} value={l.designacao} onChange={(e) => mudar(l.k, { designacao: e.target.value })} maxLength={500} className="campo min-w-44" /></td>
                    <td><input aria-label={`Quantidade da linha ${i + 1}`} value={l.quantidade} onChange={(e) => mudar(l.k, { quantidade: e.target.value })} inputMode="decimal" className="campo w-20" /></td>
                    <td>
                      <select aria-label={`Unidade da linha ${i + 1}`} value={l.unidade} onChange={(e) => mudar(l.k, { unidade: e.target.value })} className="campo w-20">
                        {(unidades.includes(l.unidade) ? unidades : [l.unidade, ...unidades]).map((u) => <option key={u} value={u}>{u}</option>)}
                      </select>
                    </td>
                    <td><input aria-label={`Preço unitário da linha ${i + 1}`} value={l.preco_unitario} onChange={(e) => mudar(l.k, { preco_unitario: e.target.value, origem: undefined })} inputMode="decimal" placeholder="0,00" className={`campo w-24 ${l.preco_unitario.trim() && num(l.preco_unitario) === 0 ? "border-negative" : ""}`} />
                      {l.origem && <span className="block text-xs text-muted">{l.origem === "fornecedor" ? "do fornecedor" : "último custo"}</span>}</td>
                    <td><input aria-label={`Desconto da linha ${i + 1}`} value={l.desconto_pct} onChange={(e) => mudar(l.k, { desconto_pct: e.target.value, origem: undefined })} inputMode="decimal" className="campo w-16" /></td>
                    <td><input aria-label={`IVA da linha ${i + 1}`} value={l.iva_pct} onChange={(e) => mudar(l.k, { iva_pct: e.target.value })} inputMode="decimal" className="campo w-16" /></td>
                    <td className="whitespace-nowrap text-right tabular-nums">{Number.isFinite(tl) ? euro(tl) : "—"}</td>
                    <td><button type="button" className="px-2 text-lg text-muted hover:text-negative" aria-label={`Remover linha ${i + 1}`} onClick={() => setLinhas((ls) => (ls.length > 1 ? ls.filter((x) => x.k !== l.k) : [novaLinha(ivaPadrao)]))}>×</button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <Totais t={totais} />
      </section>

      <div className="flex flex-wrap items-center gap-3">
        <button className="btn" disabled={pendente || lendo || aProcurar || !seriesTipo.length}>{pendente ? "A guardar…" : aProcurar ? "A procurar preços…" : "Guardar documento"}</button>
        <p className="text-xs text-muted">O número, o utilizador e a data/hora são registados ao guardar.</p>
        {(erroLocal || estado.erro) && <p className="w-full text-sm text-negative" role="alert">{erroLocal || estado.erro}</p>}
      </div>
    </form>
  );
}

/** Rodapé com os totais e o resumo do IVA por taxa. */
export function Totais({ t }: { t: ReturnType<typeof totaisDoc> }) {
  return (
    <div className="grid gap-4 border-t border-line p-4 sm:grid-cols-2">
      <div className="text-sm">
        <div className="rotulo">Resumo do IVA</div>
        <div className="grid max-w-sm grid-cols-3 gap-x-4 gap-y-1">
          <span className="text-xs text-muted">Taxa</span><span className="text-right text-xs text-muted">Base</span><span className="text-right text-xs text-muted">IVA</span>
          {t.porTaxa.map((x) => (
            <Fragment key={x.taxa}><span>{pct(x.taxa)}</span><span className="text-right tabular-nums">{euro(x.base)}</span><span className="text-right tabular-nums">{euro(x.iva)}</span></Fragment>
          ))}
          {!t.porTaxa.length && <span className="col-span-3 text-muted">—</span>}
        </div>
      </div>
      <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm sm:justify-self-end">
        <dt className="text-muted">Total líquido (antes de descontos)</dt><dd className="text-right tabular-nums">{euro(t.bruto)}</dd>
        <dt className="text-muted">Total de descontos</dt><dd className="text-right tabular-nums">{euro(t.descontos)}</dd>
        <dt className="text-muted">Base de incidência de IVA</dt><dd className="text-right tabular-nums">{euro(t.base)}</dd>
        <dt className="text-muted">Total de IVA</dt><dd className="text-right tabular-nums">{euro(t.iva)}</dd>
        <dt className="font-semibold">Total do documento</dt><dd className="text-right text-lg font-bold tabular-nums">{euro(t.total)}</dd>
      </dl>
    </div>
  );
}
