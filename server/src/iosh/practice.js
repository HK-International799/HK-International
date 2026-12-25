import {
  setCharacterSpacing,
  setWordSpacing,
  PDFDocument,
  StandardFonts,
  rgb,
} from "pdf-lib";
import { template, prepare, report } from "./documents.js";
import { scheme, validate } from "./scheme.js";
import maps from "./fields.json" with { type: "json" };
const ink = rgb(0.07, 0.17, 0.26),
  green = rgb(0.015, 0.4, 0.25),
  red = rgb(0.77, 0.12, 0.1),
  white = rgb(1, 1, 1);
const rect = (form, n) =>
  form.getField(n).acroField.getWidgets()[0].getRectangle();
function lines(font, str, width, size) {
  const rows = [];
  for (const word of str.split(/\s+/)) {
    const next = [rows.at(-1), word].filter(Boolean).join(" ");
    if (!rows.length || font.widthOfTextAtSize(next, size) > width)
      rows.push(word);
    else rows[rows.length - 1] = next;
  }
  return rows;
}
function write(page, txt, r, font, size = 10, box = false) {
  let words;
  do {
    words = lines(font, txt, r.width - 8, size);
    if (words.length * size * 1.16 <= r.height - (box ? 28 : 2)) break;
    size -= 0.25;
  } while (size > 6);
  if (words.length * size * 1.16 > r.height - (box ? 28 : 2))
    throw Error("Cell too small");
  words.forEach((s, i) =>
    page.drawText(s, {
      x: r.x + 4,
      y:
        r.y +
        (box ? r.height - 6 - size : (r.height - size) / 2 + 1) -
        i * size * 1.16,
      size,
      font,
      color: ink,
    }),
  );
}
function mark(page, r, score, font) {
  const x = r.x + 6,
    y = r.y + 11,
    color = score ? green : red;
  const line = (a, b, c, d) =>
    page.drawLine({
      start: { x: x + a, y: y + b },
      end: { x: x + c, y: y + d },
      color,
      thickness: 1.6,
    });
  if (score) {
    line(0, 0, 3, -3);
    line(3, -3, 10, 5);
  } else {
    line(1, -4, 9, 4);
    line(1, 4, 9, -4);
  }
  page.drawText(score + " / 1", {
    x: x + 15,
    y: y - 3,
    font,
    size: 8.5,
    color,
  });
}
function addDate(form, page, name, r, font) {
  const f = form.createTextField(name);
  f.addToPage(page, {
    x: r.x + 2,
    y: r.y + 2,
    width: r.width - 4,
    height: r.height - 4,
    borderWidth: 0,
    backgroundColor: rgb(0.94, 0.97, 0.99),
    font,
  });
  f.setFontSize(11);
  f.enableEditing?.();
  f.disableReadOnly();
}
async function finish(doc, name, title, dates, id) {
  const font = await doc.embedFont(StandardFonts.Helvetica),
    bold = await doc.embedFont(StandardFonts.HelveticaBold);
  doc.setTitle(name + " | " + title + " | Internal assessor calibration");
  doc.setSubject("IOSH-CALIBRATION-" + id);
  doc.getPages().forEach((page, i) => {
    const w = page.getWidth(),
      h = page.getHeight();
    page.pushOperators(setCharacterSpacing(0), setWordSpacing(0));
    page.setMediaBox(0, 0, w, h + 24);
    page.setCropBox(0, 0, w, h + 24);
    page.drawRectangle({ x: 0, y: h, width: w, height: 24, color: ink });
    page.drawText("INTERNAL ASSESSOR CALIBRATION    /    Practice only", {
      x: 18,
      y: h + 8,
      size: 9,
      font: bold,
      color: white,
    });
    const ref = title + "    /    " + (i + 1) + " of " + doc.getPageCount();
    page.drawText(ref, {
      x: w - 18 - font.widthOfTextAtSize(ref, 9),
      y: h + 8,
      font,
      size: 9,
      color: white,
    });
  });
  for (const [page, key, r] of dates)
    addDate(doc.getForm(), doc.getPage(page), key, r, font);
  return Buffer.concat([
    Buffer.from(await doc.save()),
    Buffer.from("\n%IOSH-CALIBRATION\n"),
  ]);
}
export async function practicePdf(run, name) {
  const { p, questions, values, target, id } = run;
  if (validate(p, questions) !== target || !run.origin?.startsWith("INTERNAL"))
    throw Error("Calibration only");
  const doc = await PDFDocument.load(await prepare(p, name));
  const form = doc.getForm(),
    font = await doc.embedFont(StandardFonts.Helvetica),
    bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const dates =
    p === 5
      ? [
          [0, "Date_1", rect(form, "Date_1")],
          [1, "Review date", rect(form, "Review date")],
        ]
      : [[0, "Date", rect(form, "Date")]];
  if (p !== 5) {
    scheme(p).forEach(({ type, maxScore }, i) => {
      const { names } = maps[p - 1][i],
        a = values[i];
      if (type === "select")
        a.filter(Boolean).forEach((v) =>
          form.getCheckBox(names["abcde".indexOf(v)]).check(),
        );
      else if (type === "match")
        a.forEach((v, k) =>
          form
            .getCheckBox(names[(k * names.length) / maxScore + Number(v) - 1])
            .check(),
        );
      else
        names.forEach((n, k) => {
          const f = form.getTextField(n);
          f.setText(a[k]);
          f.acroField.setDefaultAppearance("0 g /Helv 10 Tf");
          f.updateAppearances(font);
        });
    });
    const marked = await report(
      p,
      Buffer.from(await doc.save()),
      questions,
      "Practice",
    );
    const out = await PDFDocument.load(marked.bytes);
    out.getForm().flatten({ updateFieldAppearances: false });
    return finish(out, name, "Paper " + p, dates, id);
  }
  const coords = Object.fromEntries(
    form.getFields().map((f) => [f.getName(), rect(form, f.getName())]),
  );
  for (const field of form.getFields()) {
    field.setText("");
    field.updateAppearances(font);
  }
  form.flatten({ updateFieldAppearances: false });
  const [one, two] = doc.getPages();
  for (const page of [one, two])
    page.pushOperators(setCharacterSpacing(0), setWordSpacing(0));
  for (const [page, n, s] of [
    [one, "Name of assessor", name],
    [one, "Time", values[0][2]],
    [one, "Work area", values[0][3]],
    [one, "Task being assessed", values[0][4]],
    [
      two,
      "Training Provider name",
      process.env.IOSH_PROVIDER_NAME || "1A HK International",
    ],
    [two, "Signature", name],
  ])
    write(page, s, coords[n], font, 11);
  two.drawText("Typed name only", { x: 710, y: 84, size: 8, font, color: ink });
  const scores = [];
  for (let i = 1; i <= 36; i++) {
    const { names, page } = maps[4][i],
      dest = doc.getPage(page - 1);
    const a = coords[names[0]],
      b = coords[names.at(-1)],
      r = { ...a, width: b.x + b.width - a.x };
    if (names.length === 1) write(dest, values[i][0], r, font, 8.5, true);
    else
      names.forEach((n, j) => {
        const box = coords[n],
          v = values[i][j];
        dest.drawText(v, {
          x: box.x + (box.width - bold.widthOfTextAtSize(v, 11)) / 2,
          y: r.y + r.height * 0.65,
          font: bold,
          size: 11,
          color: ink,
        });
      });
    if (names.length === 3) {
      const last = coords[names[2]];
      const ok = questions[i].score;
      dest.drawText(ok + "/1", {
        x: last.x + 7,
        y: r.y + 8,
        size: 9,
        font: bold,
        color: ok ? green : red,
      });
    } else mark(dest, r, questions[i].score, bold);
  }
  for (let n = 0; n < 4; n++)
    scores.push(
      questions.slice(1 + n * 9, 10 + n * 9).reduce((s, q) => s + q.score, 0),
    );
  for (const [i, page] of [one, two].entries()) {
    page.drawText(
      "Row " +
        (2 * i + 1) +
        "   " +
        scores[2 * i] +
        "/9      Row " +
        (2 * i + 2) +
        "   " +
        scores[2 * i + 1] +
        "/9      Provisional   " +
        target +
        "/38",
      { x: 510, y: page.getHeight() - 64, font: bold, size: 11, color: ink },
    );
  }
  const summary = doc.addPage([595, 842]);
  const put = (txt, x, y, size = 11, f = font, c = ink) =>
    summary.drawText(txt, { x, y, font: f, size, color: c });
  put("Examiner remarks", 38, 783, 23, bold);
  put(name + "    /    " + values[0][3], 38, 756, 12);
  put("Provisional score   " + target + " / 38", 38, 716, 16, bold);
  put(
    "Assessment details and review date are pending. No marks have been awarded for dates.",
    38,
    692,
    10,
  );
  put(
    "Each risk rating earns one mark for the complete calculation. L and C are inputs.",
    38,
    675,
    10,
  );
  for (let row = 0; row < 4; row++) {
    const start = 1 + row * 9,
      y = 628 - row * 145;
    put("Row " + (row + 1) + "     " + scores[row] + " / 9", 38, y, 13, bold);
    const text = values[start][0] + " " + values[start + 5][0];
    let yy = y - 20;
    for (const l of lines(font, text, 510, 10)) {
      put(l, 38, yy, 10);
      yy -= 13;
    }
    const notes = questions.slice(start, start + 9).flatMap((q, j) => {
      if (q.score) return [];
      const a = values[start + j];
      return [
        a.length === 3
          ? "Check the rating. " +
            a[0] +
            " x " +
            a[1] +
            " = " +
            Number(a[0]) * Number(a[1]) +
            ", not " +
            a[2] +
            "."
          : q.feedback.split(": ").slice(1).join(": "),
      ];
    });
    if (!notes.length)
      notes.push(
        "The stated controls, owner and timescale support the lower risk rating in this scenario.",
      );
    for (const l of lines(font, notes.join(" "), 507, 10)) {
      put(l, 38, yy - 4, 10, font, scores[row] === 9 ? green : red);
      yy -= 13;
    }
  }
  put(
    "The typed candidate name is for practice. It does not certify completion.",
    38,
    38,
    10,
  );
  return finish(doc, name, "Risk assessment", dates, id);
}
