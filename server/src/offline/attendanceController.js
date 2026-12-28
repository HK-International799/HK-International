import asyncHandler from "../utils/asyncHandler.js";
import ApiError from "../utils/ApiError.js";
import apiResponse from "../utils/apiResponse.js";
import { DateTime } from "luxon";
import {
  ATTENDANCE_STATUSES,
  ATTENDED,
  OfflineAttendance,
  OfflineAuditLog,
  OfflineEnrolment,
} from "./models.js";
import {
  ZONE,
  cleanEnum,
  cleanId,
  cleanReason,
  formatDay,
  isDuplicateKey,
  personOf,
  todayIST,
} from "./helpers.js";

export const getAttendance = asyncHandler(async (req, res) => {
  const { programme } = req;
  const [enrolments, records] = await Promise.all([
    OfflineEnrolment.find({ programme: programme._id, status: "active" })
      .populate("learner", "name email mobile")
      .lean(),
    OfflineAttendance.find({ programme: programme._id })
      .select("dayId learner status checkInAt checkOutAt method")
      .lean(),
  ]);
  const learners = enrolments
    .map((e) => personOf(e.learner))
    .filter((l) => l.id)
    .sort((a, b) => a.name.localeCompare(b.name));

  return apiResponse(res, 200, "Attendance fetched", {
    days: programme.days,
    learners,
    records,
    checkOut: programme.settings.checkOut,
  });
});

/** "HH:mm" on the training day, in IST. undefined = leave as it is. */
const cleanTime = (value, day, label) => {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  const time = DateTime.fromISO(`${day.date}T${value}`, { zone: ZONE });
  if (typeof value !== "string" || !/^\d{2}:\d{2}$/.test(value) || !time.isValid) {
    throw new ApiError(400, `${label} must be a time such as 09:30`);
  }
  return time.toJSDate();
};

const summary = (record) =>
  record && {
    status: record.status,
    checkInAt: record.checkInAt,
    checkOutAt: record.checkOutAt,
    method: record.method,
  };

/** Manual marking or correction for one or more learners. A reason is required. */
export const editAttendance = asyncHandler(async (req, res) => {
  const { programme } = req;
  const { dayId, learnerIds } = req.body || {};

  const day = programme.days.id(cleanId(dayId, "day ID"));
  if (!day) throw new ApiError(404, "Training day not found");
  if (day.date > todayIST()) throw new ApiError(409, "This training day has not started yet");

  const status = cleanEnum(req.body.status, "Status", ATTENDANCE_STATUSES);
  const reason = cleanReason(req.body.reason);
  if (!Array.isArray(learnerIds) || !learnerIds.length || learnerIds.length > 500) {
    throw new ApiError(400, "Choose at least one learner");
  }
  const ids = [...new Set(learnerIds.map((id) => cleanId(id, "learner ID")))];

  const attended = ATTENDED.includes(status);
  const checkInAt = cleanTime(req.body.checkIn, day, "Check-in time");
  const checkOutAt = cleanTime(req.body.checkOut, day, "Check-out time");

  const enrolments = await OfflineEnrolment.find({
    programme: programme._id,
    learner: { $in: ids },
    status: "active",
  }).populate("learner", "name email");
  if (enrolments.length !== ids.length) {
    throw new ApiError(404, "One or more learners are not in this programme");
  }

  const existing = await OfflineAttendance.find({
    programme: programme._id,
    dayId: day._id,
    learner: { $in: ids },
  }).lean();
  const existingOf = new Map(existing.map((r) => [String(r.learner), r]));

  const plan = enrolments.map(({ learner }) => {
    const before = existingOf.get(String(learner._id));
    const next = attended
      ? {
          status,
          checkInAt: checkInAt !== undefined ? checkInAt : before?.checkInAt || null,
          checkOutAt: checkOutAt !== undefined ? checkOutAt : before?.checkOutAt || null,
        }
      : { status, checkInAt: null, checkOutAt: null };
    if (next.checkInAt && next.checkOutAt && next.checkOutAt < next.checkInAt) {
      throw new ApiError(400, "Check-out cannot be before check-in");
    }
    return { learner, before, next };
  });

  for (const { learner, next } of plan) {
    const key = { programme: programme._id, dayId: day._id, learner: learner._id };
    const update = { $set: { ...next, method: "manual" } };
    try {
      await OfflineAttendance.updateOne(key, update, { upsert: true });
    } catch (err) {
      if (!isDuplicateKey(err)) throw err; // the learner scanned at the same moment
      await OfflineAttendance.updateOne(key, update);
    }
  }
  await OfflineAuditLog.insertMany(
    plan.map(({ learner, before, next }) => ({
      programme: programme._id,
      actor: req.user._id,
      action: "attendance_changed",
      target: `${learner.name} (${learner.email}), ${formatDay(day)}`,
      before: summary(before) || null,
      after: { ...next, method: "manual" },
      reason,
      at: new Date(),
    })),
  );

  return apiResponse(res, 200, "Attendance updated", { updated: plan.length });
});
