import assert from "node:assert/strict";
import { createMeetingsXlsx } from "../src/lib/xlsx.ts";

const workbook = createMeetingsXlsx(
  ["تاریخ", "موضوع"],
  [["۱۴۰۵/۰۹/۲۰", "جلسه آزمون & بررسی <نهایی>"]],
);
assert.equal(workbook.type, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");

const bytes = new Uint8Array(await workbook.arrayBuffer());
const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
assert.equal(view.getUint32(0, true), 0x04034b50, "ZIP local header signature");

const decoder = new TextDecoder();
const files = new Map();
let offset = 0;
while (offset + 30 <= bytes.length && view.getUint32(offset, true) === 0x04034b50) {
  const method = view.getUint16(offset + 8, true);
  const compressedSize = view.getUint32(offset + 18, true);
  const nameLength = view.getUint16(offset + 26, true);
  const extraLength = view.getUint16(offset + 28, true);
  const nameStart = offset + 30;
  const dataStart = nameStart + nameLength + extraLength;
  const name = decoder.decode(bytes.slice(nameStart, nameStart + nameLength));
  const data = bytes.slice(dataStart, dataStart + compressedSize);
  assert.equal(method, 0, "Workbook uses valid ZIP store entries");
  files.set(name, decoder.decode(data));
  offset = dataStart + compressedSize;
}
for (const required of ["[Content_Types].xml", "_rels/.rels", "xl/workbook.xml", "xl/worksheets/sheet1.xml", "xl/styles.xml"]) {
  assert.ok(files.has(required), `Missing XLSX part: ${required}`);
}
const sheet = files.get("xl/worksheets/sheet1.xml");
assert.ok(sheet.includes('rightToLeft="1"'));
assert.ok(sheet.includes("۱۴۰۵/۰۹/۲۰"));
assert.ok(sheet.includes("جلسه آزمون &amp; بررسی &lt;نهایی&gt;"));
assert.ok(sheet.includes('autoFilter ref="A1:B2"'));
console.log("XLSX workbook smoke test passed.");
