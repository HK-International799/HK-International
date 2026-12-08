import dotenv from "dotenv";
import mongoose from "mongoose";

import connectDB from "../config/db.js";
import Assignment from "../models/Assignment.js";
import PaperAssignment from "../models/PaperAssignment.js";
import Submission from "../models/Submission.js";
import User from "../models/User.js";
import { pinExistingLearnersToFile } from "../services/paperAssignmentService.js";
import { sanitizeFilename } from "../utils/textSanitize.js";

dotenv.config();

/**
 * migrateMultiPaperVariants
 *
 * One-off, backward-compatible migration for multi-variant assessment /
 * assignment papers.
 *
 *   a) Every Assignment that still only has the legacy single `file` gets it
 *      copied into `files[]` as the first variant (isLegacy: true). The
 *      legacy `file` field itself is left untouched.
 *   b) Every learner currently enrolled in that course (and every learner
 *      who already has a submission for it) who has no PaperAssignment yet
 *      is assigned that legacy file — so NOBODY's current paper changes.
 *   c) Existing submissions on those slots get `paperFile` set to the paper
 *      the learner was assigned (the legacy file), so reviews stay linked.
 *
 * Rules:
 *   - Idempotent: every write is conditional (files[] still empty /
 *     $setOnInsert / paperFile still unset). Re-running changes nothing.
 *   - The running app performs (a)+(b) lazily too, so it is safe to deploy
 *     the code first and run this afterwards.
 *   - Never deletes or rewrites existing data.
 *
 * Usage:
 *   node src/scripts/migrateMultiPaperVariants.js --dry-run   # report only
 *   node src/scripts/migrateMultiPaperVariants.js             # apply
 *   (or: npm run migrate:paper-variants -- --dry-run)
 */

const DRY_RUN =
  process.argv.includes("--dry-run") ||
  process.argv.includes("-n") ||
  ["1", "true", "yes"].includes(
    String(process.env.DRY_RUN || "").toLowerCase(),
  );

const mimeFromName = (name = "") => {
  const ext = /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase();
  if (ext === "pdf") return "application/pdf";
  if (ext === "docx")
    return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  if (ext === "doc") return "application/msword";
  return "application/octet-stream";
};

const log = (...args) =>
  console.log(DRY_RUN ? "[dry-run]" : "[apply]  ", ...args);

const run = async () => {
  await connectDB();
  console.log(
    `\nMulti-variant paper migration — ${DRY_RUN ? "DRY RUN (no writes)" : "APPLYING CHANGES"}\n`,
  );

  if (!DRY_RUN) {
    // Make sure the unique (learner, slot) index exists before anything
    // else relies on it for idempotency.
    await Promise.all([
      PaperAssignment.createIndexes(),
      Assignment.createIndexes(),
      Submission.createIndexes(),
    ]);
    log("Indexes ensured (PaperAssignment, Assignment, Submission).");
  }

  const stats = {
    slotsConverted: 0,
    slotsAlreadyMulti: 0,
    learnersPinned: 0,
    submissionsLinked: 0,
  };

  // ── (a) legacy file → files[] ───────────────────────────────────────────
  const legacySlots = await Assignment.find({
    "file.url": { $nin: [null, ""] },
    $or: [{ files: { $exists: false } }, { files: { $size: 0 } }],
  })
    .select("_id title courseId file createdBy createdAt")
    .lean();

  stats.slotsAlreadyMulti = await Assignment.countDocuments({
    "files.0": { $exists: true },
  });
  log(`${legacySlots.length} slot(s) still use the legacy single file.`);

  for (const slot of legacySlots) {
    const originalName = sanitizeFilename(slot.file.originalName || "paper", {
      fallback: "paper",
    });
    const item = {
      _id: new mongoose.Types.ObjectId(),
      url: slot.file.url,
      public_id: slot.file.public_id || null,
      originalName,
      mimeType: mimeFromName(originalName),
      size: 0,
      isActive: true,
      isDeleted: false,
      isLegacy: true,
      uploadedBy: slot.createdBy || null,
      uploadedAt: slot.createdAt || new Date(),
    };

    if (DRY_RUN) {
      const enrolled = await User.countDocuments({
        role: "student",
        enrolledCourses: slot.courseId,
      });
      log(
        `  convert "${slot.title}" (${slot._id}) → files[0] = "${originalName}"; ~${enrolled} enrolled learner(s) would be pinned`,
      );
      stats.slotsConverted += 1;
      continue;
    }

    const res = await Assignment.updateOne(
      {
        _id: slot._id,
        "files.0": { $exists: false },
        "file.url": slot.file.url,
      },
      { $push: { files: item } },
    );
    if (res.modifiedCount === 1) {
      stats.slotsConverted += 1;
      log(`  converted "${slot.title}" (${slot._id}) → "${originalName}"`);
    }
  }

  // ── (b) pin learners with no assignment to the legacy file ──────────────
  // Runs for EVERY slot that has a legacy variant (not only the ones
  // converted just now), so learners enrolled between a lazy conversion and
  // this run are covered as well. $setOnInsert never overwrites.
  if (!DRY_RUN) {
    const slotsWithLegacy = await Assignment.find({ "files.isLegacy": true })
      .select("_id title courseId files")
      .lean();
    for (const slot of slotsWithLegacy) {
      const legacy = slot.files.find((f) => f.isLegacy);
      const pinned = await pinExistingLearnersToFile(slot, legacy, {
        method: "migration",
        label: "migration",
        source: "migration-script",
      });
      if (pinned)
        log(
          `  pinned ${pinned} learner(s) on "${slot.title}" to "${legacy.originalName}"`,
        );
      stats.learnersPinned += pinned;
    }
  }

  // ── (c) link existing submissions to the paper they answered ────────────
  const subFilter = {
    $or: [
      { "paperFile.fileId": null },
      { "paperFile.fileId": { $exists: false } },
    ],
  };
  if (DRY_RUN) {
    const legacySlotIds = legacySlots.map((s) => s._id);
    const alreadyMultiIds = await Assignment.distinct("_id", {
      "files.isLegacy": true,
    });
    const n = await Submission.countDocuments({
      ...subFilter,
      assignmentId: { $in: [...legacySlotIds, ...alreadyMultiIds] },
    });
    log(`~${n} submission(s) would be linked to their paper.`);
    stats.submissionsLinked = n;
  } else {
    const cursor = Submission.find(subFilter)
      .select("_id assignmentId studentId")
      .lean()
      .cursor();
    const slotCache = new Map();
    for await (const sub of cursor) {
      const pa = await PaperAssignment.findOne({
        assignmentId: sub.assignmentId,
        studentId: sub.studentId,
      })
        .select("fileId")
        .lean();
      if (!pa) continue;

      const key = String(sub.assignmentId);
      if (!slotCache.has(key)) {
        slotCache.set(
          key,
          await Assignment.findById(sub.assignmentId).select("files").lean(),
        );
      }
      const file = slotCache
        .get(key)
        ?.files?.find((f) => String(f._id) === String(pa.fileId));
      if (!file) continue;

      const res = await Submission.updateOne(
        { _id: sub._id, ...subFilter },
        {
          $set: {
            paperFile: {
              fileId: file._id,
              originalName: file.originalName,
              url: file.url,
            },
          },
        },
      );
      if (res.modifiedCount === 1) stats.submissionsLinked += 1;
    }
    log(`  linked ${stats.submissionsLinked} submission(s) to their paper.`);
  }

  console.log("\nMigration complete.");
  console.log(`  Slots converted (legacy → files[]): ${stats.slotsConverted}`);
  console.log(
    `  Slots already multi-file:           ${stats.slotsAlreadyMulti}`,
  );
  console.log(
    `  Learners pinned to legacy paper:    ${DRY_RUN ? "(computed on apply)" : stats.learnersPinned}`,
  );
  console.log(
    `  Submissions linked to paper:        ${stats.submissionsLinked}`,
  );
  if (DRY_RUN)
    console.log(
      "\nNo changes were written. Re-run without --dry-run to apply.",
    );

  await mongoose.connection.close();
  process.exit(0);
};

run().catch(async (err) => {
  console.error("Migration failed:", err);
  try {
    await mongoose.connection.close();
  } catch {
    /* ignore */
  }
  process.exit(1);
});
