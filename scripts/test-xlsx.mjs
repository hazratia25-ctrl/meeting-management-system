import assert from "node:assert/strict";
import { createMeetingsXlsx, createWorkbookXlsx } from "../src/lib/xlsx.ts";

const workbook = createWorkbookXlsx([
  { name: "گزارش جلسات", title: "سامانه سامان‌دهی و مدیریت جلسات", subtitle: "گزارش جامع برنامه جلسات | بازه آزمون | تعداد جلسات: ۱", headers: ["تاریخ", "موضوع", "مهمانان", "اقدامات"], rows: [["۱۴۰۵/۰۹/۲۰", "جلسه آزمون & بررسی <نهایی>", "علی رضایی", "پیگیری مصوبه"]], widths: [18, 40, 25, 35] },
]);
assert.equal(workbook.type, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");

const bytes = new Uint8Array(await workbook.arrayBuffer());
const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
assert.equal(view.getUint32(0, true), 0x04034b50, "ZIP local header signature");

const decoder = new TextDecoder();
const files = new Map();
let offset = 0;
while (offset + 30 <= bytes.length && view.getUint32(offset, true) === 0x04034b50) {
  const flags = view.getUint16(offset + 6, true);
  const method = view.getUint16(offset + 8, true);
  const compressedSize = view.getUint32(offset + 18, true);
  const nameLength = view.getUint16(offset + 26, true);
  const extraLength = view.getUint16(offset + 28, true);
  const nameStart = offset + 30;
  const dataStart = nameStart + nameLength + extraLength;
  const name = decoder.decode(bytes.slice(nameStart, nameStart + nameLength));
  const data = bytes.slice(dataStart, dataStart + compressedSize);
  assert.equal(method, 0, "Workbook uses valid ZIP store entries");
  assert.equal(flags & 0x0800, 0x0800, "ZIP entries declare UTF-8 names");
  files.set(name, decoder.decode(data));
  offset = dataStart + compressedSize;
}
for (const required of ["[Content_Types].xml", "_rels/.rels", "xl/workbook.xml", "xl/worksheets/sheet1.xml", "xl/styles.xml"]) {
  assert.ok(files.has(required), `Missing XLSX part: ${required}`);
}
// Validate the ZIP central directory structure (the XLSX container index).
assert.equal(view.getUint32(offset, true), 0x02014b50, "ZIP central directory signature");
let centralOffset = offset;
let centralEntries = 0;
while (centralOffset + 46 <= bytes.length && view.getUint32(centralOffset, true) === 0x02014b50) {
  const nameLength = view.getUint16(centralOffset + 28, true);
  const extraLength = view.getUint16(centralOffset + 30, true);
  const commentLength = view.getUint16(centralOffset + 32, true);
  const localHeaderOffset = view.getUint32(centralOffset + 42, true);
  assert.equal(view.getUint32(localHeaderOffset, true), 0x04034b50, "Central entry points to a local ZIP header");
  centralOffset += 46 + nameLength + extraLength + commentLength;
  centralEntries += 1;
}
assert.equal(centralEntries, files.size, "Central directory indexes every workbook part");
assert.equal(view.getUint32(centralOffset, true), 0x06054b50, "ZIP end-of-central-directory signature");

const workbookXml = files.get("xl/workbook.xml");
assert.ok(workbookXml.includes('name="گزارش جلسات"'));
assert.equal((workbookXml.match(/<sheet /g)||[]).length,1,"Workbook contains exactly one worksheet");
assert.ok(!files.has("xl/worksheets/sheet2.xml"));
assert.ok(!files.has("xl/worksheets/sheet3.xml"));
const sheet = files.get("xl/worksheets/sheet1.xml");
assert.ok(sheet.includes('rightToLeft="1"'));
assert.ok(sheet.includes('state="frozen"'));
assert.ok(sheet.includes("۱۴۰۵/۰۹/۲۰"));
assert.ok(sheet.includes("جلسه آزمون &amp; بررسی &lt;نهایی&gt;"));
assert.ok(sheet.includes('autoFilter ref="A4:D5"'));
assert.ok(sheet.indexOf("<autoFilter") < sheet.indexOf("<mergeCells"), "Worksheet elements follow SpreadsheetML schema order");
assert.ok(sheet.includes('<dimension ref="A1:D5"/>'));
assert.ok(sheet.includes('<selection pane="bottomRight" activeCell="A5" sqref="A5"/>'));
assert.ok(sheet.includes('pane ySplit="4" topLeftCell="A5"'));
assert.ok(sheet.includes('mergeCell ref="A1:D1"'));
assert.ok(sheet.includes("سامانه سامان‌دهی و مدیریت جلسات"));
assert.ok(sheet.includes("گزارش جامع برنامه جلسات"));
assert.ok(sheet.includes("بازه آزمون | تعداد جلسات: ۱"));
assert.ok(sheet.includes("پیگیری مصوبه"));
assert.ok(files.get("xl/styles.xml").includes("FF1A3537"));

const legacy = createMeetingsXlsx(["تاریخ", "موضوع"], [["۱۴۰۵/۰۹/۲۰", "آزمون"]]);
assert.equal(legacy.type, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
console.log("XLSX single-sheet workbook integrity test passed.");
