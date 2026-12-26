import { z } from "zod";

// Links de pastas guardados na app: têm de abrir a qualquer colega, não só a quem os colou.
// Sem acesso à BD: serve ações e testes.

const HOST = "h2plusenergy.sharepoint.com";
/** Bibliotecas sincronizadas no computador: nome do site no OneDrive → endereço da biblioteca. */
const BIBLIOTECAS = [{ site: "GESTAO", caminho: "/sites/GESTAO/Documentos Partilhados" }];

const ONDE = "Abra a pasta no site GESTAO e use «Copiar ligação».";
const ERRO_PESSOAL = `Este link é do OneDrive pessoal e os colegas não o conseguem abrir. ${ONDE}`;
const ERRO_CAMINHO = `Este caminho só existe no seu computador. ${ONDE}`;
const ERRO_LINK = "O link tem de começar por https:// (ou ser o caminho da pasta GESTAO sincronizada).";

const urlDoSite = (caminho: string) => `https://${HOST}${caminho.split("/").map(encodeURIComponent).join("/")}`;

/** C:\Users\...\GESTAO - Documentos\1_COMERCIAL\... → link do site. Null se não for de uma biblioteca conhecida. */
function caminhoSincronizado(caminho: string): string | null {
  const partes = caminho.split(/[\\/]+/).filter(Boolean);
  if (partes.includes("..")) return null;
  for (const b of BIBLIOTECAS) {
    // O OneDrive usa "GESTAO - Documentos" ao sincronizar e "Documentos - GESTAO" nos atalhos.
    const raiz = new RegExp(`^(${b.site} - Documentos( Partilhados)?|Documentos( Partilhados)? - ${b.site})$`, "i");
    const i = partes.findIndex((p) => raiz.test(p));
    if (i >= 0) return urlDoSite([b.caminho, ...partes.slice(i + 1)].join("/"));
  }
  return null;
}

/** Texto colado no campo da pasta → link que abre a todos, ou a razão para o recusar. */
export function normalizarPasta(texto: string): { link: string } | { erro: string } {
  // O Windows copia os caminhos entre aspas ("Copiar como caminho").
  const t = texto.trim().replace(/^"(.*)"$/, "$1").trim();
  if (/^[a-z]:[\\/]/i.test(t)) {
    const link = caminhoSincronizado(t);
    return link ? { link } : { erro: ERRO_CAMINHO };
  }
  let u: URL;
  try { u = new URL(t); } catch { return { erro: ERRO_LINK }; }
  if (u.protocol !== "https:") return { erro: ERRO_LINK };
  const host = u.hostname.toLowerCase();
  // Uma pasta do site aberta no browser traz o caminho em "id", às vezes no endereço do OneDrive de quem a abriu.
  const id = u.searchParams.get("id");
  if ((host === HOST || host === HOST.replace(".", "-my.")) && id && /^\/sites\/[^/]+\/./.test(id)) return { link: urlDoSite(id) };
  if (host.endsWith("-my.sharepoint.com") || host === "onedrive.live.com" || host === "1drv.ms") return { erro: ERRO_PESSOAL };
  return { link: t };
}

/** Campo opcional com a pasta no SharePoint. */
export const pastaOpc = z.preprocess(
  (v) => (typeof v === "string" && v.trim() ? v : null),
  z.string().transform((v, ctx) => {
    const r = normalizarPasta(v);
    if ("link" in r && r.link.length <= 2000) return r.link;
    ctx.addIssue({ code: "custom", message: "erro" in r ? r.erro : "O link é demasiado comprido." });
    return z.NEVER;
  }).nullable(),
);
