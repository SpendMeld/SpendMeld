import { scale } from "./finance";
// Minimal OOXML writer. Only fixed program-authored formulas get <f> nodes.
// Even a description beginning with '=' is a literal inline string.
import { zipSync, strToU8 } from "fflate";
import { type Report, type Section, type Cell, sections, logo, generated } from "./reportData";
import { monthTitle } from "./finance";
const main = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const draw = "http://schemas.openxmlformats.org/drawingml/2006/";
const ct = "application/vnd.openxmlformats-officedocument.spreadsheetml.";
const esc = (v: string) =>
  Array.from(v)
    .filter((ch) => ch.charCodeAt(0) >= 32)
    .join("")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const col = (i: number) => String.fromCharCode(65 + i);
const relationships = (items: string[][]) =>
  `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${items.map(([type, path], i) => `<Relationship Id="rId${i + 1}" Type="${rel}/${type}" Target="${path}"/>`).join("")}</Relationships>`;
const fonts = [
  ["26354D", 10, 0],
  ["FFFFFF", 15, 1],
  ["D6D5FF", 10, 0],
  ["FFFFFF", 10, 1],
  ["4C43B6", 10, 1],
];
const fills = ["", "", "22284C", "5347C3", "F1F3FA", "E3F6F0"];
const styles = `<styleSheet xmlns="${main}"><numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0.00;[Red](#,##0.00);&quot;–&quot;"/></numFmts>
<fonts count="${fonts.length}">${fonts.map(([color, size, b]) => `<font><name val="Calibri"/><sz val="${size}"/><color rgb="FF${color}"/>${b ? "<b/>" : ""}</font>`).join("")}</fonts>
<fills count="6">${fills.map((c, i) => `<fill><patternFill patternType="${i === 0 ? "none" : i === 1 ? "gray125" : "solid"}">${c ? `<fgColor rgb="FF${c}"/><bgColor indexed="64"/>` : ""}</patternFill></fill>`).join("")}</fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="9">${[
  [0, 0, 0],
  [1, 2, 0],
  [2, 2, 0],
  [3, 3, 0],
  [0, 4, 0],
  [0, 0, 164],
  [0, 4, 164],
  [4, 5, 0],
  [4, 5, 164],
]
  .map(
    ([font, fill, fmt]) =>
      `<xf xfId="0" numFmtId="${fmt}" fontId="${font}" fillId="${fill}" borderId="0" applyNumberFormat="1" applyFill="1" applyFont="1" applyAlignment="1"><alignment vertical="center" wrapText="1" horizontal="${fmt ? "right" : "left"}" indent="1"/></xf>`,
  )
  .join("")}</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
function sheet(s: Section, report: Report, first: boolean) {
  const last = col(s.widths.length - 1);
  const cell = (ref: string, value: Cell, style: number) =>
    `<c r="${ref}" s="${style}"${typeof value === "string" ? ` t="inlineStr"><is><t xml:space="preserve">${esc(value)}</t></is>` : typeof value === "number" ? `><v>${value}</v>` : `><f>${esc(value.formula)}</f><v>${value.value}</v>`}</c>`;
  const row = (i: number, content: string, h: number) =>
    `<row r="${i}" ht="${h}" customHeight="1">${content}</row>`;
  const merged = first ? "B" : "A";
  const banner = (n: number, v: string) =>
    row(
      n,
      s.widths.map((_, i) => cell(col(i) + n, col(i) === merged ? v : "", n === 1 ? 1 : 2)).join(""),
      n === 1 ? 32 : 22,
    );
  const body = s.rows
    .map((values, i) => {
      const lines = Math.max(
        ...values.map((v, k) =>
          typeof v === "string" ? Math.ceil(Array.from(v).length / (s.widths[k] - 4)) : 1,
        ),
      );
      return row(
        i + 6,
        values
          .map((v, j) =>
            cell(
              col(j) + (i + 6),
              v,
              first && i === 2
                ? typeof v === "string"
                  ? 7
                  : 8
                : typeof v === "string"
                  ? i % 2
                    ? 4
                    : 0
                  : i % 2
                    ? 6
                    : 5,
            ),
          )
          .join(""),
        Math.min(240, Math.max(23, lines * 17 + 7)),
      );
    })
    .join("");
  return `<worksheet xmlns="${main}" xmlns:r="${rel}"><sheetViews><sheetView showGridLines="0" workbookViewId="0"><pane ySplit="5" topLeftCell="A6" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
 <cols>${s.widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols>
 <sheetData>${banner(1, `SpendMeld   /   ${s.title}`)}${banner(2, `${monthTitle(report.period)}     •     ${report.currency}     •     ${generated(report)}`)}${row(5, s.labels.map((v, i) => cell(col(i) + 5, v, 3)).join(""), 26)}${body}</sheetData>
 ${s.rows.length && !first ? `<autoFilter ref="A5:${last}${5 + s.rows.length}"/>` : ""}
 <mergeCells count="2"><mergeCell ref="${merged}1:${last}1"/><mergeCell ref="${merged}2:${last}2"/></mergeCells>
 <pageMargins left="0.35" right="0.35" top="0.5" bottom="0.5" header="0.2" footer="0.2"/>
 <pageSetup orientation="landscape" paperSize="9" fitToWidth="1" fitToHeight="0"/>
 ${first ? '<drawing r:id="rId1"/>' : ""}</worksheet>`;
}
export function workbook(report: Report) {
  const tabs = sections(report);
  const files: Record<string, Uint8Array> = {};
  function put(k: string, s: string) {
    files[k] = strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>${s}`);
  }
  const parts = [
    ["workbook.xml", `${ct}sheet.main+xml`],
    ["styles.xml", `${ct}styles+xml`],
    ["drawings/drawing1.xml", "application/vnd.openxmlformats-officedocument.drawing+xml"],
    ...tabs.map((_, i) => [`worksheets/sheet${i + 1}.xml`, `${ct}worksheet+xml`]),
  ];
  put(
    "[Content_Types].xml",
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/>${parts.map(([p, t]) => `<Override PartName="/xl/${p}" ContentType="${t}"/>`).join("")}</Types>`,
  );
  put("_rels/.rels", relationships([["officeDocument", "xl/workbook.xml"]]));
  put(
    "xl/workbook.xml",
    `<workbook xmlns="${main}" xmlns:r="${rel}"><sheets>${tabs.map((t, i) => `<sheet name="${t.title}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`,
  );
  put(
    "xl/_rels/workbook.xml.rels",
    relationships([
      ...tabs.map((_, i) => ["worksheet", `worksheets/sheet${i + 1}.xml`]),
      ["styles", "styles.xml"],
    ]),
  );
  put("xl/styles.xml", scale(report.currency) === 1 ? styles.replaceAll("#,##0.00", "#,##0") : styles);
  tabs.forEach((tab, i) => {
    put(`xl/worksheets/sheet${i + 1}.xml`, sheet(tab, report, i === 0));
  });
  put("xl/worksheets/_rels/sheet1.xml.rels", relationships([["drawing", "../drawings/drawing1.xml"]]));
  put("xl/drawings/_rels/drawing1.xml.rels", relationships([["image", "../media/spendmeld.png"]]));
  files["xl/media/spendmeld.png"] = logo();
  put(
    "xl/drawings/drawing1.xml",
    `<xdr:wsDr xmlns:xdr="${draw}spreadsheetDrawing" xmlns:a="${draw}main" xmlns:r="${rel}"><xdr:oneCellAnchor><xdr:from><xdr:col>0</xdr:col><xdr:colOff>145000</xdr:colOff><xdr:row>0</xdr:row><xdr:rowOff>90000</xdr:rowOff></xdr:from><xdr:ext cx="500000" cy="500000"/><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="2" name="SpendMeld logo"/><xdr:cNvPicPr/></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="500000" cy="500000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor></xdr:wsDr>`,
  );
  return zipSync(files, { level: 5 });
}
