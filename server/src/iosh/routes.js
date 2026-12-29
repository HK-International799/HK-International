import { randomInt } from "node:crypto";
import { sheet } from "./reporting.js";
import { Fixture, Spend, Sweep } from "./records.js";
import { month } from "./budget.js";
import express from "express";
import Excel from "exceljs";
import { z } from "zod";
import auth from "../middleware/authMiddleware.js";
import roles from "../middleware/roleMiddleware.js";
import Registration from "../models/Registration.js";
import Paper from "../models/PaperAssignment.js";
import Submission from "../models/Submission.js";
import "../models/Batch.js";
import notifications from "../services/notificationService.js";
import { Audit, Calibration, Job, Reminder } from "./records.js";
import { settings, identify } from "./config.js";
import { pass, combined, validate } from "./scheme.js";
import { simulate } from "./simulation.js";
import { prepare, report, digest } from "./documents.js";
import { original } from "./original.js";
import { tick, enqueue, eligibility } from "./queue.js";
import ApiError from "../utils/ApiError.js";
const router = express.Router();
router.use((req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  next();
});
router.get("/worker", async (req, res) => {
  if (
    !process.env.CRON_SECRET ||
    req.headers.authorization !== "Bearer " + process.env.CRON_SECRET
  )
    return res.sendStatus(401);
  res.json(await tick());
});
router.get(
  "/source/:hash",
  auth,
  roles(["admin", "super_admin", "student"]),
  async (req, res) => {
    const hash = req.params.hash;
    if (!/^[a-f0-9]{64}$/.test(hash)) return res.sendStatus(404);
    const { paper, risk } = settings();
    const sub = await Submission.findOne({
      assignmentId: { $in: [paper, risk] },
      ioshHash: hash,
      ...(req.user.role === "student" ? { studentId: req.user._id } : {}),
    }).select("+ioshHash");
    if (
      !sub ||
      (req.user.role === "student" &&
        !(await Registration.exists({
          ...eligibility(),
          student: req.user._id,
        })))
    )
      return res.sendStatus(404);
    await Audit.create({
      action: "source",
      actor: req.user._id,
      reference: String(sub._id),
    });
    res.attachment("original.pdf").send(await original(sub));
  },
);
router.use(auth, roles(["admin", "super_admin"]));
const oid = z.string().regex(/^[a-f\d]{24}$/);
const selected = z.array(oid).min(1).max(1000);
function parse(schema, data) {
  const r = schema.safeParse(data);
  if (!r.success) throw new ApiError(400, "Invalid IOSH request");
  return r.data;
}
export async function roster(ids) {
  const c = settings();
  const regs = await Registration.find({
    ...eligibility(),
    ...(ids ? { _id: { $in: ids } } : {}),
  })
    .select("student batch registrationNumber")
    .populate("student", "name")
    .populate("batch", "name")
    .lean();
  const filter = {
    studentId: { $in: regs.flatMap((r) => (r.student ? [r.student._id] : [])) },
    assignmentId: { $in: [c.paper, c.risk] },
  };
  const [papers, subs] = await Promise.all([
    Paper.find(filter).lean(),
    Submission.find(filter)
      .select(
        "studentId assignmentId variantId paperFile variantGradingVersionId status gradingState variantPassingMarks totalScore resubmissionCount approvalStatus aiDraft.score",
      )
      .lean(),
  ]);
  const jobs = await Job.find({
    submission: { $in: subs.map((s) => s._id) },
  }).lean();
  const index = (list) =>
    new Map(list.map((x) => [x.studentId + ":" + x.assignmentId, x]));
  const assigned = index(papers),
    submitted = index(subs),
    queue = new Map(jobs.map((j) => [j.key, j]));
  return regs
    .filter((r) => r.student)
    .map((r) => {
      const items = [c.paper, c.risk].map((slot, k) => {
        const key = r.student._id + ":" + slot,
          a = assigned.get(key),
          s = submitted.get(key);
        const job = s && queue.get(s._id + ":" + s.resubmissionCount);
        const p =
          c.files.indexOf(
            String(s?.variantId || s?.paperFile?.fileId || a?.fileId),
          ) + 1;
        const final =
          s &&
          ["approved", "graded"].includes(s.status) &&
          s.approvalStatus !== "pending";
        return {
          id: s?._id,
          attempt: s?.resubmissionCount,
          version: s?.variantGradingVersionId || a?.gradingVersionId,
          p,
          label: p === 5 ? "Project" : p ? "Paper " + p : "Unassigned",
          status: s?.status || "Missing",
          pending:
            !s || ["resubmission_required", "not_submitted"].includes(s.status),
          marking:
            job &&
            ["queued", "working", "failed", "review"].includes(job.state) &&
            s.status === "submitted"
              ? job.state
              : s?.gradingState || "—",
          error: s?.status === "submitted" ? job?.error : null,
          score: final ? s.totalScore : null,
          draft: s?.aiDraft?.score,
          threshold: s?.variantPassingMarks ?? pass(k ? 5 : 1),
          assigned: !!a,
        };
      });
      return {
        id: r._id,
        name: r.student.name,
        number: r.registrationNumber || String(r._id),
        batch: r.batch?.name || "Unbatched",
        batchId: String(r.batch?._id || ""),
        student: r.student._id,
        items,
        ...combined(
          ...items.map((x) => x.score),
          ...items.map((x) => x.threshold),
        ),
      };
    });
}
router.get("/", async (req, res) =>
  res.json({
    rows: await roster(),
    spend: (await Spend.findById(month()))?.usd || 0,
    cap: Number(process.env.IOSH_MONTHLY_USD ?? 25),
    backfill: (await Sweep.findById(settings().course))?.completedAt,
    thresholds: [pass(1), pass(5)],
    configured: !!process.env.ANTHROPIC_API_KEY,
  }),
);
router.get("/fixtures", async (req, res) =>
  res.json((await Fixture.findOne().sort({ createdAt: -1 }))?.sample || []),
);
router.get("/:id/result", async (req, res) => {
  const [row] = await roster([parse(oid, req.params.id)]);
  if (!row) return res.sendStatus(404);
  await Audit.create({
    action: "result",
    actor: req.user._id,
    reference: req.params.id,
  });
  res.attachment("IOSH-" + row.id + "-result.pdf").send(await sheet(row));
});
router.post("/practice", async (req, res) => {
  const { id, name } = parse(
    z.object({
      id: z.string().uuid(),
      name: z
        .string()
        .trim()
        .min(1)
        .max(48)
        .regex(/^[ -~]+$/),
    }),
    req.body,
  );
  const record =
    (await Calibration.findOne({ "sample.id": id }).lean()) ||
    (await Fixture.findOne({ "sample.id": id }).lean());
  const run = record?.sample?.find((r) => r.id === id);
  if (!run?.values) throw new ApiError(404, "Generate a new practice set");
  const { practicePdf } = await import("./practice.js");
  res
    .set("Cache-Control", "private, no-store")
    .attachment("practice-" + id + ".pdf")
    .send(await practicePdf(run, name));
});
router.post("/simulate", async (req, res) => {
  const { p, mode } = parse(
    z.object({
      p: z.number().int().min(0).max(4).default(0),
      mode: z.enum(["routine", "boundary", "below", "failure"]),
    }),
    req.body,
  );
  const sample = [simulate(p || randomInt(1, 5), mode), simulate(5, mode)];
  await Calibration.create({ actor: req.user._id, sample });
  res.json(sample);
});
router.post("/batch", async (req, res) => {
  const { ids, action } = parse(
    z.object({ ids: selected, action: z.enum(["mark", "remind", "excel"]) }),
    req.body,
  );
  const rows = await roster(ids),
    actor = req.user._id;
  await Audit.create({ action, actor, details: { ids } });
  if (action === "excel") {
    const book = new Excel.Workbook(),
      sheet = book.addWorksheet("IOSH");
    sheet.addRow([
      "Name",
      "Registration number or LMS ID",
      "Batch",
      "Variant",
      "Paper status",
      "Paper /60",
      "Pass mark",
      "Risk status",
      "Risk /38",
      "Pass mark",
      "Paper version",
      "Project version",
      "Total /98",
      "Result",
    ]);
    for (const r of rows) {
      const [a, b] = r.items;
      sheet.addRow([
        r.name,
        r.number,
        r.batch,
        a.label,
        a.status,
        a.score,
        a.threshold,
        b.status,
        b.score,
        b.threshold,
        String(a.version || ""),
        String(b.version || ""),
        r.score,
        r.result,
      ]);
    }
    sheet.getRow(1).font = { bold: true };
    sheet.columns.forEach((c) => (c.width = 24));
    sheet.views = [{ state: "frozen", ySplit: 1 }];
    return res
      .attachment("IOSH.xlsx")
      .send(Buffer.from(await book.xlsx.writeBuffer()));
  }
  let count = 0;
  for (const row of rows) {
    if (action === "mark") {
      for (const x of row.items)
        if (
          x.status === "submitted" &&
          !["queued", "working"].includes(x.marking)
        ) {
          await enqueue(
            { _id: x.id, resubmissionCount: x.attempt },
            actor,
            true,
          );
          count++;
        }
    } else {
      const missing = row.items.flatMap((x, i) =>
        x.pending && x.assigned ? [i ? "risk project" : "question paper"] : [],
      );
      if (!missing.length) continue;
      const _id = row.id + ":" + new Date().toISOString().slice(0, 10);
      const claim = await Reminder.updateOne(
        { _id },
        { $setOnInsert: { actor } },
        { upsert: true },
      );
      if (!claim.upsertedCount) continue;
      if (
        !(await notifications.create({
          userId: row.student,
          type: "assignment",
          title: "IOSH Managing Safely",
          body:
            "Please submit your " + missing.join(" and ") + " in Assignments.",
        }))
      ) {
        await Reminder.deleteOne({ _id });
        throw new ApiError(502, "Reminder failed");
      }
      count++;
    }
  }
  res.json({ count });
});
router.get("/:id/:kind/:format", async (req, res) => {
  const { id, kind, format } = parse(
    z.object({
      id: oid,
      kind: z.enum(["paper", "risk"]),
      format: z.enum(["blank", "marked", "original"]),
    }),
    req.params,
  );
  const reg = await Registration.findOne({
    ...eligibility(),
    _id: id,
  }).populate("student", "name");
  if (!reg?.student) throw new ApiError(404, "No eligible learner");
  const assignmentId = settings()[kind],
    filter = { studentId: reg.student._id, assignmentId };
  let bytes;
  if (format === "blank") {
    const a = await Paper.findOne(filter);
    bytes = await prepare(identify(assignmentId, a?.fileId), reg.student.name);
  } else {
    const s = await Submission.findOne(filter).select("+ioshHash");
    if (!s) throw new ApiError(404, "No submission");
    const p = identify(assignmentId, s.variantId || s.paperFile?.fileId);
    if (format === "original") {
      bytes = await original(s);
    } else {
      const draft =
        s.status === "ai_reviewed" && s.gradingState === "draft_ready";
      if (!draft && !["graded", "approved"].includes(s.status))
        throw new ApiError(409, "No current marks");
      const questions = draft
        ? s.aiDraft.variantQuestions
        : s.variantQuestionGrades;
      const pdf = await original(s);
      if (
        !questions.length ||
        // A final score entered by hand may differ from the question marks.
        (validate(p, questions) !== (draft ? s.aiDraft.score : s.totalScore) &&
          (draft || s.scoreSource !== "manual")) ||
        (draft && s.aiDraft.snapshot.originalSHA256 !== digest(pdf))
      )
        throw new ApiError(409, "Reconcile marks or source before export");
      bytes = (
        await report(
          p,
          pdf,
          questions,
          draft
            ? "PROVISIONAL"
            : s.approvalStatus === "pending"
              ? "Awaiting approval"
              : "Reviewed",
          s.variantPassingMarks ?? pass(p),
          draft ? undefined : s.totalScore,
        )
      ).bytes;
    }
  }
  await Audit.create({
    actor: req.user._id,
    action: format,
    reference: id,
    details: { kind, sha256: digest(bytes) },
  });
  res
    .type("pdf")
    .attachment(id + "-" + kind + "-" + format + ".pdf")
    .send(bytes);
});
export default router;
