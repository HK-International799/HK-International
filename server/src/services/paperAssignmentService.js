




// /**
//  * Paper Assignment Service
//  *
//  * Multi-variant assessment / assignment papers:
//  *   - an Assignment document is a "slot"; Assignment.files[] holds its PDF
//  *     variants (Assignment.file is the legacy single file, kept as a mirror);
//  *   - each enrolled learner gets exactly ONE variant per slot, stored as a
//  *     PaperAssignment document (unique per learner + slot);
//  *   - assignment happens automatically on enrollment
//  *     (assignRandomPapersToEnrollment), lazily on first access, or manually
//  *     by an admin (assign / re-randomize / bulk), always with an audit trail;
//  *   - SINGLE-FILE assignments (at most one non-deleted file) give that file
//  *     to every learner: the Active toggle and readiness rule do not apply.
//  *     With 2+ files the normal variant rules (Active + answer key) apply.
//  *
//  * All business logic lives here so controllers and the enrollment code
//  * paths stay thin and never duplicate it.
//  */

// import crypto from "crypto";
// import mongoose from "mongoose";
// import Version from "../models/VariantGradingVersion.js";
// import { canActivateVariant, variantReadiness, isSingleFileSlot, hasAnswerKey, gradingPlan, isSimpleMaterial } from "./variantGradingService.js";

// import Assignment from "../models/Assignment.js";
// import PaperAssignment from "../models/PaperAssignment.js";
// import Submission from "../models/Submission.js";
// import User from "../models/User.js";
// import Course from "../models/Course.js";
// import ApiError from "../utils/ApiError.js";
// import auditService from "./auditService.js";
// import {
//   uploadPdfToCloudinary,
//   deletePdfFromCloudinary,
// } from "../utils/cloudinaryPdf.js";
// import { sanitizeFilename } from "../utils/textSanitize.js";
// import { deriveFullName } from "../utils/nameUtils.js";
// import {
//   PAPER_MAX_FILES_PER_SLOT,
//   PAPER_MAX_FILE_MB,
//   PAPER_ASSIGNMENT_STRATEGY,
//   PAPER_CLOUDINARY_FOLDER,
//   PAPER_BULK_MAX_LEARNERS,
//   slotKindOf,
// } from "../config/paperAssignmentConfig.js";

// // ─── helpers ─────────────────────────────────────────────────────────────────

// export const isObjectId = (v) => {
//   const s = String(v?._id || v || "");
//   return /^[a-f0-9]{24}$/i.test(s) && mongoose.Types.ObjectId.isValid(s);
// };

// const assertObjectId = (v, label = "ID") => {
//   if (!isObjectId(v)) throw new ApiError(400, `Invalid ${label}`);
// };

// const idStr = (v) => String(v?._id || v || "");
// const sameId = (a, b) => idStr(a) === idStr(b);

// const STAFF_ROLES = ["tutor", "admin", "super_admin"];

// /** A file that may be picked for NEW assignments (multi-variant rules). */
// const isSelectable = (f) => !!f && f.isActive === true && !f.isDeleted && f.gradingStatus === "ready" && !!f.gradingVersionId;

// /** Single-file mode for a files[] array (at most one non-deleted file). */
// const isSingleFileList = (files = []) => isSingleFileSlot({ files });

// /**
//  * A file that may be picked for NEW assignments within its slot:
//  *   single-file mode → the one non-deleted file, whatever its Active flag or
//  *                      grading setup (everything is optional there);
//  *   multi-variant    → active + ready (isSelectable).
//  */
// const isSelectableIn = (files = [], f) =>
//   isSingleFileList(files) ? !!f && !f.isDeleted && !!f.url : isSelectable(f);

// const findFile = (slot, fileId) =>
//   (slot?.files || []).find((f) => sameId(f._id, fileId)) || null;

// const fileState = (f, files = null) =>
//   !f
//     ? "missing"
//     : f.isDeleted
//       ? "deleted"
//       : (files ? isSelectableIn(files, f) : isSelectable(f))
//         ? "active"
//         : "inactive";

// const nonDeletedCount = (slot) =>
//   (slot?.files || []).filter((f) => !f.isDeleted).length;

// const mimeFromName = (name = "") => {
//   const ext = /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase();
//   if (ext === "pdf") return "application/pdf";
//   if (ext === "docx")
//     return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
//   if (ext === "doc") return "application/msword";
//   return "application/octet-stream";
// };

// const studentLabel = (s) =>
//   deriveFullName(s) || s?.name || s?.email || "Learner";

// const actorFromUser = (user) =>
//   user?._id
//     ? { userId: user._id, label: "admin" }
//     : { userId: null, label: "system-auto" };

// const SYSTEM_ACTOR = { userId: null, label: "system-auto" };

// const buildHistoryEntry = ({
//   previous = null,
//   file,
//   actor = SYSTEM_ACTOR,
//   method,
//   source = "",
//   forced = false,
//   hadSubmission = false,
// }) => ({
//   previousFileId: previous?.fileId || null,
//   previousFileName: previous?.fileName || "",
//   newFileId: file._id,
//   newFileName: file.originalName || "",
//   assignedBy: actor.userId || null,
//   assignedByLabel: actor.label,
//   method,
//   source,
//   forced: !!forced,
//   hadSubmission: !!hadSubmission,
//   at: new Date(),
// });

// /** Unbiased uniform pick (crypto.randomInt has no modulo bias). */
// const randomItem = (arr) => arr[crypto.randomInt(arr.length)];

// /**
//  * Pick one selectable file.
//  * @param {Array} files            slot.files
//  * @param {Object} opts
//  * @param {string} opts.strategy   "random" | "balanced-random"
//  * @param {Map}    opts.counts     fileId(string) → current learner count
//  * @param {*}      opts.excludeFileId  skipped when other options exist
//  */
// export const pickFile = (
//   files = [],
//   {
//     strategy = PAPER_ASSIGNMENT_STRATEGY,
//     counts = new Map(),
//     excludeFileId = null,
//   } = {},
// ) => {
//   let pool = files.filter((f) => isSelectableIn(files, f));
//   if (excludeFileId && pool.length > 1) {
//     pool = pool.filter((f) => !sameId(f._id, excludeFileId));
//   }
//   if (!pool.length) return null;

//   if (strategy === "balanced-random" && pool.length > 1) {
//     const countOf = (f) => counts.get(idStr(f._id)) || 0;
//     const min = Math.min(...pool.map(countOf));
//     pool = pool.filter((f) => countOf(f) === min);
//   }
//   return randomItem(pool);
// };

// /** fileId(string) → number of learners currently assigned, for one slot. */
// const countsForSlot = async (assignmentId) => {
//   const rows = await PaperAssignment.aggregate([
//     {
//       $match: {
//         assignmentId: new mongoose.Types.ObjectId(idStr(assignmentId)),
//       },
//     },
//     { $group: { _id: "$fileId", n: { $sum: 1 } } },
//   ]);
//   return new Map(rows.map((r) => [idStr(r._id), r.n]));
// };

// const SLOT_FIELDS =
//   "_id title courseId assessmentType status isPublished createdBy createdAt file files";

// // ─── legacy single-file → files[] normalisation ─────────────────────────────

// /**
//  * If the slot still only has the legacy single `file`, convert it into the
//  * first `files[]` item — atomically (the filter requires files[] to still be
//  * empty, so concurrent callers can only convert once).
//  *
//  * When this call performed the conversion, every learner already enrolled in
//  * the course (and anyone with a submission on the slot) is pinned to that
//  * legacy file, so nobody's current paper changes when new variants are added
//  * later — even if the migration script has not been run yet.
//  *
//  * Returns the (possibly updated) files array.
//  */
// export const ensureLegacyFileMigrated = async (slot, { pin = true } = {}) => {
//   if (!slot) return [];
//   if ((slot.files || []).length > 0 || !slot.file?.url) return slot.files || [];

//   const originalName = sanitizeFilename(slot.file.originalName || "paper", {
//     fallback: "paper",
//   });
//   const legacyItem = {
//     _id: new mongoose.Types.ObjectId(),
//     url: slot.file.url,
//     public_id: slot.file.public_id || null,
//     originalName,
//     mimeType: mimeFromName(originalName),
//     size: 0,
//     isActive: false,
//     gradingStatus: "draft",
//     isDeleted: false,
//     isLegacy: true,
//     uploadedBy: slot.createdBy?._id || slot.createdBy || null,
//     uploadedAt: slot.createdAt || new Date(),
//   };

//   const res = await Assignment.updateOne(
//     { _id: slot._id, "files.0": { $exists: false }, "file.url": slot.file.url },
//     { $push: { files: legacyItem } },
//   );

//   const fresh = await Assignment.findById(slot._id).select("files").lean();
//   const files = fresh?.files || [];

//   if (res.modifiedCount === 1 && pin) {
//     await pinExistingLearnersToFile(
//       { _id: slot._id, courseId: slot.courseId?._id || slot.courseId },
//       legacyItem,
//       { method: "migration", label: "migration", source: "legacy-file" },
//     );
//   }
//   return files;
// };

// /**
//  * Give `file` to every enrolled learner (and every learner with a submission
//  * on the slot) who has NO assignment yet. Never overwrites ($setOnInsert).
//  * Used by the legacy conversion above and by the migration script.
//  */
// export const pinExistingLearnersToFile = async (
//   slot,
//   file,
//   { method = "migration", label = "migration", source = "legacy-file" } = {},
// ) => {
//   const courseId = slot.courseId?._id || slot.courseId;
//   const [enrolled, submitted] = await Promise.all([
//     User.find({ role: "student", enrolledCourses: courseId })
//       .select("_id")
//       .lean(),
//     Submission.distinct("studentId", { assignmentId: slot._id }),
//   ]);
//   const ids = new Set([
//     ...enrolled.map((u) => idStr(u._id)),
//     ...submitted.map(idStr),
//   ]);
//   if (!ids.size) return 0;

//   const now = new Date();
//   const actor = { userId: null, label };
//   const ops = [...ids].map((studentId) => ({
//     updateOne: {
//       filter: { studentId, assignmentId: slot._id },
//       update: {
//         $setOnInsert: {
//           studentId,
//           assignmentId: slot._id,
//           courseId,
//           fileId: file._id,
//           gradingVersionId: file.gradingVersionId || null,
//           fileName: file.originalName || "",
//           assignedAt: now,
//           assignedBy: null,
//           assignedByLabel: label,
//           method,
//           history: [buildHistoryEntry({ file, actor, method, source })],
//         },
//       },
//       upsert: true,
//     },
//   }));

//   const res = await PaperAssignment.bulkWrite(ops, { ordered: false });
//   return res.upsertedCount || 0;
// };

// /** Load a slot (lean) with legacy normalisation applied. */
// const loadSlot = async (assignmentId, { pin = true } = {}) => {
//   assertObjectId(assignmentId, "assessment / assignment ID");
//   const slot = await Assignment.findById(assignmentId)
//     .select(SLOT_FIELDS)
//     .lean();
//   if (!slot) throw new ApiError(404, "Assessment / assignment not found");
//   slot.files = await ensureLegacyFileMigrated(slot, { pin });
//   return slot;
// };

// /** Staff access: tutors may only manage slots they created. */
// const loadSlotForStaff = async (assignmentId, user) => {
//   const slot = await loadSlot(assignmentId);
//   if (user?.role === "tutor" && !sameId(slot.createdBy, user._id)) {
//     throw new ApiError(
//       403,
//       "You can only manage files for your own assignments",
//     );
//   }
//   return slot;
// };

// /**
//  * Normalise a slot for variant editing (converts a legacy single `file` into
//  * files[] and pins its learners first) and enforce staff access. Used by the
//  * one-request variant save and the variants editor.
//  */
// export const loadSlotForVariantEdit = (assignmentId, user) => loadSlotForStaff(assignmentId, user);

// /**
//  * Keep the legacy `file` field equal to the first active, non-deleted
//  * variant (or the first non-deleted one, or empty) so every pre-existing
//  * admin consumer of `assignment.file.url` keeps working.
//  */
// export const syncLegacyFileMirror = async (assignmentId) => {
//   const slot = await Assignment.findById(assignmentId).select("files").lean();
//   if (!slot) return;
//   const files = slot.files || [];
//   const primary =
//     files.find((f) => isSelectableIn(files, f)) || files.find((f) => !f.isDeleted) || null;
//   await Assignment.updateOne(
//     { _id: assignmentId },
//     {
//       $set: {
//         file: primary
//           ? {
//               url: primary.url,
//               public_id: primary.public_id,
//               originalName: primary.originalName,
//             }
//           : { url: null, public_id: null, originalName: null },
//       },
//     },
//   );
// };

// // ─── core: create an assignment only if none exists (idempotent) ────────────

// /**
//  * Atomically insert the learner's assignment for a slot if (and only if)
//  * none exists. Concurrent callers / retries can never overwrite it: the
//  * upsert only writes via $setOnInsert, and the unique index turns a
//  * simultaneous double insert into E11000, which we treat as "already there".
//  *
//  * @returns {{ doc: Object, created: boolean }}
//  */
// const createAssignmentIfMissing = async ({
//   slot,
//   studentId,
//   file,
//   method = "auto",
//   actor = SYSTEM_ACTOR,
//   source = "",
// }) => {
//   const filter = { studentId, assignmentId: slot._id };
//   const now = new Date();
//   try {
//     const res = await PaperAssignment.findOneAndUpdate(
//       filter,
//       {
//         $setOnInsert: {
//           courseId: slot.courseId?._id || slot.courseId,
//           fileId: file._id,
//           gradingVersionId: file.gradingVersionId || null,
//           fileName: file.originalName || "",
//           assignedAt: now,
//           assignedBy: actor.userId || null,
//           assignedByLabel: actor.label,
//           method,
//           history: [buildHistoryEntry({ file, actor, method, source })],
//         },
//       },
//       { upsert: true, new: true, includeResultMetadata: true, lean: true },
//     );
//     return { doc: res.value, created: !res.lastErrorObject?.updatedExisting };
//   } catch (err) {
//     if (err?.code === 11000) {
//       const doc = await PaperAssignment.findOne(filter).lean();
//       return { doc, created: false };
//     }
//     throw err;
//   }
// };

// // ─── AUTO: on enrollment ────────────────────────────────────────────────────

// /**
//  * Give a newly enrolled learner one random ACTIVE variant for every slot of
//  * the course. Safe to call from any enrollment code path, any number of
//  * times: existing assignments are never touched.
//  *
//  * Never throws — paper assignment must not make an enrollment fail. Problems
//  * are logged; any slot that could not be assigned now is picked up lazily
//  * the first time the learner opens it (or via the admin bulk action).
//  *
//  * (Named per spec; this LMS has no Enrollment document, so the "enrollment"
//  * is identified by learner + course.)
//  */
// export const assignRandomPapersToEnrollment = async ({
//   studentId,
//   courseId,
//   actorUser = null,
//   source = "enrollment",
// }) => {
//   const summary = {
//     assigned: 0,
//     alreadyAssigned: 0,
//     skippedNoFiles: [],
//     errors: 0,
//   };
//   try {
//     if (!isObjectId(studentId) || !isObjectId(courseId)) {
//       console.warn("[papers] assignRandomPapersToEnrollment: invalid ids", {
//         studentId: idStr(studentId),
//         courseId: idStr(courseId),
//       });
//       return summary;
//     }

//     const slots = await Assignment.find({
//       courseId,
//       status: { $ne: "archived" },
//     })
//       .select(SLOT_FIELDS)
//       .lean();
//     if (!slots.length) return summary;

//     const existing = await PaperAssignment.find({
//       studentId,
//       assignmentId: { $in: slots.map((s) => s._id) },
//     })
//       .select("assignmentId")
//       .lean();
//     const has = new Set(existing.map((e) => idStr(e.assignmentId)));

//     // An admin enrolling a learner is still an automatic draw; record who
//     // triggered it but keep the method "auto".
//     const actor = actorUser?._id
//       ? { userId: actorUser._id, label: "admin" }
//       : SYSTEM_ACTOR;

//     for (const slot of slots) {
//       if (has.has(idStr(slot._id))) {
//         summary.alreadyAssigned += 1;
//         continue;
//       }
//       try {
//         slot.files = await ensureLegacyFileMigrated(slot);
//         const counts =
//           PAPER_ASSIGNMENT_STRATEGY === "balanced-random"
//             ? await countsForSlot(slot._id)
//             : new Map();
//         const file = pickFile(slot.files, { counts });
//         if (!file) {
//           summary.skippedNoFiles.push(slot.title || idStr(slot._id));
//           continue;
//         }
//         const { created } = await createAssignmentIfMissing({
//           slot,
//           studentId,
//           file,
//           method: "auto",
//           actor,
//           source,
//         });
//         if (created) summary.assigned += 1;
//         else summary.alreadyAssigned += 1;
//       } catch (err) {
//         summary.errors += 1;
//         console.error(
//           `[papers] could not assign slot ${idStr(slot._id)} to learner ${idStr(studentId)}:`,
//           err.message,
//         );
//       }
//     }

//     if (summary.skippedNoFiles.length) {
//       console.warn(
//         `[papers] learner ${idStr(studentId)} / course ${idStr(courseId)}: ` +
//           `${summary.skippedNoFiles.length} slot(s) have no active paper file and were skipped: ` +
//           summary.skippedNoFiles.slice(0, 10).join(", "),
//       );
//     }
//   } catch (err) {
//     summary.errors += 1;
//     console.error(
//       "[papers] assignRandomPapersToEnrollment failed:",
//       err.message,
//     );
//   }
//   return summary;
// };

// // ─── LEARNER: resolution & views ────────────────────────────────────────────

// /**
//  * The learner's paper for one slot. Assigns one lazily (method "auto",
//  * source "lazy") when the learner has none but the slot has active files —
//  * e.g. variants uploaded after the learner enrolled.
//  * The caller must already have verified the learner may access the slot.
//  */
// export const resolveLearnerPaper = async (
//   slot,
//   studentId,
//   { allowLazy = true } = {},
// ) => {
//   let pa = await PaperAssignment.findOne({
//     studentId,
//     assignmentId: slot._id,
//   }).lean();

//   if (!pa && allowLazy) {
//     const counts =
//       PAPER_ASSIGNMENT_STRATEGY === "balanced-random"
//         ? await countsForSlot(slot._id)
//         : new Map();
//     const file = pickFile(slot.files, { counts });
//     if (file) {
//       ({ doc: pa } = await createAssignmentIfMissing({
//         slot,
//         studentId,
//         file,
//         method: "auto",
//         source: "lazy",
//       }));
//     }
//   }
//   if (!pa) return { assignment: null, file: null };
//   // Deactivated / soft-deleted variants stay accessible to learners who have them.
//   return { assignment: pa, file: findFile(slot, pa.fileId) };
// };

// const learnerFileView = (file) =>
//   file
//     ? {
//         fileId: file._id,
//         url: file.url,
//         originalName: file.originalName,
//         // Display label of the learner's OWN paper (e.g. "Paper 2").
//         label: file.label || "",
//         size: file.size || 0,
//         mimeType: file.mimeType || "application/pdf",
//       }
//     : null;

// /**
//  * Turn Assignment docs into learner-safe objects:
//  *   - `files` (all variants) is removed,
//  *   - `file` becomes the learner's OWN assigned variant (or null),
//  *   - `paperStatus` explains the state for the UI:
//  *       "assigned"     — learner has a paper
//  *       "unavailable"  — the slot has files, but none can be assigned now
//  *       "none"         — the slot has no paper file at all
//  * Lazy-assigns where needed. Callers must only pass slots the learner may see.
//  */
// export const applyLearnerPaperView = async (assignments, studentId) => {
//   const list = (assignments || []).map((a) =>
//     typeof a?.toObject === "function"
//       ? a.toObject({ virtuals: true })
//       : { ...a },
//   );
//   if (!list.length) return list;

//   // Normalise legacy slots first (pins enrolled learners to the legacy file).
//   for (const a of list) {
//     if (!(a.files || []).length && a.file?.url) {
//       a.files = await ensureLegacyFileMigrated(a);
//     }
//   }

//   const pas = await PaperAssignment.find({
//     studentId,
//     assignmentId: { $in: list.map((a) => a._id) },
//   }).lean();
//   const byAssignment = new Map(pas.map((p) => [idStr(p.assignmentId), p]));

//   for (const a of list) {
//     const files = a.files || [];
//     let file = null;

//     if (files.length) {
//       const pa = byAssignment.get(idStr(a._id));
//       if (pa) {
//         file = findFile(a, pa.fileId);
//       } else if (files.some((f) => isSelectableIn(files, f))) {
//         try {
//           ({ file } = await resolveLearnerPaper(a, studentId));
//         } catch (err) {
//           console.error(
//             `[papers] lazy assign failed for slot ${idStr(a._id)}:`,
//             err.message,
//           );
//         }
//       }
//       a.paperStatus = file ? "assigned" : "unavailable";
//     } else {
//       a.paperStatus = "none";
//     }

//     if (file) {
//       const pa = byAssignment.get(idStr(a._id));
//       // Show the CURRENT totals of the learner's own variant (grading also
//       // uses the current key); fall back to the version pinned at assignment.
//       // Single-file papers use their current setup whatever its status.
//       const currentId = file.gradingStatus === "ready" || isSingleFileList(files) ? file.gradingVersionId : null;
//       const revisionId = currentId || pa?.gradingVersionId;
//       if (revisionId) {
//         const revision = await Version.findOne({ _id: revisionId, assignmentId: a._id, variantId: file._id }).select("material.scheme.totalMarks material.scheme.passingMarks").lean();
//         if (revision?.material?.scheme) { a.totalMarks = revision.material.scheme.totalMarks; a.passingMarks = revision.material.scheme.passingMarks; }
//       }
//     }
//     a.file = learnerFileView(file);
//     delete a.files;
//     delete a.answerKey;
//     delete a.gradingPrompt;
//   }
//   return list;
// };

// /** Strip variant data from an Assignment for learners (single doc). */
// export const applyLearnerPaperViewOne = async (assignment, studentId) =>
//   (await applyLearnerPaperView([assignment], studentId))[0];

// const assertLearnerMayAccess = async (slot, studentId) => {
//   if (!slot.isPublished)
//     throw new ApiError(404, "Assessment / assignment not found");
//   const student = await User.findById(studentId)
//     .select("enrolledCourses")
//     .lean();
//   const enrolled = (student?.enrolledCourses || []).some((c) =>
//     sameId(c, slot.courseId),
//   );
//   if (!enrolled) throw new ApiError(403, "You are not enrolled in this course");
// };

// /**
//  * GET /api/paper-assignments/my/:assignmentId
//  * Learner download info for THEIR assigned paper only (same pattern as
//  * documentController.downloadDocument: authorise, then return url+filename).
//  */
// export const getMyPaperService = async (assignmentId, user) => {
//   const slot = await loadSlot(assignmentId);
//   await assertLearnerMayAccess(slot, user._id);

//   if (!(slot.files || []).length) {
//     return { status: "none", file: null };
//   }
//   const { file } = await resolveLearnerPaper(slot, user._id);
//   if (!file) return { status: "unavailable", file: null };

//   return {
//     status: "assigned",
//     file: {
//       fileId: file._id,
//       filename: file.originalName,
//       label: file.label || "",
//       mimeType: file.mimeType || "application/pdf",
//       size: file.size || 0,
//       url: file.url,
//     },
//   };
// };

// /**
//  * Snapshot stored on a Submission so it stays linked to the paper the
//  * learner answered. Returns null when the slot has no paper.
//  */
// export const getPaperSnapshotForSubmission = async (
//   assignmentId,
//   studentId,
//   { allowLazy = true } = {},
// ) => {
//   try {
//     const slot = await loadSlot(assignmentId);
//     if (!(slot.files || []).length) return null;
//     const { file, assignment } = await resolveLearnerPaper(slot, studentId, { allowLazy });
//     if (!file && allowLazy) throw new ApiError(409, "No ready paper is assigned to this learner");
//     return file ? { fileId: file._id, originalName: file.originalName, url: file.url, gradingVersionId: assignment?.gradingVersionId || (file.gradingStatus === "ready" ? file.gradingVersionId : null) } : null;
//   } catch (err) {
//     console.error("[papers] paper snapshot failed:", err.message);
//     if (allowLazy) throw err;
//     return null;
//   }
// };

// // ─── ADMIN: files of a slot ──────────────────────────────────────────────────

// const LIMITS = () => ({
//   maxFiles: PAPER_MAX_FILES_PER_SLOT,
//   maxFileMb: PAPER_MAX_FILE_MB,
//   strategy: PAPER_ASSIGNMENT_STRATEGY,
//   accept: ["application/pdf"],
// });

// const slotSummary = (slot) => ({
//   _id: slot._id,
//   title: slot.title,
//   courseId: slot.courseId,
//   assessmentType: slot.assessmentType,
//   kind: slotKindOf(slot.assessmentType),
//   status: slot.status,
// });

// export const listSlotFilesService = async (assignmentId, user) => {
//   const slot = await loadSlotForStaff(assignmentId, user);
//   const singleFile = isSingleFileSlot(slot);
//   const counts = await countsForSlot(slot._id);
//   // Key presence / grading mode per file (admin + tutor listing — the key
//   // and prompt TEXT are never included).
//   const versionIds = (slot.files || []).map((f) => f.gradingVersionId).filter(Boolean);
//   const [versions, secrets] = await Promise.all([
//     versionIds.length ? Version.find({ _id: { $in: versionIds } }).lean() : [],
//     Assignment.findById(slot._id).select("+answerKey +gradingPrompt").lean(),
//   ]);
//   const materialOf = (f) => versions.find((v) => sameId(v._id, f.gradingVersionId))?.material || null;
//   const planSlot = { ...secrets, files: slot.files };
//   const rows = await Submission.aggregate([{ $match: { assignmentId: slot._id } }, { $group: { _id: { $ifNull: ["$variantId", "$paperFile.fileId"] }, submissions: { $sum: 1 }, averageScore: { $avg: "$totalScore" }, passes: { $sum: { $cond: [{ $eq: ["$passFail", "pass"] }, 1, 0] } }, decided: { $sum: { $cond: [{ $in: ["$passFail", ["pass", "fail"]] }, 1, 0] } } } }]);
//   const stats = new Map(rows.map(r => [String(r._id), r]));
//   const files = (slot.files || []).map((f) => ({
//     _id: f._id,
//     originalName: f.originalName,
//     url: f.url,
//     size: f.size || 0,
//     mimeType: f.mimeType,
//     isActive: f.isActive === true,
//     gradingStatus: f.gradingStatus || "draft",
//     gradingVersionId: f.gradingVersionId || null,
//     // Any non-empty (free-text) key counts (key text is never included here).
//     hasAnswerKey: hasAnswerKey(materialOf(f)),
//     keyFormat: isSimpleMaterial(materialOf(f)) ? materialOf(f).keyFormat || null : materialOf(f) ? "legacy" : null,
//     // "ai" | "manual" (single-file, no key / prompt) | "awaiting" (multi, no key)
//     gradingMode: f.isDeleted ? null : gradingPlan(planSlot, materialOf(f)).mode,
//     label: f.label || "",
//     answerKeyCount: f.answerKeyCount || 0,
//     isDeleted: !!f.isDeleted,
//     deletedAt: f.deletedAt || null,
//     isLegacy: !!f.isLegacy,
//     uploadedAt: f.uploadedAt,
//     state: fileState(f, slot.files),
//     assignedCount: counts.get(idStr(f._id)) || 0,
//     submissions: stats.get(String(f._id))?.submissions || 0,
//     averageScore: stats.get(String(f._id))?.averageScore ?? null,
//     passRate: stats.get(String(f._id))?.decided ? 100 * stats.get(String(f._id)).passes / stats.get(String(f._id)).decided : null,
//   }));

//   return {
//     slot: { ...slotSummary(slot), singleFile },
//     // single-file: the one file goes to every learner; Active / readiness N/A
//     singleFile,
//     mode: singleFile ? "single" : "multi",
//     files,
//     limits: LIMITS(),
//     stats: {
//       unreadyActive: singleFile ? 0 : files.filter(f => f.isActive && !f.isDeleted && f.gradingStatus !== "ready").length,
//       total: files.filter((f) => !f.isDeleted).length,
//       active: files.filter((f) => f.state === "active").length,
//       assignedLearners: [...counts.values()].reduce((a, b) => a + b, 0),
//     },
//   };
// };

// const validatePdfUpload = (file) => {
//   const name = file?.originalname || "file";
//   if (!file?.buffer?.length) throw new ApiError(400, `"${name}" is empty`);
//   if (!/\.pdf$/i.test(name) || file.mimetype !== "application/pdf") {
//     throw new ApiError(
//       400,
//       `"${name}" is not a PDF. Only PDF files are allowed.`,
//     );
//   }
//   if (file.size > PAPER_MAX_FILE_MB * 1024 * 1024) {
//     throw new ApiError(413, `"${name}" is larger than ${PAPER_MAX_FILE_MB} MB`);
//   }
//   // Content check — the MIME type and extension are client-controlled.
//   if (!file.buffer.subarray(0, 1024).toString("latin1").includes("%PDF-")) {
//     throw new ApiError(400, `"${name}" is not a valid PDF document`);
//   }
// };

// /**
//  * Upload one or more PDF variants and append them to the slot.
//  * All-or-nothing: if any upload (or the final DB write) fails, every file
//  * already sent to Cloudinary in this request is deleted again.
//  */
// export const addSlotFiles = async (slot, uploadedFiles, user) => {
//   const incoming = (uploadedFiles || []).filter(Boolean);
//   if (!incoming.length)
//     throw new ApiError(400, "Select at least one PDF file to upload");

//   incoming.forEach(validatePdfUpload);

//   const current = nonDeletedCount(slot);
//   if (current + incoming.length > PAPER_MAX_FILES_PER_SLOT) {
//     throw new ApiError(
//       400,
//       `A slot can hold at most ${PAPER_MAX_FILES_PER_SLOT} files. ` +
//         `It already has ${current}, so you can add ${Math.max(PAPER_MAX_FILES_PER_SLOT - current, 0)} more.`,
//     );
//   }

//   const uploaded = [];
//   const rollback = async () => {
//     await Promise.all(
//       uploaded.map((u) => deletePdfFromCloudinary(u.public_id)),
//     );
//   };

//   try {
//     for (const f of incoming) {
//       const originalName = sanitizeFilename(f.originalname, {
//         fallback: "paper.pdf",
//       });
//       const finalName = /\.pdf$/i.test(originalName)
//         ? originalName
//         : `${originalName}.pdf`;
//       // Random, unguessable storage name — never derived from the filename.
//       const publicId = `${crypto.randomBytes(16).toString("hex")}.pdf`;
//       const result = await uploadPdfToCloudinary(
//         f.buffer,
//         finalName,
//         PAPER_CLOUDINARY_FOLDER,
//         { publicId },
//       );
//       uploaded.push({
//         _id: new mongoose.Types.ObjectId(),
//         url: result.url,
//         public_id: result.public_id,
//         originalName: finalName,
//         mimeType: "application/pdf",
//         size: f.size || f.buffer.length,
//         isActive: false,
//         gradingStatus: "draft",
//         isDeleted: false,
//         isLegacy: false,
//         uploadedBy: user?._id || null,
//         uploadedAt: new Date(),
//       });
//     }
//   } catch (err) {
//     await rollback();
//     if (err instanceof ApiError) throw err;
//     throw new ApiError(
//       502,
//       `Upload to storage failed${err?.message ? `: ${err.message}` : ""}. No files were added.`,
//     );
//   }

//   // Guarded append: re-checks the limit atomically so two concurrent uploads
//   // cannot push the slot past PAPER_MAX_FILES_PER_SLOT.
//   let res;
//   try {
//     res = await Assignment.updateOne(
//       {
//         _id: slot._id,
//         $expr: {
//           $lte: [
//             {
//               $size: {
//                 $filter: {
//                   input: { $ifNull: ["$files", []] },
//                   cond: { $ne: ["$$this.isDeleted", true] },
//                 },
//               },
//             },
//             PAPER_MAX_FILES_PER_SLOT - uploaded.length,
//           ],
//         },
//       },
//       { $push: { files: { $each: uploaded } } },
//     );
//   } catch (err) {
//     await rollback();
//     throw err;
//   }
//   if (res.matchedCount === 0) {
//     await rollback();
//     throw new ApiError(
//       409,
//       `The file limit (${PAPER_MAX_FILES_PER_SLOT}) was reached by another upload. Refresh and try again.`,
//     );
//   }

//   await syncLegacyFileMirror(slot._id);
//   return uploaded;
// };

// export const uploadSlotFilesService = async (
//   assignmentId,
//   uploadedFiles,
//   user,
// ) => {
//   // loadSlotForStaff normalises a legacy file FIRST (pinning existing
//   // learners to it) so adding variants never changes anyone's current paper.
//   const slot = await loadSlotForStaff(assignmentId, user);
//   const added = await addSlotFiles(slot, uploadedFiles, user);

//   await auditService.log({
//     action: "PAPER_FILES_UPLOADED",
//     entity: "Assignment",
//     entityId: slot._id,
//     performedBy: user._id,
//     details: `Uploaded ${added.length} paper file(s) to "${slot.title}": ${added
//       .map((f) => f.originalName)
//       .join(", ")}`,
//   });

//   return listSlotFilesService(assignmentId, user);
// };

// export const setSlotFileActiveService = async (
//   assignmentId,
//   fileId,
//   isActive,
//   user,
// ) => {
//   assertObjectId(fileId, "file ID");
//   if (typeof isActive !== "boolean") {
//     throw new ApiError(400, "isActive must be true or false");
//   }
//   const slot = await loadSlotForStaff(assignmentId, user);
//   const file = findFile(slot, fileId);
//   if (!file) throw new ApiError(404, "File not found in this slot");
//   if (file.isDeleted)
//     throw new ApiError(400, "A deleted file cannot be re-activated");

//   // Activation rule (multi-variant): a variant is eligible for random
//   // assignment only when it has a PDF and a non-empty answer key, so every
//   // learner who gets it can be graded. Prompt and totals are optional. (On a
//   // single-file assignment the flag is stored but has no effect.)
//   if (isActive) {
//     const version = file.gradingVersionId
//       ? await Version.findOne({ _id: file.gradingVersionId, assignmentId: slot._id, variantId: file._id }).lean()
//       : null;
//     if (!version || !canActivateVariant(file, version.material, slot)) {
//       const missing = variantReadiness(file, version?.material, slot).missing;
//       throw new ApiError(409, `"${file.label || file.originalName}" can't be activated yet — missing: ${missing.length ? missing.join(", ") : "answer key"}. Add it in the assignment's Variants section (or "Answer Key"), save, then activate.`);
//     }
//   }
//   // A key saved before the rules were relaxed may still be marked "draft":
//   // it is promoted to "ready" in the same guarded update.
//   const updated = await Assignment.updateOne(
//     { _id: slot._id, files: { $elemMatch: { _id: file._id, isDeleted: { $ne: true }, ...(isActive ? { gradingVersionId: file.gradingVersionId } : {}) } } },
//     { $set: { "files.$.isActive": isActive, ...(isActive ? { "files.$.gradingStatus": "ready" } : {}) } },
//   );
//   if (!updated.matchedCount) throw new ApiError(409, "Variant changed; refresh first");
//   await syncLegacyFileMirror(slot._id);

//   await auditService.log({
//     action: isActive ? "PAPER_FILE_ACTIVATED" : "PAPER_FILE_DEACTIVATED",
//     entity: "Assignment",
//     entityId: slot._id,
//     performedBy: user._id,
//     details: `${isActive ? "Activated" : "Deactivated"} "${file.originalName}" in "${slot.title}"`,
//   });

//   const result = await listSlotFilesService(assignmentId, user);
//   if (!isActive && result.stats.active === 0 && !result.singleFile) {
//     result.warning =
//       "This slot now has no active files. New learners will not get a paper until you activate or upload one.";
//   }
//   return result;
// };

// /**
//  * Delete a variant.
//  *   - Still assigned to learners, or referenced by a submission → SOFT delete:
//  *     hidden from new assignments, file kept in storage, learners keep access.
//  *   - Not referenced anywhere → HARD delete (array item + storage file).
//  */
// export const deleteSlotFileService = async (assignmentId, fileId, user) => {
//   assertObjectId(fileId, "file ID");
//   const slot = await loadSlotForStaff(assignmentId, user);
//   const file = findFile(slot, fileId);
//   if (!file) throw new ApiError(404, "File not found in this slot");

//   // Deactivate first so no new assignment can pick it while we decide.
//   await Assignment.updateOne(
//     { _id: slot._id, "files._id": file._id },
//     { $set: { "files.$.isActive": false } },
//   );

//   const [assignedCount, submissionRefs] = await Promise.all([
//     PaperAssignment.countDocuments({
//       assignmentId: slot._id,
//       fileId: file._id,
//     }),
//     Submission.countDocuments({ "paperFile.fileId": file._id }),
//   ]);

//   const mode = "soft";
//   await Assignment.updateOne({ _id: slot._id, "files._id": file._id }, { $set: {
//     "files.$.isActive": false, "files.$.isDeleted": true, "files.$.gradingStatus": "archived",
//     "files.$.deletedAt": new Date(), "files.$.deletedBy": user._id,
//   } });
//   await syncLegacyFileMirror(slot._id);

//   await auditService.log({
//     action: mode === "soft" ? "PAPER_FILE_SOFT_DELETED" : "PAPER_FILE_DELETED",
//     entity: "Assignment",
//     entityId: slot._id,
//     performedBy: user._id,
//     details:
//       `Deleted "${file.originalName}" from "${slot.title}"` +
//       (mode === "soft"
//         ? ` (soft — kept for ${assignedCount} assigned learner(s) / ${submissionRefs} submission(s))`
//         : ""),
//   });

//   const result = await listSlotFilesService(assignmentId, user);
//   result.deleted = { fileId: file._id, mode, assignedCount, submissionRefs };
//   return result;
// };

// // ─── ADMIN: learners of a slot ───────────────────────────────────────────────

// const clampInt = (value, fallback, min, max) => {
//   const n = Number.parseInt(value, 10);
//   if (!Number.isFinite(n)) return fallback;
//   return Math.min(Math.max(n, min), max);
// };

// const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// const assignmentView = (pa, slot) => {
//   if (!pa) return null;
//   const f = findFile(slot, pa.fileId);
//   return {
//     _id: pa._id,
//     fileId: pa.fileId,
//     fileName: f?.originalName || pa.fileName,
//     fileState: fileState(f, slot?.files),
//     method: pa.method,
//     assignedAt: pa.assignedAt,
//     assignedByLabel: pa.assignedByLabel,
//     changes: Math.max((pa.history || []).length - 1, 0),
//   };
// };

// export const listSlotLearnersService = async (
//   assignmentId,
//   { search, filter = "all", page, limit } = {},
//   user,
// ) => {
//   const slot = await loadSlotForStaff(assignmentId, user);
//   const p = clampInt(page, 1, 1, 100000);
//   const l = clampInt(limit, 25, 1, 100);

//   const baseFilter = { role: "student", enrolledCourses: slot.courseId };
//   const assignedIds = await PaperAssignment.distinct("studentId", {
//     assignmentId: slot._id,
//   });

//   const q = { ...baseFilter };
//   if (filter === "assigned") q._id = { $in: assignedIds };
//   else if (filter === "unassigned") q._id = { $nin: assignedIds };

//   const term = typeof search === "string" ? search.trim().slice(0, 100) : "";
//   if (term) {
//     const rx = new RegExp(escapeRegex(term), "i");
//     q.$or = [{ name: rx }, { firstName: rx }, { lastName: rx }, { email: rx }];
//   }

//   const [total, enrolledTotal, students] = await Promise.all([
//     User.countDocuments(q),
//     User.countDocuments(baseFilter),
//     User.find(q)
//       .select("name firstName middleName lastName email")
//       .sort({ name: 1, _id: 1 })
//       .skip((p - 1) * l)
//       .limit(l)
//       .lean(),
//   ]);

//   const ids = students.map((s) => s._id);
//   const [pas, subs] = await Promise.all([
//     PaperAssignment.find({
//       assignmentId: slot._id,
//       studentId: { $in: ids },
//     }).lean(),
//     Submission.find({ assignmentId: slot._id, studentId: { $in: ids } })
//       .select("studentId status createdAt paperFile")
//       .lean(),
//   ]);
//   const paBy = new Map(pas.map((x) => [idStr(x.studentId), x]));
//   const subBy = new Map(subs.map((x) => [idStr(x.studentId), x]));

//   // Count only assignments of learners still enrolled.
//   const enrolledAssigned = await User.countDocuments({
//     ...baseFilter,
//     _id: { $in: assignedIds },
//   });

//   return {
//     slot: { ...slotSummary(slot), singleFile: isSingleFileSlot(slot) },
//     files: (slot.files || []).map((f) => ({
//       _id: f._id,
//       originalName: f.originalName,
//       state: fileState(f, slot.files),
//     })),
//     learners: students.map((s) => {
//       const sub = subBy.get(idStr(s._id));
//       return {
//         student: { _id: s._id, name: studentLabel(s), email: s.email },
//         assignment: assignmentView(paBy.get(idStr(s._id)), slot),
//         submission: sub
//           ? {
//               _id: sub._id,
//               status: sub.status,
//               submittedAt: sub.createdAt,
//               paperFileId: sub.paperFile?.fileId || null,
//             }
//           : null,
//       };
//     }),
//     total,
//     page: p,
//     limit: l,
//     totalPages: Math.max(Math.ceil(total / l), 1),
//     summary: {
//       enrolled: enrolledTotal,
//       assigned: enrolledAssigned,
//       unassigned: Math.max(enrolledTotal - enrolledAssigned, 0),
//     },
//   };
// };

// // ─── ADMIN: change a learner's paper ────────────────────────────────────────

// const loadEnrolledStudent = async (studentId, slot) => {
//   assertObjectId(studentId, "learner ID");
//   const student = await User.findById(studentId)
//     .select("role enrolledCourses name firstName lastName email")
//     .lean();
//   if (!student || student.role !== "student")
//     throw new ApiError(404, "Learner not found");
//   const enrolled = (student.enrolledCourses || []).some((c) =>
//     sameId(c, slot.courseId),
//   );
//   if (!enrolled) {
//     throw new ApiError(
//       400,
//       "This learner is not enrolled in the course this slot belongs to",
//     );
//   }
//   return student;
// };

// /**
//  * Reassignment safety rule (applies to manual, re-randomize and bulk):
//  *   If the learner has ALREADY submitted for this slot the change is BLOCKED
//  *   (HTTP 409) unless the admin explicitly confirms with `force: true`.
//  *   Even when forced, the existing submission is NOT modified or deleted —
//  *   it keeps its `paperFile` snapshot of the paper it was written against,
//  *   so marking stays correct. The audit entry records forced + hadSubmission.
//  *   If the learner must answer the new paper, the admin should request a
//  *   resubmission (or delete the submission) from Submissions.
//  */
// const changeLearnerPaper = async ({
//   slot,
//   studentId,
//   targetFile,
//   method,
//   actor,
//   force = false,
//   source = "",
// }) => {
//   let current = await PaperAssignment.findOne({
//     studentId,
//     assignmentId: slot._id,
//   }).lean();

//   if (!current) {
//     // First assignment — not a REassignment, so a submission never blocks it.
//     const { doc, created } = await createAssignmentIfMissing({
//       slot,
//       studentId,
//       file: targetFile,
//       method,
//       actor,
//       source,
//     });
//     if (created) return { changed: true, doc, previous: null };
//     current = doc; // created concurrently — fall through to a normal change
//   }

//   if (sameId(current.fileId, targetFile._id)) {
//     return { changed: false, doc: current, previous: current };
//   }

//   const hadSubmission = !!(await Submission.exists({
//     assignmentId: slot._id,
//     studentId,
//   }));
//   if (hadSubmission && !force) {
//     throw new ApiError(
//       409,
//       "This learner has already submitted this assessment/assignment. Reassigning is blocked " +
//         "by default — confirm with force to proceed. The existing submission will stay linked " +
//         "to the paper it was written against.",
//     );
//   }

//   const entry = buildHistoryEntry({
//     previous: current,
//     file: targetFile,
//     actor,
//     method,
//     source,
//     forced: force && hadSubmission,
//     hadSubmission,
//   });

//   // Optimistic concurrency: only apply if nobody changed it since we read it.
//   const doc = await PaperAssignment.findOneAndUpdate(
//     { _id: current._id, fileId: current.fileId },
//     {
//       $set: {
//         fileId: targetFile._id,
//         gradingVersionId: targetFile.gradingVersionId || null,
//         fileName: targetFile.originalName || "",
//         assignedAt: new Date(),
//         assignedBy: actor.userId || null,
//         assignedByLabel: actor.label,
//         method,
//       },
//       $push: { history: entry },
//     },
//     { new: true, lean: true },
//   );
//   if (!doc) {
//     throw new ApiError(
//       412,
//       "This learner's paper was changed by someone else. Refresh and try again.",
//     );
//   }
//   return { changed: true, doc, previous: current };
// };

// const auditChange = async ({ slot, student, user, result, method }) => {
//   if (!result.changed) return;
//   await auditService.log({
//     action:
//       method === "rerandomize" ? "PAPER_REASSIGNED_RANDOM" : "PAPER_REASSIGNED",
//     entity: "PaperAssignment",
//     entityId: result.doc?._id || null,
//     performedBy: user._id,
//     details: `${studentLabel(student)} — "${slot.title}": ${
//       result.previous?.fileName || "(none)"
//     } → ${result.doc?.fileName}`,
//   });
// };

// export const manualAssignService = async (
//   assignmentId,
//   { studentId, fileId, force },
//   user,
// ) => {
//   assertObjectId(fileId, "file ID");
//   const slot = await loadSlotForStaff(assignmentId, user);
//   const student = await loadEnrolledStudent(studentId, slot);

//   const file = findFile(slot, fileId);
//   if (!file) throw new ApiError(404, "File not found in this slot");
//   if (!isSelectableIn(slot.files, file)) {
//     throw new ApiError(
//       400,
//       "Only active files can be assigned. Activate the file first.",
//     );
//   }

//   const result = await changeLearnerPaper({
//     slot,
//     studentId: student._id,
//     targetFile: file,
//     method: "manual",
//     actor: actorFromUser(user),
//     force: force === true || force === "true",
//     source: "admin",
//   });
//   await auditChange({ slot, student, user, result, method: "manual" });
//   return {
//     changed: result.changed,
//     assignment: assignmentView(result.doc, slot),
//   };
// };

// export const rerandomizeService = async (
//   assignmentId,
//   { studentId, force },
//   user,
// ) => {
//   const slot = await loadSlotForStaff(assignmentId, user);
//   const student = await loadEnrolledStudent(studentId, slot);

//   if (!(slot.files || []).some((f) => isSelectableIn(slot.files, f))) {
//     throw new ApiError(400, "This slot has no active files to pick from");
//   }
//   const current = await PaperAssignment.findOne({
//     studentId: student._id,
//     assignmentId: slot._id,
//   })
//     .select("fileId")
//     .lean();
//   const counts =
//     PAPER_ASSIGNMENT_STRATEGY === "balanced-random"
//       ? await countsForSlot(slot._id)
//       : new Map();
//   const file = pickFile(slot.files, { counts, excludeFileId: current?.fileId });

//   const result = await changeLearnerPaper({
//     slot,
//     studentId: student._id,
//     targetFile: file,
//     method: "rerandomize",
//     actor: actorFromUser(user),
//     force: force === true || force === "true",
//     source: "admin",
//   });
//   await auditChange({ slot, student, user, result, method: "rerandomize" });
//   return {
//     changed: result.changed,
//     assignment: assignmentView(result.doc, slot),
//     ...(result.changed
//       ? {}
//       : {
//           message:
//             "Only one active file is available, so the paper stays the same.",
//         }),
//   };
// };

// /**
//  * Bulk actions for a slot.
//  *   mode "random"     — selected learners: assign if missing, otherwise
//  *                       re-randomize (excluding their current file)
//  *   mode "specific"   — selected learners: assign `fileId`
//  *   mode "unassigned" — learners with NO paper yet (selected ones, or every
//  *                       enrolled learner when none are selected). Never
//  *                       touches existing assignments.
//  */
// export const bulkAssignService = async (
//   assignmentId,
//   { mode, studentIds, fileId, force },
//   user,
// ) => {
//   if (!["random", "specific", "unassigned"].includes(mode)) {
//     throw new ApiError(
//       400,
//       'mode must be "random", "specific" or "unassigned"',
//     );
//   }
//   const slot = await loadSlotForStaff(assignmentId, user);
//   const forced = force === true || force === "true";
//   const actor = actorFromUser(user);

//   let ids = Array.isArray(studentIds)
//     ? [...new Set(studentIds.map(idStr))]
//     : [];
//   if (ids.some((id) => !isObjectId(id)))
//     throw new ApiError(400, "Invalid learner ID in selection");

//   if (mode !== "unassigned" && !ids.length) {
//     throw new ApiError(400, "Select at least one learner");
//   }
//   if (mode === "unassigned" && !ids.length) {
//     const enrolled = await User.find({
//       role: "student",
//       enrolledCourses: slot.courseId,
//     })
//       .select("_id")
//       .lean();
//     ids = enrolled.map((u) => idStr(u._id));
//   }
//   if (ids.length > PAPER_BULK_MAX_LEARNERS) {
//     throw new ApiError(
//       400,
//       `At most ${PAPER_BULK_MAX_LEARNERS} learners per bulk action`,
//     );
//   }

//   let specificFile = null;
//   if (mode === "specific") {
//     assertObjectId(fileId, "file ID");
//     specificFile = findFile(slot, fileId);
//     if (!specificFile) throw new ApiError(404, "File not found in this slot");
//     if (!isSelectableIn(slot.files, specificFile))
//       throw new ApiError(400, "Only active files can be assigned");
//   } else if (!(slot.files || []).some((f) => isSelectableIn(slot.files, f))) {
//     throw new ApiError(400, "This slot has no active files to pick from");
//   }

//   // Only learners actually enrolled in the course are eligible.
//   const eligible = await User.find({
//     _id: { $in: ids },
//     role: "student",
//     enrolledCourses: slot.courseId,
//   })
//     .select("_id name firstName lastName email")
//     .lean();
//   const eligibleById = new Map(eligible.map((s) => [idStr(s._id), s]));

//   const existing = await PaperAssignment.find({
//     assignmentId: slot._id,
//     studentId: { $in: ids },
//   })
//     .select("studentId fileId")
//     .lean();
//   const currentBy = new Map(existing.map((e) => [idStr(e.studentId), e]));

//   // Counts kept up to date in memory so "balanced-random" stays balanced
//   // across the whole batch.
//   const counts = await countsForSlot(slot._id);
//   const bump = (from, to) => {
//     if (from)
//       counts.set(idStr(from), Math.max((counts.get(idStr(from)) || 1) - 1, 0));
//     counts.set(idStr(to), (counts.get(idStr(to)) || 0) + 1);
//   };

//   const result = { updated: [], unchanged: [], skipped: [] };

//   for (const id of ids) {
//     const student = eligibleById.get(id);
//     if (!student) {
//       result.skipped.push({
//         studentId: id,
//         reason: "Not enrolled in this course",
//       });
//       continue;
//     }
//     const current = currentBy.get(id);
//     if (mode === "unassigned" && current) {
//       result.unchanged.push({ studentId: id, reason: "Already has a paper" });
//       continue;
//     }

//     const target =
//       mode === "specific"
//         ? specificFile
//         : pickFile(slot.files, { counts, excludeFileId: current?.fileId });

//     const method =
//       mode === "specific" ? "manual" : current ? "rerandomize" : "auto";

//     try {
//       const r = await changeLearnerPaper({
//         slot,
//         studentId: student._id,
//         targetFile: target,
//         method,
//         actor,
//         force: forced,
//         source: "bulk",
//       });
//       if (r.changed) {
//         bump(r.previous?.fileId, target._id);
//         result.updated.push({
//           studentId: id,
//           name: studentLabel(student),
//           fileName: target.originalName,
//         });
//       } else {
//         result.unchanged.push({
//           studentId: id,
//           reason: "Already has this file",
//         });
//       }
//     } catch (err) {
//       result.skipped.push({
//         studentId: id,
//         name: studentLabel(student),
//         reason:
//           err.statusCode === 409
//             ? "Already submitted (use force to override)"
//             : err.message || "Failed",
//       });
//     }
//   }

//   await auditService.log({
//     action: "PAPER_BULK_ASSIGN",
//     entity: "Assignment",
//     entityId: slot._id,
//     performedBy: user._id,
//     details: `Bulk "${mode}" on "${slot.title}": ${result.updated.length} updated, ${result.unchanged.length} unchanged, ${result.skipped.length} skipped${forced ? " (forced)" : ""}`,
//   });

//   return result;
// };

// export const getAssignmentHistoryService = async (
//   assignmentId,
//   studentId,
//   user,
// ) => {
//   const slot = await loadSlotForStaff(assignmentId, user);
//   assertObjectId(studentId, "learner ID");
//   const pa = await PaperAssignment.findOne({
//     assignmentId: slot._id,
//     studentId,
//   })
//     .populate("history.assignedBy", "name email")
//     .lean();
//   if (!pa) return { current: null, history: [] };
//   return {
//     current: assignmentView(pa, slot),
//     history: [...(pa.history || [])].reverse().map((h) => ({
//       _id: h._id,
//       at: h.at,
//       method: h.method,
//       source: h.source,
//       previousFileName: h.previousFileName,
//       newFileName: h.newFileName,
//       assignedBy: h.assignedBy
//         ? {
//             _id: h.assignedBy._id,
//             name: h.assignedBy.name,
//             email: h.assignedBy.email,
//           }
//         : null,
//       assignedByLabel: h.assignedByLabel,
//       forced: h.forced,
//       hadSubmission: h.hadSubmission,
//     })),
//   };
// };

// // ─── ADMIN: course / learner overviews ──────────────────────────────────────

// /** Slots of a course with paper statistics (CourseEnrollments page). */
// export const getCourseSlotsSummaryService = async (courseId) => {
//   assertObjectId(courseId, "course ID");
//   const course = await Course.findById(courseId).select("title").lean();
//   if (!course) throw new ApiError(404, "Course not found");

//   const slots = await Assignment.find({ courseId, status: { $ne: "archived" } })
//     .select(SLOT_FIELDS)
//     .sort({ createdAt: 1 })
//     .lean();

//   const enrolledIds = await User.find({
//     role: "student",
//     enrolledCourses: courseId,
//   })
//     .select("_id")
//     .lean();
//   const enrolledSet = enrolledIds.map((u) => u._id);

//   const out = [];
//   for (const slot of slots) {
//     slot.files = await ensureLegacyFileMigrated(slot);
//     const assigned = await PaperAssignment.countDocuments({
//       assignmentId: slot._id,
//       studentId: { $in: enrolledSet },
//     });
//     out.push({
//       ...slotSummary(slot),
//       isPublished: !!slot.isPublished,
//       fileCount: (slot.files || []).filter((f) => !f.isDeleted).length,
//       activeFileCount: (slot.files || []).filter((f) => isSelectableIn(slot.files, f)).length,
//       singleFile: isSingleFileSlot(slot),
//       assigned,
//       unassigned: Math.max(enrolledSet.length - assigned, 0),
//     });
//   }
//   return { course, enrolled: enrolledSet.length, slots: out };
// };

// /**
//  * One learner's papers across their enrolled courses (LearnerProfile page,
//  * CourseEnrollments row). Read-only: does NOT lazily assign, so the admin
//  * sees exactly which slots are still unassigned.
//  */
// export const getLearnerPaperOverviewService = async (
//   studentId,
//   { courseId } = {},
// ) => {
//   assertObjectId(studentId, "learner ID");
//   const student = await User.findById(studentId)
//     .select("role enrolledCourses name firstName lastName email")
//     .lean();
//   if (!student || student.role !== "student")
//     throw new ApiError(404, "Learner not found");

//   let courseIds = (student.enrolledCourses || []).map(idStr);
//   if (courseId) {
//     assertObjectId(courseId, "course ID");
//     courseIds = courseIds.filter((c) => c === idStr(courseId));
//   }
//   if (!courseIds.length)
//     return {
//       student: { _id: student._id, name: studentLabel(student) },
//       courses: [],
//     };

//   const [courses, slots] = await Promise.all([
//     Course.find({ _id: { $in: courseIds } })
//       .select("title")
//       .lean(),
//     Assignment.find({
//       courseId: { $in: courseIds },
//       status: { $ne: "archived" },
//     })
//       .select(SLOT_FIELDS)
//       .sort({ createdAt: 1 })
//       .lean(),
//   ]);

//   for (const slot of slots) {
//     if (!(slot.files || []).length && slot.file?.url) {
//       slot.files = await ensureLegacyFileMigrated(slot);
//     }
//   }
//   const withPapers = slots.filter((s) => (s.files || []).length > 0);
//   const slotIds = withPapers.map((s) => s._id);

//   const [pas, subs] = await Promise.all([
//     PaperAssignment.find({ studentId, assignmentId: { $in: slotIds } }).lean(),
//     Submission.find({ studentId, assignmentId: { $in: slotIds } })
//       .select("assignmentId status createdAt paperFile")
//       .lean(),
//   ]);
//   const paBy = new Map(pas.map((p) => [idStr(p.assignmentId), p]));
//   const subBy = new Map(subs.map((s) => [idStr(s.assignmentId), s]));

//   return {
//     student: {
//       _id: student._id,
//       name: studentLabel(student),
//       email: student.email,
//     },
//     courses: courses.map((c) => ({
//       course: { _id: c._id, title: c.title },
//       slots: withPapers
//         .filter((s) => sameId(s.courseId, c._id))
//         .map((s) => {
//           const sub = subBy.get(idStr(s._id));
//           return {
//             ...slotSummary(s),
//             files: s.files.map((f) => ({
//               _id: f._id,
//               originalName: f.originalName,
//               url: f.url,
//               state: fileState(f, s.files),
//             })),
//             assignment: assignmentView(paBy.get(idStr(s._id)), s),
//             submission: sub
//               ? { _id: sub._id, status: sub.status, submittedAt: sub.createdAt }
//               : null,
//           };
//         }),
//     })),
//   };
// };

// // ─── cleanup (slot / course deletion) ───────────────────────────────────────

// export const cleanupPaperAssignmentsForSlot = async (assignmentId) => {
//   try {
//     const res = await PaperAssignment.deleteMany({ assignmentId });
//     return res.deletedCount || 0;
//   } catch (err) {
//     console.error("[papers] slot cleanup failed:", err.message);
//     return 0;
//   }
// };

// export const cleanupPaperAssignmentsForCourse = async (courseId) => {
//   try {
//     const res = await PaperAssignment.deleteMany({ courseId });
//     return res.deletedCount || 0;
//   } catch (err) {
//     console.error("[papers] course cleanup failed:", err.message);
//     return 0;
//   }
// };

// /** Every storage public_id of a slot (legacy + variants), de-duplicated. */
// export const allSlotPublicIds = (slot) => {
//   const ids = new Set();
//   if (slot?.file?.public_id) ids.add(slot.file.public_id);
//   for (const f of slot?.files || []) if (f.public_id) ids.add(f.public_id);
//   return [...ids];
// };

// export { STAFF_ROLES, SYSTEM_ACTOR, isSelectable, isSelectableIn, findFile };

// /**
//  * Used by the classic assignment create / edit form (single "file" field):
//  * the uploaded PDF is APPENDED as a new variant — it no longer replaces (and
//  * deletes) the previous file, because learners may be assigned to it.
//  */
// export const addVariantFromAssignmentForm = async (
//   assignmentId,
//   file,
//   user,
// ) => {
//   const slot = await loadSlot(assignmentId);
//   return addSlotFiles(slot, [file], user);
// };

// export { validatePdfUpload };








/**
 * Paper Assignment Service
 *
 * Multi-variant assessment / assignment papers:
 *   - an Assignment document is a "slot"; Assignment.files[] holds its PDF
 *     variants (Assignment.file is the legacy single file, kept as a mirror);
 *   - each enrolled learner gets exactly ONE variant per slot, stored as a
 *     PaperAssignment document (unique per learner + slot);
 *   - assignment happens automatically on enrollment
 *     (assignRandomPapersToEnrollment), lazily on first access, or manually
 *     by an admin (assign / re-randomize / bulk), always with an audit trail;
 *   - SINGLE-FILE assignments (at most one non-deleted file) give that file
 *     to every learner: the Active toggle and readiness rule do not apply.
 *     With 2+ files the normal variant rules (Active + answer key) apply.
 *
 * All business logic lives here so controllers and the enrollment code
 * paths stay thin and never duplicate it.
 */

import crypto from "crypto";
import mongoose from "mongoose";
import Version from "../models/VariantGradingVersion.js";
import { canActivateVariant, variantReadiness, isSingleFileSlot, hasAnswerKey, gradingPlan, isSimpleMaterial } from "./variantGradingService.js";

import Assignment from "../models/Assignment.js";
import PaperAssignment from "../models/PaperAssignment.js";
import Submission from "../models/Submission.js";
import User from "../models/User.js";
import Course from "../models/Course.js";
import ApiError from "../utils/ApiError.js";
import auditService from "./auditService.js";
import {
  uploadPdfToCloudinary,
  deletePdfFromCloudinary,
} from "../utils/cloudinaryPdf.js";
import { sanitizeFilename } from "../utils/textSanitize.js";
import { deriveFullName } from "../utils/nameUtils.js";
import {
  PAPER_MAX_FILES_PER_SLOT,
  PAPER_MAX_FILE_MB,
  PAPER_ASSIGNMENT_STRATEGY,
  PAPER_CLOUDINARY_FOLDER,
  PAPER_BULK_MAX_LEARNERS,
  slotKindOf,
} from "../config/paperAssignmentConfig.js";

// ─── helpers ─────────────────────────────────────────────────────────────────

export const isObjectId = (v) => {
  const s = String(v?._id || v || "");
  return /^[a-f0-9]{24}$/i.test(s) && mongoose.Types.ObjectId.isValid(s);
};

const assertObjectId = (v, label = "ID") => {
  if (!isObjectId(v)) throw new ApiError(400, `Invalid ${label}`);
};

const idStr = (v) => String(v?._id || v || "");
const sameId = (a, b) => idStr(a) === idStr(b);

const STAFF_ROLES = ["tutor", "admin", "super_admin"];

/** A file that may be picked for NEW assignments (multi-variant rules). */
const isSelectable = (f) => !!f && f.isActive === true && !f.isDeleted && f.gradingStatus === "ready" && !!f.gradingVersionId;

/** Single-file mode for a files[] array (at most one non-deleted file). */
const isSingleFileList = (files = []) => isSingleFileSlot({ files });

/**
 * A file that may be picked for NEW assignments within its slot:
 *   single-file mode → the one non-deleted file, whatever its Active flag or
 *                      grading setup (everything is optional there);
 *   multi-variant    → active + ready (isSelectable).
 */
const isSelectableIn = (files = [], f) =>
  isSingleFileList(files) ? !!f && !f.isDeleted && !!f.url : isSelectable(f);

const findFile = (slot, fileId) =>
  (slot?.files || []).find((f) => sameId(f._id, fileId)) || null;

const fileState = (f, files = null) =>
  !f
    ? "missing"
    : f.isDeleted
      ? "deleted"
      : (files ? isSelectableIn(files, f) : isSelectable(f))
        ? "active"
        : "inactive";

const nonDeletedCount = (slot) =>
  (slot?.files || []).filter((f) => !f.isDeleted).length;

const mimeFromName = (name = "") => {
  const ext = /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase();
  if (ext === "pdf") return "application/pdf";
  if (ext === "docx")
    return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  if (ext === "doc") return "application/msword";
  return "application/octet-stream";
};

const studentLabel = (s) =>
  deriveFullName(s) || s?.name || s?.email || "Learner";

const actorFromUser = (user) =>
  user?._id
    ? { userId: user._id, label: "admin" }
    : { userId: null, label: "system-auto" };

const SYSTEM_ACTOR = { userId: null, label: "system-auto" };

const buildHistoryEntry = ({
  previous = null,
  file,
  actor = SYSTEM_ACTOR,
  method,
  source = "",
  forced = false,
  hadSubmission = false,
}) => ({
  previousFileId: previous?.fileId || null,
  previousFileName: previous?.fileName || "",
  newFileId: file._id,
  newFileName: file.originalName || "",
  assignedBy: actor.userId || null,
  assignedByLabel: actor.label,
  method,
  source,
  forced: !!forced,
  hadSubmission: !!hadSubmission,
  at: new Date(),
});

/** Unbiased uniform pick (crypto.randomInt has no modulo bias). */
const randomItem = (arr) => arr[crypto.randomInt(arr.length)];

/**
 * Pick one selectable file.
 * @param {Array} files            slot.files
 * @param {Object} opts
 * @param {string} opts.strategy   "random" | "balanced-random"
 * @param {Map}    opts.counts     fileId(string) → current learner count
 * @param {*}      opts.excludeFileId  skipped when other options exist
 */
export const pickFile = (
  files = [],
  {
    strategy = PAPER_ASSIGNMENT_STRATEGY,
    counts = new Map(),
    excludeFileId = null,
  } = {},
) => {
  let pool = files.filter((f) => isSelectableIn(files, f));
  if (excludeFileId && pool.length > 1) {
    pool = pool.filter((f) => !sameId(f._id, excludeFileId));
  }
  if (!pool.length) return null;

  if (strategy === "balanced-random" && pool.length > 1) {
    const countOf = (f) => counts.get(idStr(f._id)) || 0;
    const min = Math.min(...pool.map(countOf));
    pool = pool.filter((f) => countOf(f) === min);
  }
  return randomItem(pool);
};

/** fileId(string) → number of learners currently assigned, for one slot. */
export const countsForSlot = async (assignmentId) => {
  const rows = await PaperAssignment.aggregate([
    {
      $match: {
        assignmentId: new mongoose.Types.ObjectId(idStr(assignmentId)),
      },
    },
    { $group: { _id: "$fileId", n: { $sum: 1 } } },
  ]);
  return new Map(rows.map((r) => [idStr(r._id), r.n]));
};

const isIoshPaper = slot => !!process.env.IOSH_PAPER_SLOT &&
  idStr(slot._id) === process.env.IOSH_PAPER_SLOT;
const strategyFor = slot => isIoshPaper(slot) ? "balanced-random" : PAPER_ASSIGNMENT_STRATEGY;

// Never fall back to a legacy single paper while IOSH variants are being installed.
export function pickSlotFile(slot, options = {}) {
  if (!isIoshPaper(slot)) return pickFile(slot.files, options);
  const ids = (process.env.IOSH_FILE_IDS || "").split(",").map(x => x.trim()).slice(0,4);
  const pool = (slot.files || []).filter(f =>
    ids.includes(idStr(f._id)) && isSelectable(f) && f.url);
  if (pool.length !== 4 || new Set(pool.map(f => idStr(f._id))).size !== 4)
    throw new ApiError(409, "Activate and configure all four IOSH papers before random allocation.");
  return pickFile(pool, { ...options, strategy: "balanced-random" });
}

const SLOT_FIELDS =
  "_id title courseId assessmentType status isPublished createdBy createdAt file files";

// ─── legacy single-file → files[] normalisation ─────────────────────────────

/**
 * If the slot still only has the legacy single `file`, convert it into the
 * first `files[]` item — atomically (the filter requires files[] to still be
 * empty, so concurrent callers can only convert once).
 *
 * When this call performed the conversion, every learner already enrolled in
 * the course (and anyone with a submission on the slot) is pinned to that
 * legacy file, so nobody's current paper changes when new variants are added
 * later — even if the migration script has not been run yet.
 *
 * Returns the (possibly updated) files array.
 */
export const ensureLegacyFileMigrated = async (slot, { pin = true } = {}) => {
  if (!slot) return [];
  if ((slot.files || []).length > 0 || !slot.file?.url) return slot.files || [];

  const originalName = sanitizeFilename(slot.file.originalName || "paper", {
    fallback: "paper",
  });
  const legacyItem = {
    _id: new mongoose.Types.ObjectId(),
    url: slot.file.url,
    public_id: slot.file.public_id || null,
    originalName,
    mimeType: mimeFromName(originalName),
    size: 0,
    isActive: false,
    gradingStatus: "draft",
    isDeleted: false,
    isLegacy: true,
    uploadedBy: slot.createdBy?._id || slot.createdBy || null,
    uploadedAt: slot.createdAt || new Date(),
  };

  const res = await Assignment.updateOne(
    { _id: slot._id, "files.0": { $exists: false }, "file.url": slot.file.url },
    { $push: { files: legacyItem } },
  );

  const fresh = await Assignment.findById(slot._id).select("files").lean();
  const files = fresh?.files || [];

  if (res.modifiedCount === 1 && pin) {
    await pinExistingLearnersToFile(
      { _id: slot._id, courseId: slot.courseId?._id || slot.courseId },
      legacyItem,
      { method: "migration", label: "migration", source: "legacy-file" },
    );
  }
  return files;
};

/**
 * Give `file` to every enrolled learner (and every learner with a submission
 * on the slot) who has NO assignment yet. Never overwrites ($setOnInsert).
 * Used by the legacy conversion above and by the migration script.
 */
export const pinExistingLearnersToFile = async (
  slot,
  file,
  { method = "migration", label = "migration", source = "legacy-file" } = {},
) => {
  const courseId = slot.courseId?._id || slot.courseId;
  const [enrolled, submitted] = await Promise.all([
    User.find({ role: "student", enrolledCourses: courseId })
      .select("_id")
      .lean(),
    Submission.distinct("studentId", { assignmentId: slot._id }),
  ]);
  const ids = new Set([
    ...enrolled.map((u) => idStr(u._id)),
    ...submitted.map(idStr),
  ]);
  if (!ids.size) return 0;

  const now = new Date();
  const actor = { userId: null, label };
  const ops = [...ids].map((studentId) => ({
    updateOne: {
      filter: { studentId, assignmentId: slot._id },
      update: {
        $setOnInsert: {
          studentId,
          assignmentId: slot._id,
          courseId,
          fileId: file._id,
          gradingVersionId: file.gradingVersionId || null,
          fileName: file.originalName || "",
          assignedAt: now,
          assignedBy: null,
          assignedByLabel: label,
          method,
          history: [buildHistoryEntry({ file, actor, method, source })],
        },
      },
      upsert: true,
    },
  }));

  const res = await PaperAssignment.bulkWrite(ops, { ordered: false });
  return res.upsertedCount || 0;
};

/** Load a slot (lean) with legacy normalisation applied. */
const loadSlot = async (assignmentId, { pin = true } = {}) => {
  assertObjectId(assignmentId, "assessment / assignment ID");
  const slot = await Assignment.findById(assignmentId)
    .select(SLOT_FIELDS)
    .lean();
  if (!slot) throw new ApiError(404, "Assessment / assignment not found");
  slot.files = await ensureLegacyFileMigrated(slot, { pin });
  return slot;
};

/** Staff access: tutors may only manage slots they created. */
const loadSlotForStaff = async (assignmentId, user) => {
  const slot = await loadSlot(assignmentId);
  if (user?.role === "tutor" && !sameId(slot.createdBy, user._id)) {
    throw new ApiError(
      403,
      "You can only manage files for your own assignments",
    );
  }
  return slot;
};

/**
 * Normalise a slot for variant editing (converts a legacy single `file` into
 * files[] and pins its learners first) and enforce staff access. Used by the
 * one-request variant save and the variants editor.
 */
export const loadSlotForVariantEdit = (assignmentId, user) => loadSlotForStaff(assignmentId, user);

/**
 * Keep the legacy `file` field equal to the first active, non-deleted
 * variant (or the first non-deleted one, or empty) so every pre-existing
 * admin consumer of `assignment.file.url` keeps working.
 */
export const syncLegacyFileMirror = async (assignmentId) => {
  const slot = await Assignment.findById(assignmentId).select("files").lean();
  if (!slot) return;
  const files = slot.files || [];
  const primary =
    files.find((f) => isSelectableIn(files, f)) || files.find((f) => !f.isDeleted) || null;
  await Assignment.updateOne(
    { _id: assignmentId },
    {
      $set: {
        file: primary
          ? {
              url: primary.url,
              public_id: primary.public_id,
              originalName: primary.originalName,
            }
          : { url: null, public_id: null, originalName: null },
      },
    },
  );
};

// ─── core: create an assignment only if none exists (idempotent) ────────────

/**
 * Atomically insert the learner's assignment for a slot if (and only if)
 * none exists. Concurrent callers / retries can never overwrite it: the
 * upsert only writes via $setOnInsert, and the unique index turns a
 * simultaneous double insert into E11000, which we treat as "already there".
 *
 * @returns {{ doc: Object, created: boolean }}
 */
const createAssignmentIfMissing = async ({
  slot,
  studentId,
  file,
  method = "auto",
  actor = SYSTEM_ACTOR,
  source = "",
}) => {
  const filter = { studentId, assignmentId: slot._id };
  const now = new Date();
  try {
    const res = await PaperAssignment.findOneAndUpdate(
      filter,
      {
        $setOnInsert: {
          courseId: slot.courseId?._id || slot.courseId,
          fileId: file._id,
          gradingVersionId: file.gradingVersionId || null,
          fileName: file.originalName || "",
          assignedAt: now,
          assignedBy: actor.userId || null,
          assignedByLabel: actor.label,
          method,
          history: [buildHistoryEntry({ file, actor, method, source })],
        },
      },
      { upsert: true, new: true, includeResultMetadata: true, lean: true },
    );
    return { doc: res.value, created: !res.lastErrorObject?.updatedExisting };
  } catch (err) {
    if (err?.code === 11000) {
      const doc = await PaperAssignment.findOne(filter).lean();
      return { doc, created: false };
    }
    throw err;
  }
};

// ─── AUTO: on enrollment ────────────────────────────────────────────────────

/**
 * Give a newly enrolled learner one random ACTIVE variant for every slot of
 * the course. Safe to call from any enrollment code path, any number of
 * times: existing assignments are never touched.
 *
 * Never throws — paper assignment must not make an enrollment fail. Problems
 * are logged; any slot that could not be assigned now is picked up lazily
 * the first time the learner opens it (or via the admin bulk action).
 *
 * (Named per spec; this LMS has no Enrollment document, so the "enrollment"
 * is identified by learner + course.)
 */
export const assignRandomPapersToEnrollment = async ({
  studentId,
  courseId,
  actorUser = null,
  source = "enrollment",
}) => {
  const summary = {
    assigned: 0,
    alreadyAssigned: 0,
    skippedNoFiles: [],
    errors: 0,
  };
  try {
    if (!isObjectId(studentId) || !isObjectId(courseId)) {
      console.warn("[papers] assignRandomPapersToEnrollment: invalid ids", {
        studentId: idStr(studentId),
        courseId: idStr(courseId),
      });
      return summary;
    }

    const slots = await Assignment.find({
      courseId,
      status: { $ne: "archived" },
    })
      .select(SLOT_FIELDS)
      .lean();
    if (!slots.length) return summary;

    const existing = await PaperAssignment.find({
      studentId,
      assignmentId: { $in: slots.map((s) => s._id) },
    })
      .select("assignmentId")
      .lean();
    const has = new Set(existing.map((e) => idStr(e.assignmentId)));

    // An admin enrolling a learner is still an automatic draw; record who
    // triggered it but keep the method "auto".
    const actor = actorUser?._id
      ? { userId: actorUser._id, label: "admin" }
      : SYSTEM_ACTOR;

    for (const slot of slots) {
      if (has.has(idStr(slot._id))) {
        summary.alreadyAssigned += 1;
        continue;
      }
      try {
        slot.files = await ensureLegacyFileMigrated(slot);
        const counts =
          strategyFor(slot) === "balanced-random"
            ? await countsForSlot(slot._id)
            : new Map();
        const file = pickSlotFile(slot, { counts });
        if (!file) {
          summary.skippedNoFiles.push(slot.title || idStr(slot._id));
          continue;
        }
        const { created } = await createAssignmentIfMissing({
          slot,
          studentId,
          file,
          method: "auto",
          actor,
          source,
        });
        if (created) summary.assigned += 1;
        else summary.alreadyAssigned += 1;
      } catch (err) {
        summary.errors += 1;
        console.error(
          `[papers] could not assign slot ${idStr(slot._id)} to learner ${idStr(studentId)}:`,
          err.message,
        );
      }
    }

    if (summary.skippedNoFiles.length) {
      console.warn(
        `[papers] learner ${idStr(studentId)} / course ${idStr(courseId)}: ` +
          `${summary.skippedNoFiles.length} slot(s) have no active paper file and were skipped: ` +
          summary.skippedNoFiles.slice(0, 10).join(", "),
      );
    }
  } catch (err) {
    summary.errors += 1;
    console.error(
      "[papers] assignRandomPapersToEnrollment failed:",
      err.message,
    );
  }
  return summary;
};

// ─── LEARNER: resolution & views ────────────────────────────────────────────

/**
 * The learner's paper for one slot. Assigns one lazily (method "auto",
 * source "lazy") when the learner has none but the slot has active files —
 * e.g. variants uploaded after the learner enrolled.
 * The caller must already have verified the learner may access the slot.
 */
export const resolveLearnerPaper = async (
  slot,
  studentId,
  { allowLazy = true } = {},
) => {
  let pa = await PaperAssignment.findOne({
    studentId,
    assignmentId: slot._id,
  }).lean();

  if (!pa && allowLazy) {
    const counts =
      strategyFor(slot) === "balanced-random"
        ? await countsForSlot(slot._id)
        : new Map();
    const file = pickSlotFile(slot, { counts });
    if (file) {
      ({ doc: pa } = await createAssignmentIfMissing({
        slot,
        studentId,
        file,
        method: "auto",
        source: "lazy",
      }));
    }
  }
  if (!pa) return { assignment: null, file: null };
  // Deactivated / soft-deleted variants stay accessible to learners who have them.
  return { assignment: pa, file: findFile(slot, pa.fileId) };
};

const learnerFileView = (file) =>
  file
    ? {
        fileId: file._id,
        url: file.url,
        originalName: file.originalName,
        // Display label of the learner's OWN paper (e.g. "Paper 2").
        label: file.label || "",
        size: file.size || 0,
        mimeType: file.mimeType || "application/pdf",
      }
    : null;

/**
 * Turn Assignment docs into learner-safe objects:
 *   - `files` (all variants) is removed,
 *   - `file` becomes the learner's OWN assigned variant (or null),
 *   - `paperStatus` explains the state for the UI:
 *       "assigned"     — learner has a paper
 *       "unavailable"  — the slot has files, but none can be assigned now
 *       "none"         — the slot has no paper file at all
 * Lazy-assigns where needed. Callers must only pass slots the learner may see.
 */
export const applyLearnerPaperView = async (assignments, studentId) => {
  const list = (assignments || []).map((a) =>
    typeof a?.toObject === "function"
      ? a.toObject({ virtuals: true })
      : { ...a },
  );
  if (!list.length) return list;

  // Normalise legacy slots first (pins enrolled learners to the legacy file).
  for (const a of list) {
    if (!(a.files || []).length && a.file?.url) {
      a.files = await ensureLegacyFileMigrated(a);
    }
  }

  const pas = await PaperAssignment.find({
    studentId,
    assignmentId: { $in: list.map((a) => a._id) },
  }).lean();
  const byAssignment = new Map(pas.map((p) => [idStr(p.assignmentId), p]));

  for (const a of list) {
    const files = a.files || [];
    let file = null;

    if (files.length) {
      const pa = byAssignment.get(idStr(a._id));
      if (pa) {
        file = findFile(a, pa.fileId);
      } else if (files.some((f) => isSelectableIn(files, f))) {
        try {
          ({ file } = await resolveLearnerPaper(a, studentId));
        } catch (err) {
          console.error(
            `[papers] lazy assign failed for slot ${idStr(a._id)}:`,
            err.message,
          );
        }
      }
      a.paperStatus = file ? "assigned" : "unavailable";
    } else {
      a.paperStatus = "none";
    }

    if (file) {
      const pa = byAssignment.get(idStr(a._id));
      // Show the CURRENT totals of the learner's own variant (grading also
      // uses the current key); fall back to the version pinned at assignment.
      // Single-file papers use their current setup whatever its status.
      const currentId = file.gradingStatus === "ready" || isSingleFileList(files) ? file.gradingVersionId : null;
      const revisionId = currentId || pa?.gradingVersionId;
      if (revisionId) {
        const revision = await Version.findOne({ _id: revisionId, assignmentId: a._id, variantId: file._id }).select("material.scheme.totalMarks material.scheme.passingMarks").lean();
        if (revision?.material?.scheme) { a.totalMarks = revision.material.scheme.totalMarks; a.passingMarks = revision.material.scheme.passingMarks; }
      }
    }
    a.file = learnerFileView(file);
    delete a.files;
    delete a.answerKey;
    delete a.gradingPrompt;
  }
  return list;
};

/** Strip variant data from an Assignment for learners (single doc). */
export const applyLearnerPaperViewOne = async (assignment, studentId) =>
  (await applyLearnerPaperView([assignment], studentId))[0];

const assertLearnerMayAccess = async (slot, studentId) => {
  if (!slot.isPublished)
    throw new ApiError(404, "Assessment / assignment not found");
  const student = await User.findById(studentId)
    .select("enrolledCourses")
    .lean();
  const enrolled = (student?.enrolledCourses || []).some((c) =>
    sameId(c, slot.courseId),
  );
  if (!enrolled) throw new ApiError(403, "You are not enrolled in this course");
};

/**
 * GET /api/paper-assignments/my/:assignmentId
 * Learner download info for THEIR assigned paper only (same pattern as
 * documentController.downloadDocument: authorise, then return url+filename).
 */
export const getMyPaperService = async (assignmentId, user) => {
  const slot = await loadSlot(assignmentId);
  await assertLearnerMayAccess(slot, user._id);

  if (!(slot.files || []).length) {
    return { status: "none", file: null };
  }
  const { file } = await resolveLearnerPaper(slot, user._id);
  if (!file) return { status: "unavailable", file: null };

  return {
    status: "assigned",
    file: {
      fileId: file._id,
      filename: file.originalName,
      label: file.label || "",
      mimeType: file.mimeType || "application/pdf",
      size: file.size || 0,
      url: file.url,
    },
  };
};

/**
 * Snapshot stored on a Submission so it stays linked to the paper the
 * learner answered. Returns null when the slot has no paper.
 */
export const getPaperSnapshotForSubmission = async (
  assignmentId,
  studentId,
  { allowLazy = true } = {},
) => {
  try {
    const slot = await loadSlot(assignmentId);
    if (!(slot.files || []).length) return null;
    const { file, assignment } = await resolveLearnerPaper(slot, studentId, { allowLazy });
    if (!file && allowLazy) throw new ApiError(409, "No ready paper is assigned to this learner");
    return file ? { fileId: file._id, originalName: file.originalName, url: file.url, gradingVersionId: assignment?.gradingVersionId || (file.gradingStatus === "ready" ? file.gradingVersionId : null) } : null;
  } catch (err) {
    console.error("[papers] paper snapshot failed:", err.message);
    if (allowLazy) throw err;
    return null;
  }
};

// ─── ADMIN: files of a slot ──────────────────────────────────────────────────

const LIMITS = () => ({
  maxFiles: PAPER_MAX_FILES_PER_SLOT,
  maxFileMb: PAPER_MAX_FILE_MB,
  strategy: PAPER_ASSIGNMENT_STRATEGY,
  accept: ["application/pdf"],
});

const slotSummary = (slot) => ({
  _id: slot._id,
  title: slot.title,
  courseId: slot.courseId,
  assessmentType: slot.assessmentType,
  kind: slotKindOf(slot.assessmentType),
  status: slot.status,
});

export const listSlotFilesService = async (assignmentId, user) => {
  const slot = await loadSlotForStaff(assignmentId, user);
  const singleFile = isSingleFileSlot(slot);
  const counts = await countsForSlot(slot._id);
  // Key presence / grading mode per file (admin + tutor listing — the key
  // and prompt TEXT are never included).
  const versionIds = (slot.files || []).map((f) => f.gradingVersionId).filter(Boolean);
  const [versions, secrets] = await Promise.all([
    versionIds.length ? Version.find({ _id: { $in: versionIds } }).lean() : [],
    Assignment.findById(slot._id).select("+answerKey +gradingPrompt").lean(),
  ]);
  const materialOf = (f) => versions.find((v) => sameId(v._id, f.gradingVersionId))?.material || null;
  const planSlot = { ...secrets, files: slot.files };
  const rows = await Submission.aggregate([{ $match: { assignmentId: slot._id } }, { $group: { _id: { $ifNull: ["$variantId", "$paperFile.fileId"] }, submissions: { $sum: 1 }, averageScore: { $avg: "$totalScore" }, passes: { $sum: { $cond: [{ $eq: ["$passFail", "pass"] }, 1, 0] } }, decided: { $sum: { $cond: [{ $in: ["$passFail", ["pass", "fail"]] }, 1, 0] } } } }]);
  const stats = new Map(rows.map(r => [String(r._id), r]));
  const files = (slot.files || []).map((f) => ({
    _id: f._id,
    originalName: f.originalName,
    url: f.url,
    size: f.size || 0,
    mimeType: f.mimeType,
    isActive: f.isActive === true,
    gradingStatus: f.gradingStatus || "draft",
    gradingVersionId: f.gradingVersionId || null,
    // Any non-empty (free-text) key counts (key text is never included here).
    hasAnswerKey: hasAnswerKey(materialOf(f)),
    keyFormat: isSimpleMaterial(materialOf(f)) ? materialOf(f).keyFormat || null : materialOf(f) ? "legacy" : null,
    // "ai" | "manual" (single-file, no key / prompt) | "awaiting" (multi, no key)
    gradingMode: f.isDeleted ? null : gradingPlan(planSlot, materialOf(f)).mode,
    label: f.label || "",
    answerKeyCount: f.answerKeyCount || 0,
    isDeleted: !!f.isDeleted,
    deletedAt: f.deletedAt || null,
    isLegacy: !!f.isLegacy,
    uploadedAt: f.uploadedAt,
    state: fileState(f, slot.files),
    assignedCount: counts.get(idStr(f._id)) || 0,
    submissions: stats.get(String(f._id))?.submissions || 0,
    averageScore: stats.get(String(f._id))?.averageScore ?? null,
    passRate: stats.get(String(f._id))?.decided ? 100 * stats.get(String(f._id)).passes / stats.get(String(f._id)).decided : null,
  }));

  return {
    slot: { ...slotSummary(slot), singleFile },
    // single-file: the one file goes to every learner; Active / readiness N/A
    singleFile,
    mode: singleFile ? "single" : "multi",
    files,
    limits: LIMITS(),
    stats: {
      unreadyActive: singleFile ? 0 : files.filter(f => f.isActive && !f.isDeleted && f.gradingStatus !== "ready").length,
      total: files.filter((f) => !f.isDeleted).length,
      active: files.filter((f) => f.state === "active").length,
      assignedLearners: [...counts.values()].reduce((a, b) => a + b, 0),
    },
  };
};

const validatePdfUpload = (file) => {
  const name = file?.originalname || "file";
  if (!file?.buffer?.length) throw new ApiError(400, `"${name}" is empty`);
  if (!/\.pdf$/i.test(name) || file.mimetype !== "application/pdf") {
    throw new ApiError(
      400,
      `"${name}" is not a PDF. Only PDF files are allowed.`,
    );
  }
  if (file.size > PAPER_MAX_FILE_MB * 1024 * 1024) {
    throw new ApiError(413, `"${name}" is larger than ${PAPER_MAX_FILE_MB} MB`);
  }
  // Content check — the MIME type and extension are client-controlled.
  if (!file.buffer.subarray(0, 1024).toString("latin1").includes("%PDF-")) {
    throw new ApiError(400, `"${name}" is not a valid PDF document`);
  }
};

/**
 * Upload one or more PDF variants and append them to the slot.
 * All-or-nothing: if any upload (or the final DB write) fails, every file
 * already sent to Cloudinary in this request is deleted again.
 */
export const addSlotFiles = async (slot, uploadedFiles, user) => {
  const incoming = (uploadedFiles || []).filter(Boolean);
  if (!incoming.length)
    throw new ApiError(400, "Select at least one PDF file to upload");

  incoming.forEach(validatePdfUpload);

  const current = nonDeletedCount(slot);
  if (current + incoming.length > PAPER_MAX_FILES_PER_SLOT) {
    throw new ApiError(
      400,
      `A slot can hold at most ${PAPER_MAX_FILES_PER_SLOT} files. ` +
        `It already has ${current}, so you can add ${Math.max(PAPER_MAX_FILES_PER_SLOT - current, 0)} more.`,
    );
  }

  const uploaded = [];
  const rollback = async () => {
    await Promise.all(
      uploaded.map((u) => deletePdfFromCloudinary(u.public_id)),
    );
  };

  try {
    for (const f of incoming) {
      const originalName = sanitizeFilename(f.originalname, {
        fallback: "paper.pdf",
      });
      const finalName = /\.pdf$/i.test(originalName)
        ? originalName
        : `${originalName}.pdf`;
      // Random, unguessable storage name — never derived from the filename.
      const publicId = `${crypto.randomBytes(16).toString("hex")}.pdf`;
      const result = await uploadPdfToCloudinary(
        f.buffer,
        finalName,
        PAPER_CLOUDINARY_FOLDER,
        { publicId },
      );
      uploaded.push({
        _id: new mongoose.Types.ObjectId(),
        url: result.url,
        public_id: result.public_id,
        originalName: finalName,
        mimeType: "application/pdf",
        size: f.size || f.buffer.length,
        isActive: false,
        gradingStatus: "draft",
        isDeleted: false,
        isLegacy: false,
        uploadedBy: user?._id || null,
        uploadedAt: new Date(),
      });
    }
  } catch (err) {
    await rollback();
    if (err instanceof ApiError) throw err;
    throw new ApiError(
      502,
      `Upload to storage failed${err?.message ? `: ${err.message}` : ""}. No files were added.`,
    );
  }

  // Guarded append: re-checks the limit atomically so two concurrent uploads
  // cannot push the slot past PAPER_MAX_FILES_PER_SLOT.
  let res;
  try {
    res = await Assignment.updateOne(
      {
        _id: slot._id,
        $expr: {
          $lte: [
            {
              $size: {
                $filter: {
                  input: { $ifNull: ["$files", []] },
                  cond: { $ne: ["$$this.isDeleted", true] },
                },
              },
            },
            PAPER_MAX_FILES_PER_SLOT - uploaded.length,
          ],
        },
      },
      { $push: { files: { $each: uploaded } } },
    );
  } catch (err) {
    await rollback();
    throw err;
  }
  if (res.matchedCount === 0) {
    await rollback();
    throw new ApiError(
      409,
      `The file limit (${PAPER_MAX_FILES_PER_SLOT}) was reached by another upload. Refresh and try again.`,
    );
  }

  await syncLegacyFileMirror(slot._id);
  return uploaded;
};

export const uploadSlotFilesService = async (
  assignmentId,
  uploadedFiles,
  user,
) => {
  // loadSlotForStaff normalises a legacy file FIRST (pinning existing
  // learners to it) so adding variants never changes anyone's current paper.
  const slot = await loadSlotForStaff(assignmentId, user);
  const added = await addSlotFiles(slot, uploadedFiles, user);

  await auditService.log({
    action: "PAPER_FILES_UPLOADED",
    entity: "Assignment",
    entityId: slot._id,
    performedBy: user._id,
    details: `Uploaded ${added.length} paper file(s) to "${slot.title}": ${added
      .map((f) => f.originalName)
      .join(", ")}`,
  });

  return listSlotFilesService(assignmentId, user);
};

export const setSlotFileActiveService = async (
  assignmentId,
  fileId,
  isActive,
  user,
) => {
  assertObjectId(fileId, "file ID");
  if (typeof isActive !== "boolean") {
    throw new ApiError(400, "isActive must be true or false");
  }
  const slot = await loadSlotForStaff(assignmentId, user);
  const file = findFile(slot, fileId);
  if (!file) throw new ApiError(404, "File not found in this slot");
  if (file.isDeleted)
    throw new ApiError(400, "A deleted file cannot be re-activated");

  // Activation rule (multi-variant): a variant is eligible for random
  // assignment only when it has a PDF and a non-empty answer key, so every
  // learner who gets it can be graded. Prompt and totals are optional. (On a
  // single-file assignment the flag is stored but has no effect.)
  if (isActive) {
    const version = file.gradingVersionId
      ? await Version.findOne({ _id: file.gradingVersionId, assignmentId: slot._id, variantId: file._id }).lean()
      : null;
    if (!version || !canActivateVariant(file, version.material, slot)) {
      const missing = variantReadiness(file, version?.material, slot).missing;
      throw new ApiError(409, `"${file.label || file.originalName}" can't be activated yet — missing: ${missing.length ? missing.join(", ") : "answer key"}. Add it in the assignment's Variants section (or "Answer Key"), save, then activate.`);
    }
  }
  // A key saved before the rules were relaxed may still be marked "draft":
  // it is promoted to "ready" in the same guarded update.
  const updated = await Assignment.updateOne(
    { _id: slot._id, files: { $elemMatch: { _id: file._id, isDeleted: { $ne: true }, ...(isActive ? { gradingVersionId: file.gradingVersionId } : {}) } } },
    { $set: { "files.$.isActive": isActive, ...(isActive ? { "files.$.gradingStatus": "ready" } : {}) } },
  );
  if (!updated.matchedCount) throw new ApiError(409, "Variant changed; refresh first");
  await syncLegacyFileMirror(slot._id);

  await auditService.log({
    action: isActive ? "PAPER_FILE_ACTIVATED" : "PAPER_FILE_DEACTIVATED",
    entity: "Assignment",
    entityId: slot._id,
    performedBy: user._id,
    details: `${isActive ? "Activated" : "Deactivated"} "${file.originalName}" in "${slot.title}"`,
  });

  const result = await listSlotFilesService(assignmentId, user);
  if (!isActive && result.stats.active === 0 && !result.singleFile) {
    result.warning =
      "This slot now has no active files. New learners will not get a paper until you activate or upload one.";
  }
  return result;
};

/**
 * Delete a variant.
 *   - Still assigned to learners, or referenced by a submission → SOFT delete:
 *     hidden from new assignments, file kept in storage, learners keep access.
 *   - Not referenced anywhere → HARD delete (array item + storage file).
 */
export const deleteSlotFileService = async (assignmentId, fileId, user) => {
  assertObjectId(fileId, "file ID");
  const slot = await loadSlotForStaff(assignmentId, user);
  const file = findFile(slot, fileId);
  if (!file) throw new ApiError(404, "File not found in this slot");

  // Deactivate first so no new assignment can pick it while we decide.
  await Assignment.updateOne(
    { _id: slot._id, "files._id": file._id },
    { $set: { "files.$.isActive": false } },
  );

  const [assignedCount, submissionRefs] = await Promise.all([
    PaperAssignment.countDocuments({
      assignmentId: slot._id,
      fileId: file._id,
    }),
    Submission.countDocuments({ "paperFile.fileId": file._id }),
  ]);

  const mode = "soft";
  await Assignment.updateOne({ _id: slot._id, "files._id": file._id }, { $set: {
    "files.$.isActive": false, "files.$.isDeleted": true, "files.$.gradingStatus": "archived",
    "files.$.deletedAt": new Date(), "files.$.deletedBy": user._id,
  } });
  await syncLegacyFileMirror(slot._id);

  await auditService.log({
    action: mode === "soft" ? "PAPER_FILE_SOFT_DELETED" : "PAPER_FILE_DELETED",
    entity: "Assignment",
    entityId: slot._id,
    performedBy: user._id,
    details:
      `Deleted "${file.originalName}" from "${slot.title}"` +
      (mode === "soft"
        ? ` (soft — kept for ${assignedCount} assigned learner(s) / ${submissionRefs} submission(s))`
        : ""),
  });

  const result = await listSlotFilesService(assignmentId, user);
  result.deleted = { fileId: file._id, mode, assignedCount, submissionRefs };
  return result;
};

// ─── ADMIN: learners of a slot ───────────────────────────────────────────────

const clampInt = (value, fallback, min, max) => {
  const n = Number.parseInt(value, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(Math.max(n, min), max);
};

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const assignmentView = (pa, slot) => {
  if (!pa) return null;
  const f = findFile(slot, pa.fileId);
  return {
    _id: pa._id,
    fileId: pa.fileId,
    fileName: f?.originalName || pa.fileName,
    fileState: fileState(f, slot?.files),
    method: pa.method,
    assignedAt: pa.assignedAt,
    assignedByLabel: pa.assignedByLabel,
    changes: Math.max((pa.history || []).length - 1, 0),
  };
};

export const listSlotLearnersService = async (
  assignmentId,
  { search, filter = "all", page, limit } = {},
  user,
) => {
  const slot = await loadSlotForStaff(assignmentId, user);
  const p = clampInt(page, 1, 1, 100000);
  const l = clampInt(limit, 25, 1, 100);

  const baseFilter = { role: "student", enrolledCourses: slot.courseId };
  const assignedIds = await PaperAssignment.distinct("studentId", {
    assignmentId: slot._id,
  });

  const q = { ...baseFilter };
  if (filter === "assigned") q._id = { $in: assignedIds };
  else if (filter === "unassigned") q._id = { $nin: assignedIds };

  const term = typeof search === "string" ? search.trim().slice(0, 100) : "";
  if (term) {
    const rx = new RegExp(escapeRegex(term), "i");
    q.$or = [{ name: rx }, { firstName: rx }, { lastName: rx }, { email: rx }];
  }

  const [total, enrolledTotal, students] = await Promise.all([
    User.countDocuments(q),
    User.countDocuments(baseFilter),
    User.find(q)
      .select("name firstName middleName lastName email")
      .sort({ name: 1, _id: 1 })
      .skip((p - 1) * l)
      .limit(l)
      .lean(),
  ]);

  const ids = students.map((s) => s._id);
  const [pas, subs] = await Promise.all([
    PaperAssignment.find({
      assignmentId: slot._id,
      studentId: { $in: ids },
    }).lean(),
    Submission.find({ assignmentId: slot._id, studentId: { $in: ids } })
      .select("studentId status createdAt paperFile")
      .lean(),
  ]);
  const paBy = new Map(pas.map((x) => [idStr(x.studentId), x]));
  const subBy = new Map(subs.map((x) => [idStr(x.studentId), x]));

  // Count only assignments of learners still enrolled.
  const enrolledAssigned = await User.countDocuments({
    ...baseFilter,
    _id: { $in: assignedIds },
  });

  return {
    slot: { ...slotSummary(slot), singleFile: isSingleFileSlot(slot) },
    files: (slot.files || []).map((f) => ({
      _id: f._id,
      originalName: f.originalName,
      state: fileState(f, slot.files),
    })),
    learners: students.map((s) => {
      const sub = subBy.get(idStr(s._id));
      return {
        student: { _id: s._id, name: studentLabel(s), email: s.email },
        assignment: assignmentView(paBy.get(idStr(s._id)), slot),
        submission: sub
          ? {
              _id: sub._id,
              status: sub.status,
              submittedAt: sub.createdAt,
              paperFileId: sub.paperFile?.fileId || null,
            }
          : null,
      };
    }),
    total,
    page: p,
    limit: l,
    totalPages: Math.max(Math.ceil(total / l), 1),
    summary: {
      enrolled: enrolledTotal,
      assigned: enrolledAssigned,
      unassigned: Math.max(enrolledTotal - enrolledAssigned, 0),
    },
  };
};

// ─── ADMIN: change a learner's paper ────────────────────────────────────────

const loadEnrolledStudent = async (studentId, slot) => {
  assertObjectId(studentId, "learner ID");
  const student = await User.findById(studentId)
    .select("role enrolledCourses name firstName lastName email")
    .lean();
  if (!student || student.role !== "student")
    throw new ApiError(404, "Learner not found");
  const enrolled = (student.enrolledCourses || []).some((c) =>
    sameId(c, slot.courseId),
  );
  if (!enrolled) {
    throw new ApiError(
      400,
      "This learner is not enrolled in the course this slot belongs to",
    );
  }
  return student;
};

/**
 * Reassignment safety rule (applies to manual, re-randomize and bulk):
 *   If the learner has ALREADY submitted for this slot the change is BLOCKED
 *   (HTTP 409) unless the admin explicitly confirms with `force: true`.
 *   Even when forced, the existing submission is NOT modified or deleted —
 *   it keeps its `paperFile` snapshot of the paper it was written against,
 *   so marking stays correct. The audit entry records forced + hadSubmission.
 *   If the learner must answer the new paper, the admin should request a
 *   resubmission (or delete the submission) from Submissions.
 */
const changeLearnerPaper = async ({
  slot,
  studentId,
  targetFile,
  method,
  actor,
  force = false,
  source = "",
}) => {
  let current = await PaperAssignment.findOne({
    studentId,
    assignmentId: slot._id,
  }).lean();

  if (!current) {
    // First assignment — not a REassignment, so a submission never blocks it.
    const { doc, created } = await createAssignmentIfMissing({
      slot,
      studentId,
      file: targetFile,
      method,
      actor,
      source,
    });
    if (created) return { changed: true, doc, previous: null };
    current = doc; // created concurrently — fall through to a normal change
  }

  if (sameId(current.fileId, targetFile._id)) {
    return { changed: false, doc: current, previous: current };
  }

  const hadSubmission = !!(await Submission.exists({
    assignmentId: slot._id,
    studentId,
  }));
  if (hadSubmission && !force) {
    throw new ApiError(
      409,
      "This learner has already submitted this assessment/assignment. Reassigning is blocked " +
        "by default — confirm with force to proceed. The existing submission will stay linked " +
        "to the paper it was written against.",
    );
  }

  const entry = buildHistoryEntry({
    previous: current,
    file: targetFile,
    actor,
    method,
    source,
    forced: force && hadSubmission,
    hadSubmission,
  });

  // Optimistic concurrency: only apply if nobody changed it since we read it.
  const doc = await PaperAssignment.findOneAndUpdate(
    { _id: current._id, fileId: current.fileId },
    {
      $set: {
        fileId: targetFile._id,
        gradingVersionId: targetFile.gradingVersionId || null,
        fileName: targetFile.originalName || "",
        assignedAt: new Date(),
        assignedBy: actor.userId || null,
        assignedByLabel: actor.label,
        method,
      },
      $push: { history: entry },
    },
    { new: true, lean: true },
  );
  if (!doc) {
    throw new ApiError(
      412,
      "This learner's paper was changed by someone else. Refresh and try again.",
    );
  }
  return { changed: true, doc, previous: current };
};

const auditChange = async ({ slot, student, user, result, method }) => {
  if (!result.changed) return;
  await auditService.log({
    action:
      method === "rerandomize" ? "PAPER_REASSIGNED_RANDOM" : "PAPER_REASSIGNED",
    entity: "PaperAssignment",
    entityId: result.doc?._id || null,
    performedBy: user._id,
    details: `${studentLabel(student)} — "${slot.title}": ${
      result.previous?.fileName || "(none)"
    } → ${result.doc?.fileName}`,
  });
};

export const manualAssignService = async (
  assignmentId,
  { studentId, fileId, force },
  user,
) => {
  assertObjectId(fileId, "file ID");
  const slot = await loadSlotForStaff(assignmentId, user);
  const student = await loadEnrolledStudent(studentId, slot);

  const file = findFile(slot, fileId);
  if (!file) throw new ApiError(404, "File not found in this slot");
  if (!isSelectableIn(slot.files, file)) {
    throw new ApiError(
      400,
      "Only active files can be assigned. Activate the file first.",
    );
  }

  const result = await changeLearnerPaper({
    slot,
    studentId: student._id,
    targetFile: file,
    method: "manual",
    actor: actorFromUser(user),
    force: force === true || force === "true",
    source: "admin",
  });
  await auditChange({ slot, student, user, result, method: "manual" });
  return {
    changed: result.changed,
    assignment: assignmentView(result.doc, slot),
  };
};

export const rerandomizeService = async (
  assignmentId,
  { studentId, force },
  user,
) => {
  const slot = await loadSlotForStaff(assignmentId, user);
  const student = await loadEnrolledStudent(studentId, slot);

  if (!(slot.files || []).some((f) => isSelectableIn(slot.files, f))) {
    throw new ApiError(400, "This slot has no active files to pick from");
  }
  const current = await PaperAssignment.findOne({
    studentId: student._id,
    assignmentId: slot._id,
  })
    .select("fileId")
    .lean();
  const counts =
    strategyFor(slot) === "balanced-random"
      ? await countsForSlot(slot._id)
      : new Map();
  const file = pickSlotFile(slot, { counts, excludeFileId: current?.fileId });

  const result = await changeLearnerPaper({
    slot,
    studentId: student._id,
    targetFile: file,
    method: "rerandomize",
    actor: actorFromUser(user),
    force: force === true || force === "true",
    source: "admin",
  });
  await auditChange({ slot, student, user, result, method: "rerandomize" });
  return {
    changed: result.changed,
    assignment: assignmentView(result.doc, slot),
    ...(result.changed
      ? {}
      : {
          message:
            "Only one active file is available, so the paper stays the same.",
        }),
  };
};

/**
 * Bulk actions for a slot.
 *   mode "random"     — selected learners: assign if missing, otherwise
 *                       re-randomize (excluding their current file)
 *   mode "specific"   — selected learners: assign `fileId`
 *   mode "unassigned" — learners with NO paper yet (selected ones, or every
 *                       enrolled learner when none are selected). Never
 *                       touches existing assignments.
 */
export const bulkAssignService = async (
  assignmentId,
  { mode, studentIds, fileId, force },
  user,
) => {
  if (!["random", "specific", "unassigned"].includes(mode)) {
    throw new ApiError(
      400,
      'mode must be "random", "specific" or "unassigned"',
    );
  }
  const slot = await loadSlotForStaff(assignmentId, user);
  const forced = force === true || force === "true";
  const actor = actorFromUser(user);

  let ids = Array.isArray(studentIds)
    ? [...new Set(studentIds.map(idStr))]
    : [];
  if (ids.some((id) => !isObjectId(id)))
    throw new ApiError(400, "Invalid learner ID in selection");

  if (mode !== "unassigned" && !ids.length) {
    throw new ApiError(400, "Select at least one learner");
  }
  if (mode === "unassigned" && !ids.length) {
    const enrolled = await User.find({
      role: "student",
      enrolledCourses: slot.courseId,
    })
      .select("_id")
      .lean();
    ids = enrolled.map((u) => idStr(u._id));
  }
  if (ids.length > PAPER_BULK_MAX_LEARNERS) {
    throw new ApiError(
      400,
      `At most ${PAPER_BULK_MAX_LEARNERS} learners per bulk action`,
    );
  }

  let specificFile = null;
  if (mode === "specific") {
    assertObjectId(fileId, "file ID");
    specificFile = findFile(slot, fileId);
    if (!specificFile) throw new ApiError(404, "File not found in this slot");
    if (!isSelectableIn(slot.files, specificFile))
      throw new ApiError(400, "Only active files can be assigned");
  } else if (!(slot.files || []).some((f) => isSelectableIn(slot.files, f))) {
    throw new ApiError(400, "This slot has no active files to pick from");
  }

  // Only learners actually enrolled in the course are eligible.
  const eligible = await User.find({
    _id: { $in: ids },
    role: "student",
    enrolledCourses: slot.courseId,
  })
    .select("_id name firstName lastName email")
    .lean();
  const eligibleById = new Map(eligible.map((s) => [idStr(s._id), s]));

  const existing = await PaperAssignment.find({
    assignmentId: slot._id,
    studentId: { $in: ids },
  })
    .select("studentId fileId")
    .lean();
  const currentBy = new Map(existing.map((e) => [idStr(e.studentId), e]));

  // Counts kept up to date in memory so "balanced-random" stays balanced
  // across the whole batch.
  const counts = await countsForSlot(slot._id);
  const bump = (from, to) => {
    if (from)
      counts.set(idStr(from), Math.max((counts.get(idStr(from)) || 1) - 1, 0));
    counts.set(idStr(to), (counts.get(idStr(to)) || 0) + 1);
  };

  const result = { updated: [], unchanged: [], skipped: [] };

  for (const id of ids) {
    const student = eligibleById.get(id);
    if (!student) {
      result.skipped.push({
        studentId: id,
        reason: "Not enrolled in this course",
      });
      continue;
    }
    const current = currentBy.get(id);
    if (mode === "unassigned" && current) {
      result.unchanged.push({ studentId: id, reason: "Already has a paper" });
      continue;
    }

    const target =
      mode === "specific"
        ? specificFile
        : pickSlotFile(slot, { counts, excludeFileId: current?.fileId });

    const method =
      mode === "specific" ? "manual" : current ? "rerandomize" : "auto";

    try {
      const r = await changeLearnerPaper({
        slot,
        studentId: student._id,
        targetFile: target,
        method,
        actor,
        force: forced,
        source: "bulk",
      });
      if (r.changed) {
        bump(r.previous?.fileId, target._id);
        result.updated.push({
          studentId: id,
          name: studentLabel(student),
          fileName: target.originalName,
        });
      } else {
        result.unchanged.push({
          studentId: id,
          reason: "Already has this file",
        });
      }
    } catch (err) {
      result.skipped.push({
        studentId: id,
        name: studentLabel(student),
        reason:
          err.statusCode === 409
            ? "Already submitted (use force to override)"
            : err.message || "Failed",
      });
    }
  }

  await auditService.log({
    action: "PAPER_BULK_ASSIGN",
    entity: "Assignment",
    entityId: slot._id,
    performedBy: user._id,
    details: `Bulk "${mode}" on "${slot.title}": ${result.updated.length} updated, ${result.unchanged.length} unchanged, ${result.skipped.length} skipped${forced ? " (forced)" : ""}`,
  });

  return result;
};

export const getAssignmentHistoryService = async (
  assignmentId,
  studentId,
  user,
) => {
  const slot = await loadSlotForStaff(assignmentId, user);
  assertObjectId(studentId, "learner ID");
  const pa = await PaperAssignment.findOne({
    assignmentId: slot._id,
    studentId,
  })
    .populate("history.assignedBy", "name email")
    .lean();
  if (!pa) return { current: null, history: [] };
  return {
    current: assignmentView(pa, slot),
    history: [...(pa.history || [])].reverse().map((h) => ({
      _id: h._id,
      at: h.at,
      method: h.method,
      source: h.source,
      previousFileName: h.previousFileName,
      newFileName: h.newFileName,
      assignedBy: h.assignedBy
        ? {
            _id: h.assignedBy._id,
            name: h.assignedBy.name,
            email: h.assignedBy.email,
          }
        : null,
      assignedByLabel: h.assignedByLabel,
      forced: h.forced,
      hadSubmission: h.hadSubmission,
    })),
  };
};

// ─── ADMIN: course / learner overviews ──────────────────────────────────────

/** Slots of a course with paper statistics (CourseEnrollments page). */
export const getCourseSlotsSummaryService = async (courseId) => {
  assertObjectId(courseId, "course ID");
  const course = await Course.findById(courseId).select("title").lean();
  if (!course) throw new ApiError(404, "Course not found");

  const slots = await Assignment.find({ courseId, status: { $ne: "archived" } })
    .select(SLOT_FIELDS)
    .sort({ createdAt: 1 })
    .lean();

  const enrolledIds = await User.find({
    role: "student",
    enrolledCourses: courseId,
  })
    .select("_id")
    .lean();
  const enrolledSet = enrolledIds.map((u) => u._id);

  const out = [];
  for (const slot of slots) {
    slot.files = await ensureLegacyFileMigrated(slot);
    const assigned = await PaperAssignment.countDocuments({
      assignmentId: slot._id,
      studentId: { $in: enrolledSet },
    });
    out.push({
      ...slotSummary(slot),
      isPublished: !!slot.isPublished,
      fileCount: (slot.files || []).filter((f) => !f.isDeleted).length,
      activeFileCount: (slot.files || []).filter((f) => isSelectableIn(slot.files, f)).length,
      singleFile: isSingleFileSlot(slot),
      assigned,
      unassigned: Math.max(enrolledSet.length - assigned, 0),
    });
  }
  return { course, enrolled: enrolledSet.length, slots: out };
};

/**
 * One learner's papers across their enrolled courses (LearnerProfile page,
 * CourseEnrollments row). Read-only: does NOT lazily assign, so the admin
 * sees exactly which slots are still unassigned.
 */
export const getLearnerPaperOverviewService = async (
  studentId,
  { courseId } = {},
) => {
  assertObjectId(studentId, "learner ID");
  const student = await User.findById(studentId)
    .select("role enrolledCourses name firstName lastName email")
    .lean();
  if (!student || student.role !== "student")
    throw new ApiError(404, "Learner not found");

  let courseIds = (student.enrolledCourses || []).map(idStr);
  if (courseId) {
    assertObjectId(courseId, "course ID");
    courseIds = courseIds.filter((c) => c === idStr(courseId));
  }
  if (!courseIds.length)
    return {
      student: { _id: student._id, name: studentLabel(student) },
      courses: [],
    };

  const [courses, slots] = await Promise.all([
    Course.find({ _id: { $in: courseIds } })
      .select("title")
      .lean(),
    Assignment.find({
      courseId: { $in: courseIds },
      status: { $ne: "archived" },
    })
      .select(SLOT_FIELDS)
      .sort({ createdAt: 1 })
      .lean(),
  ]);

  for (const slot of slots) {
    if (!(slot.files || []).length && slot.file?.url) {
      slot.files = await ensureLegacyFileMigrated(slot);
    }
  }
  const withPapers = slots.filter((s) => (s.files || []).length > 0);
  const slotIds = withPapers.map((s) => s._id);

  const [pas, subs] = await Promise.all([
    PaperAssignment.find({ studentId, assignmentId: { $in: slotIds } }).lean(),
    Submission.find({ studentId, assignmentId: { $in: slotIds } })
      .select("assignmentId status createdAt paperFile")
      .lean(),
  ]);
  const paBy = new Map(pas.map((p) => [idStr(p.assignmentId), p]));
  const subBy = new Map(subs.map((s) => [idStr(s.assignmentId), s]));

  return {
    student: {
      _id: student._id,
      name: studentLabel(student),
      email: student.email,
    },
    courses: courses.map((c) => ({
      course: { _id: c._id, title: c.title },
      slots: withPapers
        .filter((s) => sameId(s.courseId, c._id))
        .map((s) => {
          const sub = subBy.get(idStr(s._id));
          return {
            ...slotSummary(s),
            files: s.files.map((f) => ({
              _id: f._id,
              originalName: f.originalName,
              url: f.url,
              state: fileState(f, s.files),
            })),
            assignment: assignmentView(paBy.get(idStr(s._id)), s),
            submission: sub
              ? { _id: sub._id, status: sub.status, submittedAt: sub.createdAt }
              : null,
          };
        }),
    })),
  };
};

// ─── cleanup (slot / course deletion) ───────────────────────────────────────

export const cleanupPaperAssignmentsForSlot = async (assignmentId) => {
  try {
    const res = await PaperAssignment.deleteMany({ assignmentId });
    return res.deletedCount || 0;
  } catch (err) {
    console.error("[papers] slot cleanup failed:", err.message);
    return 0;
  }
};

export const cleanupPaperAssignmentsForCourse = async (courseId) => {
  try {
    const res = await PaperAssignment.deleteMany({ courseId });
    return res.deletedCount || 0;
  } catch (err) {
    console.error("[papers] course cleanup failed:", err.message);
    return 0;
  }
};

/** Every storage public_id of a slot (legacy + variants), de-duplicated. */
export const allSlotPublicIds = (slot) => {
  const ids = new Set();
  if (slot?.file?.public_id) ids.add(slot.file.public_id);
  for (const f of slot?.files || []) if (f.public_id) ids.add(f.public_id);
  return [...ids];
};

export { STAFF_ROLES, SYSTEM_ACTOR, isSelectable, isSelectableIn, findFile };

/**
 * Used by the classic assignment create / edit form (single "file" field):
 * the uploaded PDF is APPENDED as a new variant — it no longer replaces (and
 * deletes) the previous file, because learners may be assigned to it.
 */
export const addVariantFromAssignmentForm = async (
  assignmentId,
  file,
  user,
) => {
  const slot = await loadSlot(assignmentId);
  return addSlotFiles(slot, [file], user);
};

export { validatePdfUpload };
