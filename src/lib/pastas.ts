// Encontrar a pasta de um registo pelo nome das pastas do site GESTAO. Sem acesso à rede nem à BD: serve servidor e testes.

type Codigo = { serie: string; numero: number; sub: number | null };

/** "IE016_20 - NORMAIS" → IE, 16, 20. Os zeros à esquerda e o separador do subcódigo variam de pasta para pasta. */
function lerCodigo(texto: string): Codigo | null {
  const m = texto.trim().toUpperCase().match(/^([A-Z](?:[A-Z0-9]*?[A-Z])?)0*([0-9]+)(?:[._]([0-9]{1,2}))?(?![0-9])/);
  return m ? { serie: m[1], numero: Number(m[2]), sub: m[3] ? Number(m[3]) : null } : null;
}

const casam = (a: Codigo, b: Codigo) => a.serie === b.serie && a.numero === b.numero && a.sub === b.sub;

/** Pastas cujo nome começa pelo código do orçamento ou da obra (pode haver mais de uma). */
export function pastasDoCodigo(pastas: string[], codigo: string): string[] {
  const c = lerCodigo(codigo);
  return c ? pastas.filter((p) => { const x = lerCodigo(p); return !!x && casam(x, c); }) : [];
}

/** Obra-mãe de um subcódigo: IE016.20 → IE016. Null se não for um subcódigo. */
export const codigoMae = (codigo: string) => codigo.match(/^(.+)\.[0-9]{1,2}$/)?.[1] ?? null;

/** Pastas que arrumam outras e onde o registo pode estar: "H2P_751-1000", "H2P_Sem Resposta", "1_Fechadas". */
export function pastasDeArrumo(pastas: string[], codigo: string): string[] {
  const c = lerCodigo(codigo);
  if (!c) return [];
  return pastas.filter((p) => {
    const m = p.toUpperCase().match(/^([A-Z0-9]+)_([0-9]+)-([0-9]+)$/);
    if (m) return m[1] === c.serie && c.numero >= Number(m[2]) && c.numero <= Number(m[3]);
    return /fechad[ao]s?$|sem resposta$/i.test(p.trim());
  });
}

/** Pastas com a matrícula no nome: "06 - FIAT DOBLO_80-TP-42". */
export function pastasDaMatricula(pastas: string[], matricula: string): string[] {
  const so = (t: string) => t.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const m = so(matricula);
  // Os separadores têm de estar lá, para não juntar o número de ordem da pasta à matrícula.
  const re = new RegExp(`(^|[^A-Z0-9])${(m.match(/.{1,2}/g) ?? []).join("[ -]?")}(?![A-Z0-9])`);
  return m.length === 6 ? pastas.filter((p) => re.test(p.toUpperCase())) : [];
}
