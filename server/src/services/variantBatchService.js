// import mongoose from "mongoose";
// import crypto from "node:crypto";
// import Assignment from "../models/Assignment.js";
// import Submission from "../models/Submission.js";
// import PaperAssignment from "../models/PaperAssignment.js";
// import Version from "../models/VariantGradingVersion.js";
// import ApiError from "../utils/ApiError.js";
// import auditService from "./auditService.js";
// import { uploadPdfToCloudinary, deletePdfFromCloudinary } from "../utils/cloudinaryPdf.js";
// import { sanitizeFilename } from "../utils/textSanitize.js";
// import { PAPER_MAX_FILES_PER_SLOT, PAPER_CLOUDINARY_FOLDER } from "../config/paperAssignmentConfig.js";
// import { VARIANT_LABEL_MAX_CHARS, DEFAULT_AI_CHECKING_PROMPT } from "../config/variantGradingDefaults.js";
// import { validatePdfUpload, loadSlotForVariantEdit, syncLegacyFileMirror } from "./paperAssignmentService.js";
// import {
//   validateVariantGradingInput,
//   warningsNeedConfirmation,
//   buildSimpleMaterial,
//   simpleView,
//   isSimpleMaterial,
//   variantReadiness,
//   resolvePrompt,
//   releaseAwaitingSubmissions,
// } from "./variantGradingService.js";

// // ════════════════════════════════════════════════════════════════════════════
// // One-request variant save (create / edit assignment form)
// // ----------------------------------------------------------------------------
// //   1. prepareVariantBatch  — validate EVERYTHING, no side effects
// //   2. executeVariantBatch  — upload all PDFs, create grading versions and
// //                             build the new files[] array; returns rollback()
// //   3. the caller writes the Assignment ONCE (files included)
// //   4. on any failure the caller runs rollback(): uploaded PDFs and new
// //      versions are deleted, nothing else was written.
// //   5. finalizeVariantBatch — audit, legacy mirror, release waiting submissions
// //
// // Learners already assigned to a variant are never moved: deactivation and
// // soft delete only remove a variant from FUTURE random picks, and a replaced
// // PDF keeps the same variant id (old PDF kept in replacedFiles).
// // ════════════════════════════════════════════════════════════════════════════

// const isAdmin = (user) => ["admin", "super_admin"].includes(user?.role);
// const same = (a, b) => String(a?._id || a || "") === String(b?._id || b || "");
// const labelFromName = (name) => String(name || "Paper").replace(/\.pdf$/i, "").replace(/[_]+/g, " ").trim().slice(0, VARIANT_LABEL_MAX_CHARS) || "Paper";
// const displayLabel = (f) => f.label || labelFromName(f.originalName);

// /** Parse the multipart `variants` field (JSON string or array). */
// export const parseVariantsField = (raw) => {
//   if (raw === undefined || raw === null || raw === "") return null;
//   let list = raw;
//   if (typeof raw === "string") {
//     try { list = JSON.parse(raw); } catch { throw new ApiError(400, "Invalid variants data"); }
//   }
//   if (!Array.isArray(list)) throw new ApiError(400, "Invalid variants data");
//   if (list.length > PAPER_MAX_FILES_PER_SLOT * 3) throw new ApiError(400, "Too many variants in one request");
//   return list;
// };

// const fieldError = (problems) =>
//   new ApiError(400, problems.length === 1 ? problems[0].message : `${problems.length} problems in the variants. Fix the highlighted fields.`, { variants: problems });

// /**
//  * Validate the whole variant set. No side effects.
//  * @param {object|null} slot        existing slot (lean, normalised) or null when creating
//  * @param {object}      slotValues  { totalMarks, passingMarks, gradingPrompt } AFTER this save
//  * @param {Array}       input       parsed `variants` field
//  * @param {Array}       files       multer files for `variantFiles`
//  * @param {object}      user
//  * @param {object}      opts        { confirmWarnings, confirmReplace }
//  */
// export const prepareVariantBatch = async (slot, slotValues, input, files = [], user, { confirmWarnings = false, confirmReplace = false } = {}) => {
//   const problems = [];
//   const warnings = [];
//   const add = (index, field, message) => problems.push({ index, field, message });
//   const admin = isAdmin(user);
//   const existing = slot?.files || [];
//   const usedFiles = new Set();

//   const ids = existing.map((f) => f.gradingVersionId).filter(Boolean);
//   const versions = ids.length ? await Version.find({ _id: { $in: ids } }).lean() : [];
//   const versionById = new Map(versions.map((v) => [String(v._id), v]));

//   const items = [];
//   input.forEach((raw, index) => {
//     if (!raw || typeof raw !== "object" || Array.isArray(raw)) { add(index, "variant", `Variant ${index + 1}: invalid data`); return; }
//     const current = raw._id ? existing.find((f) => same(f._id, raw._id)) : null;
//     if (raw._id && (!mongoose.isObjectIdOrHexString(String(raw._id)) || !current)) { add(index, "variant", `Variant ${index + 1}: not found in this assignment (reload the page)`); return; }
//     if (current?.isDeleted) return; // deleted variants are read-only; ignore silently

//     let file = null;
//     if (raw.fileIndex !== undefined && raw.fileIndex !== null && raw.fileIndex !== "") {
//       const fi = Number(raw.fileIndex);
//       if (!Number.isInteger(fi) || fi < 0 || fi >= files.length || usedFiles.has(fi)) { add(index, "file", `Variant ${index + 1}: PDF is missing — choose the file again`); return; }
//       usedFiles.add(fi);
//       file = files[fi];
//       try { validatePdfUpload(file); } catch (err) { add(index, "file", `Variant ${index + 1}: ${err.message}`); }
//     }
//     if (!current && !file) { add(index, "file", `Variant ${index + 1}: a PDF file is required`); return; }

//     if (raw.label !== undefined && typeof raw.label !== "string") add(index, "label", `Variant ${index + 1}: label must be text`);
//     const label = (typeof raw.label === "string" && raw.label.trim() ? raw.label.trim() : current ? displayLabel(current) : labelFromName(file?.originalname)).slice(0, VARIANT_LABEL_MAX_CHARS);
//     const name = label || `Variant ${index + 1}`;

//     const remove = raw.remove === true && !!current;
//     if (raw.isActive !== undefined && typeof raw.isActive !== "boolean") add(index, "isActive", `${name}: invalid active value`);

//     // Grading fields: admin-only. Tutors keep whatever is stored.
//     const currentVersion = current?.gradingVersionId ? versionById.get(String(current.gradingVersionId)) : null;
//     const currentMaterial = currentVersion?.material || null;
//     let material = currentMaterial;
//     let newMaterial = null;
//     if (admin && !remove) {
//       // Only CHANGED grading fields are validated / versioned, so an old-format
//       // key that is re-sent unchanged by the edit form never blocks the save.
//       const before = simpleView(currentMaterial);
//       const keepNotes = isSimpleMaterial(currentMaterial) ? currentMaterial.aiNotes || "" : "";
//       const asNum = (v) => (v === undefined || v === null || v === "" ? null : Number(v));
//       const sent = { ...raw, aiNotes: raw.aiNotes ?? keepNotes };
//       const unchanged = !!currentMaterial &&
//         before.answerKeyText.trim() === String(raw.answerKeyText || "").replace(/\r\n?/g, "\n").trim() &&
//         before.aiPrompt.trim() === String(raw.aiPrompt || "").trim() &&
//         (before.totalMarks ?? null) === asNum(raw.totalMarks) &&
//         (before.passMark ?? null) === asNum(raw.passMark) &&
//         keepNotes === String(sent.aiNotes || "").trim();
//       const empty = !currentMaterial && !String(raw.answerKeyText || "").trim() && !String(raw.aiPrompt || "").trim() && asNum(raw.totalMarks) == null && asNum(raw.passMark) == null;
//       if (!unchanged && !empty) {
//         try {
//           const v = validateVariantGradingInput(slotValues, sent, { requireKey: false, requireTotals: false, label: name });
//           if (v.warnings.length) warnings.push({ index, label: name, warnings: v.warnings });
//           newMaterial = buildSimpleMaterial(v.values, { totalMarks: v.effective.totalMarks, passMark: v.effective.passMark });
//           material = newMaterial;
//         } catch (err) {
//           if (!err.isOperational) throw err;
//           add(index, "answerKeyText", err.message);
//           return;
//         }
//       }
//     }

//     const fileLike = { url: file ? "pending-upload" : current?.url, isDeleted: remove };
//     const readiness = variantReadiness(fileLike, material, slotValues);
//     const wantsActive = remove ? false : raw.isActive !== undefined ? raw.isActive === true : current?.isActive === true;
//     if (wantsActive && !readiness.ready) add(index, "isActive", `${name} can't be active yet — missing: ${readiness.missing.join(", ")}`);

//     items.push({ index, raw, current, file, label, remove, material, newMaterial, readiness, isActive: wantsActive && readiness.ready, name });
//   });

//   files.forEach((f, i) => { if (!usedFiles.has(i)) add(-1, "file", `"${f.originalname}" is not linked to any variant`); });

//   // Unique labels among remaining variants (labels are used to match keys).
//   const seen = new Map();
//   for (const it of items.filter((x) => !x.remove)) {
//     const k = it.label.toLowerCase();
//     if (seen.has(k)) add(it.index, "label", `Two variants are both labelled "${it.label}". Labels must be unique.`);
//     else seen.set(k, it.index);
//   }
//   // Existing, non-deleted variants not mentioned in the request stay as they are.
//   const untouched = existing.filter((f) => !f.isDeleted && !items.some((it) => same(it.current?._id, f._id)));
//   for (const f of untouched) {
//     const k = displayLabel(f).toLowerCase();
//     if (seen.has(k)) add(seen.get(k), "label", `Another variant is already labelled "${displayLabel(f)}".`);
//   }
//   const remaining = items.filter((x) => !x.remove).length + untouched.length;
//   if (remaining > PAPER_MAX_FILES_PER_SLOT) add(-1, "variants", `An assignment can hold at most ${PAPER_MAX_FILES_PER_SLOT} variants (this save would leave ${remaining}).`);

//   // Slot totals may have changed: active variants that inherit them must stay ready.
//   for (const f of untouched.filter((x) => x.isActive)) {
//     const v = f.gradingVersionId ? versionById.get(String(f.gradingVersionId)) : null;
//     const r = variantReadiness(f, v?.material, slotValues);
//     if (!r.ready) add(-1, "totalMarks", `Active variant "${displayLabel(f)}" would no longer be ready (missing: ${r.missing.join(", ")}). Set its own totals or keep the assignment totals.`);
//   }

//   if (problems.length) throw fieldError(problems);
//   if (warnings.length && !confirmWarnings) throw warningsNeedConfirmation(warnings);

//   // Replacing a PDF learners already have: require explicit confirmation.
//   const replacing = items.filter((it) => it.current && it.file && !it.remove);
//   if (replacing.length && slot) {
//     const counts = await PaperAssignment.aggregate([
//       { $match: { assignmentId: new mongoose.Types.ObjectId(String(slot._id)), fileId: { $in: replacing.map((it) => it.current._id) } } },
//       { $group: { _id: "$fileId", n: { $sum: 1 } } },
//     ]);
//     const affected = counts.filter((c) => c.n > 0).map((c) => ({ ...c, label: replacing.find((it) => same(it.current._id, c._id))?.name }));
//     if (affected.length && !confirmReplace) {
//       throw new ApiError(409, `Learners are already assigned to ${affected.map((a) => `"${a.label}" (${a.n})`).join(", ")}. Confirm to replace the PDF they will see.`, { needsReplaceConfirmation: true, replace: affected.map((a) => ({ label: a.label, assignedCount: a.n })) });
//     }
//   }

//   return { items, untouched, slotValues, admin };
// };

// /**
//  * Upload PDFs, create versions and build the new files[] array.
//  * @returns {{ files:Array, rollback:Function, summary:object }}
//  */
// export const executeVariantBatch = async (assignmentId, slot, plan, user) => {
//   const uploaded = [];
//   const versionIds = [];
//   const rollback = async () => {
//     await Promise.allSettled(uploaded.map((u) => deletePdfFromCloudinary(u.public_id)));
//     if (versionIds.length) await Version.deleteMany({ _id: { $in: versionIds } }).catch(() => {});
//   };

//   try {
//     // 1) Upload every new / replacement PDF (sequential: predictable memory use).
//     const uploadFor = new Map();
//     for (const it of plan.items) {
//       if (!it.file || it.remove) continue;
//       const originalName = sanitizeFilename(it.file.originalname, { fallback: "paper.pdf" });
//       const finalName = /\.pdf$/i.test(originalName) ? originalName : `${originalName}.pdf`;
//       // Random, unguessable storage name — never derived from the filename.
//       const publicId = `${crypto.randomBytes(16).toString("hex")}.pdf`;
//       const result = await uploadPdfToCloudinary(it.file.buffer, finalName, PAPER_CLOUDINARY_FOLDER, { publicId });
//       uploaded.push({ public_id: result.public_id });
//       uploadFor.set(it.index, { url: result.url, public_id: result.public_id, originalName: finalName, size: it.file.size || it.file.buffer.length });
//     }

//     // 2) Assign file ids, then create immutable grading versions.
//     const now = new Date();
//     const fileIdFor = new Map(plan.items.map((it) => [it.index, it.current?._id || new mongoose.Types.ObjectId()]));
//     const versionDocs = plan.items
//       .filter((it) => it.newMaterial && !it.remove)
//       .map((it) => ({
//         _id: new mongoose.Types.ObjectId(),
//         assignmentId,
//         variantId: fileIdFor.get(it.index),
//         parentId: it.current?.gradingVersionId || null,
//         material: it.newMaterial,
//         editedBy: user._id,
//         reason: it.current ? "Variant edited in assignment form" : "Variant created in assignment form",
//         _forIndex: it.index,
//       }));
//     if (versionDocs.length) {
//       versionIds.push(...versionDocs.map((v) => v._id));
//       await Version.insertMany(versionDocs.map(({ _forIndex, ...v }) => v));
//     }
//     const versionFor = new Map(versionDocs.map((v) => [v._forIndex, v._id]));

//     // 3) Build the new files[] array (existing order kept, new ones appended).
//     const byCurrentId = new Map(plan.items.filter((it) => it.current).map((it) => [String(it.current._id), it]));
//     const cache = (it) => {
//       const m = it.material;
//       const view = simpleView(m);
//       return { answerKeyCount: isSimpleMaterial(m) ? m.answerKeyCount || 0 : view.answerKeyText ? 1 : 0, totalMarks: view.totalMarks ?? null, passMark: view.passMark ?? null };
//     };
//     const status = (it) => (it.remove ? "archived" : it.readiness.ready ? "ready" : "draft");
//     const files = (slot?.files || []).map((f) => {
//       const it = byCurrentId.get(String(f._id));
//       if (!it) return f;
//       const next = { ...f, label: it.label, isActive: it.isActive, gradingStatus: status(it), ...(it.newMaterial ? cache(it) : {}) };
//       if (versionFor.has(it.index)) next.gradingVersionId = versionFor.get(it.index);
//       if (it.remove) Object.assign(next, { isActive: false, isDeleted: true, deletedAt: now, deletedBy: user._id });
//       const up = uploadFor.get(it.index);
//       if (up) {
//         next.replacedFiles = [...(f.replacedFiles || []), { url: f.url, public_id: f.public_id, originalName: f.originalName, size: f.size, replacedAt: now, replacedBy: user._id }];
//         Object.assign(next, { url: up.url, public_id: up.public_id, originalName: up.originalName, size: up.size, mimeType: "application/pdf", uploadedBy: user._id, uploadedAt: now });
//       }
//       return next;
//     });
//     for (const it of plan.items.filter((x) => !x.current && !x.remove)) {
//       const up = uploadFor.get(it.index);
//       files.push({
//         _id: fileIdFor.get(it.index),
//         url: up.url,
//         public_id: up.public_id,
//         originalName: up.originalName,
//         mimeType: "application/pdf",
//         size: up.size,
//         label: it.label,
//         isActive: it.isActive,
//         gradingStatus: status(it),
//         gradingVersionId: versionFor.get(it.index) || null,
//         ...cache(it),
//         isDeleted: false,
//         isLegacy: false,
//         replacedFiles: [],
//         uploadedBy: user._id,
//         uploadedAt: now,
//       });
//     }

//     const summary = {
//       created: plan.items.filter((x) => !x.current && !x.remove).map((x) => x.label),
//       updated: plan.items.filter((x) => x.current && !x.remove).map((x) => x.label),
//       replaced: plan.items.filter((x) => x.current && x.file && !x.remove).map((x) => x.label),
//       removed: plan.items.filter((x) => x.remove).map((x) => x.label),
//       newMaterialFor: plan.items.filter((x) => x.newMaterial && !x.remove).map((x) => String(fileIdFor.get(x.index))),
//     };
//     return { files, rollback, summary };
//   } catch (err) {
//     await rollback();
//     if (err instanceof ApiError) throw err;
//     throw new ApiError(502, `Upload to storage failed${err?.message ? `: ${err.message}` : ""}. Nothing was saved.`);
//   }
// };

// /** After the Assignment write succeeded. Best-effort, never throws. */
// export const finalizeVariantBatch = async (assignmentId, title, summary, user) => {
//   try {
//     await syncLegacyFileMirror(assignmentId);
//     for (const variantId of summary.newMaterialFor) await releaseAwaitingSubmissions(assignmentId, variantId);
//     const parts = [
//       summary.created.length && `added ${summary.created.join(", ")}`,
//       summary.updated.length && `updated ${summary.updated.join(", ")}`,
//       summary.replaced.length && `replaced PDF of ${summary.replaced.join(", ")}`,
//       summary.removed.length && `removed ${summary.removed.join(", ")}`,
//     ].filter(Boolean);
//     if (parts.length) {
//       // Never log key or prompt text.
//       await auditService.log({ action: "PAPER_VARIANTS_SAVED", entity: "Assignment", entityId: assignmentId, performedBy: user._id, details: `Variants of "${title}": ${parts.join("; ")}` });
//     }
//   } catch (err) {
//     console.error("[variants] finalize failed:", err.message);
//   }
// };

// // ════════════════════════════════════════════════════════════════════════════
// // Variants editor data (edit form)
// // ════════════════════════════════════════════════════════════════════════════

// /**
//  * GET /api/paper-assignments/slots/:assignmentId/variants
//  * Admins receive answer keys and prompts; tutors receive everything else.
//  */
// export const listSlotVariantsForEdit = async (assignmentId, user) => {
//   const slotLean = await loadSlotForVariantEdit(assignmentId, user);
//   const slot = await Assignment.findById(slotLean._id).select("+gradingPrompt title totalMarks passingMarks files").lean();
//   const files = slot.files || [];
//   const ids = files.map((f) => f.gradingVersionId).filter(Boolean);
//   const [versions, counts, subs] = await Promise.all([
//     ids.length ? Version.find({ _id: { $in: ids } }).lean() : [],
//     PaperAssignment.aggregate([{ $match: { assignmentId: slot._id } }, { $group: { _id: "$fileId", n: { $sum: 1 } } }]),
//     Submission.aggregate([{ $match: { assignmentId: slot._id } }, { $group: { _id: { $ifNull: ["$variantId", "$paperFile.fileId"] }, n: { $sum: 1 } } }]),
//   ]);
//   const vById = new Map(versions.map((v) => [String(v._id), v]));
//   const assigned = new Map(counts.map((c) => [String(c._id), c.n]));
//   const submitted = new Map(subs.map((c) => [String(c._id), c.n]));
//   const admin = isAdmin(user);

//   const variants = files.map((f) => {
//     const material = f.gradingVersionId ? vById.get(String(f.gradingVersionId))?.material : null;
//     const view = simpleView(material);
//     return {
//       _id: f._id,
//       label: displayLabel(f),
//       originalName: f.originalName,
//       url: f.url,
//       size: f.size || 0,
//       isActive: f.isActive === true,
//       isDeleted: !!f.isDeleted,
//       gradingStatus: f.gradingStatus || "draft",
//       versionId: f.gradingVersionId || null,
//       assignedCount: assigned.get(String(f._id)) || 0,
//       submissionCount: submitted.get(String(f._id)) || 0,
//       answerKeyCount: isSimpleMaterial(material) ? material.answerKeyCount || 0 : f.answerKeyCount || 0,
//       totalMarks: view.totalMarks,
//       passMark: view.passMark,
//       readiness: variantReadiness(f, material, slot),
//       isLegacyFormat: !!material && !isSimpleMaterial(material),
//       replacedCount: (f.replacedFiles || []).length,
//       ...(admin ? { answerKeyText: view.answerKeyText, aiPrompt: view.aiPrompt, aiPromptSource: resolvePrompt(slot, material).source } : {}),
//     };
//   });

//   return {
//     slot: { _id: slot._id, title: slot.title, totalMarks: slot.totalMarks, passingMarks: slot.passingMarks, hasSlotPrompt: !!String(slot.gradingPrompt || "").trim() },
//     variants,
//     defaultPrompt: admin ? DEFAULT_AI_CHECKING_PROMPT : undefined,
//     warnings: variants.filter((v) => v.isActive && !v.isDeleted && !v.readiness.ready).map((v) => `Active variant "${v.label}" is not ready (missing: ${v.readiness.missing.join(", ")}).`),
//   };
// };




import mongoose from "mongoose";
import crypto from "node:crypto";
import Assignment from "../models/Assignment.js";
import Submission from "../models/Submission.js";
import PaperAssignment from "../models/PaperAssignment.js";
import Version from "../models/VariantGradingVersion.js";
import ApiError from "../utils/ApiError.js";
import auditService from "./auditService.js";
import { uploadPdfToCloudinary, deletePdfFromCloudinary } from "../utils/cloudinaryPdf.js";
import { sanitizeFilename } from "../utils/textSanitize.js";
import { PAPER_MAX_FILES_PER_SLOT, PAPER_CLOUDINARY_FOLDER } from "../config/paperAssignmentConfig.js";
import { VARIANT_LABEL_MAX_CHARS, DEFAULT_AI_CHECKING_PROMPT } from "../config/variantGradingDefaults.js";
import { validatePdfUpload, loadSlotForVariantEdit, syncLegacyFileMirror } from "./paperAssignmentService.js";
import {
  validateVariantGradingInput,
  warningsNeedConfirmation,
  buildSimpleMaterial,
  simpleView,
  isSimpleMaterial,
  variantReadiness,
  resolvePrompt,
  releaseAwaitingSubmissions,
  isSingleFileSlot,
  gradingPlan,
} from "./variantGradingService.js";

// ════════════════════════════════════════════════════════════════════════════
// One-request variant save (create / edit assignment form)
// ----------------------------------------------------------------------------
//   1. prepareVariantBatch  — validate EVERYTHING, no side effects
//   2. executeVariantBatch  — upload all PDFs, create grading versions and
//                             build the new files[] array; returns rollback()
//   3. the caller writes the Assignment ONCE (files included)
//   4. on any failure the caller runs rollback(): uploaded PDFs and new
//      versions are deleted, nothing else was written.
//   5. finalizeVariantBatch — audit, legacy mirror, release waiting submissions
//
// Learners already assigned to a variant are never moved: deactivation and
// soft delete only remove a variant from FUTURE random picks, and a replaced
// PDF keeps the same variant id (old PDF kept in replacedFiles).
//
// Validation is deliberately relaxed:
//   • single-file assignment (one file after this save): answer key, AI
//     prompt, total and pass mark are ALL optional; no activation rule.
//   • multi-variant (2+ files): the ONLY blocking rule is "an Active variant
//     needs a PDF and a non-empty answer key". Prompt and totals are optional.
//   • the answer key is free text — its format is never validated.
// ════════════════════════════════════════════════════════════════════════════

const isAdmin = (user) => ["admin", "super_admin"].includes(user?.role);
const same = (a, b) => String(a?._id || a || "") === String(b?._id || b || "");
const labelFromName = (name) => String(name || "Paper").replace(/\.pdf$/i, "").replace(/[_]+/g, " ").trim().slice(0, VARIANT_LABEL_MAX_CHARS) || "Paper";
const displayLabel = (f) => f.label || labelFromName(f.originalName);

/** Parse the multipart `variants` field (JSON string or array). */
export const parseVariantsField = (raw) => {
  if (raw === undefined || raw === null || raw === "") return null;
  let list = raw;
  if (typeof raw === "string") {
    try { list = JSON.parse(raw); } catch { throw new ApiError(400, "Invalid variants data"); }
  }
  if (!Array.isArray(list)) throw new ApiError(400, "Invalid variants data");
  if (list.length > PAPER_MAX_FILES_PER_SLOT * 3) throw new ApiError(400, "Too many variants in one request");
  return list;
};

const fieldError = (problems) =>
  new ApiError(400, problems.length === 1 ? problems[0].message : `${problems.length} problems in the variants. Fix the highlighted fields.`, { variants: problems });

/**
 * Validate the whole variant set. No side effects.
 * @param {object|null} slot        existing slot (lean, normalised) or null when creating
 * @param {object}      slotValues  { totalMarks, passingMarks, gradingPrompt } AFTER this save
 * @param {Array}       input       parsed `variants` field
 * @param {Array}       files       multer files for `variantFiles`
 * @param {object}      user
 * @param {object}      opts        { confirmWarnings, confirmReplace }
 */
export const prepareVariantBatch = async (slot, slotValues, input, files = [], user, { confirmWarnings = false, confirmReplace = false } = {}) => {
  const problems = [];
  const warnings = [];
  const add = (index, field, message) => problems.push({ index, field, message });
  const admin = isAdmin(user);
  const existing = slot?.files || [];
  const usedFiles = new Set();

  const ids = existing.map((f) => f.gradingVersionId).filter(Boolean);
  const versions = ids.length ? await Version.find({ _id: { $in: ids } }).lean() : [];
  const versionById = new Map(versions.map((v) => [String(v._id), v]));

  const items = [];
  input.forEach((raw, index) => {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) { add(index, "variant", `Variant ${index + 1}: invalid data`); return; }
    const current = raw._id ? existing.find((f) => same(f._id, raw._id)) : null;
    if (raw._id && (!mongoose.isObjectIdOrHexString(String(raw._id)) || !current)) { add(index, "variant", `Variant ${index + 1}: not found in this assignment (reload the page)`); return; }
    if (current?.isDeleted) return; // deleted variants are read-only; ignore silently

    let file = null;
    if (raw.fileIndex !== undefined && raw.fileIndex !== null && raw.fileIndex !== "") {
      const fi = Number(raw.fileIndex);
      if (!Number.isInteger(fi) || fi < 0 || fi >= files.length || usedFiles.has(fi)) { add(index, "file", `Variant ${index + 1}: PDF is missing — choose the file again`); return; }
      usedFiles.add(fi);
      file = files[fi];
      try { validatePdfUpload(file); } catch (err) { add(index, "file", `Variant ${index + 1}: ${err.message}`); }
    }
    if (!current && !file) { add(index, "file", `Variant ${index + 1}: a PDF file is required`); return; }

    if (raw.label !== undefined && typeof raw.label !== "string") add(index, "label", `Variant ${index + 1}: label must be text`);
    const label = (typeof raw.label === "string" && raw.label.trim() ? raw.label.trim() : current ? displayLabel(current) : labelFromName(file?.originalname)).slice(0, VARIANT_LABEL_MAX_CHARS);
    const name = label || `Variant ${index + 1}`;

    const remove = raw.remove === true && !!current;
    if (raw.isActive !== undefined && typeof raw.isActive !== "boolean") add(index, "isActive", `${name}: invalid active value`);

    // Grading fields: admin-only. Tutors keep whatever is stored.
    const currentVersion = current?.gradingVersionId ? versionById.get(String(current.gradingVersionId)) : null;
    const currentMaterial = currentVersion?.material || null;
    let material = currentMaterial;
    let newMaterial = null;
    if (admin && !remove) {
      // Only CHANGED grading fields are validated / versioned, so an old-format
      // key that is re-sent unchanged by the edit form never blocks the save.
      const before = simpleView(currentMaterial);
      const keepNotes = isSimpleMaterial(currentMaterial) ? currentMaterial.aiNotes || "" : "";
      const asNum = (v) => (v === undefined || v === null || v === "" ? null : Number(v));
      const sent = { ...raw, aiNotes: raw.aiNotes ?? keepNotes };
      const unchanged = !!currentMaterial &&
        before.answerKeyText.trim() === String(raw.answerKeyText || "").replace(/\r\n?/g, "\n").trim() &&
        before.aiPrompt.trim() === String(raw.aiPrompt || "").trim() &&
        (before.totalMarks ?? null) === asNum(raw.totalMarks) &&
        (before.passMark ?? null) === asNum(raw.passMark) &&
        keepNotes === String(sent.aiNotes || "").trim();
      const empty = !currentMaterial && !String(raw.answerKeyText || "").trim() && !String(raw.aiPrompt || "").trim() && asNum(raw.totalMarks) == null && asNum(raw.passMark) == null;
      if (!unchanged && !empty) {
        try {
          const v = validateVariantGradingInput(slotValues, sent, { requireKey: false, requireTotals: false, label: name });
          if (v.warnings.length) warnings.push({ index, label: name, warnings: v.warnings });
          newMaterial = buildSimpleMaterial(v.values, { totalMarks: v.effective.totalMarks, passMark: v.effective.passMark });
          material = newMaterial;
        } catch (err) {
          if (!err.isOperational) throw err;
          add(index, "answerKeyText", err.message);
          return;
        }
      }
    }

    const fileLike = { url: file ? "pending-upload" : current?.url, isDeleted: remove };
    const readiness = variantReadiness(fileLike, material, slotValues);
    const wantsActive = remove ? false : raw.isActive !== undefined ? raw.isActive === true : current?.isActive === true;

    // The activation rule is checked below, once the final mode is known.
    items.push({ index, raw, current, file, label, remove, material, newMaterial, readiness, wantsActive, isActive: wantsActive && readiness.ready, name });
  });

  files.forEach((f, i) => { if (!usedFiles.has(i)) add(-1, "file", `"${f.originalname}" is not linked to any variant`); });

  // Unique labels among remaining variants (labels are used to match keys).
  const seen = new Map();
  for (const it of items.filter((x) => !x.remove)) {
    const k = it.label.toLowerCase();
    if (seen.has(k)) add(it.index, "label", `Two variants are both labelled "${it.label}". Labels must be unique.`);
    else seen.set(k, it.index);
  }
  // Existing, non-deleted variants not mentioned in the request stay as they are.
  const untouched = existing.filter((f) => !f.isDeleted && !items.some((it) => same(it.current?._id, f._id)));
  for (const f of untouched) {
    const k = displayLabel(f).toLowerCase();
    if (seen.has(k)) add(seen.get(k), "label", `Another variant is already labelled "${displayLabel(f)}".`);
  }
  const remaining = items.filter((x) => !x.remove).length + untouched.length;
  if (remaining > PAPER_MAX_FILES_PER_SLOT) add(-1, "variants", `An assignment can hold at most ${PAPER_MAX_FILES_PER_SLOT} variants (this save would leave ${remaining}).`);

  // Mode AFTER this save. Single-file: the file goes to every learner, so
  // the Active flag is not enforced (an unready file is simply stored inactive).
  const singleFile = remaining <= 1;
  if (!singleFile) {
    for (const it of items) {
      if (it.wantsActive && !it.readiness.ready) add(it.index, "isActive", `${it.name} can't be active yet — missing: ${it.readiness.missing.join(", ")}`);
    }
  }

  if (problems.length) throw fieldError(problems);
  if (warnings.length && !confirmWarnings) throw warningsNeedConfirmation(warnings);

  // Replacing a PDF learners already have: require explicit confirmation.
  const replacing = items.filter((it) => it.current && it.file && !it.remove);
  if (replacing.length && slot) {
    const counts = await PaperAssignment.aggregate([
      { $match: { assignmentId: new mongoose.Types.ObjectId(String(slot._id)), fileId: { $in: replacing.map((it) => it.current._id) } } },
      { $group: { _id: "$fileId", n: { $sum: 1 } } },
    ]);
    const affected = counts.filter((c) => c.n > 0).map((c) => ({ ...c, label: replacing.find((it) => same(it.current._id, c._id))?.name }));
    if (affected.length && !confirmReplace) {
      throw new ApiError(409, `Learners are already assigned to ${affected.map((a) => `"${a.label}" (${a.n})`).join(", ")}. Confirm to replace the PDF they will see.`, { needsReplaceConfirmation: true, replace: affected.map((a) => ({ label: a.label, assignedCount: a.n })) });
    }
  }

  return { items, untouched, slotValues, admin, singleFile };
};

/**
 * Upload PDFs, create versions and build the new files[] array.
 * @returns {{ files:Array, rollback:Function, summary:object }}
 */
export const executeVariantBatch = async (assignmentId, slot, plan, user) => {
  const uploaded = [];
  const versionIds = [];
  const rollback = async () => {
    await Promise.allSettled(uploaded.map((u) => deletePdfFromCloudinary(u.public_id)));
    if (versionIds.length) await Version.deleteMany({ _id: { $in: versionIds } }).catch(() => {});
  };

  try {
    // 1) Upload every new / replacement PDF (sequential: predictable memory use).
    const uploadFor = new Map();
    for (const it of plan.items) {
      if (!it.file || it.remove) continue;
      const originalName = sanitizeFilename(it.file.originalname, { fallback: "paper.pdf" });
      const finalName = /\.pdf$/i.test(originalName) ? originalName : `${originalName}.pdf`;
      // Random, unguessable storage name — never derived from the filename.
      const publicId = `${crypto.randomBytes(16).toString("hex")}.pdf`;
      const result = await uploadPdfToCloudinary(it.file.buffer, finalName, PAPER_CLOUDINARY_FOLDER, { publicId });
      uploaded.push({ public_id: result.public_id });
      uploadFor.set(it.index, { url: result.url, public_id: result.public_id, originalName: finalName, size: it.file.size || it.file.buffer.length });
    }

    // 2) Assign file ids, then create immutable grading versions.
    const now = new Date();
    const fileIdFor = new Map(plan.items.map((it) => [it.index, it.current?._id || new mongoose.Types.ObjectId()]));
    const versionDocs = plan.items
      .filter((it) => it.newMaterial && !it.remove)
      .map((it) => ({
        _id: new mongoose.Types.ObjectId(),
        assignmentId,
        variantId: fileIdFor.get(it.index),
        parentId: it.current?.gradingVersionId || null,
        material: it.newMaterial,
        editedBy: user._id,
        reason: it.current ? "Variant edited in assignment form" : "Variant created in assignment form",
        _forIndex: it.index,
      }));
    if (versionDocs.length) {
      versionIds.push(...versionDocs.map((v) => v._id));
      await Version.insertMany(versionDocs.map(({ _forIndex, ...v }) => v));
    }
    const versionFor = new Map(versionDocs.map((v) => [v._forIndex, v._id]));

    // 3) Build the new files[] array (existing order kept, new ones appended).
    const byCurrentId = new Map(plan.items.filter((it) => it.current).map((it) => [String(it.current._id), it]));
    const cache = (it) => {
      const m = it.material;
      const view = simpleView(m);
      return { answerKeyCount: isSimpleMaterial(m) ? m.answerKeyCount || 0 : view.answerKeyText ? 1 : 0, totalMarks: view.totalMarks ?? null, passMark: view.passMark ?? null };
    };
    const status = (it) => (it.remove ? "archived" : it.readiness.ready ? "ready" : "draft");
    const files = (slot?.files || []).map((f) => {
      const it = byCurrentId.get(String(f._id));
      if (!it) return f;
      const next = { ...f, label: it.label, isActive: it.isActive, gradingStatus: status(it), ...(it.newMaterial ? cache(it) : {}) };
      if (versionFor.has(it.index)) next.gradingVersionId = versionFor.get(it.index);
      if (it.remove) Object.assign(next, { isActive: false, isDeleted: true, deletedAt: now, deletedBy: user._id });
      const up = uploadFor.get(it.index);
      if (up) {
        next.replacedFiles = [...(f.replacedFiles || []), { url: f.url, public_id: f.public_id, originalName: f.originalName, size: f.size, replacedAt: now, replacedBy: user._id }];
        Object.assign(next, { url: up.url, public_id: up.public_id, originalName: up.originalName, size: up.size, mimeType: "application/pdf", uploadedBy: user._id, uploadedAt: now });
      }
      return next;
    });
    for (const it of plan.items.filter((x) => !x.current && !x.remove)) {
      const up = uploadFor.get(it.index);
      files.push({
        _id: fileIdFor.get(it.index),
        url: up.url,
        public_id: up.public_id,
        originalName: up.originalName,
        mimeType: "application/pdf",
        size: up.size,
        label: it.label,
        isActive: it.isActive,
        gradingStatus: status(it),
        gradingVersionId: versionFor.get(it.index) || null,
        ...cache(it),
        isDeleted: false,
        isLegacy: false,
        replacedFiles: [],
        uploadedBy: user._id,
        uploadedAt: now,
      });
    }

    const summary = {
      created: plan.items.filter((x) => !x.current && !x.remove).map((x) => x.label),
      updated: plan.items.filter((x) => x.current && !x.remove).map((x) => x.label),
      replaced: plan.items.filter((x) => x.current && x.file && !x.remove).map((x) => x.label),
      removed: plan.items.filter((x) => x.remove).map((x) => x.label),
      newMaterialFor: plan.items.filter((x) => x.newMaterial && !x.remove).map((x) => String(fileIdFor.get(x.index))),
    };
    return { files, rollback, summary };
  } catch (err) {
    await rollback();
    if (err instanceof ApiError) throw err;
    throw new ApiError(502, `Upload to storage failed${err?.message ? `: ${err.message}` : ""}. Nothing was saved.`);
  }
};

/** After the Assignment write succeeded. Best-effort, never throws. */
export const finalizeVariantBatch = async (assignmentId, title, summary, user) => {
  try {
    await syncLegacyFileMirror(assignmentId);
    for (const variantId of summary.newMaterialFor) await releaseAwaitingSubmissions(assignmentId, variantId);
    const parts = [
      summary.created.length && `added ${summary.created.join(", ")}`,
      summary.updated.length && `updated ${summary.updated.join(", ")}`,
      summary.replaced.length && `replaced PDF of ${summary.replaced.join(", ")}`,
      summary.removed.length && `removed ${summary.removed.join(", ")}`,
    ].filter(Boolean);
    if (parts.length) {
      // Never log key or prompt text.
      await auditService.log({ action: "PAPER_VARIANTS_SAVED", entity: "Assignment", entityId: assignmentId, performedBy: user._id, details: `Variants of "${title}": ${parts.join("; ")}` });
    }
  } catch (err) {
    console.error("[variants] finalize failed:", err.message);
  }
};

// ════════════════════════════════════════════════════════════════════════════
// Variants editor data (edit form)
// ════════════════════════════════════════════════════════════════════════════

/**
 * GET /api/paper-assignments/slots/:assignmentId/variants
 * Admins receive answer keys and prompts; tutors receive everything else.
 */
export const listSlotVariantsForEdit = async (assignmentId, user) => {
  const slotLean = await loadSlotForVariantEdit(assignmentId, user);
  const slot = await Assignment.findById(slotLean._id).select("+gradingPrompt +answerKey title totalMarks passingMarks files").lean();
  const singleFile = isSingleFileSlot(slot);
  const files = slot.files || [];
  const ids = files.map((f) => f.gradingVersionId).filter(Boolean);
  const [versions, counts, subs] = await Promise.all([
    ids.length ? Version.find({ _id: { $in: ids } }).lean() : [],
    PaperAssignment.aggregate([{ $match: { assignmentId: slot._id } }, { $group: { _id: "$fileId", n: { $sum: 1 } } }]),
    Submission.aggregate([{ $match: { assignmentId: slot._id } }, { $group: { _id: { $ifNull: ["$variantId", "$paperFile.fileId"] }, n: { $sum: 1 } } }]),
  ]);
  const vById = new Map(versions.map((v) => [String(v._id), v]));
  const assigned = new Map(counts.map((c) => [String(c._id), c.n]));
  const submitted = new Map(subs.map((c) => [String(c._id), c.n]));
  const admin = isAdmin(user);

  const variants = files.map((f) => {
    const material = f.gradingVersionId ? vById.get(String(f.gradingVersionId))?.material : null;
    const view = simpleView(material);
    return {
      _id: f._id,
      label: displayLabel(f),
      originalName: f.originalName,
      url: f.url,
      size: f.size || 0,
      isActive: f.isActive === true,
      isDeleted: !!f.isDeleted,
      gradingStatus: f.gradingStatus || "draft",
      versionId: f.gradingVersionId || null,
      assignedCount: assigned.get(String(f._id)) || 0,
      submissionCount: submitted.get(String(f._id)) || 0,
      answerKeyCount: isSimpleMaterial(material) ? material.answerKeyCount || 0 : f.answerKeyCount || 0,
      totalMarks: view.totalMarks,
      passMark: view.passMark,
      readiness: variantReadiness(f, material, slot),
      keyFormat: isSimpleMaterial(material) ? material.keyFormat || null : material ? "legacy" : null,
      gradingMode: f.isDeleted ? null : gradingPlan(slot, material).mode,
      isLegacyFormat: !!material && !isSimpleMaterial(material),
      replacedCount: (f.replacedFiles || []).length,
      ...(admin ? { answerKeyText: view.answerKeyText, aiPrompt: view.aiPrompt, aiPromptSource: resolvePrompt(slot, material).source } : {}),
    };
  });

  return {
    slot: { _id: slot._id, title: slot.title, totalMarks: slot.totalMarks, passingMarks: slot.passingMarks, hasSlotPrompt: !!String(slot.gradingPrompt || "").trim(), hasSlotAnswerKey: !!String(slot.answerKey || "").trim(), singleFile },
    // "single": one file for every learner, everything optional; "multi": variant rules.
    mode: singleFile ? "single" : "multi",
    singleFile,
    variants,
    defaultPrompt: admin ? DEFAULT_AI_CHECKING_PROMPT : undefined,
    warnings: singleFile ? [] : variants.filter((v) => v.isActive && !v.isDeleted && !v.readiness.ready).map((v) => `Active variant "${v.label}" is not ready (missing: ${v.readiness.missing.join(", ")}).`),
  };
};
