import "server-only";
import { sql } from "@/lib/db";
import { gerarToken, hashToken, tokenValido } from "@/lib/seguranca/tokens";

export const MAX_FALHAS = 5;
export const BLOQUEIO_MIN = 15;
export const VALIDADE_REDEFINIR_MIN = 60; // link pedido pelo próprio, por email
export const VALIDADE_LINK_ADMIN_H = 24; // link gerado pelo administrador

export type ContaLogin = {
  colaborador_id: string; nome: string; email: string; perfil: "admin" | "colaborador";
  password_hash: string | null; bloqueada: boolean; falhas_seguidas: number;
};

/** Colaborador ativo com este email, e a sua conta (se tiver). */
export async function contaPorEmail(email: string): Promise<ContaLogin | null> {
  const [c] = await sql<ContaLogin[]>`
    select c.id as colaborador_id, c.nome, c.email, c.perfil, ct.password_hash,
           coalesce(ct.bloqueada_ate > now(), false) as bloqueada, coalesce(ct.falhas_seguidas, 0) as falhas_seguidas
      from colaboradores c left join contas ct on ct.colaborador_id = c.id
     where lower(c.email) = lower(${email}) and c.ativo
     limit 1`;
  return c ?? null;
}

/** Regista uma falha. Devolve true se a conta ficou bloqueada agora. */
export async function registarFalha(colaboradorId: string): Promise<boolean> {
  const [r] = await sql<{ bloqueou: boolean }[]>`
    update contas set
      falhas_seguidas = case when falhas_seguidas + 1 >= ${MAX_FALHAS} then 0 else falhas_seguidas + 1 end,
      bloqueada_ate = case when falhas_seguidas + 1 >= ${MAX_FALHAS} then now() + make_interval(mins => ${BLOQUEIO_MIN}) else bloqueada_ate end
    where colaborador_id = ${colaboradorId}
    returning falhas_seguidas = 0 and bloqueada_ate > now() as bloqueou`;
  return !!r?.bloqueou;
}

export async function registarSucesso(colaboradorId: string, novoHash?: string) {
  await sql`update contas set falhas_seguidas = 0, bloqueada_ate = null, ultimo_acesso = now()
            ${novoHash ? sql`, password_hash = ${novoHash}` : sql``}
            where colaborador_id = ${colaboradorId}`;
}

/** Cria um link de uso único para definir a password. Invalida links anteriores ainda por usar. */
export async function criarTokenPassword(colaboradorId: string, validadeMin: number, criadoPor: string | null) {
  const token = gerarToken();
  await sql.begin(async (tx) => {
    const [c] = await tx<{ tem: boolean }[]>`select exists (select 1 from contas where colaborador_id = ${colaboradorId}) as tem`;
    await tx`delete from tokens_password where colaborador_id = ${colaboradorId} and usado_em is null`;
    await tx`insert into tokens_password (token_hash, colaborador_id, tipo, expira_em, criado_por)
             values (${hashToken(token)}, ${colaboradorId}, ${c.tem ? "redefinir" : "primeiro"},
                     now() + make_interval(mins => ${validadeMin}), ${criadoPor})`;
  });
  return token;
}

/** Dados do link (sem o gastar), para mostrar o formulário. */
export async function lerTokenPassword(token: unknown) {
  if (!tokenValido(token)) return null;
  const [t] = await sql<{ nome: string; email: string | null; tipo: "redefinir" | "primeiro" }[]>`
    select c.nome, c.email, t.tipo from tokens_password t join colaboradores c on c.id = t.colaborador_id
     where t.token_hash = ${hashToken(token)} and t.usado_em is null and t.expira_em > now() and c.ativo`;
  return t ?? null;
}

/**
 * Gasta o link (uso único, de forma atómica) e define a password.
 * Termina todas as sessões abertas do colaborador. Devolve o colaborador ou null se o link não servir.
 */
export async function usarTokenPassword(token: string, novoHash: string) {
  if (!tokenValido(token)) return null;
  return sql.begin(async (tx) => {
    const [t] = await tx<{ colaborador_id: string; email: string | null }[]>`
      update tokens_password t set usado_em = now()
        from colaboradores c
       where t.token_hash = ${hashToken(token)} and t.usado_em is null and t.expira_em > now()
         and c.id = t.colaborador_id and c.ativo
      returning t.colaborador_id, c.email`;
    if (!t) return null;
    await tx`insert into contas (colaborador_id, password_hash) values (${t.colaborador_id}, ${novoHash})
             on conflict (colaborador_id) do update set password_hash = excluded.password_hash,
               password_alterada_em = now(), falhas_seguidas = 0, bloqueada_ate = null`;
    await tx`delete from tokens_password where colaborador_id = ${t.colaborador_id} and usado_em is null`;
    await tx`delete from sessoes where colaborador_id = ${t.colaborador_id}`;
    return t;
  });
}

export async function hashAtual(colaboradorId: string) {
  const [r] = await sql<{ password_hash: string }[]>`select password_hash from contas where colaborador_id = ${colaboradorId}`;
  return r?.password_hash ?? null;
}

export async function alterarPassword(colaboradorId: string, novoHash: string) {
  await sql`update contas set password_hash = ${novoHash}, password_alterada_em = now() where colaborador_id = ${colaboradorId}`;
}

export async function removerConta(colaboradorId: string) {
  await sql.begin(async (tx) => {
    await tx`delete from sessoes where colaborador_id = ${colaboradorId}`;
    await tx`delete from tokens_password where colaborador_id = ${colaboradorId}`;
    await tx`delete from contas where colaborador_id = ${colaboradorId}`;
  });
}

export async function desbloquearConta(colaboradorId: string) {
  await sql`update contas set falhas_seguidas = 0, bloqueada_ate = null where colaborador_id = ${colaboradorId}`;
}

// ---------- Monitorização ----------

export const eventosRecentes = (limite = 200, tipo?: string) => sql<{
  id: string; tipo: string; nivel: string; email: string | null; ip: string | null; user_agent: string | null;
  detalhe: Record<string, unknown> | null; created_at: string; nome: string | null;
}[]>`
  select e.id, e.tipo, e.nivel, e.email, e.ip, e.user_agent, e.detalhe, e.created_at, c.nome
    from eventos_seguranca e left join colaboradores c on c.id = e.colaborador_id
   ${tipo ? sql`where e.tipo = ${tipo}` : sql``}
   order by e.created_at desc limit ${limite}`;

export const resumoSeguranca = async () => (await sql<{
  falhas_24h: number; bloqueios_24h: number; limites_24h: number; csrf_24h: number; admin_negado_24h: number;
  ips_suspeitos: number; logins_24h: number; sessoes_ativas: number;
}[]>`
  select
    count(*) filter (where tipo = 'login_falhou')::int as falhas_24h,
    count(*) filter (where tipo = 'conta_bloqueada')::int as bloqueios_24h,
    count(*) filter (where tipo = 'limite_excedido')::int as limites_24h,
    count(*) filter (where tipo = 'csrf_bloqueado')::int as csrf_24h,
    count(*) filter (where tipo in ('acesso_admin_negado', 'acesso_negado'))::int as admin_negado_24h,
    (select count(*)::int from (select ip from eventos_seguranca where tipo = 'login_falhou' and created_at > now() - interval '24 hours'
                                group by ip having count(*) >= 10) x) as ips_suspeitos,
    count(*) filter (where tipo = 'login_ok')::int as logins_24h,
    (select count(*)::int from sessoes where expira_em > now()) as sessoes_ativas
  from eventos_seguranca where created_at > now() - interval '24 hours'`)[0];

export const sessoesAtivas = () => sql<{ nome: string; colaborador_id: string; criada_em: string; ultimo_uso: string; ip: string | null; user_agent: string | null }[]>`
  select c.nome, s.colaborador_id, s.criada_em, s.ultimo_uso, s.ip, s.user_agent
    from sessoes s join colaboradores c on c.id = s.colaborador_id
   where s.expira_em > now() order by s.ultimo_uso desc limit 200`;
