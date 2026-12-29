import { exigir } from "@/lib/auth";
import { eventosRecentes, resumoSeguranca, sessoesAtivas } from "@/lib/dados/contas";
import { dataPt } from "@/lib/tipos";

const NOMES: Record<string, string> = {
  login_ok: "Entrada", login_falhou: "Entrada falhada", conta_bloqueada: "Conta bloqueada (5 falhas)",
  login_conta_bloqueada: "Tentativa com conta bloqueada", limite_excedido: "Limite de pedidos excedido",
  logout: "Saída", csrf_bloqueado: "Pedido de outro site bloqueado (CSRF)", acesso_admin_negado: "Acesso de admin negado",
  acesso_negado: "Acesso negado", password_alterada: "Password alterada", redefinicao_pedida: "Pedido de link de password",
  redefinicao_usada: "Password definida por link", link_gerado: "Link de password gerado pelo admin",
  link_invalido: "Link de password inválido/expirado", password_vazada: "Recusada password vazada",
  admin_perfil: "Admin mudou perfil", admin_ativar: "Admin reativou acesso", admin_desativar: "Admin desativou acesso",
  admin_remover_conta: "Admin removeu conta", admin_terminar_sessoes: "Admin terminou sessões", origem_bloqueada: "Origem bloqueada (CORS)", menu_alterado: "Menus alterados", permissoes_alteradas: "Permissões alteradas",
  fatores_horas_alterados: "Acréscimos das horas alterados", trabalhadores_empresa: "Trabalhadores mudados de empresa", configuracao_alterada: "Configuração alterada", artigos_importados: "Lista de artigos carregada de Excel",
};

const COR: Record<string, string> = { info: "text-muted", aviso: "text-warning", critico: "text-negative font-semibold" };

export default async function SegurancaPage({ searchParams }: PageProps<"/seguranca">) {
  await exigir("seguranca", "ver");
  const sp = await searchParams;
  const tipo = typeof sp.tipo === "string" && sp.tipo in NOMES ? sp.tipo : undefined;
  const [r, eventos, sessoes] = await Promise.all([resumoSeguranca(), eventosRecentes(200, tipo), sessoesAtivas()]);
  const alerta = r.bloqueios_24h > 0 || r.ips_suspeitos > 0 || r.csrf_24h > 0 || r.falhas_24h >= 10;

  const cartoes: [string, number, string?][] = [
    ["Entradas (24 h)", r.logins_24h, "login_ok"],
    ["Entradas falhadas (24 h)", r.falhas_24h, "login_falhou"],
    ["Contas bloqueadas (24 h)", r.bloqueios_24h, "conta_bloqueada"],
    ["Limites excedidos (24 h)", r.limites_24h, "limite_excedido"],
    ["Pedidos CSRF bloqueados (24 h)", r.csrf_24h, "csrf_bloqueado"],
    ["Acessos de admin negados (24 h)", r.admin_negado_24h, "acesso_admin_negado"],
    ["IPs com ≥10 falhas (24 h)", r.ips_suspeitos],
    ["Sessões ativas", r.sessoes_ativas],
  ];

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Segurança</h1>
      {alerta ? (
        <div className="cartao border-negative bg-negative-tint text-sm text-negative">
          Há atividade suspeita nas últimas 24 horas. Veja os eventos abaixo; se não reconhecer, desative o acesso da pessoa em Utilizadores.
        </div>
      ) : (
        <div className="cartao border-positive bg-positive-tint text-sm text-positive">Sem atividade suspeita nas últimas 24 horas.</div>
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {cartoes.map(([rot, n, t]) => (
          <a key={rot} href={t ? `/seguranca?tipo=${t}` : undefined} className={`cartao ${t ? "hover:border-brand-ink" : ""}`}>
            <p className="text-xs text-muted">{rot}</p>
            <p className="text-2xl font-bold">{n}</p>
          </a>
        ))}
      </div>

      <div className="cartao overflow-x-auto p-0">
        <div className="flex items-center justify-between p-3">
          <h2 className="font-semibold">Eventos {tipo ? `· ${NOMES[tipo]}` : "recentes"}</h2>
          {tipo && <a href="/seguranca" className="text-xs text-brand-ink hover:underline">Ver todos</a>}
        </div>
        <table className="tabela">
          <thead><tr><th>Quando</th><th>Evento</th><th>Quem</th><th>IP</th><th>Browser</th></tr></thead>
          <tbody>
            {eventos.map((e) => (
              <tr key={e.id} className="align-top">
                <td className="whitespace-nowrap text-xs">{dataPt(e.created_at, true)}</td>
                <td className={`text-xs ${COR[e.nivel] ?? ""}`}>{NOMES[e.tipo] ?? e.tipo}</td>
                <td className="text-xs">{e.nome ?? e.email ?? "—"}</td>
                <td className="font-mono text-xs">{e.ip ?? "—"}</td>
                <td className="max-w-64 truncate text-xs text-muted" title={e.user_agent ?? ""}>{e.user_agent ?? "—"}</td>
              </tr>
            ))}
            {!eventos.length && <tr><td colSpan={5} className="text-sm text-muted">Sem eventos.</td></tr>}
          </tbody>
        </table>
      </div>

      <div className="cartao overflow-x-auto p-0">
        <h2 className="p-3 font-semibold">Sessões ativas</h2>
        <table className="tabela">
          <thead><tr><th>Quem</th><th>Desde</th><th>Último uso</th><th>IP</th><th>Browser</th></tr></thead>
          <tbody>
            {sessoes.map((x, i) => (
              <tr key={i}>
                <td className="text-xs">{x.nome}</td>
                <td className="text-xs">{dataPt(x.criada_em, true)}</td>
                <td className="text-xs">{dataPt(x.ultimo_uso, true)}</td>
                <td className="font-mono text-xs">{x.ip ?? "—"}</td>
                <td className="max-w-64 truncate text-xs text-muted" title={x.user_agent ?? ""}>{x.user_agent ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="p-3 text-xs text-muted">Para terminar as sessões de alguém, use “Gerir” em Utilizadores.</p>
      </div>
    </div>
  );
}
