import mongoose from "mongoose";
import { DateTime, IANAZone } from "luxon";
import ApiError from "../utils/ApiError.js";
const { Schema } = mongoose,
  id = Schema.Types.ObjectId;
const plan = new Schema(
  {
    tenantId: id,
    batch: { type: id, unique: true },
    course: id,
    title: String,
    zone: String,
    delivery: String,
    client: String,
    location: String,
    link: String,
    learners: [String],
    tutors: [String],
    rights: Schema.Types.Mixed,
    extraDays: Schema.Types.Mixed,
    slots: [Schema.Types.Mixed],
    state: String,
    method: String,
    window: String,
    before: Number,
    after: Number,
    exception: String,
    until: Date,
    qr: Number,
    minimum: Number,
    required: Boolean,
    excludeExcused: Boolean,
    basis: String,
    alerts: [String],
    updatedBy: id,
    changes: [Object],
    clients: Schema.Types.Mixed,
  },
  { timestamps: true, optimisticConcurrency: true, minimize: false },
);
plan.index({ updatedAt: -1 });
plan.index({ "slots.date": 1 });
plan.index({ tutors: 1, state: 1 });
plan.index({ learners: 1, state: 1 });
export const Plan = mongoose.model("TrainingPlan", plan);
const attendance = new Schema(
  {
    tenantId: id,
    batch: id,
    course: id,
    user: id,
    name: String,
    role: String,
    date: String,
    zone: String,
    signedAt: Date,
    method: String,
    source: String,
    evidence: { type: String, select: false },
    verification: Schema.Types.Mixed,
    history: [Schema.Types.Mixed],
  },
  { timestamps: true, optimisticConcurrency: true },
);
attendance.index({ batch: 1, user: 1, date: 1 }, { unique: true });
attendance.index({ batch: 1, date: 1 });
export const Daily = mongoose.model("TrainingDay", attendance);
export const Join = mongoose.model(
  "TrainingJoin",
  new Schema({
    batch: { type: id, index: true },
    user: id,
    slot: String,
    at: Date,
  }),
);
export const permissions = [
  "view",
  "create",
  "dates",
  "times",
  "links",
  "locations",
  "resources",
  "modules",
  "cancel",
  "participants",
  "attendance",
  "correct",
  "timing",
  "evidence",
  "reports",
  "export",
  "qr",
];
export const statuses = [
  "Pending",
  "Present",
  "Absent",
  "Late",
  "Left early",
  "Partial attendance",
  "Excused absence",
];
export function check(ok, message = "Access denied", code = 403) {
  if (!ok) throw new ApiError(code, message);
}
export function valid(ok, message = "Invalid input") {
  check(ok, message, 400);
}
export function str(v = "", max = 250) {
  valid(typeof v === "string" && v.length <= max && !/[\r\n\0]/.test(v));
  return v.trim();
}
export function num(v, max) {
  valid(Number.isFinite(v) && v >= 0 && v <= max);
  return v;
}
export function url(v) {
  v = str(v, 1500);
  valid(
    !v || (/^https?:\/\//i.test(v) && URL.canParse(v)),
    "Use a valid http or https link",
  );
  return v;
}
export function time(date, t, zone) {
  valid(
    /^\d{4}-\d\d-\d\d$/.test(date) && /^([01]\d|2[0-3]):[0-5]\d$/.test(t),
    "Check dates and times",
  );
  const d = DateTime.fromISO(date + "T" + t, { zone });
  valid(
    d.isValid &&
      d.toFormat("HH:mm") === t &&
      d.getPossibleOffsets().length === 1,
    "Invalid or ambiguous local time on " + date,
  );
  return d.toMillis();
}
export function normalize(p, slots) {
  valid(IANAZone.isValidZone(p.zone), "Invalid timezone");
  valid(
    Array.isArray(slots) && slots.length && slots.length <= 1000,
    "Add 1 to 1000 sessions",
  );
  const seen = new Set();
  const list = slots
    .map((s) => {
      const key = str(s.key, 60),
        date = str(s.date),
        start = str(s.start),
        end = str(s.end);
      valid(/^[\w-]+$/.test(key) && !seen.has(key), "Duplicate session");
      seen.add(key);
      const from = time(date, start, p.zone),
        to = time(date, end, p.zone);
      valid(to > from, "End must follow start on " + date);
      valid(p.tutors.includes(s.tutor), "Choose an assigned tutor");
      return {
        key,
        date,
        start,
        end,
        from,
        to,
        tutor: s.tutor,
        module: str(s.module),
        notes: str(s.notes, 1500),
        break: s.break === true,
        cancel: s.cancel === true,
        link: url(s.link),
        location: str(s.location),
        resource: url(s.resource),
        recording: url(s.recording),
        live: str(s.live),
      };
    })
    .sort((a, b) => a.from - b.from);
  const active = list.filter((x) => !x.cancel);
  active.forEach((x, i) =>
    valid(
      !i || active[i - 1].to <= x.from,
      "Overlapping sessions on " + x.date,
    ),
  );
  valid(
    list.some((x) => !x.break),
    "Add a teaching session",
  );
  return list;
}
export function days(p, now = DateTime.now()) {
  const local = now.setZone(p.zone),
    today = local.toISODate();
  return Object.entries(
    p.slots
      .filter((x) => !x.cancel && !x.break)
      .reduce((map, x) => {
        (map[x.date] ??= []).push(x);
        return map;
      }, {}),
  ).map(([date, list]) => {
    const first = list[0].from,
      last = list.at(-1).to;
    const minutes = list.reduce((a, x) => a + (x.to - x.from) / 60000, 0);
    const regular =
      date === today &&
      (p.window === "day" ||
        (+now >= first - p.before * 60000 && +now <= last + p.after * 60000));
    const special = date <= today && p.exception === date && +p.until > +now;
    return {
      date,
      minutes,
      first,
      last,
      breaks: (last - first) / 60000 - minutes,
      opensAt:
        p.window === "day"
          ? +DateTime.fromISO(date, { zone: p.zone })
          : Math.max(
              first - p.before * 60000,
              +DateTime.fromISO(date, { zone: p.zone }),
            ),
      closesAt: special
        ? +p.until
        : p.window === "day"
          ? +DateTime.fromISO(date, { zone: p.zone }).endOf("day")
          : Math.min(
              last + p.after * 60000,
              +DateTime.fromISO(date, { zone: p.zone }).endOf("day"),
            ),
      open: p.state === "Published" && (regular || special),
      today: date === today,
      finished: last < +now,
    };
  });
}
export function tutorEdit(old, list, allow) {
  const fields = {
    date: "dates",
    start: "times",
    end: "times",
    location: "locations",
    link: "links",
    module: "modules",
    notes: "modules",
    cancel: "cancel",
    resource: "resources",
    recording: "resources",
  };
  for (const a of old) {
    const b = list.find((x) => x.key === a.key);
    check(b && a.tutor === b.tutor && a.break === b.break && a.live === b.live);
    for (const [k, r] of Object.entries(fields))
      if (a[k] !== b[k]) check(allow.includes(r), "Missing permission: " + r);
  }
  for (const b of list)
    if (!old.some((x) => x.key === b.key))
      check(
        allow.includes("create") &&
          !b.live &&
          ((!b.resource && !b.recording) || allow.includes("resources")),
      );
}
