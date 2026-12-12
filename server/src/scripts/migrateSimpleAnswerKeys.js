// ── Migration: per-variant grading → simple { answerKeyText, aiPrompt,
//    totalMarks, passMark } format ─────────────────────────────────────────
//
//   node src/scripts/migrateSimpleAnswerKeys.js                 (dry run, default)
//   node src/scripts/migrateSimpleAnswerKeys.js --apply         (write changes)
//   node src/scripts/migrateSimpleAnswerKeys.js --apply --slot <assignmentId>
//
// For every paper variant:
//   • old complex format whose key text can be read as "Q1 - answer" lines
//     (or whose per-question model answers can be rebuilt that way) → a NEW
//     immutable simple version is created with
//        answerKeyText ← old key text / model answers
//        aiPrompt      ← old variant prompt (placeholders ignored → fallback)
//        totalMarks    ← old scheme total → slot total → null (inherit)
//        passMark      ← old scheme pass  → slot pass  → null (inherit)
//     and the variant points at it.
//   • every variant: the new display fields on Assignment.files[]
//     (answerKeyCount, totalMarks, passMark, label) are backfilled if missing.
//
// Never changes: submissions, grades, AI drafts, paper assignments, isActive,
// or any existing version document. Variants whose key cannot be converted
// (free text, PDF-only) keep the old format — they grade exactly as before —
// and are listed as "manual_key_required".
//
// Idempotent: the new version id is derived from (variant id, old version id);
// variants already on the simple format are only backfilled.

import "dotenv/config";
import mongoose from "mongoose";
import crypto from "node:crypto";
import Assignment from "../models/Assignment.js";
import Version from "../models/VariantGradingVersion.js";
import {
  buildSimpleMaterial,
  isSimpleMaterial,
  simpleView,
  variantReadiness,
} from "../services/variantGradingService.js";
import { parseAnswerKey } from "../utils/answerKeyParser.js";

const args = process.argv.slice(2);
const dry = !args.includes("--apply");
const slotArg = args.includes("--slot") ? args[args.indexOf("--slot") + 1] : null;
const stableId = (kind, id) => new mongoose.Types.ObjectId(crypto.createHash("sha256").update(`${kind}:${id}`).digest("hex").slice(0, 24));
const log = (event, data = {}) => console.log(JSON.stringify({ dryRun: dry, event, ...data }));
const positive = n => (typeof n === "number" && Number.isFinite(n) && n > 0 ? n : null);
const counts = { variants: 0, alreadySimple: 0, migrated: 0, manualKeyRequired: 0, noMaterial: 0, backfilled: 0, conflicts: 0 };

/** Old key text, or old per-question model answers rebuilt as "Qn - answer" lines. */
const legacyKeyText = material => {
  const view = simpleView(material);
  if (view.answerKeyText.trim()) return view.answerKeyText.trim();
  const qs = material?.scheme?.questions || [];
  if (qs.length && qs.every(q => q.modelAnswer)) {
    return qs.map((q, i) => {
      const id = /^Q?\s*\d+$/i.test(String(q.id).trim()) ? String(q.id).trim().replace(/^q?\s*/i, "Q") : `Q${i + 1}`;
      return `${id} - ${String(q.modelAnswer).replace(/\s+/g, " ").trim()}`;
    }).join("\n");
  }
  return "";
};

/** Display fields for files[] (set only where missing → idempotent). */
const backfill = (file, material) => {
  const set = {};
  const view = simpleView(material);
  const count = isSimpleMaterial(material) ? material.answerKeyCount ?? parseAnswerKey(material.answerKeyText || "").count : 0;
  if (file.answerKeyCount === undefined) set["files.$.answerKeyCount"] = count || 0;
  if (file.totalMarks === undefined) set["files.$.totalMarks"] = view.totalMarks ?? null;
  if (file.passMark === undefined) set["files.$.passMark"] = view.passMark ?? null;
  if (file.label === undefined) set["files.$.label"] = "";
  if (file.replacedFiles === undefined) set["files.$.replacedFiles"] = [];
  return set;
};

try {
  if (!process.env.MONGO_URI) throw new Error("MONGO_URI required");
  if (slotArg && !mongoose.isObjectIdOrHexString(slotArg)) throw new Error("--slot must be an assignment id");
  await mongoose.connect(process.env.MONGO_URI, { autoIndex: !dry });
  log("start", { slot: slotArg || "all" });

  const filter = { "files.0": { $exists: true }, ...(slotArg ? { _id: slotArg } : {}) };
  for await (const slot of Assignment.find(filter).select("+gradingPrompt title totalMarks passingMarks files").lean().cursor()) {
    for (const file of slot.files || []) {
      counts.variants += 1;
      const ref = { assignmentId: slot._id, slot: slot.title, variantId: file._id, variant: file.label || file.originalName };
      const current = file.gradingVersionId
        ? await Version.findOne({ _id: file.gradingVersionId, assignmentId: slot._id, variantId: file._id }).lean()
        : null;

      // Variants already on the simple format (or without material): backfill only.
      if (!current || isSimpleMaterial(current.material)) {
        if (!current) { counts.noMaterial += 1; log("no_grading_material", { ...ref, note: "Add an answer key before this variant can be activated" }); } else { counts.alreadySimple += 1; log("already_simple", ref); }
        const set = backfill(file, current?.material);
        if (Object.keys(set).length) {
          counts.backfilled += 1;
          log("backfill_fields", { ...ref, fields: Object.keys(set).map(k => k.replace("files.$.", "")) });
          if (!dry) await Assignment.updateOne({ _id: slot._id, "files._id": file._id }, { $set: set }, { timestamps: false });
        }
        continue;
      }

      const text = legacyKeyText(current.material);
      const parsed = parseAnswerKey(text);
      if (!text || parsed.errors.length || !parsed.count) {
        counts.manualKeyRequired += 1;
        log("manual_key_required", { ...ref, hadPdfKey: !!current.material?.key?.pdf, reasons: text ? parsed.errors.slice(0, 3) : ["No key text in the old package"], note: "Left on the old format (still grades as before). Paste the key in the assignment's Variants section." });
        const set = backfill(file, current.material);
        if (Object.keys(set).length && !dry) await Assignment.updateOne({ _id: slot._id, "files._id": file._id }, { $set: set }, { timestamps: false });
        continue;
      }

      const view = simpleView(current.material);
      const totalMarks = view.totalMarks ?? positive(slot.totalMarks) ?? null;
      let passMark = view.passMark ?? positive(slot.passingMarks) ?? null;
      if (totalMarks != null && passMark != null && passMark > totalMarks) passMark = Math.round(totalMarks * 0.6);
      const values = { answerKeyText: text, aiPrompt: view.aiPrompt, totalMarks, passMark, aiNotes: view.aiNotes };
      const material = buildSimpleMaterial(values, { totalMarks, passMark }, { migratedFromVersionId: current._id });
      const readiness = variantReadiness(file, material, slot);
      const version = {
        _id: stableId("simple-answer-key", `${file._id}:${current._id}`),
        assignmentId: slot._id,
        variantId: file._id,
        parentId: current._id,
        material,
        editedBy: null,
        reason: "Migrated to simple answer key + AI prompt",
      };
      // Never deactivate here: an active variant that is not ready stays as it
      // was (old version kept current) and is reported instead.
      if (file.isActive && !file.isDeleted && !readiness.ready) {
        counts.manualKeyRequired += 1;
        log("manual_review_required", { ...ref, missing: readiness.missing, note: "Active variant would not be ready after conversion; left unchanged." });
        continue;
      }
      const status = file.isDeleted ? "archived" : readiness.ready ? "ready" : "draft";
      log("migrate", { ...ref, oldVersionId: current._id, newVersionId: version._id, answers: parsed.count, warnings: parsed.warnings.length, aiPrompt: values.aiPrompt ? "copied" : "fallback (slot / default)", totalMarks, passMark, gradingStatus: status, isActive: file.isActive === true });

      if (!dry) {
        await Version.updateOne({ _id: version._id }, { $setOnInsert: version }, { upsert: true });
        const res = await Assignment.updateOne(
          { _id: slot._id, files: { $elemMatch: { _id: file._id, gradingVersionId: current._id } } },
          { $set: {
            "files.$.gradingVersionId": version._id,
            "files.$.gradingStatus": status,
            "files.$.answerKeyCount": material.answerKeyCount,
            "files.$.totalMarks": values.totalMarks,
            "files.$.passMark": values.passMark,
            ...(file.label === undefined ? { "files.$.label": "" } : {}),
            ...(file.replacedFiles === undefined ? { "files.$.replacedFiles": [] } : {}),
          } },
          { timestamps: false },
        );
        if (!res.modifiedCount) { counts.conflicts += 1; log("skipped_changed_concurrently", ref); continue; }
      }
      counts.migrated += 1;
    }
  }
  log("complete", counts);
  if (dry) console.log("Dry run only. Re-run with --apply to write changes.");
} catch (err) {
  console.error("Migration stopped:", err.message);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
