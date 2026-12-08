import mongoose from "mongoose";
import crypto from "node:crypto";
import Assignment from "../models/Assignment.js";
import Submission from "../models/Submission.js";
import PaperAssignment from "../models/PaperAssignment.js";
import Version from "../models/VariantGradingVersion.js";
import ApiError from "../utils/ApiError.js";
import { checkPdf, fetchSubmissionPdf, runVariantGrading } from "./gradingPromptBuilder.js";

const admin = user => { if (!["admin", "super_admin"].includes(user?.role)) throw new ApiError(403, "Administrator access required"); };
const oid = value => { if (!mongoose.isObjectIdOrHexString(value)) throw new ApiError(400, "Invalid identifier"); };
const clean = (v, limit = 60000) => { if (typeof v !== "string" || v.length > limit) throw new ApiError(400, "Invalid text or text exceeds limit"); return v.trim(); };
const fail = message => { throw new ApiError(400, message); };
const same = (a, b) => String(a || "") === String(b || "");
const DEFAULT_PROMPT = "Grade strictly against the answer key and marking scheme; give concise constructive feedback.";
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
export const checklist = (file, material) => {
  const s = material?.scheme;
  return { file: !!file?.url, verified: !!material && material.migrationRequiresReview !== true, answerKey: !!(material?.key?.text || material?.key?.pdf || s?.questions?.some(q => q.modelAnswer)) && !!(material?.key?.text || material?.key?.pdf || s?.questions?.every(q => q.modelAnswer)),
    prompt: !!material?.prompt, markingScheme: !!(s && Number.isFinite(s.totalMarks) && s.totalMarks > 0 && Number.isFinite(s.passingMarks) && s.passingMarks >= 0 && s.passingMarks <= s.totalMarks && s.questions.length && Math.abs(s.questions.reduce((a, q) => a + q.marks, 0) - s.totalMarks) < 0.000001) };
};
const ready = (f, m) => Object.values(checklist(f, m)).every(Boolean);
const getSlot = async (assignmentId, variantId) => {
  oid(assignmentId); oid(variantId);
  const slot = await Assignment.findById(assignmentId).select("+answerKey +gradingPrompt").lean();
  const file = slot?.files?.find(f => same(f._id, variantId));
  if (!file) throw new ApiError(404, "Variant not found in slot");
  return { slot, file };
};
const getVersion = (assignmentId, variantId, versionId) => versionId ? Version.findOne({ _id: versionId, assignmentId, variantId }).lean() : null;
const safeMaterial = m => m ? { ...m, key: { text: m.key.text, name: m.key.name, hasPdf: !!m.key.pdf } } : null;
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
    await Submission.updateMany({ assignmentId, variantId, variantGradingVersionId: null, gradedAt: null, totalScore: null, $or: [{ gradingLockUntil: null }, { gradingLockUntil: { $lt: new Date() } }] }, { $set: { variantGradingVersionId: version._id, variantTotalMarks: material.scheme.totalMarks, variantPassingMarks: material.scheme.passingMarks } });
  }
  return getVariantGrading(assignmentId, variantId, user);
};
export const testVariantGrading = async (assignmentId, variantId, input, user) => {
  admin(user);
  const { slot, file } = await getSlot(assignmentId, variantId);
  const version = await getVersion(slot._id, file._id, file.gradingVersionId);
  if (!version || !Object.entries(checklist(file, version.material)).every(([k, v]) => k === "verified" || v)) fail("Save a complete grading package before testing");
  if (input.pdf && (typeof input.pdf !== "string" || input.pdf.length > 2800000)) fail("Sample PDF too large");
  return runVariantGrading(version.material, { text: input.text || "", pdf: input.pdf ? checkPdf(Buffer.from(input.pdf, "base64"), 2 * 1024 * 1024) : undefined });
};
export const resolveSubmissionVersion = async submission => {
  const variantId = submission.variantId || submission.paperFile?.fileId;
  if (!variantId || (submission.variantId && submission.paperFile?.fileId && !same(submission.variantId, submission.paperFile.fileId))) throw new ApiError(409, "Submission has no verified variant; administrator must resolve grading setup");
  const { slot, file } = await getSlot(submission.assignmentId?._id || submission.assignmentId, variantId).catch(err => { if (err.statusCode === 404) throw new ApiError(409, "Awaiting grading setup: original variant missing"); throw err; });
  if (!submission.variantGradingVersionId && file.gradingStatus !== "ready") throw new ApiError(409, "Awaiting grading setup: the variant is not ready");
  const version = await getVersion(slot._id, file._id, submission.variantGradingVersionId || file.gradingVersionId);
  if (!ready(file, version?.material)) throw new ApiError(409, "Awaiting grading setup: variant has no complete grading package");
  return { variantId, version, scheme: version.material.scheme };
};
export const isVariantSubmission = async submission => !!(submission.variantId || submission.paperFile?.fileId || await Assignment.exists({ _id: submission.assignmentId?._id || submission.assignmentId,  $or: [{ "files.0": { $exists: true } }, { "file.url": { $type: "string", $ne: "" } }] }));
export const gradingSnapshot = (variantId, version) => ({ variantId, answerKeyVersionId: version._id, promptVersionId: version._id, markingSchemeVersionId: version._id, totalMarks: version.material.scheme.totalMarks, passingMarks: version.material.scheme.passingMarks, at: new Date() });
export const gradeVariantSubmission = async (id, user, reason = "AI grading / re-grading") => {
  admin(user); oid(id);
  reason = clean(reason, 1000);
  if (!reason) fail("Grading reason required");
  const token = crypto.randomUUID(); const now = new Date();
  const sub = await Submission.findOneAndUpdate({ _id: id, $or: [{ gradingLockUntil: null }, { gradingLockUntil: { $lt: now } }] }, { $set: { gradingLockToken: token, gradingLockUntil: new Date(now.getTime() + 120000), gradingState: "running" } }, { new: true }).populate("answers");
  if (!sub) throw new ApiError(409, "Submission missing or grading already running");
  const filter = { _id: id, gradingLockToken: token };
  try {
    const { variantId, version, scheme } = await resolveSubmissionVersion(sub);
    const pdf = sub.submissionFile?.url ? await fetchSubmissionPdf(sub.submissionFile.url) : undefined;
    const text = sub.answers.length ? JSON.stringify(sub.answers.map(a => ({ questionId: String(a.questionId), answer: a.textAnswer, selectedOption: a.selectedOption }))) : "";
    const result = await runVariantGrading(version.material, { text, pdf });
    const snapshot = gradingSnapshot(variantId, version);
    const draft = { questionGrades: [], variantQuestions: result.questions, overallFeedback: result.overallFeedback, suggestedPass: result.suggestedPass, score: result.total, confidence: result.confidence, needsHumanReview: result.needsHumanReview, generatedAt: new Date(), accepted: false, snapshot };
    const saved = await Submission.findOneAndUpdate({ ...filter, updatedAt: sub.updatedAt }, { $set: { variantId, variantGradingVersionId: version._id, ...(sub.totalScore != null || sub.gradedAt ? {} : { variantTotalMarks: scheme.totalMarks, variantPassingMarks: scheme.passingMarks }), aiDraft: draft, gradingState: "draft_ready", gradingError: "", needsHumanReview: result.needsHumanReview, ...(sub.totalScore != null || sub.gradedAt || ["graded", "approved"].includes(sub.status) ? {} : { status: "ai_reviewed" }) }, $push: { gradingHistory: { action: "ai_run", actor: user._id, at: new Date(), reason, oldScore: sub.aiDraft?.score, newScore: result.total, oldDraft: sub.aiDraft, snapshot } } }, { new: true });
    if (!saved) throw new ApiError(409, "Submission changed during grading; retry");
    return saved;
  } catch (err) {
    const setup = err.statusCode === 409 && /setup|verified variant/.test(err.message);
    await Submission.updateOne(filter, { $set: { gradingState: setup ? "awaiting_grading_setup" : "failed", gradingError: err.isOperational ? err.message : "AI grading failed; retry manually", needsHumanReview: true } });
    console.error("[variant-grading]", String(id), err.statusCode || "failure");
    throw err.isOperational ? err : new ApiError(502, "AI grading failed; retry manually");
  } finally { await Submission.updateOne(filter, { $unset: { gradingLockToken: 1, gradingLockUntil: 1 } }, { timestamps: false }); }
};
export const assertNotGrading = submission => { if (submission.gradingLockUntil && submission.gradingLockUntil > new Date()) throw new ApiError(409, "AI grading is running; retry after it finishes"); };
