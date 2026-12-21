import { randomUUID } from "node:crypto";
import { Sweep, Job, Fixture, Audit, Reminder } from "./records.js";
import { settings, fingerprint } from "./config.js";
import { simulate } from "./simulation.js";
import { limit } from "./scheme.js";
import Registration from "../models/Registration.js";
import Assignment from "../models/Assignment.js";
import Paper from "../models/PaperAssignment.js";
import Submission from "../models/Submission.js";
import User from "../models/User.js";
import {
  pickFile,
  pickSlotFile,
  countsForSlot,
} from "../services/paperAssignmentService.js";
import notifications from "../services/notificationService.js";
export const eligibility = () => ({
  course: settings().course,
  status: { $in: ["approved", "completed"] },
});
export async function fixtures() {
  const day = new Date().toISOString().slice(0, 10);
  const key = "v3-" + day + ":" + fingerprint(1) + fingerprint(5);
  if (await Fixture.exists({ _id: key })) return;
  const sample = [];
  for (const mode of ["routine", "boundary", "below", "failure"])
    for (let p = 1; p <= 5; p++) sample.push(simulate(p, mode));
  await Fixture.updateOne(
    { _id: key },
    { $setOnInsert: { sample } },
    { upsert: true },
  );
}
export async function remind(reg, missing, actor) {
  const _id = reg._id + ":" + new Date().toISOString().slice(0, 10);
  if (!missing.length) return false;
  const claim = await Reminder.updateOne(
    { _id },
    { $setOnInsert: { actor } },
    { upsert: true },
  );
  if (!claim.upsertedCount) return false;
  const sent = await notifications.create({
    userId: reg.student,
    type: "assignment",
    title: "IOSH Managing Safely",
    body: "Please submit your " + missing.join(" and ") + " in Assignments.",
  });
  if (!sent) {
    await Reminder.deleteOne({ _id });
    throw Error("Reminder delivery failed");
  }
  return true;
}
// One cursor covers the initial backfill. Later passes reconcile approvals and submissions.
export async function sweep() {
  const c = settings(),
    _id = c.course,
    now = new Date(),
    token = randomUUID();
  const size = limit("IOSH_PAGE_SIZE", 100, 1000);
  await Sweep.updateOne(
    { _id },
    { $setOnInsert: { until: new Date(0) } },
    { upsert: true },
  );
  const state = await Sweep.findOneAndUpdate(
    { _id, until: { $lte: now } },
    { $set: { token, until: new Date(+now + 120000) } },
    { new: true },
  );
  if (!state) return 0;
  try {
    await fixtures();
    const regs = await Registration.find({
      ...eligibility(),
      ...(state.cursor ? { _id: { $gt: state.cursor } } : {}),
    })
      .sort({ _id: 1 })
      .limit(size)
      .select("student status createdAt")
      .lean();
    const filter = {
      studentId: { $in: regs.map((r) => r.student) },
      assignmentId: { $in: [c.paper, c.risk] },
    };
    const [slots, subs, papers, users] = await Promise.all([
      Assignment.find({
        _id: filter.assignmentId,
        courseId: c.course,
        isPublished: true,
        status: { $ne: "archived" },
      })
        .select("files")
        .lean(),
      Submission.find(filter)
        .select(
          "studentId assignmentId status resubmissionCount submissionFile.url totalScore updatedAt",
        )
        .lean(),
      Paper.find(filter).select("studentId assignmentId assignedAt").lean(),
      User.find({ _id: filter.studentId })
        .select("name enrolledCourses")
        .lean(),
    ]);
    const map = (a) =>
      new Map(a.map((o) => [o.studentId + ":" + o.assignmentId, o]));
    const responses = map(subs),
      assigned = map(papers),
      learners = new Map(users.map((u) => [String(u._id), u]));
    const counts = await countsForSlot(c.paper);
    const writes = [],
      jobs = [],
      due = [];
    const interval = limit("IOSH_REMINDER_DAYS", 7, 365, 0);
    const delay = limit("IOSH_REMINDER_DELAY_DAYS", 3, 365, 0);
    const actor = process.env.IOSH_AUTO_ADMIN_ID;
    for (const reg of regs) {
      const studentId = reg.student,
        user = learners.get(String(studentId));
      if (!user) continue;
      const missing = [];
      for (const slot of slots) {
        const assignmentId = slot._id,
          key = studentId + ":" + assignmentId,
          s = responses.get(key),
          a = assigned.get(key);
        if (
          s?.status === "submitted" &&
          s.totalScore == null &&
          s.submissionFile?.url
        ) {
          const attempt = s.resubmissionCount || 0;
          jobs.push({
            updateOne: {
              filter: { key: s._id + ":" + attempt },
              update: {
                $setOnInsert: {
                  submission: s._id,
                  attempt,
                  actor,
                  state: "queued",
                  tries: 0,
                },
              },
              upsert: true,
              timestamps: false,
            },
          });
        }
        if (!a && !s) {
          const mcq = String(assignmentId) === c.paper;
          const file = mcq
            ? pickSlotFile(slot, { counts })
            : pickFile(
                slot.files.filter(
                  (f) => String(f._id) === c.files[4] && f.gradingVersionId,
                ),
              );
          if (!file) continue;
          if (mcq)
            counts.set(
              String(file._id),
              (counts.get(String(file._id)) || 0) + 1,
            );
          writes.push({
            updateOne: {
              filter: { studentId, assignmentId },
              update: {
                $setOnInsert: {
                  courseId: c.course,
                  studentId,
                  assignmentId,
                  fileId: file._id,
                  fileName: file.originalName,
                  gradingVersionId: file.gradingVersionId,
                  assignedAt: now,
                  method: "auto",
                  history: [
                    {
                      newFileId: file._id,
                      newFileName: file.originalName,
                      method: "auto",
                      source: "iosh",
                      at: now,
                    },
                  ],
                },
              },
              upsert: true,
              timestamps: false,
            },
          });
        }
        if (
          interval &&
          reg.status === "approved" &&
          user.enrolledCourses?.some((id) => String(id) === c.course) &&
          a &&
          (!s || ["not_submitted", "resubmission_required"].includes(s.status))
        ) {
          const age = Math.floor(
            (now - (s?.updatedAt || a.assignedAt || reg.createdAt)) / 86400000,
          );
          if (age >= delay) missing.push(slot._id);
        }
      }
      if (missing.length) due.push({ reg, missing });
    }
    if (writes.length) await Paper.bulkWrite(writes, { ordered: false });
    if (jobs.length) await Job.bulkWrite(jobs, { ordered: false });
    if (due.length) {
      const recent = await Reminder.find({
        createdAt: { $gt: new Date(+now - interval * 86400000) },
      })
        .select("_id")
        .lean();
      const seen = new Set(recent.map((r) => r._id.split(":")[0]));
      for (const { reg, missing } of due) {
        if (seen.has(String(reg._id))) continue;
        const submitted = await Submission.distinct("assignmentId", {
          studentId: reg.student,
          assignmentId: { $in: missing },
          status: { $nin: ["not_submitted", "resubmission_required"] },
        });
        await remind(
          reg,
          missing
            .filter((id) => !submitted.some((x) => String(x) === String(id)))
            .map((id) =>
              String(id) === c.risk ? "risk project" : "question paper",
            ),
          actor,
        );
      }
    }
    const end = regs.length < size;
    await Audit.create({
      action: state.completedAt ? "reconcile" : "backfill",
      reference: _id,
      details: {
        processed: regs.length,
        allocated: writes.length,
        submitted: jobs.length,
        end,
      },
    });
    await Sweep.updateOne(
      { _id, token },
      {
        $set: {
          cursor: end ? null : regs.at(-1)._id,
          ...(end && !state.completedAt ? { completedAt: now } : {}),
        },
      },
    );
    return regs.length;
  } finally {
    await Sweep.updateOne({ _id, token }, { $set: { until: new Date(0) } });
  }
}
