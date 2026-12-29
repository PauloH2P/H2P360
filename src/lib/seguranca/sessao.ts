import "server-only";
import { cookies } from "next/headers";
import { sql } from "@/lib/db";
import { usaHttps } from "@/lib/env";
import { nomeCookie } from "./cookie";
import { infoPedido } from "./pedido";
import { gerarToken, hashToken, tokenValido } from "./tokens";
import { ePerfil, montarPermissoes, permissoesAdmin, type Perfil, type Permissoes } from "@/lib/permissoes";

/** Sessão dura no máximo 7 dias e termina após 48 h sem uso. */
export const DURACAO_MAX_S = 7 * 24 * 3600;
export const INATIVIDADE_MAX_S = 48 * 3600;

export type DadosSessao = {
  tokenHash: string;
  colaborador: { id: string; nome: string; email: string | null; perfil: Perfil };
  /** Permissões do perfil, lidas da BD a cada pedido (uma mudança de perfil tem efeito imediato). */
  permissoes: Permissoes;
};

export async function criarSessao(colaboradorId: string) {
  const token = gerarToken();
  const { ip, userAgent } = await infoPedido();
  await sql`
    insert into sessoes (token_hash, colaborador_id, expira_em, ip, user_agent)
    values (${hashToken(token)}, ${colaboradorId}, now() + make_interval(secs => ${DURACAO_MAX_S}), ${ip}, ${userAgent})`;
  const https = usaHttps();
  (await cookies()).set(nomeCookie(https), token, {
    httpOnly: true, // inacessível a JavaScript (protege contra roubo por XSS)
    secure: https, // só por HTTPS
    sameSite: "lax", // não é enviado em pedidos POST vindos de outros sites (CSRF)
    path: "/",
    maxAge: DURACAO_MAX_S,
    priority: "high",
  });
}

/** Lê e valida a sessão do cookie. Devolve null se não houver, tiver expirado ou o colaborador estiver inativo. */
export async function lerSessao(): Promise<DadosSessao | null> {
  const token = (await cookies()).get(nomeCookie(usaHttps()))?.value;
  if (!tokenValido(token)) return null;
  const th = hashToken(token);
  const [s] = await sql<{ id: string; nome: string; email: string | null; perfil: string; renovar: boolean }[]>`
    select c.id, c.nome, c.email, c.perfil_codigo as perfil, s.ultimo_uso < now() - interval '5 minutes' as renovar
      from sessoes s
      join colaboradores c on c.id = s.colaborador_id
      join contas ct on ct.colaborador_id = c.id
     where s.token_hash = ${th}
       and s.expira_em > now()
       and s.ultimo_uso > now() - make_interval(secs => ${INATIVIDADE_MAX_S})
       and c.ativo`;
  if (!s || !ePerfil(s.perfil)) return null;
  const permissoes = s.perfil === "ADMIN"
    ? permissoesAdmin((await sql<{ id: string }[]>`select id from conf_documentos`).map((t) => t.id))
    : montarPermissoes(await sql<{ modulo: string; acao: string; ambito: string }[]>`
        select modulo, acao, ambito from permissoes where perfil_codigo = ${s.perfil}
        union all
        select 'doc:' || d.conf_documento_id, v.acao, v.ambito
          from permissoes_documentos d
         cross join lateral (values ('ver', d.ver), ('criar', d.criar), ('editar', d.editar), ('anular', d.anular), ('exportar', d.exportar)) v(acao, ambito)
         where d.perfil_codigo = ${s.perfil} and d.ativo and v.ambito is not null`);
  if (s.renovar) await sql`update sessoes set ultimo_uso = now() where token_hash = ${th}`;
  return {
    tokenHash: th,
    colaborador: { id: s.id, nome: s.nome, email: s.email, perfil: s.perfil },
    permissoes,
  };
}

/** Termina a sessão atual (logout). */
export async function terminarSessaoAtual() {
  const jar = await cookies();
  const nome = nomeCookie(usaHttps());
  const token = jar.get(nome)?.value;
  if (tokenValido(token)) await sql`delete from sessoes where token_hash = ${hashToken(token)}`;
  jar.delete(nome);
}

/** Termina todas as sessões de um colaborador (password alterada, conta desativada…), exceto opcionalmente uma. */
export async function terminarSessoes(colaboradorId: string, excetoTokenHash?: string) {
  await sql`delete from sessoes where colaborador_id = ${colaboradorId} and token_hash <> ${excetoTokenHash ?? ""}`;
  if (Math.random() < 0.1) await sql`delete from sessoes where expira_em < now()`;
}
