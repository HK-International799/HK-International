import { randomUUID } from "node:crypto";
import { Job, Slot, Audit } from "./records.js";
import { limit } from "./scheme.js";
import { settings } from "./config.js";
import User from "../models/User.js";
import Submission from "../models/Submission.js";
import Registration from "../models/Registration.js";
import { gradeVariantSubmission } from "../services/variantGradingService.js";
import ApiError from "../utils/ApiError.js";
import { eligibility, sweep } from "./automation.js";
export { eligibility };
export async function enqueue(sub, actor, retry = false) {
  const attempt = sub.resubmissionCount || 0,
    key = sub._id + ":" + attempt;
  const job = await Job.findOneAndUpdate(
    { key },
    { $setOnInsert: { submission: sub._id, attempt, actor, state: "queued" } },
    { new: true, upsert: true },
  );
  if (retry)
    await Job.updateOne(
      { key, state: "failed" },
      { $set: { state: "queued", tries: 0, next: null, error: "", actor } },
    );
  return job;
}
async function run(lane) {
  const token = randomUUID(),
    now = new Date(),
    until = new Date(+now + 180000);
  const _id = String(lane);
  await Slot.updateOne(
    { _id },
    { $setOnInsert: { until: new Date(0) } },
    { upsert: true },
  );
  if (
    !(await Slot.findOneAndUpdate(
      { _id, until: { $lt: now } },
      { $set: { token, until } },
    ))
  )
    return "busy";
  try {
    const job = await Job.findOneAndUpdate(
      {
        $or: [
          { state: "queued", $or: [{ next: null }, { next: { $lte: now } }] },
          { state: "working", lease: { $lt: now } },
        ],
      },
      { $inc: { tries: 1 }, $set: { lease: until, state: "working", token } },
      { sort: { createdAt: 1 }, new: true },
    );
    if (!job) return "idle";
    let state = "done",
      error = "";
    try {
      const actor = await User.findById(
        job.actor || process.env.IOSH_AUTO_ADMIN_ID,
      ).select("name role");
      if (!["admin", "super_admin"].includes(actor?.role))
        throw new ApiError(403, "Admin role required");
      const sub = await Submission.findById(job.submission);
      const c = settings();
      if (
        !sub ||
        ![c.paper, c.risk].includes(String(sub.assignmentId)) ||
        !(await Registration.exists({
          ...eligibility(),
          student: sub.studentId,
        }))
      )
        throw new ApiError(409, "Registration or slot changed");
      if (
        sub.status === "submitted" &&
        sub.totalScore == null &&
        sub.resubmissionCount === job.attempt
      )
        await gradeVariantSubmission(
          sub._id,
          actor,
          "IOSH queued marking",
          job.attempt,
        );
      else state = "skipped";
    } catch (e) {
      state =
        e.code === "MANUAL_REVIEW"
          ? "review"
          : job.tries < limit("IOSH_JOB_ATTEMPTS", 4, 8) &&
              (!e.statusCode || e.statusCode >= 500 || e.statusCode === 429)
            ? "queued"
            : "failed";
      error = e.isOperational
        ? e.message
        : "Processing failed. Check configuration or review manually.";
    }
    await Job.updateOne(
      { _id: job._id, token },
      {
        $set: {
          state,
          error,
          next:
            state === "queued"
              ? new Date(Date.now() + 60000 * 2 ** (job.tries - 1))
              : null,
        },
      },
    );
    await Audit.create({
      action: state,
      actor: job.actor,
      reference: job.key,
      details: { error },
    });
    return state;
  } finally {
    await Slot.updateOne({ _id, token }, { $set: { until: new Date(0) } });
  }
}
export async function tick() {
  try {
    await sweep();
  } catch (e) {
    await Audit.create({
      action: "scan_failed",
      details: { name: e.name, code: e.code },
    });
  }
  return Promise.all(
    Array.from({ length: limit("IOSH_CONCURRENCY", 2, 5) }, (_, i) => run(i)),
  );
}
