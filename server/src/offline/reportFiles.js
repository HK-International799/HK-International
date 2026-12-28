import { fileURLToPath } from "node:url";
import ExcelJS from "exceljs";
import PDFDocument from "pdfkit";
import { neutraliseFormula } from "../utils/textSanitize.js";
import { formatDay, formatIST } from "./helpers.js";

// Covers both Latin and Devanagari, so Hindi names print correctly.
const FONT = fileURLToPath(new URL("./NotoSansDevanagari-Regular.ttf", import.meta.url));
const INK = "#1f2937";
const MUTED = "#6b7280";
const HEADER = "#4338ca";
const LINE = "#e5e7eb";
const EXCEL_CELL_MAX = 32000;

const programmeLine = (programme) =>
  [
    programme.client,
    programme.venue,
    programme.days.length > 1
      ? `${formatDay(programme.days[0])} to ${formatDay(programme.days.at(-1))}`
      : formatDay(programme.days[0]),
  ]
    .filter(Boolean)
    .join("  |  ");

// ── Excel ──────────────────────────────────────────────────────────────────
const safeCell = (value) =>
  typeof value === "number" ? value : neutraliseFormula(value).slice(0, EXCEL_CELL_MAX);

const sheetName = (name, used) => {
  const base = name.replace(/[\\/*?:[\]]/g, " ").slice(0, 31).trim() || "Sheet";
  let result = base;
  for (let n = 2; used.has(result.toLowerCase()); n += 1) result = `${base.slice(0, 27)} ${n}`;
  used.add(result.toLowerCase());
  return result;
};

export const buildWorkbook = async (programme, tables) => {
  const workbook = new ExcelJS.Workbook();
  workbook.created = new Date();
  const used = new Set();

  for (const table of tables) {
    const sheet = workbook.addWorksheet(sheetName(table.sheet, used), {
      views: [{ state: "frozen", ySplit: 4 }],
      pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
    });
    sheet.addRow([safeCell(programme.title)]).font = { bold: true, size: 14 };
    sheet.addRow([safeCell(table.title)]).font = { bold: true };
    sheet.addRow([`Generated ${formatIST(new Date())} IST`]).font = { color: { argb: "FF6B7280" } };

    const header = sheet.addRow(table.columns.map((c) => safeCell(c.label)));
    header.eachCell((cell) => {
      cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF4338CA" } };
      cell.alignment = { wrapText: true, vertical: "middle" };
    });
    for (const row of table.rows) {
      sheet.addRow(row.map(safeCell)).alignment = { wrapText: true, vertical: "top" };
    }
    table.columns.forEach((c, i) => {
      sheet.getColumn(i + 1).width = Math.min(c.width + 2, 60);
    });
  }
  return Buffer.from(await workbook.xlsx.writeBuffer());
};

// ── PDF ────────────────────────────────────────────────────────────────────
export const buildPdf = (programme, heading, tables) =>
  new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: "A4",
      layout: "landscape",
      margin: 36,
      bufferPages: true,
      info: { Title: `${programme.title} - ${heading}` },
    });
    const chunks = [];
    doc.on("data", (chunk) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    doc.font(FONT);

    const left = 36;
    const width = doc.page.width - left * 2;
    const bottom = doc.page.height - 50;
    const pad = 5;

    doc.fontSize(16).fillColor(INK).text(programme.title, left, 36, { width });
    doc.fontSize(11).fillColor(HEADER).text(heading, { width });
    doc
      .fontSize(8.5)
      .fillColor(MUTED)
      .text(`${programmeLine(programme)}  |  Generated ${formatIST(new Date())} IST`, { width });
    doc.y += 8;

    const drawTable = (table) => {
      const scale = width / table.columns.reduce((sum, c) => sum + c.width, 0);
      const widths = table.columns.map((c) => c.width * scale);
      const size = table.columns.length > 9 ? 7 : 8.5;

      const heightOf = (cells) => {
        doc.fontSize(size);
        return (
          Math.max(...cells.map((text, i) => doc.heightOfString(text || " ", { width: widths[i] - pad * 2 }))) +
          pad * 2
        );
      };
      const drawRow = (cells, height, isHeader = false) => {
        const y = doc.y;
        let x = left;
        if (isHeader) doc.rect(left, y, width, height).fill(HEADER);
        doc.fontSize(size);
        cells.forEach((text, i) => {
          doc.rect(x, y, widths[i], height).lineWidth(0.5).stroke(LINE);
          doc.fillColor(isHeader ? "#ffffff" : INK).text(text, x + pad, y + pad, {
            width: widths[i] - pad * 2,
            height: height - pad,
          });
          x += widths[i];
        });
        doc.x = left;
        doc.y = y + height;
      };

      const labels = table.columns.map((c) => c.label);
      const headerHeight = heightOf(labels);
      const newPage = () => {
        doc.addPage();
        doc.y = 36;
        drawRow(labels, headerHeight, true);
      };

      doc.fontSize(11);
      const titleHeight = doc.heightOfString(table.title, { width }) + 6;
      if (doc.y + titleHeight + headerHeight + 40 > bottom) {
        doc.addPage();
        doc.y = 36;
      }
      doc.fillColor(INK).text(table.title, left, doc.y, { width });
      doc.y += 6;
      drawRow(labels, headerHeight, true);

      if (!table.rows.length) {
        doc.fontSize(size).fillColor(MUTED).text("No records", left + pad, doc.y + pad);
        doc.y += pad;
      }
      for (const row of table.rows) {
        for (const cells of splitRow(row.map((v) => String(v ?? "")))) {
          const height = heightOf(cells);
          if (doc.y + height > bottom) newPage();
          drawRow(cells, height);
        }
      }
      doc.y += 16;

      /** A row taller than one page (a long answer) continues in extra rows. */
      function splitRow(cells) {
        const limit = bottom - 36 - headerHeight - 4;
        if (heightOf(cells) <= limit) return [cells];
        const parts = cells.map((text, i) => {
          const pieces = [];
          let rest = text;
          while (rest) {
            let low = 1;
            let high = rest.length;
            while (low < high) {
              const middle = Math.ceil((low + high) / 2);
              const h = doc.heightOfString(rest.slice(0, middle), { width: widths[i] - pad * 2 });
              if (h + pad * 2 <= limit) low = middle;
              else high = middle - 1;
            }
            let cut = low;
            const space = rest.lastIndexOf(" ", low);
            if (cut < rest.length && space > cut / 2) cut = space + 1;
            pieces.push(rest.slice(0, cut));
            rest = rest.slice(cut);
          }
          return pieces;
        });
        const count = Math.max(...parts.map((p) => p.length));
        return Array.from({ length: count }, (_, n) => parts.map((p) => p[n] || ""));
      }
    };

    try {
      tables.forEach(drawTable);

      const { count } = doc.bufferedPageRange();
      for (let i = 0; i < count; i += 1) {
        doc.switchToPage(i);
        doc.page.margins.bottom = 0; // otherwise the footer starts a new page
        doc
          .fontSize(8)
          .fillColor(MUTED)
          .text(`Page ${i + 1} of ${count}`, left, doc.page.height - 30, { width, align: "right" });
      }
      doc.end();
    } catch (err) {
      reject(err);
    }
  });
