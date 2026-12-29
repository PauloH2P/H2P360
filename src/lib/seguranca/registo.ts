import "server-only";
import { sql } from "@/lib/db";
import { env } from "@/lib/env";
import { enviarEmail } from "./email";
import { infoPedido } from "./pedido";

export type TipoEvento =
  | "login_ok" | "login_falhou" | "conta_bloqueada" | "login_conta_bloqueada" | "limite_excedido"
  | "logout" | "sessao_terminada" | "csrf_bloqueado" | "acesso_admin_negado" | "acesso_negado"
  | "password_alterada" | "redefinicao_pedida" | "redefinicao_usada" | "link_gerado" | "link_invalido"
  | "password_vazada" | "admin_perfil" | "admin_ativar" | "admin_desativar" | "admin_remover_conta"
  | "admin_terminar_sessoes" | "origem_bloqueada" | "menu_alterado" | "permissoes_alteradas" | "fatores_horas_alterados" | "trabalhadores_empresa" | "configuracao_alterada" | "leitura_documento" | "artigos_importados";

export type Nivel = "info" | "aviso" | "critico";

/** Regista um evento de segurança. Nunca falha o pedido (um erro aqui só vai para o log do servidor). */
type Extra = { colaboradorId?: string | null; email?: string | null; detalhe?: Record<string, unknown> };

export async function registarEvento(tipo: TipoEvento, nivel: Nivel, extra: Extra = {}) {
  let pedido = { ip: "desconhecido", userAgent: "" };
  try {
    pedido = await infoPedido();
  } catch {}
  await registarEventoBruto(tipo, nivel, { ...extra, ...pedido });
}

/** Versão sem acesso a headers() (usada pelo proxy). */
export async function registarEventoBruto(tipo: TipoEvento, nivel: Nivel, extra: Extra & { ip: string; userAgent: string }) {
  try {
    const { ip, userAgent } = extra;
    await sql`
      insert into eventos_seguranca (tipo, nivel, colaborador_id, email, ip, user_agent, detalhe)
      values (${tipo}, ${nivel}, ${extra.colaboradorId ?? null}, ${extra.email?.slice(0, 254) ?? null},
              ${ip}, ${userAgent}, ${extra.detalhe ? sql.json(extra.detalhe as never) : null})`;
    if (nivel === "critico") {
      const destino = env().ALERTA_EMAIL;
      if (destino) {
        await enviarEmail(
          destino,
          `[H2P360] Alerta de segurança: ${tipo}`,
          `Evento: ${tipo}\nEmail: ${extra.email ?? "—"}\nIP: ${ip}\nData: ${new Date().toISOString()}\n\nVeja os detalhes em ${env().APP_URL}/seguranca`,
        );
      }
    }
  } catch (e) {
    console.error("[seguranca] não foi possível registar o evento", tipo, (e as Error).message);
  }
}
