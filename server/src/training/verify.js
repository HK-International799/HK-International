import { assigned } from "./metrics.js";
import { valid, check, time, days, Daily } from "./domain.js";
import { capture, teachers, Snapshot } from "./history.js";
import { DateTime } from "luxon";
export function validateHours(v, slots, zone) {
  if (!slots.length) {
    valid(
      !v.arrival && !v.departure && !v.hours,
      "Extra attendance is declaration-only and carries zero teaching hours.",
    );
    return;
  }
  const now = DateTime.now().toMillis();
  const absent = ["Absent", "Excused absence"].includes(v.status);
  const total = slots.reduce((n, x) => n + (x.to - x.from) / 60000, 0);
  const first = slots[0].from,
    last = slots.at(-1).to;
  const a = v.arrival ? time(slots[0].date, v.arrival, zone) : first;
  const b = v.departure ? time(slots[0].date, v.departure, zone) : last;
  valid(
    (!v.arrival || a <= now) && (!v.departure || b <= now) && a < b,
    "Arrival and departure must be ordered and cannot be in the future.",
  );
  valid(
    v.status !== "Pending" || v.hours == null,
    "Leave verified hours empty while pending.",
  );
  valid(
    v.status !== "Late" || v.hours == null || !!v.arrival,
    "Enter the late arrival time.",
  );
  valid(
    v.status !== "Left early" || v.hours == null || !!v.departure,
    "Enter the early departure time.",
  );
  const minutes = slots.reduce(
    (n, x) =>
      n + Math.max(0, Math.min(now, b, x.to) - Math.max(a, x.from)) / 60000,
    0,
  );
  valid(
    !absent || (!v.arrival && !v.departure && !v.hours),
    "Clear arrival, departure and attended hours before recording an absence.",
  );
  valid(
    absent || minutes > 0 || v.status === "Pending",
    "Arrival and departure must include teaching time.",
  );
  valid(
    v.hours == null || v.hours * 60 <= minutes + 1e-6,
    "Verified hours cannot exceed " +
      (minutes / 60).toFixed(2) +
      " teaching hours within the recorded times.",
  );
  valid(
    absent || v.hours !== 0 || v.status === "Pending",
    "Choose an absence or enter positive attended hours.",
  );
  valid(
    v.status !== "Late" || !v.arrival || a > first,
    "A late arrival must be after the first start time.",
  );
  valid(
    v.status !== "Left early" || !v.departure || b < last,
    "Early departure must be before the last end time.",
  );
  valid(
    v.status !== "Present" ||
      (a <= first &&
        b >= last &&
        (v.hours == null || Math.abs(v.hours * 60 - total) < 1e-6)),
    "Use Late, Left early or Partial attendance for a shortened day.",
  );
  valid(
    !["Late", "Left early", "Partial attendance"].includes(v.status) ||
      v.hours == null ||
      v.hours * 60 < total,
    "Verified time for a shortened day must be shorter than the scheduled day.",
  );
}
export async function verifyContext(ctx, date) {
  const { p, allow, admin } = ctx;
  check(allow.includes("participants") && allow.includes("attendance"));
  valid(typeof date === "string" && /^\d{4}-\d\d-\d\d$/.test(date));
  const day = days(p).find((x) => x.date === date);
  check(
    (day || (admin && (await Snapshot.exists({ batch: p.batch, date })))) &&
      date <= DateTime.now().setZone(p.zone).toISODate() &&
      p.state !== "Draft" &&
      (admin || (p.state === "Published" && (day.today || day.open))),
    "You cannot amend this date. Ask an administrator to review it.",
  );
  const original = await Snapshot.findOne({ batch: p.batch, date }).lean();
  const slots =
    original?.slots ||
    p.slots.filter((x) => x.date === date && !x.break && !x.cancel);
  const eligible = teachers(p, date);
  const current = ctx.roster.filter(
    (x) => x.role === "student" || eligible.includes(x.id),
  );
  const active = new Set(current.map((x) => x.id));
  const roster = (original?.roster || current).filter(
    (x) => admin || active.has(x.id),
  );
  return { slots, roster };
}
export async function bulk(r, s) {
  const { p, allow, roster } = r.ctx,
    { date, users, status, reason } = r.body;
  check(allow.includes("correct"));
  valid(
    ["Present", "Absent", "Late"].includes(status) &&
      typeof reason === "string" &&
      reason.trim() &&
      reason.length <= 800,
    "Select a status and enter a reason.",
  );
  valid(
    Array.isArray(users) &&
      users.length > 0 &&
      users.length <= 500 &&
      new Set(users).size === users.length,
    "Select 1 to 500 different learners.",
  );
  const info = await verifyContext(r.ctx, date);
  const learners = new Map(
    info.roster.filter((x) => x.role === "student").map((x) => [x.id, x]),
  );
  check(
    users.every((id) => learners.has(id)),
    "Only learners in this batch can be selected.",
  );
  const rows = await Daily.find(
    { batch: p.batch, user: { $in: users }, date },
    "user verification __v history.operation",
  ).lean();
  const byId = new Map(rows.map((x) => [String(x.user), x])),
    at = new Date();
  const operation = r.body.operation;
  valid(
    !operation || (typeof operation === "string" && operation.length <= 100),
  );
  const result = {
    successful: [],
    failed: [],
    conflicts: [],
    validation: [],
    review: [],
    updated: 0,
  };
  const ops = users.map((user) => {
    const row = byId.get(user),
      before = row?.verification || { status: "Pending" },
      after = { ...before, status, source:"Manual" };
    if (operation && row?.history?.some((h) => h.operation === operation)) {
      result.successful.push(user);
      return null;
    }
    if (r.body.versions && r.body.versions[user] !== (row?.__v ?? -1)) {
      result.conflicts.push(user);
      result.failed.push(user);
      return null;
    }
    try {
      valid(
        (row?.history?.length || 0) < 200,
        "Archive previous amendments first.",
      );
      validateHours(after, info.slots, p.zone);
    } catch (e) {
      result.failed.push(user);
      result.review.push(user);
      result.validation.push({ user, message: e.message });
      return null;
    }
    result.successful.push(user);
    const filter = {
      batch: p.batch,
      user,
      date,
      ...(row ? { __v: row.__v || 0 } : { verification: { $exists: false } }),
    };
    return {
      updateOne: {
        filter,
        upsert: !row,
        update: {
          $setOnInsert: {
            course: p.course,
            name: learners.get(user).name,
            zone: p.zone,
            role: "student",
          },
          $set: { verification: after },
          $inc: { __v: 1 },
          $push: {
            history: {
              before,
              after,
              by: r.user._id,
              actor: r.user.name,
              at,
              reason: reason.trim(),
              bulk: true,
              operation,
            },
          },
        },
      },
    };
  });
  const writes = ops.filter(Boolean);
  if (writes.length) {
    await capture(p, [date]);
    const saved = await Daily.bulkWrite(writes, { ordered: true });
    result.updated = saved.modifiedCount + saved.upsertedCount;
    check(
      result.updated === writes.length,
      "Records changed. Reload before retrying.",
      409,
    );
  }
  s.json(result);
}
