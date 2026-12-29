// Excel fictícios para testar o mapa de quantidades: um modelo pequeno com a folha Orç_SECOS (fórmulas partilhadas, FECHO, filtro) e mapas de clientes.
import { strToU8, zipSync } from "fflate";

const x = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const CAB = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
const letra = (i) => String.fromCharCode(65 + i);

/** @param {{ nome: string, xml: string }[]} folhas @param {string} [nomes] @returns {Uint8Array} */
function livro(folhas, nomes = "") {
  const f = {
    "[Content_Types].xml": `${CAB}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${folhas.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/xl/calcChain.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.calcChain+xml"/></Types>`,
    "_rels/.rels": `${CAB}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    "xl/workbook.xml": `${CAB}<workbook ${NS}><sheets>${folhas.map((s, i) => `<sheet name="${x(s.nome)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets>${nomes}<calcPr calcId="191029"/></workbook>`,
    "xl/_rels/workbook.xml.rels": `${CAB}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${folhas.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId90" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId91" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/calcChain" Target="calcChain.xml"/></Relationships>`,
    "xl/styles.xml": `${CAB}<styleSheet ${NS}><fonts count="1"><font><sz val="10"/><name val="Arial"/></font></fonts><fills count="1"><fill><patternFill patternType="none"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="2" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment wrapText="1"/></xf></cellXfs></styleSheet>`,
    "xl/calcChain.xml": `${CAB}<calcChain ${NS}><c r="H4" i="1"/></calcChain>`,
  };
  folhas.forEach((s, i) => { f[`xl/worksheets/sheet${i + 1}.xml`] = CAB + s.xml; });
  return zipSync(Object.fromEntries(Object.entries(f).map(([k, v]) => [k, strToU8(v)])));
}

/** Modelo de orçamentação com fórmulas até à linha `ultima`. @param {number} [ultima] @returns {Uint8Array} */
export function gerarModelo(ultima = 20) {
  const linha = (r) => {
    const f = (col, si, formula) => `<c r="${col}${r}" s="1" t="str"><f t="shared"${r === 5 ? ` ref="${col}5:${col}${ultima}"` : ""} si="${si}"${r === 5 ? `>${formula}</f>` : "/>"}<v></v></c>`;
    return `<row r="${r}" spans="1:23">${r >= 6 && r !== ultima - 1 ? `<c r="A${r}" t="str"><f>IF(AND(E${r}&gt;0,G${r}&lt;=0),"Falta","")</f><v></v></c>` : ""}<c r="B${r}" s="2"/><c r="C${r}" s="2"/><c r="D${r}"/><c r="E${r}"/><c r="F${r}"/>${f("G", 0, 'IF(D5=0,"",R5+T5)')}${f("H", 1, 'IF(E5&gt;0,E5*G5,"A5 ")')}<c r="O${r}"/>${f("R", 2, 'IF($E5=0,"",I5*(1-L5))')}<c r="T${r}" s="1" t="str"><f>IF($O${r}="","",(SUM(Dados!$D$17))*O${r})</f><v></v></c></row>`;
  };
  const secos = `<worksheet ${NS}><dimension ref="A1:W${ultima + 1}"/><sheetData><row r="3"><c r="B3" t="inlineStr"><is><t>Artigo</t></is></c></row><row r="4"><c r="H4"><f>SUM(H5:H${ultima})</f><v>0</v></c></row>${Array.from({ length: ultima - 4 }, (_, i) => linha(i + 5)).join("")}<row r="${ultima + 1}"><c r="B${ultima + 1}" t="inlineStr"><is><t>Rodapé</t></is></c></row></sheetData><autoFilter ref="B4:W${ultima}"/><mergeCells count="1"><mergeCell ref="B${ultima + 1}:W${ultima + 1}"/></mergeCells></worksheet>`;
  const fecho = `<worksheet ${NS}><sheetData><row r="18"><c r="I18"><f>SUMIF(Orç_SECOS!$F$5:$F$${ultima},"CA",Orç_SECOS!$H$5:$H$${ultima})</f><v>0</v></c></row></sheetData></worksheet>`;
  const dados = `<worksheet ${NS}><sheetData><row r="17"><c r="D17"><v>15</v></c></row></sheetData></worksheet>`;
  return livro([{ nome: "Dados", xml: dados }, { nome: "Orç_SECOS", xml: secos }, { nome: "FECHO", xml: fecho }],
    `<definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="1" hidden="1">Orç_SECOS!$B$4:$W$${ultima}</definedName></definedNames>`);
}

/** Mapa de um cliente. Números com o formato 0.00 (estilo 1) na primeira coluna. @param {(string | number | null)[][]} linhas @param {string} [folha] @returns {Uint8Array} */
export const gerarMapa = (linhas, folha = "MQT") => livro([{ nome: "Resumo", xml: `<worksheet ${NS}><sheetData/></worksheet>` }, { nome: folha, xml: `<worksheet ${NS}><sheetData>${linhas.map((l, r) => `<row r="${r + 1}">${l.map((v, c) => (v === null ? "" : typeof v === "number" ? `<c r="${letra(c)}${r + 1}"${c === 0 ? ' s="1"' : ""}><v>${v}</v></c>` : `<c r="${letra(c)}${r + 1}" t="inlineStr"><is><t xml:space="preserve">${x(v)}</t></is></c>`)).join("")}</row>`).join("")}</sheetData></worksheet>` }]);

/** @type {(string | number | null)[][]} */
export const MAPA_EXEMPLO = [
  ["Obra fictícia"], [],
  ["Código", "Descrição", "Unid.", "Quant."],
  ["1", "INSTALAÇÕES ELÉTRICAS"],
  ["1.1", "DISTRIBUIÇÃO"],
  ["1.1.1", "Fornecimento e montagem de cabo XZ1 3G2,5 & acessórios\nincluindo ligações", "m", 120.5],
  ["1.1.2", "Tubo VD20", "ml", 40],
  [1.2, "ILUMINAÇÃO"],
  ["1.2.1", "Luminária tipo L1", "un", 12],
  ["1.2.2", "Luminária tipo L2", "un.", "---"],
  ["1.3", "SISTEMA DESCONHECIDO"],
  ["1.3.1", "Peça sem regra", "un", 1.5],
  ["2", "TELECOMUNICAÇÕES"],
  ["2.1", "Rede"],
  ["2.1.1", "Tomada RJ45 dupla", "un", 8],
];
