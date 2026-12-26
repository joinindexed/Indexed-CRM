/**
 * Builds Ria's pipeline handbook from one source, handbook/pipeline-handbook.md:
 *   handbook/dist/Indexed Pipeline - Handbook.docx   the Word version (Indexed house style, like the Pulse guide)
 *   handbook/skill/indexed-pipeline-ops/references/  a copy of the handbook inside the Claude skill
 *   handbook/dist/indexed-pipeline-ops.zip           the skill, ready to upload to Claude
 *
 * Run after every change to the handbook:  node handbook/build.js
 * Needs the npm package "docx" and the zip command.
 */
const fs = require("fs"), path = require("path"), { execFileSync } = require("child_process");
const D = require("docx");
const { Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, WidthType, ShadingType, BorderStyle, AlignmentType, LevelFormat, Footer, PageNumber, TabStopType } = D;

const HERE = __dirname, SRC = path.join(HERE, "pipeline-handbook.md"), DIST = path.join(HERE, "dist");
const SKILL = path.join(HERE, "skill", "indexed-pipeline-ops");
const TEAL = "1C9AA5", INK = "1A1A1A", GREY = "5F6368", NOTE_BG = "E8F7F8", WARN_BG = "FFF4E5", WARN_LINE = "F2A33A", FONT = "Arial";
const WIDTH = 11906 - 2 * 1440; // A4 minus 1" margins

/* **bold**, *italic* → runs */
function runs(text, base = {}) {
  const out = [];
  const re = /(\*\*[^*]+\*\*|\*[^*]+\*)/g; let last = 0, m;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(new TextRun({ text: text.slice(last, m.index), ...base }));
    const t = m[0];
    out.push(t.startsWith("**") ? new TextRun({ text: t.slice(2, -2), bold: true, ...base }) : new TextRun({ text: t.slice(1, -1), italics: true, ...base }));
    last = m.index + t.length;
  }
  if (last < text.length) out.push(new TextRun({ text: text.slice(last), ...base }));
  return out;
}
const P = (text, opts = {}, base = {}) => new Paragraph({ children: runs(text, base), spacing: { after: 100 }, ...opts });
const cellBorder = { style: BorderStyle.SINGLE, size: 4, color: "CCCCCC" };
const borders = { top: cellBorder, bottom: cellBorder, left: cellBorder, right: cellBorder };

function table(rows) {
  const head = rows[0], body = rows.slice(1), n = head.length;
  const first = n === 2 ? 0.32 : n === 3 ? 0.24 : 0.2;
  const widths = n === 3 ? [Math.round(WIDTH * first), Math.round(WIDTH * 0.38)] : [Math.round(WIDTH * first)];
  while (widths.length < n - 1) widths.push(Math.round((WIDTH - widths.reduce((a, b) => a + b, 0)) / (n - widths.length)));
  widths.push(WIDTH - widths.reduce((a, b) => a + b, 0));
  const cell = (t, i, isHead) => new TableCell({
    width: { size: widths[i], type: WidthType.DXA }, borders,
    shading: isHead ? { fill: TEAL, type: ShadingType.CLEAR, color: "auto" } : undefined,
    margins: { top: 60, bottom: 60, left: 100, right: 100 },
    children: [new Paragraph({ children: runs(t, isHead ? { bold: true, color: "FFFFFF" } : i === 0 ? { bold: true } : {}) })],
  });
  return new Table({
    width: { size: WIDTH, type: WidthType.DXA }, columnWidths: widths,
    rows: [new TableRow({ tableHeader: true, children: head.map((t, i) => cell(t, i, true)) }), ...body.map(r => new TableRow({ children: r.map((t, i) => cell(t, i, false)) }))],
  });
}
function callout(kind, title, lines) {
  const warn = kind === "warn";
  const line = { style: BorderStyle.SINGLE, size: 6, color: warn ? WARN_LINE : TEAL };
  return new Table({
    width: { size: WIDTH, type: WidthType.DXA }, columnWidths: [WIDTH],
    rows: [new TableRow({ children: [new TableCell({
      width: { size: WIDTH, type: WidthType.DXA }, borders: { top: line, bottom: line, left: line, right: line },
      shading: { fill: warn ? WARN_BG : NOTE_BG, type: ShadingType.CLEAR, color: "auto" },
      margins: { top: 140, bottom: 140, left: 180, right: 180 },
      children: [new Paragraph({ children: [new TextRun({ text: title, bold: true })], spacing: { after: 60 } }), ...lines.map(l => P(l, { spacing: { after: 40 } }))],
    })] })],
  });
}
const gap = () => new Paragraph({ children: [], spacing: { after: 60 } });

function build(md) {
  const L = md.replace(/\r/g, "").split("\n"), kids = [];
  let i = 0, titleDone = false, docTitle = "Indexed Pipeline", subtitle = "";
  while (i < L.length) {
    const s = L[i];
    if (!s.trim()) { i++; continue; }
    if (s.startsWith("# ")) {
      const [a, ...b] = s.slice(2).split(" "); docTitle = s.slice(2);
      kids.push(new Paragraph({ children: [new TextRun({ text: a + " ", bold: true, size: 56, color: INK }), new TextRun({ text: b.join(" "), bold: true, size: 56, color: TEAL })], spacing: { after: 80 } }));
      i++; continue;
    }
    if (s.startsWith("## ") && !titleDone) {
      subtitle = s.slice(3);
      kids.push(new Paragraph({ children: [new TextRun({ text: subtitle, size: 30, color: INK })], spacing: { after: 60 } }));
      if (L[i + 1] && L[i + 1].trim() && !/^[#>|\-\d]/.test(L[i + 1])) { kids.push(new Paragraph({ children: [new TextRun({ text: L[i + 1], size: 18, color: GREY })], spacing: { after: 240 } })); i++; }
      titleDone = true; i++; continue;
    }
    if (s.startsWith("## ")) { kids.push(new Paragraph({ heading: D.HeadingLevel.HEADING_1, children: [new TextRun(s.slice(3))] })); i++; continue; }
    if (s.startsWith("### ")) { kids.push(new Paragraph({ heading: D.HeadingLevel.HEADING_2, children: [new TextRun(s.slice(4))] })); i++; continue; }
    if (s.startsWith("> [!")) {
      const m = s.match(/^> \[!(\w+)\]\s*(.*)$/); const lines = []; i++;
      while (i < L.length && L[i].startsWith(">")) { lines.push(L[i].replace(/^>\s?/, "")); i++; }
      kids.push(callout(m[1], m[2], lines), gap()); continue;
    }
    if (s.startsWith("|")) {
      const rows = [];
      while (i < L.length && L[i].startsWith("|")) { if (!/^\|[\s:|-]+\|$/.test(L[i])) rows.push(L[i].slice(1, -1).split("|").map(c => c.trim())); i++; }
      kids.push(table(rows), gap()); continue;
    }
    if (/^- /.test(s)) { while (i < L.length && /^- /.test(L[i])) { kids.push(new Paragraph({ numbering: { reference: "bul", level: 0 }, children: runs(L[i].slice(2)), spacing: { after: 60 } })); i++; } kids.push(gap()); continue; }
    if (/^\d+\. /.test(s)) {
      const ref = "num" + i;
      numRefs.push(ref);
      while (i < L.length && /^\d+\. /.test(L[i])) { kids.push(new Paragraph({ numbering: { reference: ref, level: 0 }, children: runs(L[i].replace(/^\d+\. /, "")), spacing: { after: 60 } })); i++; }
      kids.push(gap()); continue;
    }
    if (/^\*[^*].*\*$/.test(s)) { kids.push(new Paragraph({ children: [new TextRun({ text: s.slice(1, -1), italics: true, size: 18, color: GREY })], spacing: { before: 240 } })); i++; continue; }
    kids.push(P(s)); i++;
  }
  return { kids, docTitle, subtitle };
}

const numRefs = [];
const md = fs.readFileSync(SRC, "utf8");
const { kids, docTitle, subtitle } = build(md);
const doc = new Document({
  creator: "Indexed", title: docTitle + " · " + subtitle,
  styles: {
    default: { document: { run: { font: FONT, size: 20, color: INK } } },
    paragraphStyles: [
      { id: "Heading1", name: "Heading 1", basedOn: "Normal", next: "Normal", quickFormat: true, run: { font: FONT, size: 30, bold: true, color: TEAL }, paragraph: { spacing: { before: 360, after: 140 }, keepNext: true, outlineLevel: 0 } },
      { id: "Heading2", name: "Heading 2", basedOn: "Normal", next: "Normal", quickFormat: true, run: { font: FONT, size: 22, bold: true, color: INK }, paragraph: { spacing: { before: 220, after: 100 }, keepNext: true, outlineLevel: 1 } },
    ],
  },
  numbering: { config: [
    { reference: "bul", levels: [{ level: 0, format: LevelFormat.BULLET, text: "•", alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 540, hanging: 260 } } } }] },
    ...numRefs.map(r => ({ reference: r, levels: [{ level: 0, format: LevelFormat.DECIMAL, text: "%1.", alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 540, hanging: 300 } } } }] })),
  ] },
  sections: [{
    properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1300, bottom: 1300, left: 1440, right: 1440 } } },
    footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: docTitle + " · " + subtitle + " · ", size: 16, color: GREY }), new TextRun({ children: [PageNumber.CURRENT], size: 18, bold: true })] })] }) },
    children: kids,
  }],
});

fs.mkdirSync(DIST, { recursive: true });
fs.mkdirSync(path.join(SKILL, "references"), { recursive: true });
fs.copyFileSync(SRC, path.join(SKILL, "references", "pipeline-handbook.md"));
Packer.toBuffer(doc).then(buf => {
  const out = path.join(DIST, "Indexed Pipeline - Handbook.docx");
  fs.writeFileSync(out, buf);
  const zip = path.join(DIST, "indexed-pipeline-ops.zip");
  if (fs.existsSync(zip)) fs.unlinkSync(zip);
  execFileSync("zip", ["-qrX", zip, "indexed-pipeline-ops"], { cwd: path.join(HERE, "skill") });
  console.log("Built:\n  " + path.relative(process.cwd(), out) + "\n  " + path.relative(process.cwd(), zip));
});
