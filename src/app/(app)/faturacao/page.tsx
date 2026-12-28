import Link from "next/link";
import { exigir } from "@/lib/auth";
import { podeTodos } from "@/lib/permissoes";
import type { Sessao } from "@/lib/auth";
import { carteira, estadoFaturas, faturadoNoAno, faturadoPorObra, listarAutos, listarFaturasVenda, type Auto } from "@/lib/dados/financeiro";
import { listaObras } from "@/lib/dados/compras";
import { euro } from "@/lib/obras";
import { TIPOS_AUTO } from "@/lib/financeiro";
import { dataPt } from "@/lib/tipos";
import { Cabecalho, Pilula, hojePt, lerId, opcoesObra } from "@/components/Campos";
import { CamposAuto } from "@/components/CamposAuto";
import { FormAcao } from "@/components/FormAcao";
import { Cartoes, FiltroPeriodo, Grelha, MESES, NomeObra, Separadores, Valor, lerPeriodo, ligacao, mesCurto } from "@/components/Financeiro";
import { apagarAuto, atualizarFaturas, guardarAuto, mudarObraFatura } from "../financeiro-acoes";

const VISTAS = { carteira: "Carteira", autos: "Autos de medição", faturas: "Faturas de venda" } as const;
type Obras = { id: string; codigo: string; nome: string }[];

/** FINANCEIRO > Faturação: carteira por obra e mês (disposição do ficheiro CARTEIRA), autos de medição e faturas de venda do TOConline. */
export default async function FaturacaoPage({ searchParams }: PageProps<"/faturacao">) {
  const s = await exigir("autos", "ver");
  const sp = await searchParams;
  const ver = typeof sp.ver === "string" && Object.hasOwn(VISTAS, sp.ver) ? (sp.ver as keyof typeof VISTAS) : "carteira";
  const hoje = hojePt(), obra = lerId(sp.obra);
  const lido = lerPeriodo(sp, hoje);
  const ano = lido.ano ?? Number(hoje.slice(0, 4)), mes = ver === "faturas" ? lido.mes : null;
  const [obras, estado] = await Promise.all([listaObras(), estadoFaturas()]);
  const autosNaCarteira = sp.valores === "autos", semObra = sp.sem_obra === "1";
  return (
    <div className="space-y-4">
      <Cabecalho titulo="Faturação" />
      <Separadores rotulo="Vistas da faturação" atual={ver} opcoes={Object.entries(VISTAS).map(([v, r]) => ({ v, r, href: ligacao("/faturacao", { ver: v === "carteira" ? null : v, ano, obra }) }))} />
      <FiltroPeriodo ocultos={{ ver: ver === "carteira" ? null : ver }} periodo={{ ano, mes }} comMes={ver === "faturas"} comTodos={false} obras={obras} obra={obra} hoje={hoje}>
        {ver === "carteira" && (
          <select name="valores" defaultValue={autosNaCarteira ? "autos" : "faturas"} className="campo w-auto" aria-label="Valores">
            <option value="faturas">Faturas de venda</option><option value="autos">Autos de medição</option>
          </select>
        )}
        {ver === "faturas" && <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="sem_obra" value="1" defaultChecked={semObra} />Só sem obra</label>}
      </FiltroPeriodo>
      {ver !== "autos" && (
        <div className="flex flex-wrap items-center gap-3 text-sm text-muted">
          {podeTodos(s, "autos", "editar") && <FormAcao acao={atualizarFaturas} botao="Atualizar do TOConline" sec className="" />}
          <span>{estado.sincronizado ? `Última leitura do TOConline: ${new Date(estado.sincronizado).toLocaleString("pt-PT", { timeZone: "Europe/Lisbon", dateStyle: "short", timeStyle: "short" })}.` : "As faturas ainda não foram lidas do TOConline."}</span>
          {estado.sem_obra > 0 && <Link href="/faturacao?ver=faturas&sem_obra=1" className="text-brand-ink hover:underline">{estado.sem_obra === 1 ? "1 fatura sem obra" : `${estado.sem_obra} faturas sem obra`}</Link>}
        </div>
      )}
      {ver === "carteira" && <Carteira ano={ano} obra={obra} valores={autosNaCarteira ? "autos" : "faturas"} />}
      {ver === "autos" && <Autos s={s} ano={ano} obra={obra} obras={obras} hoje={hoje} />}
      {ver === "faturas" && <Faturas s={s} ano={ano} mes={mes} obra={obra} obras={obras} semObra={semObra} />}
    </div>
  );
}

async function Carteira({ ano, obra, valores }: { ano: number; obra?: string; valores: "faturas" | "autos" }) {
  const [linhas, anterior] = await Promise.all([carteira(ano, obra), faturadoNoAno(ano - 1, obra)]);
  const porObra = new Map<string, { l: (typeof linhas)[number]; valores: Record<string, number> }>();
  for (const l of linhas) {
    if (!l[valores]) continue;
    const x = porObra.get(l.obra_id ?? "sem") ?? { l, valores: {} };
    x.valores[l.mes] = l[valores];
    porObra.set(l.obra_id ?? "sem", x);
  }
  const total = (k: "faturas" | "autos") => linhas.reduce((t, l) => t + l[k], 0);
  return (
    <>
      <Cartoes itens={[
        { t: `Faturado em ${ano}`, v: euro(total("faturas")) }, { t: `Faturado em ${ano - 1}`, v: euro(anterior) },
        { t: `Autos de ${ano}`, v: euro(total("autos")) }, { t: "Obras com valores", v: String([...porObra.keys()].filter((k) => k !== "sem").length) },
      ]} />
      <Grelha extras={["Produção", "Cliente"]} colunas={MESES.map((_, i) => ({ k: String(i + 1), r: mesCurto(i + 1) }))}
        vazio={valores === "faturas" ? `Sem faturas de venda em ${ano}. Carregue em Atualizar do TOConline para as ler.` : `Sem autos em ${ano}.`}
        linhas={[...porObra].map(([chave, { l, valores: v }]) => ({ chave, obra: <NomeObra id={l.obra_id} codigo={l.obra} nome={l.obra_nome} />, extra: [l.diretor ?? "—", l.cliente ?? "—"], valores: v }))} />
      <p className="text-xs text-muted">Valores sem IVA, arredondados ao euro. {valores === "faturas" ? "As notas de crédito descontam no mês em que foram emitidas." : "Conta o valor aprovado ou, enquanto não houver aprovação, o enviado."}</p>
    </>
  );
}

const numerosFatura = async (ano: number, obra?: string) => (await listarFaturasVenda({ obraId: obra })).filter((f) => !f.anulada && Number(f.data.slice(0, 4)) >= ano - 1).slice(0, 300);

async function Autos({ s, ano, obra, obras, hoje }: { s: Sessao; ano: number; obra?: string; obras: Obras; hoje: string }) {
  const [autos, porObra, faturas] = await Promise.all([listarAutos({ ano, obraId: obra }), faturadoPorObra(), numerosFatura(ano, obra)]);
  const editar = podeTodos(s, "autos", "editar"), apagar = podeTodos(s, "autos", "anular");
  const meses = [...new Set(autos.map((a) => a.mes))];
  const soma = (l: Auto[], k: "valor_enviado" | "valor_aprovado") => l.reduce((t, a) => t + (a[k] ?? 0), 0);
  const resumo = porObra.filter((o) => !obra || o.id === obra);
  return (
    <>
      <datalist id="n-faturas">{faturas.map((f) => <option key={f.id} value={f.numero}>{`${f.obra ?? "Sem obra"} · ${euro(f.total_liquido)}`}</option>)}</datalist>
      <Cartoes itens={[
        { t: `Autos enviados em ${ano}`, v: euro(soma(autos, "valor_enviado")) }, { t: `Autos aprovados em ${ano}`, v: euro(soma(autos, "valor_aprovado")) },
        { t: "Por aprovar", v: euro(soma(autos.filter((a) => a.valor_aprovado === null), "valor_enviado")) }, { t: "Aprovados sem fatura", v: euro(soma(autos.filter((a) => !a.n_fatura), "valor_aprovado")) },
      ]} />
      {podeTodos(s, "autos", "criar") && (
        <details className="cartao"><summary className="cursor-pointer font-semibold">Registar auto</summary>
          <p className="mt-2 text-sm text-muted">Para medir artigo a artigo, deixe o valor enviado vazio. A obra tem de ter os artigos do contrato{obra ? <>: <Link href={`/faturacao/contrato/${obra}`} className="text-brand-ink hover:underline">ver ou importar</Link></> : " (escolha a obra no filtro para os ver ou importar)"}.</p>
          <div className="mt-3"><FormAcao acao={guardarAuto} botao="Registar auto" limpar className="grid gap-3 sm:grid-cols-4"><CamposAuto obras={obras} mes={hoje.slice(0, 7)} obra={obra} faturas="n-faturas" /></FormAcao></div>
        </details>
      )}
      <div className="cartao overflow-x-auto p-0">
        <table className="tabela">
          <thead><tr><th>Obra</th><th>Auto</th><th className="text-right">Enviado</th><th>Data de envio</th><th className="text-right">Aprovado</th><th>Data de aprovação</th><th>Fatura</th><th /></tr></thead>
          {meses.map((m) => {
            const l = autos.filter((a) => a.mes === m);
            return (
              <tbody key={m}>
                <tr className="bg-surface-100 font-semibold"><td colSpan={2} className="first-letter:uppercase">{MESES[Number(m.slice(5)) - 1]} de {m.slice(0, 4)}</td><Valor v={soma(l, "valor_enviado")} /><td /><Valor v={soma(l, "valor_aprovado")} /><td colSpan={3} /></tr>
                {l.map((a) => (
                  <tr key={a.id} className="align-top">
                    <td><NomeObra id={a.obra_id} codigo={a.obra} nome={a.obra_nome} /></td>
                    <td><Link href={`/faturacao/autos/${a.id}`} className="whitespace-nowrap text-brand-ink hover:underline">n.º {a.numero}</Link>{a.tipo !== "contratual" && <span className="block text-xs text-muted">{TIPOS_AUTO[a.tipo]}</span>}</td>
                    <Valor v={a.valor_enviado} /><td className="text-xs">{dataPt(a.data_envio)}</td>
                    <td className="text-right tabular-nums">{a.valor_aprovado === null ? <Pilula cor="aviso">Por aprovar</Pilula> : euro(a.valor_aprovado)}</td><td className="text-xs">{dataPt(a.data_aprovacao)}</td>
                    <td className="text-xs"><FaturaDoAuto a={a} /></td>
                    <td className="text-sm">
                      {(editar || apagar) && (
                        <details><summary className="cursor-pointer text-brand-ink">Alterar</summary>
                          <div className="mt-2 min-w-80 space-y-3">
                            {editar && <FormAcao acao={guardarAuto} botao="Guardar auto" className="grid gap-2 sm:grid-cols-2"><CamposAuto a={a} obras={obras} mes={a.mes} faturas="n-faturas" /></FormAcao>}
                            {apagar && <FormAcao acao={apagarAuto} botao="Apagar auto" sec confirmar={a.n_linhas ? "O auto e as quantidades medidas são apagados." : "O auto é apagado."}><input type="hidden" name="id" value={a.id} /></FormAcao>}
                          </div>
                        </details>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            );
          })}
          {!autos.length && <tbody><tr><td colSpan={8} className="text-sm text-muted">Sem autos em {ano}.</td></tr></tbody>}
        </table>
      </div>
      {resumo.length > 0 && (
        <section className="cartao space-y-2">
          <h2 className="font-semibold">Acumulado por obra (todos os anos)</h2>
          <div className="overflow-x-auto"><table className="tabela">
            <thead><tr><th>Obra</th><th className="text-right">Adjudicado</th><th className="text-right">Enviado</th><th className="text-right">Aprovado</th><th className="text-right">Falta faturar</th><th /></tr></thead>
            <tbody>{resumo.map((o) => <tr key={o.id}><td><span className="font-mono">{o.codigo}</span> · {o.nome}</td><td className="text-right tabular-nums">{euro(o.adjudicado)}</td><td className="text-right tabular-nums">{euro(o.enviado)}</td><td className="text-right tabular-nums">{euro(o.aprovado)}</td><td className="text-right tabular-nums">{o.adjudicado === null ? "—" : euro(o.adjudicado - o.aprovado)}</td><td><Link href={`/faturacao/contrato/${o.id}`} className="text-sm text-brand-ink hover:underline">Artigos do contrato</Link></td></tr>)}</tbody>
          </table></div>
        </section>
      )}
    </>
  );
}

function FaturaDoAuto({ a }: { a: Auto }) {
  if (!a.n_fatura) return a.valor_aprovado === null ? <>—</> : <Pilula cor="aviso">Sem fatura</Pilula>;
  return (
    <>
      <span className="whitespace-nowrap font-medium">{a.n_fatura}</span>
      {a.fatura_valor === null ? <span className="block text-muted">Por confirmar no TOConline</span> : <span className="block whitespace-nowrap text-muted">{euro(a.fatura_valor)} · {dataPt(a.fatura_data)}</span>}
      {a.fatura_anulada && <Pilula cor="mau">Anulada</Pilula>}
    </>
  );
}

async function Faturas({ s, ano, mes, obra, obras, semObra }: { s: Sessao; ano: number; mes: number | null; obra?: string; obras: Obras; semObra: boolean }) {
  const faturas = await listarFaturasVenda({ ano: semObra ? undefined : ano, mes: semObra ? undefined : mes ?? undefined, obraId: semObra ? undefined : obra, semObra });
  const editar = podeTodos(s, "autos", "editar");
  const validas = faturas.filter((f) => !f.anulada);
  return (
    <>
      <div className="cartao overflow-x-auto p-0">
        <table className="tabela">
          <thead><tr><th>Fatura</th><th>Data</th><th>Cliente</th><th className="text-right">Valor sem IVA</th><th className="text-right">Por receber</th><th>Obra</th><th>Auto</th></tr></thead>
          <tbody>
            {faturas.map((f) => (
              <tr key={f.id} className={`align-top ${f.anulada ? "text-muted line-through" : ""}`}>
                <td className="whitespace-nowrap font-medium">{f.numero}{f.referencia && <span className="block max-w-48 truncate text-xs font-normal text-muted">{f.referencia}</span>}</td>
                <td className="whitespace-nowrap text-xs">{dataPt(f.data)}</td><td>{f.cliente_nome ?? "—"}</td><Valor v={f.total_liquido} />
                {f.pendente === null ? <td className="text-right text-muted">—</td> : <Valor v={f.pendente} />}
                <td>
                  {f.obra ? <Link href={`/obras/${f.obra_id}`} className="font-mono text-brand-ink hover:underline">{f.obra}</Link> : !f.anulada && <Pilula cor="aviso">Sem obra</Pilula>}
                  {editar && !f.anulada && (
                    <details><summary className="cursor-pointer text-xs text-brand-ink">{f.obra ? "Mudar" : "Indicar obra"}</summary>
                      <FormAcao acao={mudarObraFatura} botao="Guardar" sec className="mt-2 grid gap-2">
                        <input type="hidden" name="id" value={f.id} />
                        <select name="obra_id" defaultValue={f.obra_id ?? ""} className="campo" aria-label={`Obra da fatura ${f.numero}`}><option value="">Sem obra</option>{opcoesObra(obras).map((o) => <option key={o.v} value={o.v}>{o.r}</option>)}</select>
                      </FormAcao>
                    </details>
                  )}
                </td>
                <td className="text-xs">{f.auto ?? "—"}</td>
              </tr>
            ))}
            {!faturas.length && <tr><td colSpan={7} className="text-sm text-muted">{semObra ? "Todas as faturas têm obra." : "Sem faturas de venda neste período."}</td></tr>}
          </tbody>
          {validas.length > 0 && <tfoot><tr className="font-semibold"><td colSpan={3}>Total ({validas.length})</td><Valor v={validas.reduce((t, f) => t + f.total_liquido, 0)} /><Valor v={validas.reduce((t, f) => t + (f.pendente ?? 0), 0)} /><td colSpan={2} /></tr></tfoot>}
        </table>
      </div>
      <p className="text-xs text-muted">
        {semObra && "Mostra todos os anos. "}O TOConline não indica a obra. A app usa o código IE escrito na referência ou nas notas da fatura, depois o ficheiro dos centros de custo (Análise) e, no fim, o que indicar aqui à mão.
      </p>
    </>
  );
}
