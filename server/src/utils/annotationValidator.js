/**
 * annotationValidator.js
 *
 * Single source of truth for sanitising document annotations coming from the
 * admin/tutor PDF viewer.
 *
 * FIX: gradeSubmissionService and saveAnnotationsService each had their own
 * hand-rolled whitelist that rebuilt annotations field-by-field — any new
 * field had to be added in BOTH places or it was silently dropped. Both now
 * call `sanitizeAnnotations` instead.
 */

import ApiError from "./ApiError.js";

export const LEGACY_ANNOTATION_TYPES = ["correct", "wrong", "partial", "note", "star"];
export const ANNOTATION_TYPES = [...LEGACY_ANNOTATION_TYPES, "text", "mark"];

export const MAX_ANNOTATIONS = 500;
export const MAX_TEXT_LENGTH = 2000;
export const MIN_TEXT_WIDTH_PCT = 10;
export const MAX_TEXT_WIDTH_PCT = 90;

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const isFiniteNumber = (n) => typeof n === "number" && Number.isFinite(n);

/** Accepts numbers and numeric strings ("7", "7.5"); returns NaN otherwise. */
const toNumber = (v) => {
  if (isFiniteNumber(v)) return v;
  if (typeof v === "string" && v.trim() !== "") return Number(v);
  return NaN;
};

const roundToHalf = (n) => Math.round(n * 2) / 2;

/**
 * Sanitise an incoming annotations payload.
 *
 * @param {unknown} input             raw `annotations` from the request body
 * @param {{ maxMarks?: number }} opt  assignment.totalMarks (0/undefined = no cap)
 * @returns {Array<object>} plain objects containing ONLY whitelisted fields
 * @throws {ApiError} 400 when a mark exceeds maxMarks
 */
export const sanitizeAnnotations = (input, { maxMarks } = {}) => {
  if (!Array.isArray(input)) return [];

  const cap = Number(maxMarks) > 0 ? Number(maxMarks) : 0;
  const seenIds = new Set();
  const out = [];

  for (const a of input.slice(0, MAX_ANNOTATIONS)) {
    if (!a || typeof a !== "object" || Array.isArray(a)) continue;

    const { id, page, xPct, yPct, type } = a;
    if (typeof id !== "string" || !id.trim()) continue;
    if (!Number.isInteger(page) || page < 1) continue;
    if (!isFiniteNumber(xPct) || !isFiniteNumber(yPct)) continue;
    if (!ANNOTATION_TYPES.includes(type)) continue;
    if (seenIds.has(id)) continue; // duplicate ids would break edit/delete on the client

    const base = {
      id,
      page,
      xPct: clamp(xPct, 0, 100),
      yPct: clamp(yPct, 0, 100),
      type,
      note: typeof a.note === "string" ? a.note : "",
    };

    if (type === "text") {
      const text =
        typeof a.text === "string" ? a.text.trim().slice(0, MAX_TEXT_LENGTH) : "";
      if (!text) continue;
      const w = toNumber(a.wPct);
      out.push({
        ...base,
        text,
        wPct: Number.isFinite(w)
          ? clamp(w, MIN_TEXT_WIDTH_PCT, MAX_TEXT_WIDTH_PCT)
          : null,
      });
    } else if (type === "mark") {
      const raw = toNumber(a.marks);
      if (!Number.isFinite(raw) || raw < 0) continue;
      const marks = roundToHalf(raw);
      if (cap > 0 && marks > cap) {
        throw new ApiError(
          400,
          `A mark on page ${page} (${marks}) exceeds the assignment's total marks (${cap})`,
        );
      }
      out.push({ ...base, marks });
    } else {
      // Legacy types: identical to the previous whitelist.
      out.push(base);
    }

    seenIds.add(id);
  }

  return out;
};

/**
 * Whether a learner may see reviewer annotations on their own submission.
 * Visible only once graded/approved, and — when the assignment requires admin
 * approval — only after that approval has been given.
 */
export const canStudentSeeAnnotations = (submission, assignment) => {
  if (!submission) return false;
  if (!["graded", "approved"].includes(submission.status)) return false;
  if (assignment?.requireAdminApproval && submission.approvalStatus !== "approved")
    return false;
  return true;
};

export default sanitizeAnnotations;
