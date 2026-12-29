"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { criarOrcamento } from "@/app/(app)/fluxo-acoes";
import type { RespostaPedido } from "@/app/(app)/orcamentos/ler/route";
import { Campo, Escolha, opcoesNome } from "@/components/Campos";
import { MapaQuantidades } from "@/components/MapaQuantidades";
import { CamposOrcamento } from "@/components/Orcamento";
import type { Orcamento } from "@/lib/dados/comercial";
import { EXTENSOES_EMAIL, abrirEmail, eEmail } from "@/lib/email";
import { ficheirosExcel } from "@/lib/orcamento/nomes";
import { BYTES_PARTE, MAX_BYTES_EMAIL, MAX_BYTES_FICHEIRO, MAX_FICHEIROS, MAX_TEXTO_EMAIL, PASTA_CONSULTA, assuntoLimpo } from "@/lib/pedido-orcamento";

// Orçamento novo: larga-se o email do cliente, a app preenche os campos, a pessoa confirma e ao criar
// ficam feitos o orçamento e a pasta no SharePoint, com o email e os anexos.

type Pessoa = { id: string; nome: string };
type Ficheiro = { k: number; nome: string; dados: Blob; estado: "" | "a_enviar" | "enviado"; pct: number; erro: string };
type Criado = { id: string; pasta: string | null; aviso: string | null; parecidos: string[] };

let seq = 0;
const novo = (nome: string, dados: Blob): Ficheiro => ({ k: ++seq, nome, dados, estado: "", pct: 0, erro: "" });
const tamanho = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toLocaleString("pt-PT", { maximumFractionDigits: 1 })} MB`);

async function pedirJson(url: string, init: RequestInit): Promise<{ url?: string }> {
  const r = await fetch(url, init);
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.erro) throw new Error(d.erro ?? "O ficheiro não foi guardado.");
  return d;
}

async function enviar(id: string, f: Ficheiro, avancou: (pct: number) => void) {
  const rota = `/orcamentos/${id}/ficheiros`;
  const { url } = await pedirJson(rota, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ nome: f.nome, bytes: f.dados.size }) });
  for (let i = 0; i < f.dados.size; i += BYTES_PARTE) {
    const fim = Math.min(i + BYTES_PARTE, f.dados.size);
    await pedirJson(rota, { method: "PUT", headers: { "x-envio": url!, "x-intervalo": `bytes ${i}-${fim - 1}/${f.dados.size}`, "content-type": "application/octet-stream" }, body: f.dados.slice(i, fim) });
    avancou(Math.round((fim / f.dados.size) * 100));
  }
}

const Lista = ({ titulo, itens }: { titulo: string; itens: string[] }) => (
  <div className="text-sm"><p>{titulo}</p><ul className="list-disc pl-5">{itens.map((i) => <li key={i}>{i}</li>)}</ul></div>
);

export function NovoOrcamento({ numero, hoje, eu, clientes, pessoas, leituraAtiva, sharepoint, criaClientes }: {
  numero: string; hoje: string; eu: string; clientes: Pessoa[]; pessoas: Pessoa[]; leituraAtiva: boolean; sharepoint: boolean; criaClientes: boolean;
}) {
  const router = useRouter();
  const [valores, setValores] = useState<{ v: number; o: Partial<Orcamento> }>({ v: 0, o: {} });
  const [clienteNovo, setClienteNovo] = useState<string | null>(null);
  const [ficheiros, setFicheiros] = useState<Ficheiro[]>([]);
  const [leitura, setLeitura] = useState<{ a_ler: boolean; nota: string; avisos: string[] }>({ a_ler: false, nota: "", avisos: [] });
  const [arrastar, setArrastar] = useState(false);
  const [criarPasta, setCriarPasta] = useState(sharepoint);
  const [fase, setFase] = useState<"" | "a_criar" | "a_enviar" | "parado" | "feito">("");
  const [criado, setCriado] = useState<Criado | null>(null);
  const [erro, setErro] = useState("");
  const [repetidos, setRepetidos] = useState<string[]>([]);
  const form = useRef<HTMLFormElement>(null);
  const entrada = useRef<HTMLInputElement>(null);

  const mudar = (k: number, x: Partial<Ficheiro>) => setFicheiros((l) => l.map((f) => (f.k === k ? { ...f, ...x } : f)));

  /** Junta ao que já está escrito no formulário o que veio do email. */
  function preencher(novos: { [K in keyof Orcamento]?: Orcamento[K] | null }) {
    const atuais = Object.fromEntries([...new FormData(form.current!)].filter(([, v]) => typeof v === "string"));
    const lidos = Object.fromEntries(Object.entries(novos).filter(([, v]) => v));
    setValores((a) => ({ v: a.v + 1, o: { ...atuais, ...lidos } as Partial<Orcamento> }));
  }

  async function lerEmail(f: File) {
    setLeitura({ a_ler: true, nota: "A abrir o email…", avisos: [] });
    const juntar = (l: Ficheiro[]) => setFicheiros((a) => [...a, ...l].slice(0, MAX_FICHEIROS));
    let e;
    try { e = await abrirEmail(f.name, await f.arrayBuffer()); } catch {
      juntar([novo(f.name, f)]);
      return setLeitura({ a_ler: false, nota: "", avisos: ["Não consegui abrir este email. Fica guardado na pasta, mas os dados têm de ser preenchidos à mão."] });
    }
    juntar([novo(f.name, f), ...e.anexos.map((a) => novo(a.nome, new Blob([a.dados as BlobPart])))]);
    const interno = !e.deEmail || /@h2p\.pt$/i.test(e.deEmail);
    const doCabecalho: Partial<Orcamento> = {
      nome: assuntoLimpo(e.assunto).slice(0, 200), ...(e.data && { data_pedido: e.data }), ...(!interno && { pedido_por: e.de.slice(0, 100), contacto_email: e.deEmail }),
    };
    preencher(doCabecalho);
    if (!leituraAtiva) return setLeitura({ a_ler: false, nota: "Preenchi só o que está no cabeçalho do email: a leitura automática não está configurada.", avisos: [] });
    setLeitura({ a_ler: true, nota: "A ler o pedido…", avisos: [] });
    let r: RespostaPedido;
    try {
      r = await (await fetch("/orcamentos/ler", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({
        assunto: e.assunto.slice(0, 1000), de: `${e.de} <${e.deEmail ?? ""}>`.slice(0, 500), data: e.data, texto: e.texto.slice(0, MAX_TEXTO_EMAIL), anexos: e.anexos.slice(0, 200).map((a) => a.nome.slice(0, 300)),
      }) })).json();
    } catch { r = { erro: "A leitura falhou. Preencha à mão." }; }
    if ("erro" in r) return setLeitura({ a_ler: false, nota: "", avisos: [r.erro] });
    const { avisos, cliente_nome, ...dados } = r;
    const extra = [...avisos];
    if (!dados.cliente_id && cliente_nome) {
      if (criaClientes) { setClienteNovo(cliente_nome); extra.unshift(`«${cliente_nome}» não está na lista de clientes: é criado com o orçamento. Se já existir com outro nome, escolha-o da lista.`); }
      else extra.unshift(`«${cliente_nome}» não está na lista de clientes. Peça a quem gere os clientes para o criar.`);
    } else setClienteNovo(null);
    preencher(dados);
    setLeitura({ a_ler: false, nota: "Dados lidos do email. Confirme antes de criar.", avisos: extra });
  }

  async function largar(lista: FileList | null) {
    const todos = Array.from(lista ?? []);
    if (entrada.current) entrada.current.value = "";
    const avisos: string[] = [];
    const bons = todos.filter((f) => {
      const mal = !f.size ? "está vazio (uma pasta tem de ir em ZIP)" : f.size > MAX_BYTES_FICHEIRO ? "tem mais de 500 MB" : eEmail(f.name) && f.size > MAX_BYTES_EMAIL ? "tem mais de 150 MB" : "";
      if (mal) avisos.push(`${f.name} ${mal}: não foi junto.`);
      return !mal;
    });
    const temEmail = ficheiros.some((f) => eEmail(f.nome));
    const email = temEmail ? undefined : bons.find((f) => eEmail(f.name));
    setFicheiros((l) => [...l, ...bons.filter((f) => f !== email).map((f) => novo(f.name, f))].slice(0, MAX_FICHEIROS));
    if (email) await lerEmail(email);
    if (avisos.length) setLeitura((l) => ({ ...l, avisos: [...avisos, ...l.avisos] }));
  }

  async function enviarTodos(c: Criado, lista: Ficheiro[]) {
    setFase("a_enviar");
    let falhas = 0;
    for (const f of lista.filter((x) => x.estado !== "enviado")) {
      mudar(f.k, { estado: "a_enviar", pct: 0, erro: "" });
      try { await enviar(c.id, f, (pct) => mudar(f.k, { pct })); mudar(f.k, { estado: "enviado" }); }
      catch (e) { falhas++; mudar(f.k, { estado: "", erro: e instanceof Error ? e.message : "O ficheiro não foi guardado." }); }
    }
    if (falhas || c.aviso) setFase("parado");
    else if (c.parecidos.length || (c.pasta && ficheirosExcel(lista.map((f) => f.nome)).length)) setFase("feito");
    else router.push(`/orcamentos/${c.id}`);
  }

  async function criar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    if ((e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "repetir") fd.set("repetir", "sim");
    setErro(""); setRepetidos([]); setFase("a_criar");
    const r = await criarOrcamento(fd).catch(() => ({ erro: "Sem resposta do servidor. Confirme na lista se o orçamento ficou criado antes de repetir." }));
    if ("erro" in r) { setErro(r.erro); setFase(""); return; }
    if ("repetidos" in r) { setRepetidos(r.repetidos); setFase(""); return; }
    setCriado(r);
    await enviarTodos(r, r.pasta ? ficheiros : []);
  }

  const ocupado = fase !== "" || leitura.a_ler;
  const porEnviar = ficheiros.filter((f) => f.estado !== "enviado").length;
  const o = valores.o;
  return (
    <div className="space-y-4">
      <div
        onDragOver={(e) => { e.preventDefault(); setArrastar(true); }}
        onDragLeave={() => setArrastar(false)}
        onDrop={(e) => { e.preventDefault(); setArrastar(false); if (!ocupado) void largar(e.dataTransfer.files); }}
        className={`rounded-md border-2 border-dashed p-5 text-center transition ${arrastar ? "border-brand bg-brand-tint" : "border-line-strong"}`}
      >
        <p className="font-semibold">Largue aqui o email do pedido</p>
        <p className="text-sm text-muted">Arraste-o do Outlook ou de uma pasta (.msg ou .eml). Pode juntar também outros ficheiros do pedido.</p>
        <button type="button" className="btn-sec mt-2" disabled={ocupado} onClick={() => entrada.current?.click()}>Escolher ficheiros</button>
        <input ref={entrada} type="file" multiple className="hidden" aria-label="Email e ficheiros do pedido" data-email={EXTENSOES_EMAIL} onChange={(e) => void largar(e.target.files)} />
        {leituraAtiva && <p className="mt-2 text-xs text-muted">O texto do email é lido pela API do Claude para preencher os campos. Os anexos não são enviados para leitura.</p>}
      </div>

      {leitura.nota && <p role="status" className="text-sm">{leitura.nota}</p>}
      {leitura.avisos.length > 0 && <ul className="rounded-md bg-warning-tint px-3 py-2 text-sm text-warning">{leitura.avisos.map((a) => <li key={a}>{a}</li>)}</ul>}

      {ficheiros.length > 0 && (
        <div className="cartao space-y-2">
          <h2 className="text-sm font-semibold">{sharepoint && criarPasta ? `Ficheiros para a pasta ${PASTA_CONSULTA}` : "Ficheiros (só são guardados se criar a pasta no SharePoint)"}</h2>
          <ul className="divide-y divide-line text-sm">
            {ficheiros.map((f) => (
              <li key={f.k} className="flex flex-wrap items-center justify-between gap-2 py-1">
                <span className="min-w-0 truncate">{f.nome} <span className="text-xs text-muted">{tamanho(f.dados.size)}</span></span>
                {f.erro ? <span role="alert" className="text-xs text-negative">{f.erro}</span>
                  : f.estado === "enviado" ? <span className="text-xs text-positive">✓ guardado</span>
                  : f.estado === "a_enviar" ? <span className="text-xs text-muted">a guardar, {f.pct} %</span>
                  : !fase && <button type="button" className="text-xs text-negative hover:underline" onClick={() => setFicheiros((l) => l.filter((x) => x.k !== f.k))}>Retirar</button>}
              </li>
            ))}
          </ul>
        </div>
      )}

      {criado && fase === "parado" ? (
        <div className="cartao space-y-3" role="alert">
          <p className="font-semibold">O orçamento está criado, mas falta resolver isto:</p>
          {criado.aviso && <p className="text-sm">{criado.aviso}</p>}
          {criado.pasta && porEnviar > 0 && <p className="text-sm">{porEnviar === 1 ? "Há 1 ficheiro por guardar." : `Há ${porEnviar} ficheiros por guardar.`}</p>}
          <div className="flex flex-wrap items-center gap-3">
            {criado.pasta && porEnviar > 0 && <button type="button" className="btn" onClick={() => void enviarTodos({ ...criado, aviso: null }, ficheiros)}>Tentar outra vez</button>}
            <Link href={`/orcamentos/${criado.id}`} className="btn-sec">Abrir o orçamento</Link>
          </div>
        </div>
      ) : criado && fase === "feito" ? (
        <div className="cartao space-y-3">
          <p className="font-semibold text-positive">✓ Orçamento criado{criado.pasta && `, na pasta «${criado.pasta}»`}.</p>
          {criado.parecidos.length > 0 && <Lista titulo="Há orçamentos com nome parecido. Confirme se não é o mesmo pedido:" itens={criado.parecidos} />}
          {criado.pasta && ficheirosExcel(ficheiros.map((f) => f.nome)).length > 0 && <MapaQuantidades id={criado.id} logo />}
          <Link href={`/orcamentos/${criado.id}`} className="btn-sec inline-block">Abrir o orçamento</Link>
        </div>
      ) : (
        <form ref={form} onSubmit={criar} className="cartao">
          <fieldset disabled={fase !== ""} className="grid gap-3 sm:grid-cols-3">
            <CamposOrcamento key={valores.v} o={o} numero={numero} hoje={hoje} eu={eu} clientes={clientes} pessoas={pessoas} cliente={clienteNovo !== null ? (
              <div>
                <Campo nome="cliente_novo" rotulo="Quem pediu (cliente novo) *" valor={clienteNovo} required maxLength={200} />
                <button type="button" className="text-xs text-brand-ink hover:underline" onClick={() => setClienteNovo(null)}>Escolher da lista</button>
              </div>
            ) : (
              <div>
                <Escolha nome="cliente_id" rotulo="Quem pediu (cliente) *" valor={o.cliente_id} vazio="Escolher…" opcoes={opcoesNome(clientes)} required />
                {criaClientes && <button type="button" className="text-xs text-brand-ink hover:underline" onClick={() => setClienteNovo("")}>Não está na lista: criar</button>}
              </div>
            )} />
            {sharepoint && (
              <label className="col-span-full flex items-center gap-2 text-sm">
                <input type="checkbox" name="criar_pasta" value="sim" checked={criarPasta} onChange={(e) => setCriarPasta(e.target.checked)} /> Criar a pasta no SharePoint a partir do modelo
              </label>
            )}
            <div className="col-span-full flex flex-wrap items-center gap-3">
              <button className="btn" disabled={ocupado}>{fase === "a_criar" ? "A criar o orçamento e a pasta…" : fase === "a_enviar" ? "A guardar os ficheiros…" : "Criar orçamento"}</button>
              {repetidos.length > 0 && (
                <div role="alert" className="w-full space-y-2 rounded-md bg-warning-tint px-3 py-2 text-warning">
                  <Lista titulo="Já há um orçamento com este nome de obra. Ainda não criei nada:" itens={repetidos} />
                  <button className="btn-sec" value="repetir">Criar mesmo assim</button>
                </div>
              )}
              {erro && <p role="alert" className="text-sm text-negative">{erro}</p>}
              {ocupado && fase && <p role="status" className="text-sm text-muted">Não feche esta página até terminar.</p>}
            </div>
          </fieldset>
        </form>
      )}
    </div>
  );
}
