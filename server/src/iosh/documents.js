import { fillMarkBoxes, margins } from "./reporting.js";
import { pass } from "./scheme.js";
import { PDFDocument, rgb, StandardFonts } from "pdf-lib";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import maps from "./fields.json" with { type: "json" };
import { scheme, total, validate, risk } from "./scheme.js";
import { sanitizeAnnotations } from "../utils/annotationValidator.js";
import ApiError from "../utils/ApiError.js";
export const digest = (data) => createHash("sha256").update(data).digest("hex");
export const template = (p) =>
  readFile(new URL("./templates/" + p + ".pdf", import.meta.url));
export async function prepare(
  p,
  name,
  provider = process.env.IOSH_PROVIDER_NAME || "1A HK International",
) {
  const doc = await PDFDocument.load(await template(p));
  const form = doc.getForm();
  for (const [key, value] of [
    [p === 5 ? "Name of assessor" : "Name", name],
    [p === 5 ? "Training Provider name" : "Training provider", provider],
  ]) {
    if (!value?.trim()) continue;
    const field = form.getTextField(key);
    try {
      field.setText(value.trim());
      field.setFontSize(0);
      field.updateAppearances(await doc.embedFont(StandardFonts.Helvetica));
    } catch {
      throw new ApiError(
        422,
        "Cannot fit or encode " + key + ". Complete the blank form manually.",
      );
    }
  }
  return Buffer.from(await doc.save({ updateFieldAppearances: false }));
}
export async function extract(p, pdf) {
  const doc = await PDFDocument.load(pdf);
  const form = doc.getForm();
  const spec = scheme(p);
  if (
    doc.getPageCount() !== [10, 11, 11, 11, 2][p - 1] ||
    !maps[p - 1].every((r) => r.names.every((n) => form.getFieldMaybe(n)))
  )
    throw new ApiError(
      422,
      "Cannot verify editable paper fields. Review scanned or alternate forms manually.",
    );
  return maps[p - 1].map(({ names }, i) => {
    const { type, maxScore } = spec[i];
    if (type === "select")
      return names.flatMap((n, j) =>
        form.getCheckBox(n).isChecked() ? ["abcde"[j]] : [],
      );
    if (type === "match") {
      const width = names.length / maxScore;
      return Array.from({ length: maxScore }, (_, j) =>
        names
          .slice(j * width, (j + 1) * width)
          .flatMap((n, k) =>
            form.getCheckBox(n).isChecked() ? [String(k + 1)] : [],
          )
          .join("/"),
      );
    }
    return names.map((n) => form.getTextField(n).getText()?.trim() || "");
  });
}
/** `final` = the final score, when it was entered by hand instead of added up. */
export async function report(
  p,
  pdf,
  questions,
  stage,
  threshold = pass(p),
  final = validate(p, questions),
) {
  const sum = validate(p, questions),
    doc = await PDFDocument.load(pdf);
  const ink = rgb(0.08, 0.17, 0.26),
    green = rgb(0.02, 0.48, 0.25),
    red = rgb(0.8, 0.1, 0.14);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  fillMarkBoxes(doc, p, questions, font, final);
  await margins(
    doc,
    p,
    questions,
    font,
    await PDFDocument.load(await template(p)),
    stage,
    threshold,
    final,
  );
  const annotations = [];
  const safe = (s) => String(s).replace(/[^ -~]/g, " ");
  for (let start = 0; start < questions.length; start += 8) {
    const page = doc.addPage([595, 842]);
    const rows = questions.slice(start, start + 8);
    const write = (s, x, y, size = 11, color = ink) =>
      page.drawText(safe(s), { x, y, size, color, font });
    write(
      "IOSH   /   " +
        (p === 5 ? "Risk assessment" : "Assessment " + p) +
        "   /   " +
        stage,
      38,
      792,
      16,
    );
    write("Overall   " + final + " / " + total(p), 434, 792, 14);
    if (final !== sum) write("Question marks add up to " + sum, 434, 776, 9);
    rows.forEach((q, k) => {
      const i = start + k,
        y = 730 - k * 84,
        correct = q.score === q.maxScore;
      const meta = {
        page: doc.getPageCount(),
        xPct: 8,
        yPct: (100 * (842 - y)) / 842,
      };
      annotations.push(
        {
          ...meta,
          id: q.id,
          type: correct ? "correct" : q.score ? "partial" : "wrong",
          note: q.feedback,
        },
        { ...meta, id: q.id + "-mark", type: "mark", marks: q.score, xPct: 88 },
      );
      write(
        q.id +
          "   /   Source page " +
          maps[p - 1][i].page +
          (p === 5 ? "   /   " + risk[i] : ""),
        72,
        y,
        12,
      );
      write(q.score + " / " + q.maxScore, 516, y, 12);
      let text = safe(q.feedback).replace(/ +/g, " ");
      for (let j = 0; j < 3 && text; j++) {
        let n = Math.min(100, text.length);
        while (n > 0 && font.widthOfTextAtSize(text.slice(0, n), 10) > 465) n--;
        write(text.slice(0, n), 72, y - 17 - j * 13, 10);
        text = text.slice(n);
      }
    });
    write(
      "Section " +
        (start + 1) +
        "-" +
        (start + rows.length) +
        "     " +
        rows.reduce((s, q) => s + q.score, 0) +
        " / " +
        rows.reduce((s, q) => s + q.maxScore, 0),
      40,
      45,
      13,
    );
  }
  const marks = sanitizeAnnotations(annotations, { maxMarks: total(p) });
  for (const a of marks.filter((a) => a.type !== "mark")) {
    const page = doc.getPage(a.page - 1),
      x = (595 * a.xPct) / 100,
      y = 842 * (1 - a.yPct / 100) + 4;
    const line = (u, v, w, z, color) =>
      page.drawLine({
        start: { x: x + u, y: y + v },
        end: { x: x + w, y: y + z },
        thickness: 2.5,
        color,
      });
    if (a.type === "correct") {
      line(-7, 0, -2, -5, green);
      line(-2, -5, 8, 7, green);
    } else if (a.type === "wrong") {
      line(-6, -6, 6, 6, red);
      line(-6, 6, 6, -6, red);
    } else line(-7, 0, 7, 0, rgb(0.9, 0.55, 0));
  }
  return {
    bytes: Buffer.from(await doc.save({ updateFieldAppearances: false })),
    marks,
  };
}
