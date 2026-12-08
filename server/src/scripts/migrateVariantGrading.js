import "dotenv/config";
import mongoose from "mongoose";
import crypto from "node:crypto";
import Assignment from "../models/Assignment.js";
import User from "../models/User.js";
import "../models/Question.js";
import PaperAssignment from "../models/PaperAssignment.js";
import Submission from "../models/Submission.js";
import Version from "../models/VariantGradingVersion.js";
import { normalizeMaterial, checklist } from "../services/variantGradingService.js";

const dry = !process.argv.includes("--apply");
const trustShared = process.argv.includes("--trust-shared-key");
const same = (a, b) => String(a || "") === String(b || "");
const stableId = (kind, id) => new mongoose.Types.ObjectId(crypto.createHash("sha256").update(`${kind}:${id}`).digest("hex").slice(0, 24));
const log = (event, data) => console.log(JSON.stringify({ dryRun: dry, event, ...data }));
try {
  if (!process.env.MONGO_URI) throw new Error("MONGO_URI required");
  await mongoose.connect(process.env.MONGO_URI, { autoIndex: !dry });
  for await (const slot of Assignment.find({ $or: [{ "files.0": { $exists: true } }, { "file.url": { $type: "string" } }] }).select("+answerKey +gradingPrompt").populate("questions").lean().cursor()) {
    if (!slot.files?.length && slot.file?.url) {
      const file = { _id: stableId("single-paper", slot._id), url: slot.file.url, public_id: slot.file.public_id, originalName: slot.file.originalName || "paper.pdf", isLegacy: true, isActive: true, isDeleted: false };
      log("convert_single_file", { assignmentId: slot._id, variantId: file._id });
      if (!dry) await Assignment.updateOne({ _id: slot._id, "files.0": { $exists: false } }, { $push: { files: file } }, { timestamps: false });
      slot.files = [file];
    }
    if (slot.files?.length === 1 && slot.files[0].isLegacy) {
      const file = slot.files[0];
      const learners = await User.distinct("_id", { role: "student", enrolledCourses: slot.courseId });
      const submitted = await Submission.distinct("studentId", { assignmentId: slot._id });
      for (const studentId of new Set([...learners, ...submitted].map(String))) {
        if (!dry) await PaperAssignment.updateOne({ assignmentId: slot._id, studentId }, { $setOnInsert: { assignmentId: slot._id, courseId: slot.courseId, studentId, fileId: file._id, fileName: file.originalName, assignedByLabel: "migration", method: "migration", history: [{ newFileId: file._id, newFileName: file.originalName, assignedByLabel: "migration", method: "migration", source: "single-file-grading-migration" }] } }, { upsert: true });
      }
    }
    const versions = new Map();
    for (const file of slot.files || []) {
      if (file.gradingVersionId) {
        const v = await Version.findOne({ _id: file.gradingVersionId, assignmentId: slot._id, variantId: file._id }).lean();
        if (v) versions.set(String(file._id), v);
        continue;
      }
      const total = Number(slot.totalMarks || 0);
      const qs = (slot.questions || []).filter(q => Number(q.marks) > 0).map(q => ({ id: String(q._id), marks: Number(q.marks), rubric: typeof q.rubric === "string" ? q.rubric : "" }));
      const questions = qs.length && Math.abs(qs.reduce((sum, q) => sum + q.marks, 0) - total) < 0.000001 ? qs : total > 0 ? [{ id: "overall", marks: total }] : [];
      const material = normalizeMaterial(slot, { keyText: slot.answerKey || "", prompt: slot.gradingPrompt || "", inherit: { prompt: !slot.gradingPrompt }, scheme: { totalMarks: total, passingMarks: Number(slot.passingMarks || 0), questions } });
      if (slot.files.length > 1 && !trustShared) material.migrationRequiresReview = true;
      const complete = Object.values(checklist(file, material)).every(Boolean);
      const status = file.isDeleted ? "archived" : complete ? "ready" : "draft";
      const version = { _id: stableId("initial-grading", file._id), assignmentId: slot._id, variantId: file._id, material, reason: "Legacy slot defaults copied; historical key identity not verified" };
      versions.set(String(file._id), version);
      log("variant", { assignmentId: slot._id, variantId: file._id, status, active: status === "ready" && file.isActive !== false, check: checklist(file, material), legacyOverallOnly: questions[0]?.id === "overall" });
      if (!dry) {
        await Version.updateOne({ _id: version._id }, { $setOnInsert: version }, { upsert: true });
        await Assignment.updateOne({ _id: slot._id, files: { $elemMatch: { _id: file._id, gradingVersionId: null } } }, { $set: { "files.$.gradingVersionId": version._id, "files.$.gradingStatus": status, "files.$.isActive": status === "ready" && file.isActive !== false } }, { timestamps: false });
      }
    }
    for await (const pa of PaperAssignment.find({ assignmentId: slot._id, gradingVersionId: null }).lean().cursor()) {
      const v = versions.get(String(pa.fileId));
      const file = slot.files.find(f => same(f._id, pa.fileId));
      if (!v || !Object.values(checklist(file, v.material)).every(Boolean)) continue;
      log("pin_learner", { assignmentId: slot._id, learnerAssignmentId: pa._id, versionId: v._id });
      if (!dry) await PaperAssignment.updateOne({ _id: pa._id, fileId: pa.fileId, gradingVersionId: null }, { $set: { gradingVersionId: v._id } }, { timestamps: false });
    }
    for await (const sub of Submission.find({ assignmentId: slot._id, variantId: null }).lean().cursor()) {
      let file = slot.files.find(f => same(f._id, sub.paperFile?.fileId));
      if (!file && sub.paperFile?.url) {
        const matches = slot.files.filter(f => f.url === sub.paperFile.url);
        if (matches.length === 1) file = matches[0];
      }
      if (!file) {
        const pa = await PaperAssignment.findOne({ assignmentId: slot._id, studentId: sub.studentId }).lean();
        // Only a single historically assigned paper is unambiguous. Never guess after reassignment.
        const history = pa?.history || [];
        if (pa && history.length === 1 && new Date(history[0].at) <= new Date(sub.createdAt)) file = slot.files.find(f => same(f._id, pa.fileId));
        if (!file && slot.files.length === 1 && (!pa || same(pa.fileId, slot.files[0]._id))) file = slot.files[0];
      }
      if (!file) { log("ambiguous_submission_manual_resolution_required", { submissionId: sub._id, assignmentId: slot._id }); continue; }
      const v = versions.get(String(file._id));
      const complete = v && Object.values(checklist(file, v.material)).every(Boolean);
      const historical = sub.totalScore != null || sub.aiDraft?.generatedAt || sub.gradedAt;
      const fields = { variantId: file._id, ...(sub.paperFile?.fileId ? {} : { paperFile: { fileId: file._id, originalName: file.originalName, url: file.url } }), ...(complete ? { variantGradingVersionId: v._id } : {}) };
      if (historical && !sub.gradingSnapshot) fields.gradingSnapshot = { variantId: file._id, historical: true, verified: false, answerKeyVersionId: null, promptVersionId: null, migrationReferenceVersionId: v?._id || null, note: "Actual historical key/prompt cannot be reconstructed; existing grade unchanged" };
      if (historical) { fields.variantTotalMarks = sub.variantTotalMarks ?? slot.totalMarks; fields.variantPassingMarks = sub.variantPassingMarks ?? slot.passingMarks; }
      else if (complete) { fields.variantTotalMarks = v.material.scheme.totalMarks; fields.variantPassingMarks = v.material.scheme.passingMarks; }
      log("link_submission", { submissionId: sub._id, variantId: file._id, historical: !!historical, complete: !!complete });
      if (!dry) await Submission.updateOne({ _id: sub._id, variantId: null }, { $set: fields }, { timestamps: false });
    }
  }
  log("complete", {});
} catch (err) { console.error("Migration stopped:", err.message); process.exitCode = 1; }
finally { await mongoose.disconnect(); }
