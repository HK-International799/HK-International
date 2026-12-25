import { assigned, minutes as duration, metrics } from "./metrics.js";
import { Access } from "./atomic.js";
import { Snapshot, teachers } from "./history.js";
import { readEvidence } from "./evidence.js";
import PDF from "pdfkit";
import Excel from "exceljs";
import { DateTime } from "luxon";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import Course from "../models/Course.js";
import { Daily, days, check, valid, str } from "./domain.js";
const logo = fileURLToPath(new URL("./logo.png", import.meta.url));
const round = (n) => +n.toFixed(2);
export default async function report(r, s) {
  const { p, b, me, student, admin, allow, roster } = r.ctx;
  const {
    kind = "Consolidated",
    format = "json",
    from,
    to,
    user,
    status,
    client,
    module,
  } = r.query;
  valid(
    [
      "Daily",
      "Weekly",
      "Monthly",
      "Consolidated",
      "Learner",
      "Tutor",
      "Client",
      "Hours",
      "Blank",
      "Audit",
    ].includes(kind) && ["json", "pdf", "xlsx"].includes(format),
  );
  check(
    student
      ? kind === "Learner" && (!user || user === me)
      : ["participants", "attendance", "reports"].every(
          (k) => allow.includes(k) || (r.analytics && k === "reports"),
        ) &&
          (format === "json" || allow.includes("export")),
  );
  check(kind !== "Audit" || admin);
  valid(
    [module, from, to, client, status, user].every(
      (k) => k == null || (typeof k === "string" && k.length <= 250),
    ),
  );
  valid(!user || /^[a-f0-9]{24}$/i.test(user));
  valid(
    [from, to].every(
      (k) => !k || (/^\d{4}-\d\d-\d\d$/.test(k) && DateTime.fromISO(k).isValid),
    ) &&
      (!from || !to || from <= to),
    "Check the report date range.",
  );
  const ink = r.query.signatures === "true";
  check(
    !ink || (admin && format === "pdf" && !["Blank", "Audit"].includes(kind)),
    "Only administrators may include signatures in attendance PDFs.",
  );
  if (ink)
    await Access.create({
      actor: r.user._id,
      at: new Date(),
      batch: p.batch,
      action: "confidential PDF",
      scope: { kind, from, to, user, module, client, status },
    });
  const traces = new WeakMap();
  const period =
    from || to
      ? {
          date: {
            ...(from ? { $gte: from } : {}),
            ...(to ? { $lte: to } : {}),
          },
        }
      : {};
  const snapshots = await Snapshot.find({ batch: p.batch, ...period }).lean();
  const archive = new Map(snapshots.map((x) => [x.date, x]));
  const include = (x) =>
    (!student || x.id === me) &&
    (!user || user === x.id) &&
    (!client || x.client?.toLowerCase().includes(str(client).toLowerCase())) &&
    (kind !== "Tutor" || x.role === "tutor") &&
    (kind !== "Learner" || x.role === "student");
  const rows = await Daily.find(
    {
      batch: p.batch,
      ...period,
      ...(student ? { user: me } : user ? { user } : {}),
    },
    "batch user role name date signedAt method verification source" +
      (kind === "Audit" ? " history" : "") +
      (ink ? " +evidence" : ""),
  ).lean();
  const records = new Map();
  for (const a of rows) {
    if (!records.has(a.date)) records.set(a.date, []);
    records.get(a.date).push(a);
  }
  const index = new Map(rows.map((x) => [x.date + x.user, x]));
  const summaries = new Map(),
    batchEntries = [];
  const groups = new Map(),
    blank = kind === "Blank";
  const dates = [
    ...new Set([...days(p).map((d) => d.date), ...archive.keys()]),
  ].sort();
  for (const date of dates) {
    const d = { date },
      snapshot = archive.get(date);
    if (p.state === "Cancelled" && !snapshot && !records.has(date)) continue;
    const tutorIds = teachers(p, date);
    const people = new Map(
      (
        snapshot?.roster ||
        roster.filter((x) => x.role === "student" || tutorIds.includes(x.id))
      ).map((x) => [x.id, x]),
    );
    for (const a of records.get(date) || [])
      if (!people.has(String(a.user)))
        people.set(String(a.user), {
          name: a.name,
          id: String(a.user),
          role: a.role,
        });
    const members = [...people.values()].filter(include);

    if ((from && d.date < from) || (to && d.date > to)) continue;
    const slots = (snapshot?.slots || p.slots).filter(
      (x) =>
        x.date === d.date &&
        !x.cancel &&
        !x.break &&
        (!module || x.module.toLowerCase().includes(str(module).toLowerCase())),
    );
    if (!slots.length && (!snapshot || !module)) continue;
    const minutes = slots.reduce((s, x) => s + (x.to - x.from) / 60000, 0);
    for (const x of members) {
      const own = assigned(slots, x).filter(
        (t) =>
          !module || t.module.toLowerCase().includes(str(module).toLowerCase()),
      );
      if (module && !own.length) continue;
      const planned = duration(own) / 60;
      const a = index.get(d.date + x.id) || {},
        v = a.verification || {},
        state = v.status || "Pending";
      if (status && state !== status) continue;
      const key =
        {
          Daily: d.date,
          Weekly:
            "Week of " + DateTime.fromISO(d.date).startOf("week").toISODate(),
          Monthly: d.date.slice(0, 7),
          Learner: x.name + " · " + x.id.slice(-6),
          Tutor: x.name + " · " + x.id.slice(-6),
          Client: x.client || "Unallocated",
          Blank: d.date,
        }[kind] || kind;
      if (!groups.has(key))
        groups.set(key, {
          key,
          dates: new Map(),
          rows: [],
          entries: [],
          labels: new Set(),
          hours: [],
          signed: 0,
          present: 0,
          pending: 0,
        });
      const g = groups.get(key);
      g.dates.set(d.date, minutes);
      const daily =
        state === "Pending"
          ? null
          : ["Absent", "Excused absence"].includes(state)
            ? 0
            : v.hours != null && v.hours <= planned + 1e-8
              ? v.hours
              : null;
      const actual = module ? null : daily;
      const entry = {
        hours: planned,
        status: state,
        actual,
        signed: !!a.signedAt,
      };
      g.entries.push(entry);
      if (
        d.date < DateTime.now().setZone(p.zone).toISODate() ||
        (d.date === DateTime.now().setZone(p.zone).toISODate() &&
          slots.at(-1)?.to < +DateTime.now())
      ) {
        if (!summaries.has(x.id))
          summaries.set(x.id, { id: x.id, name: x.name, list: [] });
        summaries.get(x.id).list.push(entry);
        if (x.role === "student") batchEntries.push(entry);
      }
      if (snapshot?.label) g.labels.add(snapshot.label);
      if (a.signedAt) g.signed++;
      if (state === "Pending") g.pending++;
      if (
        ["Present", "Late", "Left early", "Partial attendance"].includes(state)
      )
        g.present++;
      const record = [
        d.date,
        x.name,
        x.role,
        own.map((t) => t.start + "–" + t.end + " " + t.module).join(", "),
        round(planned),
        blank ? "" : state,
        blank ? "" : (actual ?? "Unknown"),
        blank
          ? ""
          : a.signedAt
            ? DateTime.fromJSDate(a.signedAt, { zone: p.zone }).toFormat(
                "HH:mm:ss",
              ) +
              " " +
              a.method
            : "Unsigned",
      ];
      if (module) record.push(blank ? "" : (daily ?? "Unknown"));
      if (kind === "Audit")
        record.push(
          [
            a.source,
            ...(a.history || []).map((h) =>
              [
                h.at,
                h.actor,
                h.reason,
                JSON.stringify(h.before),
                JSON.stringify(h.after),
                h.file ? "Attachment" : "",
              ].join(" · "),
            ),
          ].join(" "),
        );
      if (ink && a.method === "drawn" && a.signedAt)
        traces.set(record, JSON.parse(readEvidence(a.evidence, a)));
      g.rows.push(record);
    }
  }
  if (r.analytics)
    return s.json([
      ...(!student
        ? [{ id: "batch", name: "Batch", ...metrics(batchEntries, p) }]
        : []),
      ...[...summaries.values()].map((x) => ({
        id: x.id,
        name: x.name,
        ...metrics(x.list, p),
      })),
    ]);
  const course = await Course.findById(p.course, "title");
  const result = {
    institute: process.env.TRAINING_INSTITUTE || "1A HK International",
    reference: randomUUID(),
    generated: new Date().toISOString(),
    title: [course.title, b.name, p.title, p.delivery, p.location, p.zone]
      .filter(Boolean)
      .join(" | "),
    by: r.user.name,
    columns: [
      "Date",
      "Name",
      "Role",
      "Teaching slots",
      "Plan h",
      module ? "Day status" : "Status",
      module ? "Module h" : "Actual h",
      "Confirmation",
      ...(module ? ["Daily verified h"] : []),
      ...(kind === "Audit" ? ["Amendments"] : []),
    ],
    groups: [...groups.values()].map((g) => {
      const m = metrics(g.entries, p),
        courseHours = round(
          [...g.dates.values()].reduce((n, x) => n + x, 0) / 60,
        );
      return {
        key: g.key,
        rows: g.rows,
        labels: [...g.labels],
        courseHours,
        ...(!blank ? { metrics: m } : {}),
        summary:
          g.dates.size +
          (g.dates.size === 1 ? " day · " : " days · ") +
          courseHours +
          " scheduled h" +
          (blank
            ? ""
            : " · " +
              m.scheduled +
              " participant h · " +
              g.signed +
              "/" +
              g.rows.length +
              " signed · " +
              m.pending +
              " pending · " +
              (m.dayPercent ?? "Unknown") +
              "% eligible days · " +
              (m.verified ?? "Unknown") +
              " verified person-hours · " +
              (m.hourPercent == null
                ? "Hours % unknown"
                : m.hourPercent + "% eligible hours") +
              (module
                ? " · Daily evidence only. Module hours unverified."
                : "")),
      };
    }),
  };
  if (result.groups.length === 1 && result.groups[0].labels.length === 1)
    result.title = result.groups[0].labels[0];
  if (format === "json") return s.json(result);
  if (!result.groups.length)
    result.groups.push({ key: kind, summary: "No matching days", rows: [] });
  const meta = result.generated + " | " + result.reference + " | " + result.by;
  s.attachment("Attendance." + format);
  if (format === "xlsx") {
    const book = new Excel.Workbook(),
      image = book.addImage({ filename: logo, extension: "png" });
    result.groups.forEach((g, i) => {
      const ws = book.addWorksheet("Sheet " + (i + 1), {
        pageSetup: {
          orientation: "landscape",
          fitToPage: true,
          fitToWidth: 1,
          fitToHeight: 0,
        },
      });
      ws.addImage(image, {
        tl: { col: 0, row: 0 },
        ext: { width: 50, height: 35 },
      });
      for (const text of [
        result.institute,
        g.labels?.length === 1 ? g.labels[0] : result.title,
        meta,
        g.key,
        g.summary,
      ]) {
        const a = ws.addRow([null, text]);
        ws.mergeCells(a.number, 2, a.number, result.columns.length);
        a.height = text === g.summary ? 48 : 30;
      }
      const header = ws.addRow(result.columns);
      header.font = { bold: true, color: { argb: "FFFFFFFF" } };
      header.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FF145B60" },
      };
      ws.pageSetup.printTitlesRow = "7:7";
      for (const row of g.rows) {
        const cells = row.map((x) =>
          typeof x === "string" && x.length > 440
            ? x.match(/[\s\S]{1,440}/gu)
            : [x],
        );
        for (let i = 0; i < Math.max(...cells.map((c) => c.length)); i++)
          ws.addRow(cells.map((c) => c[i] ?? ""));
      }
      ws.columns.forEach((c, j) => {
        c.width = [16, 25, 14, 44, 12, 22, 14, 24, 65][j];
        c.alignment = { wrapText: true, vertical: "middle" };
      });
    });
    return s.end(await book.xlsx.writeBuffer());
  }
  const doc = new PDF({
    autoFirstPage: false,
    layout: "landscape",
    size: "A4",
    margin: 28,
  });
  doc.pipe(s);
  const font = fileURLToPath(
    new URL("./NotoSans-Regular.ttf", import.meta.url),
  );
  doc.font(font);
  const widths =
    kind === "Audit" || module
      ? module
        ? kind === "Audit"
          ? [60, 76, 40, 106, 40, 63, 47, 75, 49, 210]
          : [66, 105, 46, 168, 47, 77, 60, 117, 74]
        : [62, 86, 44, 130, 44, 72, 48, 85, 210]
      : [74, 125, 58, 200, 55, 92, 58, 118];
  for (const g of result.groups) {
    let y;
    const draw = (values, head = false) => {
      doc.fontSize(9);
      const h = Math.max(
        ink && !head ? 62 : 28,
        ...values.map(
          (v, i) =>
            doc.heightOfString(String(v), { width: widths[i] - 10 }) + 12,
        ),
      );
      if (h > 320 && !head) {
        const chunks = values.map((v, i) => {
          const chars = Array.from(String(v)),
            parts = [];
          for (let offset = 0; offset < chars.length;) {
            let lo = 1,
              hi = Math.min(1600, chars.length - offset);
            while (lo < hi) {
              const mid = Math.ceil((lo + hi) / 2);
              if (
                doc.heightOfString(chars.slice(offset, offset + mid).join(""), {
                  width: widths[i] - 10,
                }) <= 260
              )
                lo = mid;
              else hi = mid - 1;
            }
            parts.push(chars.slice(offset, offset + lo).join(""));
            offset += lo;
          }
          return parts;
        });
        for (let j = 0; j < Math.max(...chunks.map((x) => x.length)); j++) {
          const part = chunks.map((x) => x[j] || "");
          if (!j && traces.has(values)) traces.set(part, traces.get(values));
          draw(part);
        }
        return;
      }
      if (y + h > 553 && !head) page();
      let x = 28;
      values.forEach((v, i) => {
        doc
          .rect(x, y, widths[i], h)
          .fillAndStroke(head ? "#135962" : "white", "#d7e2ea");
        doc
          .fillColor(head ? "white" : "#102f49")
          .text(String(v), x + 5, y + 5, { width: widths[i] - 10 });
        x += widths[i];
      });
      if (ink && !head && traces.has(values)) {
        doc
          .save()
          .rect(x - (module ? 74 : 0) - 116, y + 19, 114, h - 20)
          .clip()
          .translate(x - (module ? 74 : 0) - 114, y + 21)
          .scale(0.26)
          .strokeColor("#15376a")
          .lineWidth(3);
        for (const line of traces.get(values)) {
          if (!line.length) continue;
          doc.moveTo(...line[0]);
          for (const point of line.slice(1)) doc.lineTo(...point);
          doc.stroke();
        }
        doc.restore();
      }
      y += h;
    };
    function page() {
      doc.addPage();
      doc.image(logo, 28, 23, { fit: [62, 45] });
      doc
        .fontSize(15)
        .fillColor("#102f49")
        .text(
          result.institute +
            "  /  " +
            g.key +
            (ink ? "  /  Confidential signatures" : ""),
          100,
          25,
        );
      doc
        .fontSize(10)
        .text(g.labels?.length === 1 ? g.labels[0] : result.title, 100, 48, {
          height: 42,
          ellipsis: true,
        });
      doc.fontSize(8).text(meta, 28, doc.y + 12);
      doc.fontSize(11).text(g.summary, 28, doc.y + 8);
      y = doc.y + 12;
      draw(result.columns, true);
    }
    page();
    g.rows.forEach((row) => draw(row));
  }
  doc.end();
}
