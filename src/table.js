import { strToU8, zipSync } from "fflate";
import Papa from "papaparse";

const xml = text => String(text).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, "")
  .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const root = "http://schemas.openxmlformats.org/";
const office = root + "officeDocument/2006/relationships";
const rel = (target, type) =>
  '<Relationships xmlns="' + root + 'package/2006/relationships"><Relationship Id="rId1" Type="' +
  office + '/' + type + '" Target="' + target + '"/></Relationships>';

function pack(path, type, content, extra = {}, overrides = "") {
  const files = {
    "[Content_Types].xml": '<Types xmlns="' + root + 'package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/><Override PartName="/' + path +
      '" ContentType="application/vnd.openxmlformats-officedocument.' + type + '.main+xml"/>' + overrides + '</Types>',
    "_rels/.rels": rel(path, "officeDocument"),
    [path]: content,
    ...extra,
  };
  return zipSync(Object.fromEntries(Object.entries(files).map(([key, value]) => [key, strToU8(value)])));
}

export function word(text) {
  if (text.length > 2000000) throw Error("Choose a smaller text file (under 2 million characters).");
  const body = text.split(/\r\n?|\n/).map(line => '<w:p><w:r><w:t xml:space="preserve">' +
    xml(line) + '</w:t></w:r></w:p>').join("");
  return pack("word/document.xml", "wordprocessingml.document",
    '<w:document xmlns:w="' + root + 'wordprocessingml/2006/main"><w:body>' + body + '</w:body></w:document>');
}

function columnName(index) {
  let name = "";
  while (index) {
    name = String.fromCharCode(65 + (--index % 26)) + name;
    index = Math.floor(index / 26);
  }
  return name;
}

// Inline strings preserve leading zeros and never turn data into formulas.
export function workbook(rows) {
  const ns = root + "spreadsheetml/2006/main";
  const sheet = rows.map((row, i) => '<row r="' + (i + 1) + '">' + row.map((value, j) => {
    const ref = columnName(j + 1) + (i + 1);
    if (typeof value === "number" && Number.isFinite(value)) return '<c r="' + ref + '"><v>' + value + '</v></c>';
    return '<c r="' + ref + '" t="inlineStr"><is><t xml:space="preserve">' + xml(value ?? "") + '</t></is></c>';
  }).join("") + '</row>').join("");
  return pack("xl/workbook.xml", "spreadsheetml.sheet",
    '<workbook xmlns="' + ns + '" xmlns:r="' + office + '"><sheets><sheet name="Data" sheetId="1" r:id="rId1"/></sheets></workbook>',
    { "xl/_rels/workbook.xml.rels": rel("worksheets/sheet1.xml", "worksheet"),
      "xl/worksheets/sheet1.xml": '<worksheet xmlns="' + ns + '"><sheetData>' + sheet + '</sheetData></worksheet>' },
    '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>');
}

function checkSize(n, m) {
  if (!n || !m) throw Error("No table data found.");
  if (n * m > 500000 || m > 16384) throw Error("Use a smaller table (up to 500,000 cells).");
}

export function table(text, type) {
  let rows;
  if (type === "json") {
    let data;
    try { data = JSON.parse(text); } catch { throw Error("Check your JSON syntax and try again."); }
    if (!Array.isArray(data) || !data.length) throw Error("Use a JSON array of records or rows.");
    const simple = v => v !== null && typeof v === "object" ? JSON.stringify(v) : v;
    if (data.every(Array.isArray)) rows = data.map(r => r.map(simple));
    else {
      if (!data.every(r => r && typeof r === "object" && !Array.isArray(r))) throw Error("Every row must be an object.");
      const keys = [...new Set(data.flatMap(Object.keys))];
      checkSize(data.length, keys.length);
      rows = [keys, ...data.map(r => keys.map(k => Object.hasOwn(r, k) ? simple(r[k]) : ""))];
    }
  } else {
    const result = Papa.parse(text, { delimiter: type === "tsv" ? "\t" : "", skipEmptyLines: true });
    if (result.errors.some(e => e.type === "Quotes")) throw Error("Check quotation marks in your table.");
    rows = result.data;
  }
  checkSize(rows.length, rows.reduce((n,r) => Math.max(n,r.length), 0));
  return rows;
}

export function readSheet(sheet) {
  const grid = sheet?.sheets[0]?.grid;
  if (!grid?.cells.length) throw Error("The first worksheet is empty.");
  checkSize(grid.maxRow + 1, grid.maxColumn + 1);
  const rows = Array.from({ length: grid.maxRow + 1 }, () => Array(grid.maxColumn + 1).fill(""));
  for (const {row, column, type, rawValue, inlineText} of grid.cells) {
    rows[row][column] = type === "s" ? sheet.sharedStrings[Number(rawValue)] :
      type === "b" ? rawValue === "1" : type === "n" && rawValue !== "" && Number.isFinite(+rawValue) ?
      Number(rawValue) : inlineText ?? rawValue;
  }
  return rows;
}

export function serialize(rows, type) {
  if (type === "json") {
    const [head, ...records] = rows;
    if (new Set(head.map(String)).size !== head.length || head.some(v => !String(v).trim()) ||
        records.some(r => r.length > head.length)) throw Error("JSON needs a unique, nonempty heading for every column.");
    return strToU8(JSON.stringify(records.map(row =>
      Object.fromEntries(head.map((k, i) => [k, row[i] ?? ""]))), null, 2));
  }
  if (type === "xlsx") return workbook(rows);
  return strToU8(Papa.unparse(rows, { delimiter: type === "tsv" ? "\t" : ",", escapeFormulae: true }));
}
