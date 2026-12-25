import Course from "../models/Course.js";
import { DateTime } from "luxon";
import Batch from "../models/Batch.js";
import mongoose from "mongoose";

import { check, valid, days, Daily, Plan } from "./domain.js";
import User from "../models/User.js";
import Live from "../models/LiveClass.js";
const schema = new mongoose.Schema({
  batch: mongoose.Schema.Types.ObjectId,
  date: String,
  zone: String,
  slots: [Object],
  roster: [Object],
  version: Number,
  captured: Date,
  label: String,
});
schema.index({ batch: 1, date: 1 }, { unique: true });
export const Snapshot = mongoose.model("TrainingSnapshot", schema);
export function teachers(p, date) {
  return [
    ...new Set([
      ...p.slots
        .filter((x) => x.date === date && !x.cancel && !x.break)
        .map((x) => x.tutor),
      ...p.tutors.filter((id) => p.extraDays?.[id]?.includes(date)),
    ]),
  ];
}
export async function capture(p, dates) {
  if (!dates.length || !p.batch) return;
  const captured = await Snapshot.distinct("date", {
    batch: p.batch,
    date: { $in: dates },
  });
  const missing = dates.filter((x) => !captured.includes(x));
  if (!missing.length) return;
  const batch = await Batch.findById(p.batch, "students name").lean();
  const course = await Course.findById(p.course, "title").lean();
  const people = await User.find(
    { _id: { $in: [...p.learners, ...p.tutors] } },
    "name role",
  ).lean();
  const selected = new Set(batch?.students.map(String) || []);
  const roster = people.map((u) => ({
    id: String(u._id),
    role: u.role === "student" ? "student" : "tutor",
    name: u.name,
    client: p.clients?.[u._id] || p.client,
  }));
  await Snapshot.init();
  try {
    await Snapshot.bulkWrite(
      missing.map((date) => {
        const eligible = teachers(p, date);
        const doc = {
          date,
          batch: p.batch,
          zone: p.zone,
          version: p.__v,
          captured: new Date(),
          label: [
            course?.title,
            batch?.name,
            p.title,
            p.delivery,
            p.location,
            p.zone,
          ]
            .filter(Boolean)
            .join(" | "),
          slots: p.slots.filter(
            (x) => x.date === date && !x.cancel && !x.break,
          ),
          roster: roster.filter((x) =>
            x.role === "student" ? selected.has(x.id) : eligible.includes(x.id),
          ),
        };
        return {
          updateOne: {
            filter: { batch: p.batch, date },
            update: { $setOnInsert: doc },
            upsert: true,
          },
        };
      }),
      { ordered: false },
    );
  } catch (e) {
    if (
      e.code !== 11000 ||
      (await Snapshot.countDocuments({
        batch: p.batch,
        date: { $in: missing },
      })) !== missing.length
    )
      throw e;
  }
}
export async function freeze(p) {
  if (!p || p.state === "Draft") return;
  const dates = await Daily.distinct("date", { batch: p.batch });
  await capture(p, [
    ...new Set([
      ...dates,
      ...days(p)
        .filter((d) => d.first <= DateTime.now().toMillis())
        .map((d) => d.date),
    ]),
  ]);
}
import { atomic, Revision } from "./atomic.js";
export function legacyWrite(handler) {
  return atomic(async (req, res) => {
    const old = req.params.id ? await Live.findById(req.params.id).lean() : {};
    if (!old) return res.status(404).json({ message: "Live class not found" });
    const data = { ...old, ...req.body };
    valid(
      !Array.isArray(req.body) &&
        Object.keys(req.body || {}).every(
          (k) => !k.startsWith("$") && !k.includes("."),
        ),
    );
    if (
      req.method !== "DELETE" &&
      !["completed", "cancelled"].includes(data.status)
    ) {
      const start = +new Date(data.scheduledAt),
        duration = Number(data.duration ?? 60),
        end = start + duration * 60000;
      valid(
        Number.isFinite(start) &&
          duration > 0 &&
          Number.isFinite(end) &&
          mongoose.isObjectIdOrHexString(data.tutorId),
        "Choose a valid tutor, time and duration",
      );
      const tutor = String(data.tutorId);
      const schedules = await Plan.find(
        { tutors: tutor, state: "Published" },
        "slots",
      );
      const others = await Live.find({
        tutorId: tutor,
        _id: { $ne: old._id || null },
        status: { $in: ["live", "scheduled"] },
      });
      valid(
        !others.some(
          (x) =>
            +x.scheduledAt < end && +x.scheduledAt + x.duration * 60000 > start,
        ) &&
          !schedules.some((p) =>
            p.slots.some(
              (x) =>
                !x.cancel &&
                !x.break &&
                x.tutor === tutor &&
                x.from < end &&
                x.to > start &&
                !(
                  x.live === String(old._id) &&
                  x.from === start &&
                  x.to === end
                ),
            ),
          ),
        "Tutor already booked at this time",
      );
    }
    let status = 200,
      result;
    await handler(req, {
      status(n) {
        status = n;
        return this;
      },
      json(data) {
        result = data;
      },
    });
    if (status < 400)
      await Revision.create({
        action: "legacy " + req.method,
        batch: old.batchId || result.batchId,
        actor: req.user._id,
        at: new Date(),
        reason: req.body?.reason || "Legacy class " + req.method,
        before: old,
        after: req.method === "DELETE" ? {} : result.toObject(),
      });
    return res.status(status).json(result);
  });
}

// Add new members to an open day without altering anyone's archived intervals.
export async function extendToday(p) {
  if (!p || p.state !== "Published") return;
  const day = days(p).find((d) => d.today && !d.finished);
  if (!day) return;
  const snap = await Snapshot.findOne({ batch: p.batch, date: day.date });
  if (!snap) return;
  const b = await Batch.findById(p.batch, "students").lean(),
    enrolled = new Set(b.students.map(String));
  const known = new Set(snap.roster.map((x) => x.id));
  const ids = [
    ...p.learners.filter((id) => enrolled.has(id)),
    ...teachers(p, day.date),
  ].filter((id) => !known.has(id));
  if (!ids.length) return;
  const users = await User.find({ _id: { $in: ids } }, "name role").lean();
  for (const u of users) {
    const id = String(u._id),
      role = u.role === "student" ? "student" : "tutor";
    const slots = p.slots.filter(
      (x) =>
        x.date === day.date &&
        !x.cancel &&
        !x.break &&
        (role === "student" || x.tutor === id),
    );
    snap.roster.push({
      id,
      role,
      name: u.name,
      client: p.clients?.[id] || p.client,
      slots,
    });
  }
  await snap.save();
}
