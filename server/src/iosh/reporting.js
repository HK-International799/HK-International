import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { scheme, pass, total } from "./scheme.js";
import maps from "./fields.json" with { type: "json" };
export async function sheet(row) {
  const doc = await PDFDocument.create(),
    page = doc.addPage([595, 842]),
    font = await doc.embedFont(StandardFonts.Helvetica);
  function at(value, y, size = 13) {
    const s = String(value).replace(/[^ -~]/g, "?");
    page.drawText(s, {
      font,
      x: 44,
      y,
      size: Math.min(size, 505 / font.widthOfTextAtSize(s, 1)),
      color: rgb(0.07, 0.17, 0.31),
    });
  }
  at("IOSH    /    Managing Safely", 770, 23);
  at("Assessment record     " + new Date().toISOString().slice(0, 10), 735);
  at(row.name, 675, 20);
  at(row.number + "     /     " + row.batch, 645);
  row.items.forEach((item, k) => {
    const y = 565 - 138 * k;
    at(
      (k ? "Risk assessment" : "Question paper") + "     /     " + item.label,
      y,
      17,
    );
    at(
      item.status +
        "     " +
        (item.score == null
          ? "Pending"
          : item.score +
            " / " +
            (k ? 38 : 60) +
            "     " +
            (item.score >= item.threshold ? "Pass" : "Fail")) +
        "     Threshold " +
        item.threshold,
      y - 30,
    );
    at(
      "Attempt " +
        ((item.attempt ?? 0) + 1) +
        "     Scheme " +
        (item.version || "Pending"),
      y - 55,
      11,
    );
  });
  at(
    "Combined result     " +
      row.result +
      (row.score == null ? "" : "     " + row.score + " / 98"),
    248,
    20,
  );
  at("Both components must pass. Draft marks are excluded.", 208, 11);
  return Buffer.from(await doc.save());
}
// Preserve every original mark by extending only the copy's right edge.
// Place nearby answers in a vertical stack when several fields share a row.
export async function margins(
  doc,
  p,
  questions,
  font,
  templateDoc,
  stage,
  threshold,
  final,
) {
  const spec = scheme(p);
  const layout = maps[p - 1],
    pages = doc.getPages();
  const form = templateDoc.getForm();
  const score = final ?? questions.reduce((n, q) => n + q.score, 0);
  for (const [pageIndex, page] of pages.entries()) {
    const ref = templateDoc.getPages()[pageIndex];
    const { width, height } = page.getSize();
    if (
      !ref ||
      page.getRotation().angle ||
      Math.abs(width / height - ref.getWidth() / ref.getHeight()) > 0.025 ||
      width < 350 ||
      height < 350
    )
      continue;
    const crop = page.getCropBox(),
      media = page.getMediaBox();
    if (
      crop.x ||
      crop.y ||
      media.x ||
      media.y ||
      crop.width !== width ||
      crop.height !== height
    )
      continue;
    const items = layout
      .flatMap(({ page: source, names }, i) => {
        if (source !== pageIndex + 1) return [];
        const rects = names.map((n) =>
          form.getField(n).acroField.getWidgets()[0].getRectangle(),
        );
        const y =
          ((rects.reduce((a, r) => a + r.y + r.height / 2, 0) / rects.length) *
            height) /
          ref.getHeight();
        return [{ i, y, q: questions[i] }];
      })
      .sort((a, b) => (p === 5 ? a.i - b.i : b.y - a.y || a.i - b.i));
    if (!items.length) continue;
    const edge = width + 12;
    page.setMediaBox(0, 0, width + 154, height);
    page.setCropBox(0, 0, width + 154, height);
    page.drawRectangle({
      x: width,
      y: 0,
      width: 154,
      height,
      color: rgb(0.96, 0.98, 0.99),
    });
    const write = (s, x, y, size = 9) =>
      page.drawText(s, { x, y, font, size, color: rgb(0.08, 0.19, 0.3) });
    write(stage, edge, height - 21, 10);
    write(
      (score >= threshold ? "Pass" : "Fail") +
        "   " +
        score +
        "/" +
        total(p) +
        "    Min " +
        threshold,
      edge,
      height - 36,
    );
    let previous = height - 40;
    const gap = Math.min(25, (height - 83) / items.length);
    for (const [j, { i, q, y }] of items.entries()) {
      const pos = Math.max(
        32 + gap * (items.length - j - 1),
        Math.min(y, previous - gap),
      );
      previous = pos;
      const line = (a, b, c, d, color) =>
        page.drawLine({
          start: { x: edge + a, y: pos + b },
          end: { x: edge + c, y: pos + d },
          color,
          thickness: 1.6,
        });
      const green = rgb(0, 0.48, 0.26),
        red = rgb(0.82, 0.12, 0.17);
      if (q.score === q.maxScore) {
        line(0, 0, 3, -3, green);
        line(3, -3, 9, 5, green);
      } else if (!q.score) {
        line(0, -4, 8, 4, red);
        line(0, 4, 8, -4, red);
      } else line(0, 0, 9, 0, rgb(0.87, 0.5, 0));
      write(q.id + "   " + q.score + "/" + q.maxScore, edge + 14, pos - 3);
      if (q.parts?.length > 1)
        write(q.parts.join(" / "), edge + 65, pos - 3, 7);
      if (p === 5)
        write(
          spec[i].answers[0].replace(/^Row (\d) /, "$1 ").slice(0, 18),
          edge + 59,
          pos - 3,
          7,
        );
    }
    write(
      "Page   " +
        items.reduce((n, o) => n + o.q.score, 0) +
        " / " +
        items.reduce((n, o) => n + o.q.maxScore, 0),
      edge,
      12,
    );
  }
}
export function fillMarkBoxes(doc, p, questions, font, final) {
  if (p === 5) return;
  const sum = (qs) => qs.reduce((s, q) => s + q.score, 0);
  for (const field of doc.getForm().getFields()) {
    const name = field.getName(),
      question = name.match(/_q(\d+)/i),
      page = name.match(/^marks_p(\d+)$/i);
    if (!/^(total marks|marks_)/i.test(name) || !field.setText) continue;
    const score = question
      ? questions[Number(question[1]) - 1]?.score
      : page
        ? sum(
            questions.filter((_, i) => maps[p - 1][i].page === Number(page[1])),
          )
        : /^total marks$/i.test(name)
          ? (final ?? sum(questions))
          : null;
    if (score == null) continue;
    field.setText(String(score));
    field.acroField.setDefaultAppearance("0 g /Helv 10 Tf");
    field.updateAppearances(font);
    field.enableReadOnly();
  }
}
