import { DateTime } from "luxon";
import ApiError from "../utils/ApiError.js";
import { OfflineAuditLog } from "./models.js";

export const ZONE = "Asia/Kolkata";
const CONTROL_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

// ── Input validation ───────────────────────────────────────────────────────
// Text is stored exactly as typed (questions may contain "<" or "="); React and
// the email templates escape it, and reports neutralise spreadsheet formulas.
export const cleanText = (
  value,
  label,
  { max = 200, required = true, multiline = false } = {},
) => {
  if (value === undefined || value === null || value === "") {
    if (required) throw new ApiError(400, `${label} is required`);
    return "";
  }
  if (typeof value !== "string") throw new ApiError(400, `${label} must be text`);

  let text = value.replace(/\r\n?/g, "\n").replace(CONTROL_RE, "");
  if (!multiline) text = text.replace(/\s+/g, " ");
  text = text.trim();

  if (required && !text) throw new ApiError(400, `${label} is required`);
  if (text.length > max) {
    throw new ApiError(400, `${label} must be at most ${max} characters`);
  }
  return text;
};

export const cleanNumber = (
  value,
  label,
  { min = 0, max = Infinity, integer = false } = {},
) => {
  if (value === "" || value === null || typeof value === "boolean" || typeof value === "object") {
    throw new ApiError(400, `${label} must be a number`);
  }
  const number = Number(value);
  if (!Number.isFinite(number) || (integer && !Number.isInteger(number))) {
    throw new ApiError(400, `${label} must be a ${integer ? "whole " : ""}number`);
  }
  if (number < min || number > max) {
    throw new ApiError(400, `${label} must be between ${min} and ${max}`);
  }
  return number;
};

export const cleanEnum = (value, label, allowed) => {
  if (!allowed.includes(value)) {
    throw new ApiError(400, `${label} must be one of: ${allowed.join(", ")}`);
  }
  return value;
};

export const isObjectId = (value) =>
  /^[a-f\d]{24}$/i.test(typeof value === "string" ? value : String(value ?? ""));

export const cleanId = (value, label = "ID") => {
  if (typeof value !== "string" || !isObjectId(value)) {
    throw new ApiError(400, `Invalid ${label}`);
  }
  return value.toLowerCase();
};

export const cleanEmail = (value) => {
  const email = cleanText(value, "Email", { max: 254 }).toLowerCase();
  if (!/^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/.test(email)) {
    throw new ApiError(400, "Enter a valid email address");
  }
  return email;
};

export const cleanMobile = (value) => {
  const raw = typeof value === "number" ? String(value) : value;
  const mobile = cleanText(raw, "Mobile number", { max: 25 }).replace(/[\s().-]/g, "");
  if (!/^\+?\d{7,15}$/.test(mobile)) throw new ApiError(400, "Enter a valid mobile number");
  return mobile;
};

/** Accepts http and https links only. */
export const cleanUrl = (value, label = "Link") => {
  const text = cleanText(value, label, { max: 2000 });
  let url;
  try {
    url = new URL(text);
  } catch {
    throw new ApiError(400, `${label} must be a full http or https address`);
  }
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) {
    throw new ApiError(400, `${label} must be a full http or https address`);
  }
  return url.href;
};

export const cleanReason = (value) =>
  cleanText(value, "Reason", { max: 500, multiline: true });

// ── Dates (IST) ────────────────────────────────────────────────────────────
export const todayIST = () => DateTime.now().setZone(ZONE).toISODate();

export const isCalendarDate = (value) =>
  typeof value === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  DateTime.fromISO(value, { zone: ZONE }).isValid;

/**
 * Date of birth ("YYYY-MM-DD") → UTC midnight, the way online registration stores
 * it. Read it back in UTC only, so no time zone can move it to another day.
 */
export const cleanDateOfBirth = (value) => {
  const text = cleanText(value, "Date of birth", { max: 30 });
  if (!isCalendarDate(text)) throw new ApiError(400, "Enter a valid date of birth");
  if (text >= todayIST()) throw new ApiError(400, "Date of birth must be in the past");
  if (DateTime.now().setZone(ZONE).year - Number(text.slice(0, 4)) > 120) {
    throw new ApiError(400, "Enter a valid date of birth");
  }
  return new Date(`${text}T00:00:00.000Z`);
};

export const programmeToday = (programme) =>
  programme.days.find((day) => day.date === todayIST()) || null;

export const formatIST = (date, format = "dd LLL yyyy, hh:mm a") =>
  date ? DateTime.fromJSDate(new Date(date)).setZone(ZONE).toFormat(format) : "";

export const formatDay = (day) =>
  DateTime.fromISO(day.date, { zone: ZONE }).toFormat("dd LLL yyyy") +
  (day.label ? ` · ${day.label}` : "");

// ── Misc ───────────────────────────────────────────────────────────────────
export const round2 = (number) => Math.round((number + Number.EPSILON) * 100) / 100;

export const isDuplicateKey = (err) => err?.code === 11000;

export const personOf = (user) => ({
  id: user?._id ? String(user._id) : "",
  name: user?.name || "Deleted account",
  email: user?.email || "",
  mobile: user?.mobile || "",
});

export const audit = (req, action, { target = "", before = null, after = null, reason = "" } = {}) =>
  OfflineAuditLog.create({
    programme: req.programme._id,
    actor: req.user._id,
    action,
    target,
    before,
    after,
    reason,
  });
