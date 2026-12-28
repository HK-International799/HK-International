import ApiError from "../utils/ApiError.js";
import { ATTENDED, OfflineAttendance } from "./models.js";
import { formatDay, isDuplicateKey, programmeToday } from "./helpers.js";

/**
 * Marks a check-in or check-out from a scan or typed code. Repeating it adds
 * nothing, and it never overrides a status set by a tutor.
 */
export const markAttendance = async ({ programme, dayId, learnerId, mode, method, at }) => {
  const day = programme.days.id(dayId);
  if (!day) throw new ApiError(409, "This training day no longer exists");

  const key = { programme: programme._id, dayId: day._id, learner: learnerId };
  const label = formatDay(day);

  if (mode === "out") {
    const result = await OfflineAttendance.updateOne(
      { ...key, status: { $in: ATTENDED }, checkOutAt: null },
      { $set: { checkOutAt: at } },
    );
    const record = await OfflineAttendance.findOne(key);
    if (!record || !ATTENDED.includes(record.status)) {
      throw new ApiError(409, "You have not checked in today. Please ask your tutor.");
    }
    return {
      record,
      isNew: result.modifiedCount > 0,
      message: result.modifiedCount > 0
        ? `Check-out recorded for ${label}`
        : `You had already checked out for ${label}`,
    };
  }

  let isNew = false;
  try {
    const result = await OfflineAttendance.updateOne(
      key,
      { $setOnInsert: { status: "present", checkInAt: at, checkOutAt: null, method } },
      { upsert: true },
    );
    isNew = result.upsertedCount > 0;
  } catch (err) {
    if (!isDuplicateKey(err)) throw err;
  }

  const record = await OfflineAttendance.findOne(key);
  let message = `Attendance recorded for ${label}`;
  if (!isNew) {
    message = ATTENDED.includes(record.status)
      ? `Your attendance was already recorded for ${label}`
      : `Your tutor has marked you as ${record.status} for ${label}. Please speak to your tutor.`;
  }
  return { record, isNew, message };
};

/**
 * Attendance needed before a test: on a training day the learner must be present
 * (or late) that day; on any other day, at least one attended day is enough.
 */
export const hasAttended = async (programme, learnerId) => {
  const today = programmeToday(programme);
  return !!(await OfflineAttendance.exists({
    programme: programme._id,
    learner: learnerId,
    status: { $in: ATTENDED },
    ...(today ? { dayId: today._id } : {}),
  }));
};
