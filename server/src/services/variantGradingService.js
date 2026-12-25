// import mongoose from "mongoose";
// import crypto from "node:crypto";
// import Assignment from "../models/Assignment.js";
// import Submission from "../models/Submission.js";
// import PaperAssignment from "../models/PaperAssignment.js";
// import User from "../models/User.js";
// import Version from "../models/VariantGradingVersion.js";
// import ApiError from "../utils/ApiError.js";
// import auditService from "./auditService.js";
// import { detectAnswerKey, hasKeyText, ANSWER_KEY_MAX_CHARS } from "../utils/answerKeyParser.js";
// import { checkPdf, fetchSubmissionPdf, runVariantGrading, runSimpleGrading, GRADING_LOCK_MS } from "./gradingPromptBuilder.js";
// import { DEFAULT_AI_CHECKING_PROMPT, AI_PROMPT_MAX_CHARS, VARIANT_SAVE_MAX_REQUEST_MB } from "../config/variantGradingDefaults.js";
// import { PAPER_MAX_FILES_PER_SLOT, PAPER_MAX_FILE_MB } from "../config/paperAssignmentConfig.js";

// // ════════════════════════════════════════════════════════════════════════════
// // Per-variant grading material
// // ----------------------------------------------------------------------------
// // Secret material (answer key + AI checking prompt) lives in the immutable
// // VariantGradingVersion collection, which learner routes never read.
// // `Assignment.files[].gradingVersionId` points at each variant's CURRENT
// // version; every save creates a new version, so a grade's snapshot always
// // points at the exact material it used.
// //
// // Material formats:
// //   • "simple" (current) — { format:"simple", keyFormat, answerKeyText,
// //       answerKeyCount, aiPrompt, totalMarks, passMark, aiNotes } + legacy
// //       mirror fields (key / prompt / scheme) so older readers keep working.
// //       The answer key is FREE TEXT (any format); totalMarks/passMark null =
// //       inherit the slot's totalMarks/passingMarks, else "not set".
// //   • legacy (no format) — the earlier complex package. Still gradable; the
// //       migration converts it where possible.
// //
// // Assignment modes (derived from the slot, nothing stored):
// //   • single-file — at most ONE non-deleted file. Everything is optional; the
// //       file goes to every learner (no Active toggle / readiness rule).
// //   • multi-variant — 2+ files. An Active variant needs a PDF + non-empty key.
// //
// // Grading modes (gradingPlan):
// //   • "ai"       — key and/or admin prompt present (single-file) or key
// //                  present (multi-variant). Blank prompt → built-in default.
// //   • "manual"   — single-file with neither key nor prompt: no AI run, the
// //                  submission is "pending manual review".
// //   • "awaiting" — multi-variant paper without a key: "awaiting answer key".
// // ════════════════════════════════════════════════════════════════════════════

// // Kept for backward compatibility (imported by the earlier migration script).
// export const DEFAULT_TOTAL_MARKS = 60;
// export const DEFAULT_PASS_MARK = 36;
// const AI_NOTES_MAX = 2000;
// const TEST_PDF_MAX = 7 * 1024 * 1024; // JSON body limit is 10 MB (base64 ≈ +33%)

// const isAdmin = user => ["admin", "super_admin"].includes(user?.role);
// const admin = user => { if (!isAdmin(user)) throw new ApiError(403, "Administrator access required"); };
// const oid = value => { if (!mongoose.isObjectIdOrHexString(value)) throw new ApiError(400, "Invalid identifier"); };
// const clean = (v, limit = 60000) => { if (typeof v !== "string" || v.length > limit) throw new ApiError(400, "Invalid text or text exceeds limit"); return v.trim(); };
// const fail = message => { throw new ApiError(400, message); };
// const same = (a, b) => String(a || "") === String(b || "");
// const positive = n => (typeof n === "number" && Number.isFinite(n) && n > 0 ? n : null);
// const nonNegative = n => (typeof n === "number" && Number.isFinite(n) && n >= 0 ? n : null);
// const awaitingKey = message => Object.assign(new ApiError(409, `Awaiting answer key: ${message}`), { code: "AWAITING_ANSWER_KEY" });
// export const MANUAL_REVIEW_MESSAGE = "No answer key or AI checking prompt is set for this paper, so it is not AI-graded. Grade it by hand in this review screen.";
// const manualReview = () => Object.assign(new ApiError(409, MANUAL_REVIEW_MESSAGE), { code: "MANUAL_REVIEW" });
// const DEFAULT_PROMPT = "Grade strictly against the answer key and marking scheme; give concise constructive feedback.";
// // Placeholder prompts stored by earlier versions — treated as "no prompt".
// const PLACEHOLDER_PROMPTS = new Set(["built-in", DEFAULT_PROMPT]);

// export const isSimpleMaterial = m => m?.format === "simple";

// /** Slot-level defaults (2nd fallback for totals). */
// export const slotDefaults = slot => ({ totalMarks: positive(slot?.totalMarks), passMark: positive(slot?.passingMarks) });

// // ── assignment mode ─────────────────────────────────────────────────────────

// /** Non-deleted paper files of a slot. */
// export const liveFiles = slot => (slot?.files || []).filter(f => !f.isDeleted);

// /** Single-file assignment: at most one non-deleted file (no variant rules). */
// export const isSingleFileSlot = slot => liveFiles(slot).length <= 1;

// export const ORIGINAL_FILE_LABEL = "Original file";

// /** Display label of a learner's paper ("Original file" on single-file assignments). */
// export const paperLabelFor = (slot, fileId, fallback = null) => {
//   const file = (slot?.files || []).find(f => same(f._id, fileId));
//   if (file && !file.isDeleted && isSingleFileSlot(slot)) return ORIGINAL_FILE_LABEL;
//   return file?.label || file?.originalName || fallback || null;
// };

// // ── legacy package normaliser (legacy endpoint + old migration) ────────────
// export const normalizeMaterial = (slot, input = {}, prior = null) => {
//   if (!input || typeof input !== "object" || Array.isArray(input)) fail("Invalid grading package");
//   const inherit = input.inherit || {};
//   for (const k of ["key", "prompt", "total", "pass"]) if (inherit[k] !== undefined && typeof inherit[k] !== "boolean") fail("Invalid inheritance option");
//   const key = inherit.key ? { text: clean(slot.answerKey || ""), pdf: null, name: null } : {
//     text: clean(input.keyText ?? ""), pdf: input.keepPdf ? prior?.key?.pdf || null : null, name: input.keepPdf ? prior?.key?.name || null : null,
//   };
//   if (input.keyPdf && !inherit.key) {
//     if (typeof input.keyPdf !== "string" || input.keyPdf.length > 2800000) fail("Answer key PDF too large");
//     key.pdf = checkPdf(Buffer.from(input.keyPdf, "base64"), 2 * 1024 * 1024).toString("base64");
//     key.name = clean(input.keyName || "answer-key.pdf", 200).replace(/[^a-zA-Z0-9._ -]/g, "_");
//   }
//   const scheme = input.scheme || {};
//   const totalMarks = inherit.total ? slot.totalMarks : scheme.totalMarks;
//   const passingMarks = inherit.pass ? slot.passingMarks : scheme.passingMarks;
//   for (const n of [totalMarks, passingMarks]) if (n != null && (typeof n !== "number" || !Number.isFinite(n) || n < 0 || n > 100000)) fail("Invalid marking scheme totals");
//   const questions = scheme.questions || [];
//   if (!Array.isArray(questions) || questions.length > 100) fail("Invalid question list");
//   const ids = new Set();
//   const normalized = questions.map(q => {
//     if (!q || typeof q !== "object") fail("Invalid question entry");
//     const id = clean(q.id, 80);
//     if (!id || ids.has(id) || !Number.isFinite(q.marks) || q.marks <= 0) fail("Question IDs must be unique and marks positive");
//     ids.add(id);
//     return { id, marks: q.marks, rubric: clean(q.rubric || "", 4000), modelAnswer: clean(q.modelAnswer || "", 8000) };
//   });
//   const criteria = scheme.criteria || [];
//   if (!Array.isArray(criteria) || criteria.length > 50) fail("Invalid rubric criteria");
//   const normalizedCriteria = criteria.map(c => { if (!c || !Number.isFinite(c.weight) || c.weight <= 0 || c.weight > 100) fail("Invalid rubric weight"); return { criterion: clean(c.criterion, 200), descriptor: clean(c.descriptor, 4000), weight: c.weight }; });
//   if (criteria.length && Math.abs(normalizedCriteria.reduce((s,c) => s+c.weight,0)-100) > 0.000001) fail("Rubric weights must total 100%");
//   return { key, prompt: inherit.prompt ? clean(slot.gradingPrompt || DEFAULT_PROMPT) : clean(input.prompt || ""),
//     scheme: { totalMarks: totalMarks ?? null, passingMarks: passingMarks ?? null, questions: normalized, criteria: normalizedCriteria, rubric: clean(scheme.rubric || "", 12000) },
//     notes: clean(input.notes || "", 12000), commonMistakes: clean(input.commonMistakes || "", 12000),
//     inherit: { key: inherit.key === true, prompt: inherit.prompt === true, total: inherit.total === true, pass: inherit.pass === true } };
// };

// /** Does this material contain an answer key? (Free text: any non-empty text.) */
// export const hasAnswerKey = material => {
//   if (!material) return false;
//   if (isSimpleMaterial(material)) return hasKeyText(material.answerKeyText || "");
//   const s = material.scheme;
//   return !!(material.key?.text || material.key?.pdf || (s?.questions?.length && s.questions.every(q => q.modelAnswer)));
// };

// /** The variant's OWN AI checking prompt ("" when it has none). */
// export const variantPromptOf = material => {
//   if (!material) return "";
//   const p = String((isSimpleMaterial(material) ? material.aiPrompt : material.prompt) || "").trim();
//   return PLACEHOLDER_PROMPTS.has(p) ? "" : p;
// };

// /** Prompt fallback: variant prompt → slot gradingPrompt → built-in default. */
// export const resolvePrompt = (slot, material) => {
//   const own = variantPromptOf(material);
//   if (own) return { text: own, source: "variant" };
//   const slotPrompt = String(slot?.gradingPrompt || "").trim();
//   if (slotPrompt) return { text: slotPrompt, source: "slot" };
//   return { text: DEFAULT_AI_CHECKING_PROMPT, source: "default" };
// };

// /**
//  * Effective totals: variant value → slot default → null ("not set").
//  * Without a slot, the totals mirrored at save time are used.
//  */
// export const effectiveTotals = (slot, material) => {
//   if (!material) { const d = slotDefaults(slot); return { totalMarks: d.totalMarks, passMark: d.passMark }; }
//   if (!isSimpleMaterial(material)) return { totalMarks: positive(material.scheme?.totalMarks), passMark: nonNegative(material.scheme?.passingMarks) };
//   const d = slot ? slotDefaults(slot) : { totalMarks: positive(material.scheme?.totalMarks), passMark: nonNegative(material.scheme?.passingMarks) };
//   return { totalMarks: positive(material.totalMarks) ?? d.totalMarks, passMark: nonNegative(material.passMark) ?? d.passMark };
// };

// // Legacy readiness checklist (kept for the legacy GET endpoint).
// const legacyChecklist = (file, material) => {
//   const s = material?.scheme;
//   return { file: !!file?.url, verified: !!material && material.migrationRequiresReview !== true, answerKey: !!(material?.key?.text || material?.key?.pdf || s?.questions?.some(q => q.modelAnswer)) && !!(material?.key?.text || material?.key?.pdf || s?.questions?.every(q => q.modelAnswer)),
//     prompt: !!material?.prompt, markingScheme: !!(s && Number.isFinite(s.totalMarks) && s.totalMarks > 0 && Number.isFinite(s.passingMarks) && s.passingMarks >= 0 && s.passingMarks <= s.totalMarks && s.questions.length && Math.abs(s.questions.reduce((a, q) => a + q.marks, 0) - s.totalMarks) < 0.000001) };
// };

// /**
//  * Readiness for activation (multi-variant mode only): a PDF and a non-empty
//  * answer key. Prompt and totals are optional (fallbacks) and only produce
//  * warnings. Old complex packages keep their old checklist.
//  * @returns {{ ready:boolean, missing:string[], warnings:string[] }}
//  */
// export const variantReadiness = (file, material, slot = null) => {
//   const missing = [];
//   const warnings = [];
//   if (!file?.url || file.isDeleted) missing.push("PDF");
//   if (!isSimpleMaterial(material) && material) {
//     const c = legacyChecklist(file, material);
//     if (!c.answerKey) missing.push("answer key");
//     if (!c.verified) missing.push("verified setup");
//     if (!c.prompt || !c.markingScheme) missing.push("complete grading setup");
//     return { ready: !missing.length, missing, warnings };
//   }
//   if (!hasAnswerKey(material)) missing.push("answer key");
//   if (material || slot) {
//     const { totalMarks, passMark } = effectiveTotals(slot, material);
//     if (totalMarks == null) warnings.push("No total marks: the AI gives per-question marks only");
//     if (passMark == null) warnings.push("No pass mark: marks only, no pass/fail");
//     else if (totalMarks != null && passMark > totalMarks) warnings.push("Pass mark is higher than total marks: pass/fail is skipped");
//   }
//   return { ready: !missing.length, missing, warnings };
// };

// export const checklist = (file, material) => {
//   if (isSimpleMaterial(material)) {
//     const r = variantReadiness(file, material);
//     return { file: !r.missing.includes("PDF"), verified: true, answerKey: !r.missing.includes("answer key"), prompt: true, markingScheme: true };
//   }
//   return legacyChecklist(file, material);
// };
// const ready = (f, m) => Object.values(checklist(f, m)).every(Boolean);

// /** Variant can be activated (eligible for random assignment)? */
// export const canActivateVariant = (file, material, slot = null) => !!material && variantReadiness(file, material, slot).ready;

// /**
//  * Build a simple-format material. Effective totals are mirrored into the
//  * legacy `scheme` shape so older readers keep working without changes.
//  * The key text is stored exactly as written (free text).
//  */
// export const buildSimpleMaterial = ({ answerKeyText, aiPrompt, totalMarks, passMark, aiNotes }, effective, extra = {}) => {
//   const detected = detectAnswerKey(answerKeyText || "");
//   return {
//     format: "simple",
//     keyFormat: detected.format,
//     answerKeyText: answerKeyText || "",
//     answerKeyCount: detected.numbered ? detected.count : 0,
//     aiPrompt: aiPrompt || "",
//     totalMarks: totalMarks ?? null,
//     passMark: passMark ?? null,
//     aiNotes: aiNotes || "",
//     ...extra,
//     // ── legacy mirror (read-only compatibility) ──
//     key: { text: answerKeyText || "", pdf: null, name: null },
//     prompt: aiPrompt || "",
//     notes: aiNotes || "",
//     commonMistakes: "",
//     scheme: {
//       totalMarks: effective.totalMarks ?? null,
//       passingMarks: effective.passMark ?? null,
//       questions: detected.questions.map(q => ({ id: q.id, marks: q.marks, rubric: "", modelAnswer: "" })),
//       criteria: [],
//       rubric: "",
//     },
//     inherit: { key: false, prompt: !aiPrompt, total: totalMarks == null, pass: passMark == null },
//   };
// };

// /** Simple editable view of any material (legacy materials mapped best-effort). */
// export const simpleView = material => {
//   if (!material) return { answerKeyText: "", aiPrompt: "", totalMarks: null, passMark: null, aiNotes: "" };
//   if (isSimpleMaterial(material)) return { answerKeyText: material.answerKeyText || "", aiPrompt: material.aiPrompt || "", totalMarks: material.totalMarks ?? null, passMark: material.passMark ?? null, aiNotes: material.aiNotes || "" };
//   return {
//     answerKeyText: material.key?.text || "",
//     aiPrompt: variantPromptOf(material),
//     totalMarks: positive(material.scheme?.totalMarks),
//     passMark: typeof material.scheme?.passingMarks === "number" && material.scheme.passingMarks > 0 ? material.scheme.passingMarks : null,
//     aiNotes: [material.notes, material.commonMistakes].filter(Boolean).join("\n").slice(0, AI_NOTES_MAX),
//   };
// };

// /**
//  * How a paper is graded — the single source of truth (see header).
//  * @param {object} slot      lean slot (files for the mode; +answerKey +gradingPrompt for fallbacks)
//  * @param {object|null} material
//  * @param {object} opts      { single } overrides the mode (unsaved forms)
//  */
// export const gradingPlan = (slot, material, { single } = {}) => {
//   const singleFile = typeof single === "boolean" ? single : isSingleFileSlot(slot);
//   if (material && !isSimpleMaterial(material)) return { mode: "ai", singleFile, legacy: true };
//   const ownKey = String(material?.answerKeyText || "").trim();
//   // Single-file assignments may fall back to the assignment-level answer key.
//   const slotKey = singleFile ? String(slot?.answerKey || "").trim() : "";
//   const answerKeyText = ownKey || slotKey;
//   const prompt = resolvePrompt(slot, material);
//   const hasOwnPrompt = prompt.source !== "default";
//   const mode = answerKeyText || (singleFile && hasOwnPrompt) ? "ai" : singleFile ? "manual" : "awaiting";
//   return { mode, singleFile, legacy: false, answerKeyText, keySource: ownKey ? "variant" : slotKey ? "slot" : null, prompt, hasOwnPrompt };
// };

// /**
//  * Resolve the full grading configuration for one variant version.
//  *   mode "awaiting" → throws "Awaiting answer key" (code AWAITING_ANSWER_KEY)
//  *   mode "manual"   → throws (code MANUAL_REVIEW)
//  * unless allowManual is set (publishing a hand-entered grade), in which case
//  * a config without AI material is returned.
//  * Missing totals are allowed: totalMarks / passMark are then null.
//  */
// export const gradingConfig = (slot, material, { allowManual = false, single } = {}) => {
//   const plan = gradingPlan(slot, material, { single });
//   if (plan.legacy) {
//     const s = material.scheme || {};
//     const prompt = resolvePrompt(slot, material);
//     return { simple: false, mode: "ai", singleFile: plan.singleFile, scheme: s, totalMarks: s.totalMarks, passMark: s.passingMarks, answerKeyText: material.key?.text || "", aiPrompt: material.prompt || prompt.text, aiPromptSource: material.prompt ? "variant" : prompt.source, aiNotes: material.notes || "" };
//   }
//   const { totalMarks, passMark: rawPass } = effectiveTotals(slot, material);
//   // A pass mark above the total cannot be met: skip pass/fail instead of failing everyone.
//   const passMark = rawPass != null && (totalMarks == null || rawPass <= totalMarks) ? rawPass : null;
//   if (plan.mode !== "ai") {
//     if (!allowManual) {
//       if (plan.mode === "manual") throw manualReview();
//       throw awaitingKey(material ? "the answer key for this paper is empty" : "no answer key has been saved for this paper");
//     }
//     return {
//       simple: true, mode: plan.mode, singleFile: plan.singleFile, answerKeyText: "", keySource: null, keyNumbered: false, keyFormat: "empty", answerKeyCount: 0,
//       aiPrompt: "", aiPromptSource: null, hasOwnPrompt: false, aiNotes: material?.aiNotes || "", questions: [], totalMarks, passMark,
//       scheme: { totalMarks, passingMarks: passMark, questions: [] },
//     };
//   }
//   const detected = detectAnswerKey(plan.answerKeyText);
//   return {
//     simple: true,
//     mode: "ai",
//     singleFile: plan.singleFile,
//     answerKeyText: plan.answerKeyText,
//     keySource: plan.keySource,
//     keyNumbered: detected.numbered,
//     keyFormat: detected.format,
//     answerKeyCount: detected.numbered ? detected.count : 0,
//     aiPrompt: plan.prompt.text,
//     aiPromptSource: plan.prompt.source,
//     hasOwnPrompt: plan.hasOwnPrompt,
//     aiNotes: material?.aiNotes || "",
//     questions: detected.questions,
//     totalMarks,
//     passMark,
//     scheme: { totalMarks, passingMarks: passMark, questions: detected.questions.map(q => ({ id: q.id, number: q.number, marks: q.marks })) },
//   };
// };

// const getSlot = async (assignmentId, variantId) => {
//   oid(assignmentId); oid(variantId);
//   const slot = await Assignment.findById(assignmentId).select("+answerKey +gradingPrompt").lean();
//   if (!slot) throw new ApiError(404, "Assessment slot not found");
//   const file = slot?.files?.find(f => same(f._id, variantId));
//   if (!file) throw new ApiError(404, "Variant not found in slot");
//   return { slot, file };
// };
// const getVersion = (assignmentId, variantId, versionId) => versionId ? Version.findOne({ _id: versionId, assignmentId, variantId }).lean() : null;
// const safeMaterial = m => m ? { ...m, key: { text: m.key?.text || "", name: m.key?.name || null, hasPdf: !!m.key?.pdf } } : null;

// // ════════════════════════════════════════════════════════════════════════════
// // Shared input validation (Answer Key modal + one-request variant save)
// // ════════════════════════════════════════════════════════════════════════════

// const toNum = (v, label, min, max) => {
//   if (v === undefined || v === null || v === "") return null;
//   const n = typeof v === "string" ? Number(v) : v;
//   if (typeof n !== "number" || !Number.isFinite(n) || n < min || n > max) fail(`${label} must be a number between ${min} and ${max}`);
//   return Math.round(n * 100) / 100;
// };

// /**
//  * Validate the per-variant grading fields. The answer key is free text: its
//  * format is NEVER validated (only its length). Everything is optional unless
//  * the caller asks for it.
//  * @param {object} slot   slot (for total / pass fallbacks)
//  * @param {object} input  { answerKeyText, aiPrompt, totalMarks, passMark, aiNotes, confirmWarnings }
//  * @param {object} opts   { requireKey, requireTotals, label } — label prefixes messages
//  * @returns {{ values, effective, parsed, warnings:string[] }}
//  *   Errors throw 400. Unconfirmed warnings are returned (the caller decides).
//  */
// export const validateVariantGradingInput = (slot, input, { requireKey = false, requireTotals = false, label = "" } = {}) => {
//   const p = label ? `${label}: ` : "";
//   const bad = m => fail(`${p}${m}`);
//   if (!input || typeof input !== "object" || Array.isArray(input)) bad("Invalid answer key payload");
//   if (input.answerKeyText !== undefined && input.answerKeyText !== null && typeof input.answerKeyText !== "string") bad("Answer key must be text");
//   const answerKeyText = String(input.answerKeyText || "").replace(/\r\n?/g, "\n").trim();
//   if (requireKey && !answerKeyText) bad("Answer key is required");
//   if (answerKeyText.length > ANSWER_KEY_MAX_CHARS) bad(`Answer key must be at most ${ANSWER_KEY_MAX_CHARS} characters`);
//   const parsed = detectAnswerKey(answerKeyText);

//   if (input.aiPrompt !== undefined && input.aiPrompt !== null && typeof input.aiPrompt !== "string") bad("AI checking prompt must be text");
//   const aiPrompt = String(input.aiPrompt || "").trim();
//   if (aiPrompt.length > AI_PROMPT_MAX_CHARS) bad(`AI checking prompt must be at most ${AI_PROMPT_MAX_CHARS} characters`);
//   if (input.aiNotes !== undefined && input.aiNotes !== null && typeof input.aiNotes !== "string") bad("Extra notes must be text");
//   const aiNotes = String(input.aiNotes || "").trim();
//   if (aiNotes.length > AI_NOTES_MAX) bad(`Extra notes must be at most ${AI_NOTES_MAX} characters`);

//   const totalMarks = toNum(input.totalMarks, `${p}Total marks`, 1, 1000);
//   const passMark = toNum(input.passMark, `${p}Pass mark`, 0, 1000);
//   const d = slotDefaults(slot);
//   const effective = { totalMarks: totalMarks ?? d.totalMarks, passMark: passMark ?? d.passMark };
//   if (requireTotals && (effective.totalMarks == null || effective.passMark == null)) bad("Enter total marks and pass mark (this assignment has no default to fall back to)");

//   // Only soft warnings (confirm to save) — never about the key's format.
//   const warnings = [];
//   if (effective.totalMarks != null && effective.passMark != null && effective.passMark > effective.totalMarks) {
//     warnings.push(`Pass mark (${effective.passMark}) is higher than total marks (${effective.totalMarks}); pass/fail will be skipped until this is fixed`);
//   }
//   return { values: { answerKeyText, aiPrompt, totalMarks, passMark, aiNotes }, effective, parsed, warnings };
// };

// /** 422 with the warnings, so the client can ask "Save anyway?". */
// export const warningsNeedConfirmation = (items) =>
//   new ApiError(422, "Please check these warnings and confirm to save anyway.", { needsConfirmation: true, warnings: items });

// // ════════════════════════════════════════════════════════════════════════════
// // Config + test grading (no slot required)
// // ════════════════════════════════════════════════════════════════════════════

// /** GET /api/paper-assignments/variant-config — template + limits for the form. */
// export const getVariantConfig = () => ({
//   defaultPrompt: DEFAULT_AI_CHECKING_PROMPT,
//   limits: {
//     maxFiles: PAPER_MAX_FILES_PER_SLOT,
//     maxFileMb: PAPER_MAX_FILE_MB,
//     maxRequestMb: VARIANT_SAVE_MAX_REQUEST_MB,
//     answerKeyMaxChars: ANSWER_KEY_MAX_CHARS,
//     aiPromptMaxChars: AI_PROMPT_MAX_CHARS,
//     testPdfMaxMb: TEST_PDF_MAX / 1024 / 1024,
//   },
// });

// const presentResult = result => ({
//   ...result,
//   questions: result.questions.map(q => ({ ...q, awarded: q.score, max: q.maxScore })),
//   totalAwarded: result.totalAwarded ?? result.total,
//   totalMax: result.totalMax ?? null,
// });

// const readSample = (input) => {
//   if (!input || typeof input !== "object") fail("Invalid test payload");
//   if (input.text !== undefined && (typeof input.text !== "string" || input.text.length > 60000)) fail("Sample answer text is too long");
//   if (input.pdf !== undefined && input.pdf !== null && (typeof input.pdf !== "string" || input.pdf.length > Math.ceil(TEST_PDF_MAX * 4 / 3) + 4)) fail("Sample PDF is too large (max 7 MB)");
//   const pdf = input.pdf ? checkPdf(Buffer.from(input.pdf, "base64"), TEST_PDF_MAX) : undefined;
//   const text = input.text || "";
//   if (!text.trim() && !pdf) fail("Paste a sample answer or upload a sample PDF");
//   return { text, pdf };
// };

// /** gradingConfig for "Test with sample answer": friendly 400s instead of grading states. */
// const configForTest = (slot, material, opts = {}) => {
//   try {
//     return gradingConfig(slot, material, opts);
//   } catch (err) {
//     if (err.code === "MANUAL_REVIEW") throw new ApiError(400, "Add an answer key or an AI checking prompt to test AI grading.");
//     if (err.code === "AWAITING_ANSWER_KEY") throw new ApiError(400, "Add an answer key to test AI grading for this variant.");
//     throw err;
//   }
// };

// /**
//  * POST /api/paper-assignments/grading/test — run the REAL grading with a
//  * variant's (unsaved) key + prompt. Works before the assignment exists.
//  * Nothing is saved anywhere.
//  * input: { answerKeyText, aiPrompt, totalMarks, passMark, assignmentId?, singleFile?, text?, pdf? }
//  */
// export const testDraftGrading = async (input = {}, user) => {
//   admin(user);
//   let slot = null;
//   if (input.assignmentId) {
//     oid(input.assignmentId);
//     slot = await Assignment.findById(input.assignmentId).select("+gradingPrompt +answerKey totalMarks passingMarks files").lean();
//     if (!slot) throw new ApiError(404, "Assignment not found");
//   } else {
//     // Unsaved assignment: the form may send its own slot defaults.
//     slot = {
//       totalMarks: Number(input.slotTotalMarks) || 0,
//       passingMarks: Number(input.slotPassMark) || 0,
//       gradingPrompt: typeof input.slotPrompt === "string" ? input.slotPrompt.slice(0, AI_PROMPT_MAX_CHARS) : "",
//       answerKey: typeof input.slotAnswerKey === "string" ? input.slotAnswerKey.slice(0, ANSWER_KEY_MAX_CHARS) : "",
//     };
//   }
//   const { text, pdf } = readSample(input);
//   const { values, effective, warnings } = validateVariantGradingInput(slot, input, { requireKey: false, requireTotals: false, label: "" });
//   // The form says which mode it is in (it may hold unsaved variants).
//   const single = typeof input.singleFile === "boolean" ? input.singleFile : undefined;
//   const cfg = configForTest(slot, buildSimpleMaterial(values, effective), { single });
//   const result = await runSimpleGrading(cfg, { text, pdf });
//   return { ...presentResult(result), usedDraft: true, aiPromptSource: cfg.aiPromptSource, keyFormat: cfg.keyFormat, keyWarnings: warnings };
// };

// // ════════════════════════════════════════════════════════════════════════════
// // Per-variant Answer Key modal API (GET / PUT / TEST) — kept, now incl. prompt
// // ════════════════════════════════════════════════════════════════════════════

// // Best-effort key summary for the UI. Never errors or warnings about format.
// const parseSummary = (text) => {
//   const d = detectAnswerKey(text || "");
//   return { questionCount: d.count, totalMarks: d.totalMarks, numbered: d.numbered, format: d.format, errors: [], warnings: [] };
// };

// export const getAnswerKey = async (assignmentId, variantId, user) => {
//   admin(user);
//   const { slot, file } = await getSlot(assignmentId, variantId);
//   const version = await getVersion(slot._id, file._id, file.gradingVersionId);
//   const material = version?.material;
//   const view = simpleView(material);
//   const defaults = slotDefaults(slot);
//   const editor = version?.editedBy ? await User.findById(version.editedBy).select("name").lean() : null;
//   const singleFile = isSingleFileSlot(slot);
//   return {
//     assignmentId: slot._id,
//     variantId: file._id,
//     variantName: file.label || file.originalName,
//     label: file.label || "",
//     isActive: file.isActive === true,
//     isDeleted: !!file.isDeleted,
//     versionId: file.gradingVersionId || null,
//     ...view,
//     aiPromptSource: resolvePrompt(slot, material).source,
//     hasAnswerKey: hasAnswerKey(material),
//     readiness: variantReadiness(file, material, slot),
//     singleFile,
//     gradingMode: gradingPlan(slot, material).mode,
//     isLegacyFormat: !!material && !isSimpleMaterial(material),
//     legacyHasPdfKey: !!material?.key?.pdf && !isSimpleMaterial(material),
//     defaults: { totalMarks: defaults.totalMarks, passMark: defaults.passMark, slotTotalMarks: defaults.totalMarks, slotPassMark: defaults.passMark, hasSlotPrompt: !!String(slot.gradingPrompt || "").trim(), hasSlotAnswerKey: singleFile && !!String(slot.answerKey || "").trim() },
//     defaultPrompt: DEFAULT_AI_CHECKING_PROMPT,
//     parsed: parseSummary(view.answerKeyText),
//     updatedAt: version?.createdAt || null,
//     updatedBy: editor?.name || (version ? "Migration" : null),
//   };
// };

// /**
//  * Persist new material for ONE variant (Answer Key modal). Creates an
//  * immutable version and points the variant at it. Everything is optional;
//  * only an ACTIVE variant of a multi-variant assignment needs a key.
//  */
// export const saveAnswerKey = async (assignmentId, variantId, input, user) => {
//   admin(user);
//   const { slot, file } = await getSlot(assignmentId, variantId);
//   if (file.isDeleted) fail("Deleted variants cannot be edited");
//   if (input?.expectedVersionId !== undefined && input.expectedVersionId !== null) {
//     oid(input.expectedVersionId);
//     if (!same(input.expectedVersionId, file.gradingVersionId)) throw new ApiError(409, "This answer key was changed by someone else. Reload and try again.");
//   }
//   const name = file.label || file.originalName;
//   const singleFile = isSingleFileSlot(slot);
//   const { values, effective, warnings } = validateVariantGradingInput(slot, input, { requireKey: false, requireTotals: false });
//   if (!singleFile && file.isActive && !values.answerKeyText) fail(`"${name}" is active, so it needs an answer key. Add the key, or deactivate this variant first.`);
//   if (warnings.length && input.confirmWarnings !== true) throw warningsNeedConfirmation([{ label: name, warnings }]);
//   const prior = await getVersion(slot._id, file._id, file.gradingVersionId);

//   if (isSimpleMaterial(prior?.material)) {
//     const p = prior.material;
//     if (p.answerKeyText === values.answerKeyText && (p.aiPrompt || "") === values.aiPrompt && (p.totalMarks ?? null) === values.totalMarks && (p.passMark ?? null) === values.passMark && (p.aiNotes || "") === values.aiNotes) {
//       return getAnswerKey(assignmentId, variantId, user);
//     }
//   }

//   const material = buildSimpleMaterial(values, effective);
//   const readiness = variantReadiness(file, material, slot);
//   const version = await Version.create({ assignmentId: slot._id, variantId: file._id, parentId: file.gradingVersionId || null, material, editedBy: user._id, reason: "Answer key saved" });
//   const changed = await Assignment.updateOne(
//     { _id: slot._id, files: { $elemMatch: { _id: file._id, gradingVersionId: file.gradingVersionId || null, isDeleted: { $ne: true } } } },
//     { $set: {
//       "files.$.gradingVersionId": version._id,
//       "files.$.gradingStatus": readiness.ready ? "ready" : "draft",
//       "files.$.answerKeyCount": material.answerKeyCount,
//       "files.$.totalMarks": values.totalMarks,
//       "files.$.passMark": values.passMark,
//       ...(readiness.ready ? {} : { "files.$.isActive": false }),
//     } },
//   );
//   if (!changed.modifiedCount) {
//     await Version.deleteOne({ _id: version._id });
//     throw new ApiError(409, "This answer key was changed by someone else. Reload and try again.");
//   }

//   const released = await releaseAwaitingSubmissions(slot._id, file._id);
//   const keyInfo = material.keyFormat === "numbered" ? `${material.answerKeyCount} answers` : material.keyFormat === "free_text" ? "free-text key" : "no key";
//   // Never log key or prompt text.
//   await auditService.log({
//     action: "VARIANT_ANSWER_KEY_SAVED",
//     entity: "Assignment",
//     entityId: slot._id,
//     performedBy: user._id,
//     details: `Saved answer key for "${name}" in "${slot.title}" (${keyInfo}, total ${effective.totalMarks ?? "not set"}, pass ${effective.passMark ?? "not set"}, prompt: ${values.aiPrompt ? "custom" : "fallback"})`,
//     changes: { variantId: file._id, oldVersionId: file.gradingVersionId || null, newVersionId: version._id, releasedSubmissions: released },
//   });

//   return getAnswerKey(assignmentId, variantId, user);
// };

// /**
//  * Submissions that were waiting ("awaiting answer key" / "pending manual
//  * review") go back to "idle" once the paper can be AI-graded. Never touches
//  * graded submissions (their state is already "idle"). Never throws.
//  */
// export const releaseAwaitingSubmissions = async (assignmentId, variantId) => {
//   try {
//     const { slot, file } = await getSlot(assignmentId, variantId);
//     const version = await getVersion(slot._id, file._id, file.gradingVersionId);
//     if (gradingPlan(slot, version?.material).mode !== "ai") return 0;
//     const res = await Submission.updateMany(
//       { assignmentId: slot._id, variantId: file._id, gradingState: { $in: ["awaiting_grading_setup", "pending_manual_review"] } },
//       { $set: { gradingState: "idle", gradingError: "" } },
//     );
//     return res.modifiedCount || 0;
//   } catch (err) {
//     console.error("[variant-grading] release waiting submissions failed:", err.message);
//     return 0;
//   }
// };

// /** Same, for every live paper of a slot (assignment-level key / prompt changed). */
// export const releaseAwaitingForSlot = async (assignmentId) => {
//   try {
//     const slot = await Assignment.findById(assignmentId).select("files").lean();
//     let released = 0;
//     for (const f of liveFiles(slot)) released += await releaseAwaitingSubmissions(assignmentId, f._id);
//     return released;
//   } catch (err) {
//     console.error("[variant-grading] slot release failed:", err.message);
//     return 0;
//   }
// };

// /** Test grading inside the Answer Key modal (unsaved draft or saved key). */
// export const testAnswerKey = async (assignmentId, variantId, input = {}, user) => {
//   admin(user);
//   const { slot, file } = await getSlot(assignmentId, variantId);
//   const { text, pdf } = readSample(input);
//   let cfg;
//   let usedDraft = false;
//   if (input.draft) {
//     const { values, effective } = validateVariantGradingInput(slot, input.draft, { requireKey: false, requireTotals: false });
//     cfg = configForTest(slot, buildSimpleMaterial(values, effective));
//     usedDraft = true;
//   } else {
//     const version = await getVersion(slot._id, file._id, file.gradingVersionId);
//     cfg = configForTest(slot, version?.material || null);
//     if (!cfg.simple) {
//       const legacy = await runVariantGrading(version.material, { text, pdf });
//       return { ...presentResult(legacy), usedDraft: false, legacyFormat: true };
//     }
//   }
//   const result = await runSimpleGrading(cfg, { text, pdf });
//   return { ...presentResult(result), usedDraft, aiPromptSource: cfg.aiPromptSource, keyFormat: cfg.keyFormat, keyWarnings: [] };
// };

// // ════════════════════════════════════════════════════════════════════════════
// // LEGACY complex package API — kept so existing callers keep working.
// // ════════════════════════════════════════════════════════════════════════════
// export const getVariantGrading = async (assignmentId, variantId, user) => {
//   admin(user);
//   const { slot, file } = await getSlot(assignmentId, variantId);
//   const version = await getVersion(slot._id, file._id, file.gradingVersionId);
//   const history = await Version.find({ assignmentId, variantId }).select("-material").sort({ createdAt: -1 }).lean();
//   return { status: file.gradingStatus || "draft", versionId: file.gradingVersionId || null, material: safeMaterial(version?.material), checklist: checklist(file, version?.material), history, defaults: { totalMarks: slot.totalMarks, passingMarks: slot.passingMarks, promptAvailable: !!slot.gradingPrompt, keyAvailable: !!slot.answerKey } };
// };
// export const saveVariantGrading = async (assignmentId, variantId, input, user) => {
//   admin(user);
//   const { slot, file } = await getSlot(assignmentId, variantId);
//   if (file.isDeleted) fail("Deleted variants cannot be edited");
//   if (!same(input.expectedVersionId, file.gradingVersionId)) throw new ApiError(409, "Grading configuration changed; reload first");
//   if (!["draft", "ready", "archived"].includes(input.status)) fail("Invalid grading status");
//   const prior = await getVersion(slot._id, file._id, file.gradingVersionId);
//   let material;
//   if (input.rollbackId) {
//     oid(input.rollbackId);
//     const old = await getVersion(slot._id, file._id, input.rollbackId);
//     if (!old) throw new ApiError(404, "Version not found");
//     material = old.material;
//   } else material = normalizeMaterial(slot, input, prior?.material);
//   if (input.status === "ready" && !ready(file, material)) fail("Complete the readiness checklist before marking ready");
//   const version = await Version.create({ assignmentId, variantId, parentId: file.gradingVersionId || null, material, editedBy: user._id, reason: clean(input.reason || (input.rollbackId ? "Rollback" : "Configuration edit"), 500) });
//   const changed = await Assignment.updateOne({ _id: assignmentId, files: { $elemMatch: { _id: file._id, gradingVersionId: file.gradingVersionId || null, isDeleted: { $ne: true } } } }, { $set: { "files.$.gradingVersionId": version._id, "files.$.gradingStatus": input.status, ...(input.status !== "ready" ? { "files.$.isActive": false } : {}) } });
//   if (!changed.modifiedCount) { await Version.deleteOne({ _id: version._id }); throw new ApiError(409, "Concurrent configuration change; reload first"); }
//   if (input.status === "ready") {
//     await PaperAssignment.updateMany({ assignmentId, fileId: variantId, gradingVersionId: null }, { $set: { gradingVersionId: version._id } });
//   }
//   return getVariantGrading(assignmentId, variantId, user);
// };
// export const testVariantGrading = async (assignmentId, variantId, input, user) => {
//   admin(user);
//   const { slot, file } = await getSlot(assignmentId, variantId);
//   const version = await getVersion(slot._id, file._id, file.gradingVersionId);
//   if (!version || !Object.entries(checklist(file, version.material)).every(([k, v]) => k === "verified" || v)) fail("Save a complete grading package before testing");
//   if (input.pdf && (typeof input.pdf !== "string" || input.pdf.length > 2800000)) fail("Sample PDF too large");
//   const pdf = input.pdf ? checkPdf(Buffer.from(input.pdf, "base64"), 2 * 1024 * 1024) : undefined;
//   if (isSimpleMaterial(version.material)) return presentResult(await runSimpleGrading(configForTest(slot, version.material), { text: input.text || "", pdf }));
//   return runVariantGrading(version.material, { text: input.text || "", pdf });
// };

// // ════════════════════════════════════════════════════════════════════════════
// // SUBMISSION GRADING
// // ════════════════════════════════════════════════════════════════════════════

// /**
//  * Grading material for a submission — ALWAYS the learner's own variant
//  * (submission.variantId, stored at submit time). Never another variant.
//  *
//  *   purpose "ai_run"  → the variant's CURRENT material (a learner who submits
//  *                       after a key edit is graded with the new key). Throws
//  *                       AWAITING_ANSWER_KEY / MANUAL_REVIEW when AI can't run.
//  *   purpose "publish" → the version the reviewed AI draft used; else the version
//  *                       of the last published grade; else the current material.
//  *                       A hand-entered grade can always be published, even
//  *                       without any key or prompt (version may then be null).
//  */
// export const resolveSubmissionVersion = async (submission, { purpose = "publish" } = {}) => {
//   const variantId = submission.variantId || submission.paperFile?.fileId;
//   if (!variantId || (submission.variantId && submission.paperFile?.fileId && !same(submission.variantId, submission.paperFile.fileId))) throw new ApiError(409, "Submission has no verified variant; administrator must resolve grading setup");
//   const { slot, file } = await getSlot(submission.assignmentId?._id || submission.assignmentId, variantId).catch(err => { if (err.statusCode === 404) throw awaitingKey("the learner's original paper variant is missing"); throw err; });

//   // Simple materials are always usable (the grading plan decides); legacy
//   // packages must still pass their old checklist.
//   const usable = v => !!v && (isSimpleMaterial(v.material) || ready(file, v.material));
//   let version = null;
//   const draft = submission.aiDraft;
//   const draftOpen = purpose !== "ai_run" && !!draft?.generatedAt && !draft.accepted;
//   const draftVersionId = draftOpen ? draft.snapshot?.answerKeyVersionId : null;
//   const variantName = file.label || file.originalName;
//   if (draftVersionId) {
//     // Publishing a reviewed draft: strictly the material that draft used.
//     version = await getVersion(slot._id, file._id, draftVersionId);
//     if (!version) throw awaitingKey(`the answer key version used by the AI draft for "${variantName}" is missing; re-run AI grading`);
//   } else {
//     const candidates = purpose === "ai_run" ? [file.gradingVersionId] : [submission.variantGradingVersionId, file.gradingVersionId];
//     for (const id of candidates.filter(Boolean)) {
//       const v = await getVersion(slot._id, file._id, id);
//       if (usable(v)) { version = v; break; }
//     }
//   }
//   const config = gradingConfig(slot, version?.material || null, { allowManual: purpose !== "ai_run" });

//   // When publishing, validate edited marks against the questions and maxima
//   // the AI actually returned (draft) or the last published grade — the key's
//   // own numbering is only an estimate, and a free-text key has none.
//   if (purpose !== "ai_run" && config.simple) {
//     const sameVersion = same(submission.variantGradingVersionId, version?._id);
//     const source = draftOpen ? draft.variantQuestions : (sameVersion ? submission.variantQuestionGrades : null);
//     if (source?.length) {
//       if (config.keyNumbered) {
//         const maxById = new Map(source.map(q => [q.id, q.maxScore]));
//         config.scheme = { ...config.scheme, questions: config.scheme.questions.map(q => (positive(maxById.get(q.id)) ? { ...q, marks: maxById.get(q.id) } : q)) };
//       } else {
//         config.scheme = { ...config.scheme, questions: source.filter(q => q?.id && positive(q.maxScore)).map(q => ({ id: q.id, number: q.questionNumber ?? null, marks: q.maxScore })) };
//       }
//     }
//   }
//   return { variantId, version, scheme: config.scheme, config, variantName, paperLabel: paperLabelFor(slot, file._id, variantName) };
// };
// export const isVariantSubmission = async submission => !!(submission.variantId || submission.paperFile?.fileId || await Assignment.exists({ _id: submission.assignmentId?._id || submission.assignmentId,  $or: [{ "files.0": { $exists: true } }, { "file.url": { $type: "string", $ne: "" } }] }));

// /** Small, learner-safe snapshot (no key or prompt text). */
// export const gradingSnapshot = (variantId, version, config = null, variantName = null) => ({
//   variantId,
//   variantName,
//   format: version && !isSimpleMaterial(version.material) ? "legacy" : "simple",
//   answerKeyVersionId: version?._id || null,
//   promptVersionId: version?._id || null,
//   markingSchemeVersionId: version?._id || null,
//   gradingMode: config?.mode || "ai",
//   keyFormat: config?.keyFormat || null,
//   totalMarks: config?.totalMarks ?? version?.material?.scheme?.totalMarks ?? null,
//   passingMarks: config?.passMark ?? version?.material?.scheme?.passingMarks ?? null,
//   at: new Date(),
// });

// /** Admin-only snapshot of the exact key + prompt used (select:false field). */
// export const keySnapshot = (variant) => ({
//   variantId: variant.variantId,
//   variantName: variant.variantName || null,
//   versionId: variant.version?._id || null,
//   gradingMode: variant.config.mode || "ai",
//   keyFormat: variant.config.keyFormat || null,
//   keySource: variant.config.keySource || null,
//   answerKeyText: variant.config.answerKeyText || "",
//   aiPrompt: variant.config.aiPrompt || "",
//   aiPromptSource: variant.config.aiPromptSource || null,
//   aiNotes: variant.config.aiNotes || "",
//   totalMarks: variant.config.totalMarks ?? null,
//   passMark: variant.config.passMark ?? null,
//   at: new Date(),
// });

// export const gradeVariantSubmission = async (id, user, reason = "AI grading / re-grading") => {
//   admin(user); oid(id);
//   reason = clean(reason || "AI grading / re-grading", 1000);
//   if (!reason) fail("Grading reason required");
//   const token = crypto.randomUUID(); const now = new Date();
//   // Atomic lock → only one grading run per submission at a time.
//   const sub = await Submission.findOneAndUpdate({ _id: id, $or: [{ gradingLockUntil: null }, { gradingLockUntil: { $lt: now } }] }, { $set: { gradingLockToken: token, gradingLockUntil: new Date(now.getTime() + GRADING_LOCK_MS), gradingState: "running" } }, { new: true }).populate("answers");
//   if (!sub) throw new ApiError(409, "Submission missing or AI grading is already running");
//   const filter = { _id: id, gradingLockToken: token };
//   try {
//     const variant = await resolveSubmissionVersion(sub, { purpose: "ai_run" });
//     const pdf = sub.submissionFile?.url ? await fetchSubmissionPdf(sub.submissionFile.url) : undefined;
//     const text = sub.answers.length ? JSON.stringify(sub.answers.map(a => ({ questionId: String(a.questionId), answer: a.textAnswer, selectedOption: a.selectedOption }))) : "";
//     const result = variant.config.simple
//       ? await runSimpleGrading(variant.config, { text, pdf })
//       : await runVariantGrading(variant.version.material, { text, pdf });
//     const snapshot = gradingSnapshot(variant.variantId, variant.version, variant.config, variant.variantName);
//     const alreadyGraded = sub.totalScore != null || !!sub.gradedAt;
//     const draft = { questionGrades: [], variantQuestions: result.questions, overallFeedback: result.overallFeedback, suggestedPass: result.suggestedPass ?? null, score: result.total, confidence: result.confidence, needsHumanReview: result.needsHumanReview, reviewReasons: result.reviewReasons || [], generatedAt: new Date(), accepted: false, snapshot };
//     const saved = await Submission.findOneAndUpdate({ ...filter, updatedAt: sub.updatedAt }, {
//       $set: {
//         variantId: variant.variantId,
//         variantGradingVersionId: variant.version?._id || null,
//         ...(alreadyGraded ? {} : { variantTotalMarks: variant.config.totalMarks ?? null, variantPassingMarks: variant.config.passMark ?? null }),
//         aiDraft: draft,
//         gradingKeySnapshot: keySnapshot(variant),
//         gradingState: "draft_ready",
//         gradingError: "",
//         needsHumanReview: result.needsHumanReview,
//         ...(alreadyGraded || ["graded", "approved"].includes(sub.status) ? {} : { status: "ai_reviewed" }),
//       },
//       $push: { gradingHistory: { action: "ai_run", actor: user._id, actorName: user.name || null, at: new Date(), reason, oldScore: sub.aiDraft?.score ?? null, newScore: result.total, oldDraft: sub.aiDraft, snapshot } },
//     }, { new: true });
//     if (!saved) throw new ApiError(409, "Submission changed during grading; retry");
//     return saved;
//   } catch (err) {
//     const manual = err.code === "MANUAL_REVIEW";
//     const setup = !manual && (err.code === "AWAITING_ANSWER_KEY" || (err.statusCode === 409 && /setup|verified variant/.test(err.message)));
//     await Submission.updateOne(filter, { $set: { gradingState: manual ? "pending_manual_review" : setup ? "awaiting_grading_setup" : "failed", gradingError: err.isOperational ? err.message : "AI grading failed; retry from the admin panel", needsHumanReview: true } });
//     console.error("[variant-grading]", String(id), err.statusCode || "failure", err.isOperational ? err.message : "");
//     throw err.isOperational ? err : new ApiError(502, "AI grading failed; retry from the admin panel");
//   } finally { await Submission.updateOne(filter, { $unset: { gradingLockToken: 1, gradingLockUntil: 1 } }, { timestamps: false }); }
// };
// export const assertNotGrading = submission => { if (submission.gradingLockUntil && submission.gradingLockUntil > new Date()) throw new ApiError(409, "AI grading is running; retry after it finishes"); };

// /**
//  * Submit-time helper for a new submission on a paper (variant or single file):
//  *   • AI-gradable  → pins the paper's CURRENT version (if any) + its totals;
//  *   • single-file without key or prompt → "pending manual review" (no AI run);
//  *   • multi-variant without key → "awaiting answer key".
//  * Never throws — a learner's submission must not fail because of setup.
//  */
// export const submitTimeGradingFields = async (assignmentId, paperFile) => {
//   if (!paperFile?.fileId) return {};
//   try {
//     let slotId = assignmentId;
//     if (!slotId) slotId = (await Assignment.findOne({ "files._id": paperFile.fileId }).select("_id").lean())?._id;
//     if (!slotId) return {};
//     const { slot, file } = await getSlot(slotId, paperFile.fileId);
//     const version = await getVersion(slot._id, file._id, file.gradingVersionId);
//     const config = gradingConfig(slot, version?.material || null, { allowManual: true });
//     if (config.mode === "awaiting") {
//       return { variantGradingVersionId: null, gradingState: "awaiting_grading_setup", gradingError: `Awaiting answer key: ${version?.material ? "the answer key for this paper is empty" : "no answer key has been saved for this paper"}` };
//     }
//     const fields = { variantGradingVersionId: version?._id || null, variantTotalMarks: config.totalMarks ?? null, variantPassingMarks: config.passMark ?? null };
//     if (config.mode === "manual") return { ...fields, gradingState: "pending_manual_review", gradingError: "" };
//     return fields;
//   } catch (err) {
//     if (err.code === "AWAITING_ANSWER_KEY") return { variantGradingVersionId: null, gradingState: "awaiting_grading_setup", gradingError: err.message };
//     console.error("[variant-grading] submit-time lookup failed:", err.message);
//     return {};
//   }
// };




import {managed} from "../iosh/config.js";
import {gradeIosh} from "../iosh/claude.js";
import {original} from "../iosh/original.js";
import mongoose from "mongoose";
import crypto from "node:crypto";
import Assignment from "../models/Assignment.js";
import Submission from "../models/Submission.js";
import PaperAssignment from "../models/PaperAssignment.js";
import User from "../models/User.js";
import Version from "../models/VariantGradingVersion.js";
import ApiError from "../utils/ApiError.js";
import auditService from "./auditService.js";
import { detectAnswerKey, hasKeyText, ANSWER_KEY_MAX_CHARS } from "../utils/answerKeyParser.js";
import { checkPdf, fetchSubmissionPdf, runVariantGrading, runSimpleGrading, GRADING_LOCK_MS } from "./gradingPromptBuilder.js";
import { DEFAULT_AI_CHECKING_PROMPT, AI_PROMPT_MAX_CHARS, VARIANT_SAVE_MAX_REQUEST_MB } from "../config/variantGradingDefaults.js";
import { PAPER_MAX_FILES_PER_SLOT, PAPER_MAX_FILE_MB } from "../config/paperAssignmentConfig.js";

// ════════════════════════════════════════════════════════════════════════════
// Per-variant grading material
// ----------------------------------------------------------------------------
// Secret material (answer key + AI checking prompt) lives in the immutable
// VariantGradingVersion collection, which learner routes never read.
// `Assignment.files[].gradingVersionId` points at each variant's CURRENT
// version; every save creates a new version, so a grade's snapshot always
// points at the exact material it used.
//
// Material formats:
//   • "simple" (current) — { format:"simple", keyFormat, answerKeyText,
//       answerKeyCount, aiPrompt, totalMarks, passMark, aiNotes } + legacy
//       mirror fields (key / prompt / scheme) so older readers keep working.
//       The answer key is FREE TEXT (any format); totalMarks/passMark null =
//       inherit the slot's totalMarks/passingMarks, else "not set".
//   • legacy (no format) — the earlier complex package. Still gradable; the
//       migration converts it where possible.
//
// Assignment modes (derived from the slot, nothing stored):
//   • single-file — at most ONE non-deleted file. Everything is optional; the
//       file goes to every learner (no Active toggle / readiness rule).
//   • multi-variant — 2+ files. An Active variant needs a PDF + non-empty key.
//
// Grading modes (gradingPlan):
//   • "ai"       — key and/or admin prompt present (single-file) or key
//                  present (multi-variant). Blank prompt → built-in default.
//   • "manual"   — single-file with neither key nor prompt: no AI run, the
//                  submission is "pending manual review".
//   • "awaiting" — multi-variant paper without a key: "awaiting answer key".
// ════════════════════════════════════════════════════════════════════════════

// Kept for backward compatibility (imported by the earlier migration script).
export const DEFAULT_TOTAL_MARKS = 60;
export const DEFAULT_PASS_MARK = 36;
const AI_NOTES_MAX = 2000;
const TEST_PDF_MAX = 7 * 1024 * 1024; // JSON body limit is 10 MB (base64 ≈ +33%)

const isAdmin = user => ["admin", "super_admin"].includes(user?.role);
const admin = user => { if (!isAdmin(user)) throw new ApiError(403, "Administrator access required"); };
const oid = value => { if (!mongoose.isObjectIdOrHexString(value)) throw new ApiError(400, "Invalid identifier"); };
const clean = (v, limit = 60000) => { if (typeof v !== "string" || v.length > limit) throw new ApiError(400, "Invalid text or text exceeds limit"); return v.trim(); };
const fail = message => { throw new ApiError(400, message); };
const same = (a, b) => String(a || "") === String(b || "");
const positive = n => (typeof n === "number" && Number.isFinite(n) && n > 0 ? n : null);
const nonNegative = n => (typeof n === "number" && Number.isFinite(n) && n >= 0 ? n : null);
const awaitingKey = message => Object.assign(new ApiError(409, `Awaiting answer key: ${message}`), { code: "AWAITING_ANSWER_KEY" });
export const MANUAL_REVIEW_MESSAGE = "No answer key or AI checking prompt is set for this paper, so it is not AI-graded. Grade it by hand in this review screen.";
const manualReview = () => Object.assign(new ApiError(409, MANUAL_REVIEW_MESSAGE), { code: "MANUAL_REVIEW" });
const DEFAULT_PROMPT = "Grade strictly against the answer key and marking scheme; give concise constructive feedback.";
// Placeholder prompts stored by earlier versions — treated as "no prompt".
const PLACEHOLDER_PROMPTS = new Set(["built-in", DEFAULT_PROMPT]);

export const isSimpleMaterial = m => m?.format === "simple";

/** Slot-level defaults (2nd fallback for totals). */
export const slotDefaults = slot => ({ totalMarks: positive(slot?.totalMarks), passMark: positive(slot?.passingMarks) });

// ── assignment mode ─────────────────────────────────────────────────────────

/** Non-deleted paper files of a slot. */
export const liveFiles = slot => (slot?.files || []).filter(f => !f.isDeleted);

/** Single-file assignment: at most one non-deleted file (no variant rules). */
export const isSingleFileSlot = slot => liveFiles(slot).length <= 1;

export const ORIGINAL_FILE_LABEL = "Original file";

/** Display label of a learner's paper ("Original file" on single-file assignments). */
export const paperLabelFor = (slot, fileId, fallback = null) => {
  const file = (slot?.files || []).find(f => same(f._id, fileId));
  if (file && !file.isDeleted && isSingleFileSlot(slot)) return ORIGINAL_FILE_LABEL;
  return file?.label || file?.originalName || fallback || null;
};

// ── legacy package normaliser (legacy endpoint + old migration) ────────────
export const normalizeMaterial = (slot, input = {}, prior = null) => {
  if (!input || typeof input !== "object" || Array.isArray(input)) fail("Invalid grading package");
  const inherit = input.inherit || {};
  for (const k of ["key", "prompt", "total", "pass"]) if (inherit[k] !== undefined && typeof inherit[k] !== "boolean") fail("Invalid inheritance option");
  const key = inherit.key ? { text: clean(slot.answerKey || ""), pdf: null, name: null } : {
    text: clean(input.keyText ?? ""), pdf: input.keepPdf ? prior?.key?.pdf || null : null, name: input.keepPdf ? prior?.key?.name || null : null,
  };
  if (input.keyPdf && !inherit.key) {
    if (typeof input.keyPdf !== "string" || input.keyPdf.length > 2800000) fail("Answer key PDF too large");
    key.pdf = checkPdf(Buffer.from(input.keyPdf, "base64"), 2 * 1024 * 1024).toString("base64");
    key.name = clean(input.keyName || "answer-key.pdf", 200).replace(/[^a-zA-Z0-9._ -]/g, "_");
  }
  const scheme = input.scheme || {};
  const totalMarks = inherit.total ? slot.totalMarks : scheme.totalMarks;
  const passingMarks = inherit.pass ? slot.passingMarks : scheme.passingMarks;
  for (const n of [totalMarks, passingMarks]) if (n != null && (typeof n !== "number" || !Number.isFinite(n) || n < 0 || n > 100000)) fail("Invalid marking scheme totals");
  const questions = scheme.questions || [];
  if (!Array.isArray(questions) || questions.length > 100) fail("Invalid question list");
  const ids = new Set();
  const normalized = questions.map(q => {
    if (!q || typeof q !== "object") fail("Invalid question entry");
    const id = clean(q.id, 80);
    if (!id || ids.has(id) || !Number.isFinite(q.marks) || q.marks <= 0) fail("Question IDs must be unique and marks positive");
    ids.add(id);
    return { id, marks: q.marks, rubric: clean(q.rubric || "", 4000), modelAnswer: clean(q.modelAnswer || "", 8000) };
  });
  const criteria = scheme.criteria || [];
  if (!Array.isArray(criteria) || criteria.length > 50) fail("Invalid rubric criteria");
  const normalizedCriteria = criteria.map(c => { if (!c || !Number.isFinite(c.weight) || c.weight <= 0 || c.weight > 100) fail("Invalid rubric weight"); return { criterion: clean(c.criterion, 200), descriptor: clean(c.descriptor, 4000), weight: c.weight }; });
  if (criteria.length && Math.abs(normalizedCriteria.reduce((s,c) => s+c.weight,0)-100) > 0.000001) fail("Rubric weights must total 100%");
  return { key, prompt: inherit.prompt ? clean(slot.gradingPrompt || DEFAULT_PROMPT) : clean(input.prompt || ""),
    scheme: { totalMarks: totalMarks ?? null, passingMarks: passingMarks ?? null, questions: normalized, criteria: normalizedCriteria, rubric: clean(scheme.rubric || "", 12000) },
    notes: clean(input.notes || "", 12000), commonMistakes: clean(input.commonMistakes || "", 12000),
    inherit: { key: inherit.key === true, prompt: inherit.prompt === true, total: inherit.total === true, pass: inherit.pass === true } };
};

/** Does this material contain an answer key? (Free text: any non-empty text.) */
export const hasAnswerKey = material => {
  if (!material) return false;
  if (isSimpleMaterial(material)) return hasKeyText(material.answerKeyText || "");
  const s = material.scheme;
  return !!(material.key?.text || material.key?.pdf || (s?.questions?.length && s.questions.every(q => q.modelAnswer)));
};

/** The variant's OWN AI checking prompt ("" when it has none). */
export const variantPromptOf = material => {
  if (!material) return "";
  const p = String((isSimpleMaterial(material) ? material.aiPrompt : material.prompt) || "").trim();
  return PLACEHOLDER_PROMPTS.has(p) ? "" : p;
};

/** Prompt fallback: variant prompt → slot gradingPrompt → built-in default. */
export const resolvePrompt = (slot, material) => {
  const own = variantPromptOf(material);
  if (own) return { text: own, source: "variant" };
  const slotPrompt = String(slot?.gradingPrompt || "").trim();
  if (slotPrompt) return { text: slotPrompt, source: "slot" };
  return { text: DEFAULT_AI_CHECKING_PROMPT, source: "default" };
};

/**
 * Effective totals: variant value → slot default → null ("not set").
 * Without a slot, the totals mirrored at save time are used.
 */
export const effectiveTotals = (slot, material) => {
  if (!material) { const d = slotDefaults(slot); return { totalMarks: d.totalMarks, passMark: d.passMark }; }
  if (!isSimpleMaterial(material)) return { totalMarks: positive(material.scheme?.totalMarks), passMark: nonNegative(material.scheme?.passingMarks) };
  const d = slot ? slotDefaults(slot) : { totalMarks: positive(material.scheme?.totalMarks), passMark: nonNegative(material.scheme?.passingMarks) };
  return { totalMarks: positive(material.totalMarks) ?? d.totalMarks, passMark: nonNegative(material.passMark) ?? d.passMark };
};

// Legacy readiness checklist (kept for the legacy GET endpoint).
const legacyChecklist = (file, material) => {
  const s = material?.scheme;
  return { file: !!file?.url, verified: !!material && material.migrationRequiresReview !== true, answerKey: !!(material?.key?.text || material?.key?.pdf || s?.questions?.some(q => q.modelAnswer)) && !!(material?.key?.text || material?.key?.pdf || s?.questions?.every(q => q.modelAnswer)),
    prompt: !!material?.prompt, markingScheme: !!(s && Number.isFinite(s.totalMarks) && s.totalMarks > 0 && Number.isFinite(s.passingMarks) && s.passingMarks >= 0 && s.passingMarks <= s.totalMarks && s.questions.length && Math.abs(s.questions.reduce((a, q) => a + q.marks, 0) - s.totalMarks) < 0.000001) };
};

/**
 * Readiness for activation (multi-variant mode only): a PDF and a non-empty
 * answer key. Prompt and totals are optional (fallbacks) and only produce
 * warnings. Old complex packages keep their old checklist.
 * @returns {{ ready:boolean, missing:string[], warnings:string[] }}
 */
export const variantReadiness = (file, material, slot = null) => {
  const missing = [];
  const warnings = [];
  if (!file?.url || file.isDeleted) missing.push("PDF");
  if (!isSimpleMaterial(material) && material) {
    const c = legacyChecklist(file, material);
    if (!c.answerKey) missing.push("answer key");
    if (!c.verified) missing.push("verified setup");
    if (!c.prompt || !c.markingScheme) missing.push("complete grading setup");
    return { ready: !missing.length, missing, warnings };
  }
  if (!hasAnswerKey(material)) missing.push("answer key");
  if (material || slot) {
    const { totalMarks, passMark } = effectiveTotals(slot, material);
    if (totalMarks == null) warnings.push("No total marks: the AI gives per-question marks only");
    if (passMark == null) warnings.push("No pass mark: marks only, no pass/fail");
    else if (totalMarks != null && passMark > totalMarks) warnings.push("Pass mark is higher than total marks: pass/fail is skipped");
  }
  return { ready: !missing.length, missing, warnings };
};

export const checklist = (file, material) => {
  if (isSimpleMaterial(material)) {
    const r = variantReadiness(file, material);
    return { file: !r.missing.includes("PDF"), verified: true, answerKey: !r.missing.includes("answer key"), prompt: true, markingScheme: true };
  }
  return legacyChecklist(file, material);
};
const ready = (f, m) => Object.values(checklist(f, m)).every(Boolean);

/** Variant can be activated (eligible for random assignment)? */
export const canActivateVariant = (file, material, slot = null) => !!material && variantReadiness(file, material, slot).ready;

/**
 * Build a simple-format material. Effective totals are mirrored into the
 * legacy `scheme` shape so older readers keep working without changes.
 * The key text is stored exactly as written (free text).
 */
export const buildSimpleMaterial = ({ answerKeyText, aiPrompt, totalMarks, passMark, aiNotes }, effective, extra = {}) => {
  const detected = detectAnswerKey(answerKeyText || "");
  return {
    format: "simple",
    keyFormat: detected.format,
    answerKeyText: answerKeyText || "",
    answerKeyCount: detected.numbered ? detected.count : 0,
    aiPrompt: aiPrompt || "",
    totalMarks: totalMarks ?? null,
    passMark: passMark ?? null,
    aiNotes: aiNotes || "",
    ...extra,
    // ── legacy mirror (read-only compatibility) ──
    key: { text: answerKeyText || "", pdf: null, name: null },
    prompt: aiPrompt || "",
    notes: aiNotes || "",
    commonMistakes: "",
    scheme: {
      totalMarks: effective.totalMarks ?? null,
      passingMarks: effective.passMark ?? null,
      questions: detected.questions.map(q => ({ id: q.id, marks: q.marks, rubric: "", modelAnswer: "" })),
      criteria: [],
      rubric: "",
    },
    inherit: { key: false, prompt: !aiPrompt, total: totalMarks == null, pass: passMark == null },
  };
};

/** Simple editable view of any material (legacy materials mapped best-effort). */
export const simpleView = material => {
  if (!material) return { answerKeyText: "", aiPrompt: "", totalMarks: null, passMark: null, aiNotes: "" };
  if (isSimpleMaterial(material)) return { answerKeyText: material.answerKeyText || "", aiPrompt: material.aiPrompt || "", totalMarks: material.totalMarks ?? null, passMark: material.passMark ?? null, aiNotes: material.aiNotes || "" };
  return {
    answerKeyText: material.key?.text || "",
    aiPrompt: variantPromptOf(material),
    totalMarks: positive(material.scheme?.totalMarks),
    passMark: typeof material.scheme?.passingMarks === "number" && material.scheme.passingMarks > 0 ? material.scheme.passingMarks : null,
    aiNotes: [material.notes, material.commonMistakes].filter(Boolean).join("\n").slice(0, AI_NOTES_MAX),
  };
};

/**
 * How a paper is graded — the single source of truth (see header).
 * @param {object} slot      lean slot (files for the mode; +answerKey +gradingPrompt for fallbacks)
 * @param {object|null} material
 * @param {object} opts      { single } overrides the mode (unsaved forms)
 */
export const gradingPlan = (slot, material, { single } = {}) => {
  const singleFile = typeof single === "boolean" ? single : isSingleFileSlot(slot);
  if (material && !isSimpleMaterial(material)) return { mode: "ai", singleFile, legacy: true };
  const ownKey = String(material?.answerKeyText || "").trim();
  // Single-file assignments may fall back to the assignment-level answer key.
  const slotKey = singleFile ? String(slot?.answerKey || "").trim() : "";
  const answerKeyText = ownKey || slotKey;
  const prompt = resolvePrompt(slot, material);
  const hasOwnPrompt = prompt.source !== "default";
  const mode = answerKeyText || (singleFile && hasOwnPrompt) ? "ai" : singleFile ? "manual" : "awaiting";
  return { mode, singleFile, legacy: false, answerKeyText, keySource: ownKey ? "variant" : slotKey ? "slot" : null, prompt, hasOwnPrompt };
};

/**
 * Resolve the full grading configuration for one variant version.
 *   mode "awaiting" → throws "Awaiting answer key" (code AWAITING_ANSWER_KEY)
 *   mode "manual"   → throws (code MANUAL_REVIEW)
 * unless allowManual is set (publishing a hand-entered grade), in which case
 * a config without AI material is returned.
 * Missing totals are allowed: totalMarks / passMark are then null.
 */
export const gradingConfig = (slot, material, { allowManual = false, single } = {}) => {
  const plan = gradingPlan(slot, material, { single });
  if (plan.legacy) {
    const s = material.scheme || {};
    const prompt = resolvePrompt(slot, material);
    return { simple: false, mode: "ai", singleFile: plan.singleFile, scheme: s, totalMarks: s.totalMarks, passMark: s.passingMarks, answerKeyText: material.key?.text || "", aiPrompt: material.prompt || prompt.text, aiPromptSource: material.prompt ? "variant" : prompt.source, aiNotes: material.notes || "" };
  }
  const { totalMarks, passMark: rawPass } = effectiveTotals(slot, material);
  // A pass mark above the total cannot be met: skip pass/fail instead of failing everyone.
  const passMark = rawPass != null && (totalMarks == null || rawPass <= totalMarks) ? rawPass : null;
  if (plan.mode !== "ai") {
    if (!allowManual) {
      if (plan.mode === "manual") throw manualReview();
      throw awaitingKey(material ? "the answer key for this paper is empty" : "no answer key has been saved for this paper");
    }
    return {
      simple: true, mode: plan.mode, singleFile: plan.singleFile, answerKeyText: "", keySource: null, keyNumbered: false, keyFormat: "empty", answerKeyCount: 0,
      aiPrompt: "", aiPromptSource: null, hasOwnPrompt: false, aiNotes: material?.aiNotes || "", questions: [], totalMarks, passMark,
      scheme: { totalMarks, passingMarks: passMark, questions: [] },
    };
  }
  const detected = detectAnswerKey(plan.answerKeyText);
  return {
    simple: true,
    mode: "ai",
    singleFile: plan.singleFile,
    answerKeyText: plan.answerKeyText,
    keySource: plan.keySource,
    keyNumbered: detected.numbered,
    keyFormat: detected.format,
    answerKeyCount: detected.numbered ? detected.count : 0,
    aiPrompt: plan.prompt.text,
    aiPromptSource: plan.prompt.source,
    hasOwnPrompt: plan.hasOwnPrompt,
    aiNotes: material?.aiNotes || "",
    questions: detected.questions,
    totalMarks,
    passMark,
    scheme: { totalMarks, passingMarks: passMark, questions: detected.questions.map(q => ({ id: q.id, number: q.number, marks: q.marks })) },
  };
};

const getSlot = async (assignmentId, variantId) => {
  oid(assignmentId); oid(variantId);
  const slot = await Assignment.findById(assignmentId).select("+answerKey +gradingPrompt").lean();
  if (!slot) throw new ApiError(404, "Assessment slot not found");
  const file = slot?.files?.find(f => same(f._id, variantId));
  if (!file) throw new ApiError(404, "Variant not found in slot");
  return { slot, file };
};
const getVersion = (assignmentId, variantId, versionId) => versionId ? Version.findOne({ _id: versionId, assignmentId, variantId }).lean() : null;
const safeMaterial = m => m ? { ...m, key: { text: m.key?.text || "", name: m.key?.name || null, hasPdf: !!m.key?.pdf } } : null;

// ════════════════════════════════════════════════════════════════════════════
// Shared input validation (Answer Key modal + one-request variant save)
// ════════════════════════════════════════════════════════════════════════════

const toNum = (v, label, min, max) => {
  if (v === undefined || v === null || v === "") return null;
  const n = typeof v === "string" ? Number(v) : v;
  if (typeof n !== "number" || !Number.isFinite(n) || n < min || n > max) fail(`${label} must be a number between ${min} and ${max}`);
  return Math.round(n * 100) / 100;
};

/**
 * Validate the per-variant grading fields. The answer key is free text: its
 * format is NEVER validated (only its length). Everything is optional unless
 * the caller asks for it.
 * @param {object} slot   slot (for total / pass fallbacks)
 * @param {object} input  { answerKeyText, aiPrompt, totalMarks, passMark, aiNotes, confirmWarnings }
 * @param {object} opts   { requireKey, requireTotals, label } — label prefixes messages
 * @returns {{ values, effective, parsed, warnings:string[] }}
 *   Errors throw 400. Unconfirmed warnings are returned (the caller decides).
 */
export const validateVariantGradingInput = (slot, input, { requireKey = false, requireTotals = false, label = "" } = {}) => {
  const p = label ? `${label}: ` : "";
  const bad = m => fail(`${p}${m}`);
  if (!input || typeof input !== "object" || Array.isArray(input)) bad("Invalid answer key payload");
  if (input.answerKeyText !== undefined && input.answerKeyText !== null && typeof input.answerKeyText !== "string") bad("Answer key must be text");
  const answerKeyText = String(input.answerKeyText || "").replace(/\r\n?/g, "\n").trim();
  if (requireKey && !answerKeyText) bad("Answer key is required");
  if (answerKeyText.length > ANSWER_KEY_MAX_CHARS) bad(`Answer key must be at most ${ANSWER_KEY_MAX_CHARS} characters`);
  const parsed = detectAnswerKey(answerKeyText);

  if (input.aiPrompt !== undefined && input.aiPrompt !== null && typeof input.aiPrompt !== "string") bad("AI checking prompt must be text");
  const aiPrompt = String(input.aiPrompt || "").trim();
  if (aiPrompt.length > AI_PROMPT_MAX_CHARS) bad(`AI checking prompt must be at most ${AI_PROMPT_MAX_CHARS} characters`);
  if (input.aiNotes !== undefined && input.aiNotes !== null && typeof input.aiNotes !== "string") bad("Extra notes must be text");
  const aiNotes = String(input.aiNotes || "").trim();
  if (aiNotes.length > AI_NOTES_MAX) bad(`Extra notes must be at most ${AI_NOTES_MAX} characters`);

  const totalMarks = toNum(input.totalMarks, `${p}Total marks`, 1, 1000);
  const passMark = toNum(input.passMark, `${p}Pass mark`, 0, 1000);
  const d = slotDefaults(slot);
  const effective = { totalMarks: totalMarks ?? d.totalMarks, passMark: passMark ?? d.passMark };
  if (requireTotals && (effective.totalMarks == null || effective.passMark == null)) bad("Enter total marks and pass mark (this assignment has no default to fall back to)");

  // Only soft warnings (confirm to save) — never about the key's format.
  const warnings = [];
  if (effective.totalMarks != null && effective.passMark != null && effective.passMark > effective.totalMarks) {
    warnings.push(`Pass mark (${effective.passMark}) is higher than total marks (${effective.totalMarks}); pass/fail will be skipped until this is fixed`);
  }
  return { values: { answerKeyText, aiPrompt, totalMarks, passMark, aiNotes }, effective, parsed, warnings };
};

/** 422 with the warnings, so the client can ask "Save anyway?". */
export const warningsNeedConfirmation = (items) =>
  new ApiError(422, "Please check these warnings and confirm to save anyway.", { needsConfirmation: true, warnings: items });

// ════════════════════════════════════════════════════════════════════════════
// Config + test grading (no slot required)
// ════════════════════════════════════════════════════════════════════════════

/** GET /api/paper-assignments/variant-config — template + limits for the form. */
export const getVariantConfig = () => ({
  defaultPrompt: DEFAULT_AI_CHECKING_PROMPT,
  limits: {
    maxFiles: PAPER_MAX_FILES_PER_SLOT,
    maxFileMb: PAPER_MAX_FILE_MB,
    maxRequestMb: VARIANT_SAVE_MAX_REQUEST_MB,
    answerKeyMaxChars: ANSWER_KEY_MAX_CHARS,
    aiPromptMaxChars: AI_PROMPT_MAX_CHARS,
    testPdfMaxMb: TEST_PDF_MAX / 1024 / 1024,
  },
});

const presentResult = result => ({
  ...result,
  questions: result.questions.map(q => ({ ...q, awarded: q.score, max: q.maxScore })),
  totalAwarded: result.totalAwarded ?? result.total,
  totalMax: result.totalMax ?? null,
});

const readSample = (input) => {
  if (!input || typeof input !== "object") fail("Invalid test payload");
  if (input.text !== undefined && (typeof input.text !== "string" || input.text.length > 60000)) fail("Sample answer text is too long");
  if (input.pdf !== undefined && input.pdf !== null && (typeof input.pdf !== "string" || input.pdf.length > Math.ceil(TEST_PDF_MAX * 4 / 3) + 4)) fail("Sample PDF is too large (max 7 MB)");
  const pdf = input.pdf ? checkPdf(Buffer.from(input.pdf, "base64"), TEST_PDF_MAX) : undefined;
  const text = input.text || "";
  if (!text.trim() && !pdf) fail("Paste a sample answer or upload a sample PDF");
  return { text, pdf };
};

/** gradingConfig for "Test with sample answer": friendly 400s instead of grading states. */
const configForTest = (slot, material, opts = {}) => {
  try {
    return gradingConfig(slot, material, opts);
  } catch (err) {
    if (err.code === "MANUAL_REVIEW") throw new ApiError(400, "Add an answer key or an AI checking prompt to test AI grading.");
    if (err.code === "AWAITING_ANSWER_KEY") throw new ApiError(400, "Add an answer key to test AI grading for this variant.");
    throw err;
  }
};

/**
 * POST /api/paper-assignments/grading/test — run the REAL grading with a
 * variant's (unsaved) key + prompt. Works before the assignment exists.
 * Nothing is saved anywhere.
 * input: { answerKeyText, aiPrompt, totalMarks, passMark, assignmentId?, singleFile?, text?, pdf? }
 */
export const testDraftGrading = async (input = {}, user) => {
  admin(user);
  let slot = null;
  if (input.assignmentId) {
    oid(input.assignmentId);
    slot = await Assignment.findById(input.assignmentId).select("+gradingPrompt +answerKey totalMarks passingMarks files").lean();
    if (!slot) throw new ApiError(404, "Assignment not found");
  } else {
    // Unsaved assignment: the form may send its own slot defaults.
    slot = {
      totalMarks: Number(input.slotTotalMarks) || 0,
      passingMarks: Number(input.slotPassMark) || 0,
      gradingPrompt: typeof input.slotPrompt === "string" ? input.slotPrompt.slice(0, AI_PROMPT_MAX_CHARS) : "",
      answerKey: typeof input.slotAnswerKey === "string" ? input.slotAnswerKey.slice(0, ANSWER_KEY_MAX_CHARS) : "",
    };
  }
  const { text, pdf } = readSample(input);
  const { values, effective, warnings } = validateVariantGradingInput(slot, input, { requireKey: false, requireTotals: false, label: "" });
  // The form says which mode it is in (it may hold unsaved variants).
  const single = typeof input.singleFile === "boolean" ? input.singleFile : undefined;
  const cfg = configForTest(slot, buildSimpleMaterial(values, effective), { single });
  const result = await runSimpleGrading(cfg, { text, pdf });
  return { ...presentResult(result), usedDraft: true, aiPromptSource: cfg.aiPromptSource, keyFormat: cfg.keyFormat, keyWarnings: warnings };
};

// ════════════════════════════════════════════════════════════════════════════
// Per-variant Answer Key modal API (GET / PUT / TEST) — kept, now incl. prompt
// ════════════════════════════════════════════════════════════════════════════

// Best-effort key summary for the UI. Never errors or warnings about format.
const parseSummary = (text) => {
  const d = detectAnswerKey(text || "");
  return { questionCount: d.count, totalMarks: d.totalMarks, numbered: d.numbered, format: d.format, errors: [], warnings: [] };
};

export const getAnswerKey = async (assignmentId, variantId, user) => {
  admin(user);
  const { slot, file } = await getSlot(assignmentId, variantId);
  const version = await getVersion(slot._id, file._id, file.gradingVersionId);
  const material = version?.material;
  const view = simpleView(material);
  const defaults = slotDefaults(slot);
  const editor = version?.editedBy ? await User.findById(version.editedBy).select("name").lean() : null;
  const singleFile = isSingleFileSlot(slot);
  return {
    assignmentId: slot._id,
    variantId: file._id,
    variantName: file.label || file.originalName,
    label: file.label || "",
    isActive: file.isActive === true,
    isDeleted: !!file.isDeleted,
    versionId: file.gradingVersionId || null,
    ...view,
    aiPromptSource: resolvePrompt(slot, material).source,
    hasAnswerKey: hasAnswerKey(material),
    readiness: variantReadiness(file, material, slot),
    singleFile,
    gradingMode: gradingPlan(slot, material).mode,
    isLegacyFormat: !!material && !isSimpleMaterial(material),
    legacyHasPdfKey: !!material?.key?.pdf && !isSimpleMaterial(material),
    defaults: { totalMarks: defaults.totalMarks, passMark: defaults.passMark, slotTotalMarks: defaults.totalMarks, slotPassMark: defaults.passMark, hasSlotPrompt: !!String(slot.gradingPrompt || "").trim(), hasSlotAnswerKey: singleFile && !!String(slot.answerKey || "").trim() },
    defaultPrompt: DEFAULT_AI_CHECKING_PROMPT,
    parsed: parseSummary(view.answerKeyText),
    updatedAt: version?.createdAt || null,
    updatedBy: editor?.name || (version ? "Migration" : null),
  };
};

/**
 * Persist new material for ONE variant (Answer Key modal). Creates an
 * immutable version and points the variant at it. Everything is optional;
 * only an ACTIVE variant of a multi-variant assignment needs a key.
 */
export const saveAnswerKey = async (assignmentId, variantId, input, user) => {
  admin(user);
  const { slot, file } = await getSlot(assignmentId, variantId);
  if (file.isDeleted) fail("Deleted variants cannot be edited");
  if (input?.expectedVersionId !== undefined && input.expectedVersionId !== null) {
    oid(input.expectedVersionId);
    if (!same(input.expectedVersionId, file.gradingVersionId)) throw new ApiError(409, "This answer key was changed by someone else. Reload and try again.");
  }
  const name = file.label || file.originalName;
  const singleFile = isSingleFileSlot(slot);
  const { values, effective, warnings } = validateVariantGradingInput(slot, input, { requireKey: false, requireTotals: false });
  if (!singleFile && file.isActive && !values.answerKeyText) fail(`"${name}" is active, so it needs an answer key. Add the key, or deactivate this variant first.`);
  if (warnings.length && input.confirmWarnings !== true) throw warningsNeedConfirmation([{ label: name, warnings }]);
  const prior = await getVersion(slot._id, file._id, file.gradingVersionId);

  if (isSimpleMaterial(prior?.material)) {
    const p = prior.material;
    if (p.answerKeyText === values.answerKeyText && (p.aiPrompt || "") === values.aiPrompt && (p.totalMarks ?? null) === values.totalMarks && (p.passMark ?? null) === values.passMark && (p.aiNotes || "") === values.aiNotes) {
      return getAnswerKey(assignmentId, variantId, user);
    }
  }

  const material = buildSimpleMaterial(values, effective);
  const readiness = variantReadiness(file, material, slot);
  const version = await Version.create({ assignmentId: slot._id, variantId: file._id, parentId: file.gradingVersionId || null, material, editedBy: user._id, reason: "Answer key saved" });
  const changed = await Assignment.updateOne(
    { _id: slot._id, files: { $elemMatch: { _id: file._id, gradingVersionId: file.gradingVersionId || null, isDeleted: { $ne: true } } } },
    { $set: {
      "files.$.gradingVersionId": version._id,
      "files.$.gradingStatus": readiness.ready ? "ready" : "draft",
      "files.$.answerKeyCount": material.answerKeyCount,
      "files.$.totalMarks": values.totalMarks,
      "files.$.passMark": values.passMark,
      ...(readiness.ready ? {} : { "files.$.isActive": false }),
    } },
  );
  if (!changed.modifiedCount) {
    await Version.deleteOne({ _id: version._id });
    throw new ApiError(409, "This answer key was changed by someone else. Reload and try again.");
  }

  const released = await releaseAwaitingSubmissions(slot._id, file._id);
  const keyInfo = material.keyFormat === "numbered" ? `${material.answerKeyCount} answers` : material.keyFormat === "free_text" ? "free-text key" : "no key";
  // Never log key or prompt text.
  await auditService.log({
    action: "VARIANT_ANSWER_KEY_SAVED",
    entity: "Assignment",
    entityId: slot._id,
    performedBy: user._id,
    details: `Saved answer key for "${name}" in "${slot.title}" (${keyInfo}, total ${effective.totalMarks ?? "not set"}, pass ${effective.passMark ?? "not set"}, prompt: ${values.aiPrompt ? "custom" : "fallback"})`,
    changes: { variantId: file._id, oldVersionId: file.gradingVersionId || null, newVersionId: version._id, releasedSubmissions: released },
  });

  return getAnswerKey(assignmentId, variantId, user);
};

/**
 * Submissions that were waiting ("awaiting answer key" / "pending manual
 * review") go back to "idle" once the paper can be AI-graded. Never touches
 * graded submissions (their state is already "idle"). Never throws.
 */
export const releaseAwaitingSubmissions = async (assignmentId, variantId) => {
  try {
    const { slot, file } = await getSlot(assignmentId, variantId);
    const version = await getVersion(slot._id, file._id, file.gradingVersionId);
    if (gradingPlan(slot, version?.material).mode !== "ai") return 0;
    const res = await Submission.updateMany(
      { assignmentId: slot._id, variantId: file._id, gradingState: { $in: ["awaiting_grading_setup", "pending_manual_review"] } },
      { $set: { gradingState: "idle", gradingError: "" } },
    );
    return res.modifiedCount || 0;
  } catch (err) {
    console.error("[variant-grading] release waiting submissions failed:", err.message);
    return 0;
  }
};

/** Same, for every live paper of a slot (assignment-level key / prompt changed). */
export const releaseAwaitingForSlot = async (assignmentId) => {
  try {
    const slot = await Assignment.findById(assignmentId).select("files").lean();
    let released = 0;
    for (const f of liveFiles(slot)) released += await releaseAwaitingSubmissions(assignmentId, f._id);
    return released;
  } catch (err) {
    console.error("[variant-grading] slot release failed:", err.message);
    return 0;
  }
};

/** Test grading inside the Answer Key modal (unsaved draft or saved key). */
export const testAnswerKey = async (assignmentId, variantId, input = {}, user) => {
  admin(user);
  const { slot, file } = await getSlot(assignmentId, variantId);
  const { text, pdf } = readSample(input);
  let cfg;
  let usedDraft = false;
  if (input.draft) {
    const { values, effective } = validateVariantGradingInput(slot, input.draft, { requireKey: false, requireTotals: false });
    cfg = configForTest(slot, buildSimpleMaterial(values, effective));
    usedDraft = true;
  } else {
    const version = await getVersion(slot._id, file._id, file.gradingVersionId);
    cfg = configForTest(slot, version?.material || null);
    if (!cfg.simple) {
      const legacy = await runVariantGrading(version.material, { text, pdf });
      return { ...presentResult(legacy), usedDraft: false, legacyFormat: true };
    }
  }
  const result = await runSimpleGrading(cfg, { text, pdf });
  return { ...presentResult(result), usedDraft, aiPromptSource: cfg.aiPromptSource, keyFormat: cfg.keyFormat, keyWarnings: [] };
};

// ════════════════════════════════════════════════════════════════════════════
// LEGACY complex package API — kept so existing callers keep working.
// ════════════════════════════════════════════════════════════════════════════
export const getVariantGrading = async (assignmentId, variantId, user) => {
  admin(user);
  const { slot, file } = await getSlot(assignmentId, variantId);
  const version = await getVersion(slot._id, file._id, file.gradingVersionId);
  const history = await Version.find({ assignmentId, variantId }).select("-material").sort({ createdAt: -1 }).lean();
  return { status: file.gradingStatus || "draft", versionId: file.gradingVersionId || null, material: safeMaterial(version?.material), checklist: checklist(file, version?.material), history, defaults: { totalMarks: slot.totalMarks, passingMarks: slot.passingMarks, promptAvailable: !!slot.gradingPrompt, keyAvailable: !!slot.answerKey } };
};
export const saveVariantGrading = async (assignmentId, variantId, input, user) => {
  admin(user);
  const { slot, file } = await getSlot(assignmentId, variantId);
  if (file.isDeleted) fail("Deleted variants cannot be edited");
  if (!same(input.expectedVersionId, file.gradingVersionId)) throw new ApiError(409, "Grading configuration changed; reload first");
  if (!["draft", "ready", "archived"].includes(input.status)) fail("Invalid grading status");
  const prior = await getVersion(slot._id, file._id, file.gradingVersionId);
  let material;
  if (input.rollbackId) {
    oid(input.rollbackId);
    const old = await getVersion(slot._id, file._id, input.rollbackId);
    if (!old) throw new ApiError(404, "Version not found");
    material = old.material;
  } else material = normalizeMaterial(slot, input, prior?.material);
  if (input.status === "ready" && !ready(file, material)) fail("Complete the readiness checklist before marking ready");
  const version = await Version.create({ assignmentId, variantId, parentId: file.gradingVersionId || null, material, editedBy: user._id, reason: clean(input.reason || (input.rollbackId ? "Rollback" : "Configuration edit"), 500) });
  const changed = await Assignment.updateOne({ _id: assignmentId, files: { $elemMatch: { _id: file._id, gradingVersionId: file.gradingVersionId || null, isDeleted: { $ne: true } } } }, { $set: { "files.$.gradingVersionId": version._id, "files.$.gradingStatus": input.status, ...(input.status !== "ready" ? { "files.$.isActive": false } : {}) } });
  if (!changed.modifiedCount) { await Version.deleteOne({ _id: version._id }); throw new ApiError(409, "Concurrent configuration change; reload first"); }
  if (input.status === "ready") {
    await PaperAssignment.updateMany({ assignmentId, fileId: variantId, gradingVersionId: null }, { $set: { gradingVersionId: version._id } });
  }
  return getVariantGrading(assignmentId, variantId, user);
};
export const testVariantGrading = async (assignmentId, variantId, input, user) => {
  admin(user);
  const { slot, file } = await getSlot(assignmentId, variantId);
  const version = await getVersion(slot._id, file._id, file.gradingVersionId);
  if (!version || !Object.entries(checklist(file, version.material)).every(([k, v]) => k === "verified" || v)) fail("Save a complete grading package before testing");
  if (input.pdf && (typeof input.pdf !== "string" || input.pdf.length > 2800000)) fail("Sample PDF too large");
  const pdf = input.pdf ? checkPdf(Buffer.from(input.pdf, "base64"), 2 * 1024 * 1024) : undefined;
  if (isSimpleMaterial(version.material)) return presentResult(await runSimpleGrading(configForTest(slot, version.material), { text: input.text || "", pdf }));
  return runVariantGrading(version.material, { text: input.text || "", pdf });
};

// ════════════════════════════════════════════════════════════════════════════
// SUBMISSION GRADING
// ════════════════════════════════════════════════════════════════════════════

/**
 * Grading material for a submission — ALWAYS the learner's own variant
 * (submission.variantId, stored at submit time). Never another variant.
 *
 *   purpose "ai_run"  → the variant's CURRENT material (a learner who submits
 *                       after a key edit is graded with the new key). Throws
 *                       AWAITING_ANSWER_KEY / MANUAL_REVIEW when AI can't run.
 *   purpose "publish" → the version the reviewed AI draft used; else the version
 *                       of the last published grade; else the current material.
 *                       A hand-entered grade can always be published, even
 *                       without any key or prompt (version may then be null).
 */
export const resolveSubmissionVersion = async (submission, { purpose = "publish" } = {}) => {
  const variantId = submission.variantId || submission.paperFile?.fileId;
  if (!variantId || (submission.variantId && submission.paperFile?.fileId && !same(submission.variantId, submission.paperFile.fileId))) throw new ApiError(409, "Submission has no verified variant; administrator must resolve grading setup");
  const { slot, file } = await getSlot(submission.assignmentId?._id || submission.assignmentId, variantId).catch(err => { if (err.statusCode === 404) throw awaitingKey("the learner's original paper variant is missing"); throw err; });

  // Simple materials are always usable (the grading plan decides); legacy
  // packages must still pass their old checklist.
  const usable = v => !!v && (isSimpleMaterial(v.material) || ready(file, v.material));
  let version = null;
  const draft = submission.aiDraft;
  const draftOpen = purpose !== "ai_run" && !!draft?.generatedAt && !draft.accepted;
  const draftVersionId = draftOpen ? draft.snapshot?.answerKeyVersionId : null;
  const variantName = file.label || file.originalName;
  if (draftVersionId) {
    // Publishing a reviewed draft: strictly the material that draft used.
    version = await getVersion(slot._id, file._id, draftVersionId);
    if (!version) throw awaitingKey(`the answer key version used by the AI draft for "${variantName}" is missing; re-run AI grading`);
  } else {
    const candidates = purpose === "ai_run" ? [file.gradingVersionId] : [submission.variantGradingVersionId, file.gradingVersionId];
    for (const id of candidates.filter(Boolean)) {
      const v = await getVersion(slot._id, file._id, id);
      if (usable(v)) { version = v; break; }
    }
  }
  const config = gradingConfig(slot, version?.material || null, { allowManual: purpose !== "ai_run" });

  // When publishing, validate edited marks against the questions and maxima
  // the AI actually returned (draft) or the last published grade — the key's
  // own numbering is only an estimate, and a free-text key has none.
  if (purpose !== "ai_run" && config.simple) {
    const sameVersion = same(submission.variantGradingVersionId, version?._id);
    const source = draftOpen ? draft.variantQuestions : (sameVersion ? submission.variantQuestionGrades : null);
    if (source?.length) {
      if (config.keyNumbered) {
        const maxById = new Map(source.map(q => [q.id, q.maxScore]));
        config.scheme = { ...config.scheme, questions: config.scheme.questions.map(q => (positive(maxById.get(q.id)) ? { ...q, marks: maxById.get(q.id) } : q)) };
      } else {
        config.scheme = { ...config.scheme, questions: source.filter(q => q?.id && positive(q.maxScore)).map(q => ({ id: q.id, number: q.questionNumber ?? null, marks: q.maxScore })) };
      }
    }
  }
  return { variantId, version, scheme: config.scheme, config, variantName, paperLabel: paperLabelFor(slot, file._id, variantName) };
};
export const isVariantSubmission = async submission => !!(submission.variantId || submission.paperFile?.fileId || await Assignment.exists({ _id: submission.assignmentId?._id || submission.assignmentId,  $or: [{ "files.0": { $exists: true } }, { "file.url": { $type: "string", $ne: "" } }] }));

/** Small, learner-safe snapshot (no key or prompt text). */
export const gradingSnapshot = (variantId, version, config = null, variantName = null) => ({
  variantId,
  variantName,
  format: version && !isSimpleMaterial(version.material) ? "legacy" : "simple",
  answerKeyVersionId: version?._id || null,
  promptVersionId: version?._id || null,
  markingSchemeVersionId: version?._id || null,
  gradingMode: config?.mode || "ai",
  keyFormat: config?.keyFormat || null,
  totalMarks: config?.totalMarks ?? version?.material?.scheme?.totalMarks ?? null,
  passingMarks: config?.passMark ?? version?.material?.scheme?.passingMarks ?? null,
  at: new Date(),
});

/** Admin-only snapshot of the exact key + prompt used (select:false field). */
export const keySnapshot = (variant) => ({
  variantId: variant.variantId,
  variantName: variant.variantName || null,
  versionId: variant.version?._id || null,
  gradingMode: variant.config.mode || "ai",
  keyFormat: variant.config.keyFormat || null,
  keySource: variant.config.keySource || null,
  answerKeyText: variant.config.answerKeyText || "",
  aiPrompt: variant.config.aiPrompt || "",
  aiPromptSource: variant.config.aiPromptSource || null,
  aiNotes: variant.config.aiNotes || "",
  totalMarks: variant.config.totalMarks ?? null,
  passMark: variant.config.passMark ?? null,
  at: new Date(),
});

export const gradeVariantSubmission = async (id, user, reason = "AI grading / re-grading", expectedAttempt) => {
  admin(user); oid(id);
  reason = clean(reason || "AI grading / re-grading", 1000);
  if (!reason) fail("Grading reason required");
  const token = crypto.randomUUID(); const now = new Date();
  // Atomic lock → only one grading run per submission at a time.
  const sub = await Submission.findOneAndUpdate({ _id: id, ...(expectedAttempt===undefined?{}:{status:"submitted",totalScore:null,resubmissionCount:expectedAttempt}), $or: [{ gradingLockUntil: null }, { gradingLockUntil: { $lt: now } }] }, { $set: { gradingLockToken: token, gradingLockUntil: new Date(now.getTime() + (expectedAttempt===undefined ? GRADING_LOCK_MS : 150000)), gradingState: "running" } }, { new: true }).select("+ioshHash").populate("answers");
  if (!sub) throw new ApiError(409, "Submission missing or AI grading is already running");
  const filter = { _id: id, gradingLockToken: token };
  try {
    const variant = await resolveSubmissionVersion(sub, { purpose: "ai_run" });
    const pdf = managed(sub.assignmentId) ? await original(sub) : sub.submissionFile?.url ? await fetchSubmissionPdf(sub.submissionFile.url) : undefined;
    const text = sub.answers.length ? JSON.stringify(sub.answers.map(a => ({ questionId: String(a.questionId), answer: a.textAnswer, selectedOption: a.selectedOption }))) : "";
    const result = managed(sub.assignmentId) ? await gradeIosh(sub,variant,pdf,user) : variant.config.simple
      ? await runSimpleGrading(variant.config, { text, pdf })
      : await runVariantGrading(variant.version.material, { text, pdf });
    const snapshot = gradingSnapshot(variant.variantId, variant.version, variant.config, variant.variantName);
    if(result.hash)snapshot.originalSHA256=result.hash;
    const alreadyGraded = sub.totalScore != null || !!sub.gradedAt;
    const draft = { questionGrades: [], variantQuestions: result.questions, overallFeedback: result.overallFeedback, suggestedPass: result.suggestedPass ?? null, score: result.total, confidence: result.confidence, needsHumanReview: result.needsHumanReview, reviewReasons: result.reviewReasons || [], generatedAt: new Date(), accepted: false, snapshot };
    const saved = await Submission.findOneAndUpdate({ ...filter, updatedAt: sub.updatedAt }, {
      $set: {
        variantId: variant.variantId,
        variantGradingVersionId: variant.version?._id || null,
        ...(alreadyGraded ? {} : { variantTotalMarks: variant.config.totalMarks ?? null, variantPassingMarks: variant.config.passMark ?? null }),
        aiDraft: draft,
        gradingKeySnapshot: keySnapshot(variant),
        gradingState: "draft_ready",
        gradingError: "",
        needsHumanReview: result.needsHumanReview,
        ...(alreadyGraded || ["graded", "approved"].includes(sub.status) ? {} : { status: "ai_reviewed" }),
      },
      $push: { gradingHistory: { action: "ai_run", actor: user._id, actorName: user.name || null, at: new Date(), reason, oldScore: sub.aiDraft?.score ?? null, newScore: result.total, oldDraft: sub.aiDraft, snapshot } },
    }, { new: true });
    if (!saved) throw new ApiError(409, "Submission changed during grading; retry");
    return saved;
  } catch (err) {
    const manual = err.code === "MANUAL_REVIEW";
    const setup = !manual && (err.code === "AWAITING_ANSWER_KEY" || (err.statusCode === 409 && /setup|verified variant/.test(err.message)));
    await Submission.updateOne(filter, { $set: { gradingState: manual ? "pending_manual_review" : setup ? "awaiting_grading_setup" : "failed", gradingError: err.isOperational ? err.message : "AI grading failed; retry from the admin panel", needsHumanReview: true } });
    console.error("[variant-grading]", String(id), err.statusCode || "failure", err.isOperational ? err.message : "");
    throw err.isOperational ? err : new ApiError(502, "AI grading failed; retry from the admin panel");
  } finally { await Submission.updateOne(filter, { $unset: { gradingLockToken: 1, gradingLockUntil: 1 } }, { timestamps: false }); }
};
export const assertNotGrading = submission => { if (submission.gradingLockUntil && submission.gradingLockUntil > new Date()) throw new ApiError(409, "AI grading is running; retry after it finishes"); };

/**
 * Submit-time helper for a new submission on a paper (variant or single file):
 *   • AI-gradable  → pins the paper's CURRENT version (if any) + its totals;
 *   • single-file without key or prompt → "pending manual review" (no AI run);
 *   • multi-variant without key → "awaiting answer key".
 * Never throws — a learner's submission must not fail because of setup.
 */
export const submitTimeGradingFields = async (assignmentId, paperFile) => {
  if (!paperFile?.fileId) return {};
  try {
    let slotId = assignmentId;
    if (!slotId) slotId = (await Assignment.findOne({ "files._id": paperFile.fileId }).select("_id").lean())?._id;
    if (!slotId) return {};
    const { slot, file } = await getSlot(slotId, paperFile.fileId);
    const version = await getVersion(slot._id, file._id, file.gradingVersionId);
    const config = gradingConfig(slot, version?.material || null, { allowManual: true });
    if (config.mode === "awaiting") {
      return { variantGradingVersionId: null, gradingState: "awaiting_grading_setup", gradingError: `Awaiting answer key: ${version?.material ? "the answer key for this paper is empty" : "no answer key has been saved for this paper"}` };
    }
    const fields = { variantGradingVersionId: version?._id || null, variantTotalMarks: config.totalMarks ?? null, variantPassingMarks: config.passMark ?? null };
    if (config.mode === "manual") return { ...fields, gradingState: "pending_manual_review", gradingError: "" };
    return fields;
  } catch (err) {
    if (err.code === "AWAITING_ANSWER_KEY") return { variantGradingVersionId: null, gradingState: "awaiting_grading_setup", gradingError: err.message };
    console.error("[variant-grading] submit-time lookup failed:", err.message);
    return {};
  }
};
