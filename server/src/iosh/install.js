import "dotenv/config";
import mongoose from "mongoose";
import Assignment from "../models/Assignment.js";
import Version from "../models/VariantGradingVersion.js";
import { buildSimpleMaterial } from "../services/variantGradingService.js";
import { fetchSubmissionPdf } from "../services/gradingPromptBuilder.js";
import { settings, fingerprint } from "./config.js";
import { scheme, total, pass } from "./scheme.js";
import { template, digest } from "./documents.js";
import * as records from "./records.js";
export async function install(apply = false, fetchPdf = fetchSubmissionPdf) {
  const c = settings();
  const plan = [];
  for (let p = 1; p <= 5; p++) {
    const id = p === 5 ? c.risk : c.paper,
      file = c.files[p - 1];
    const slot = await Assignment.findOne({ _id: id, courseId: c.course });
    const f = slot?.files.id(file);
    if (
      !f ||
      f.isDeleted ||
      digest(await fetchPdf(f.url)) !== digest(await template(p))
    )
      throw Error("Wrong template or slot for " + p);
    const old = await Version.findById(f.gradingVersionId);
    const key = scheme(p)
      .map(
        (q) =>
          q.id +
          ". " +
          (q.type === "list" ? "any " + q.maxScore + " of " : "") +
          q.answers.join(", "),
      )
      .join("\n");
    const cfg = {
      answerKeyText: key,
      aiPrompt: "IOSH supervised marking. Credit only evidenced responses.",
      totalMarks: total(p),
      passMark: pass(p),
    };
    console.log(p, id, file, f.gradingVersionId?.toString(), pass(p));
    if (old?.material?.iosh !== fingerprint(p))
      plan.push({
        id,
        file,
        prior: f.gradingVersionId || null,
        material: buildSimpleMaterial(cfg, cfg, { iosh: fingerprint(p) }),
      });
  }
  if (!apply) return plan.length;
  for (const m of Object.values(records)) await m.createIndexes();
  for (const { id, file, prior, material } of plan) {
    const v = await Version.create({
      assignmentId: id,
      variantId: file,
      parentId: prior,
      material,
      reason: "IOSH supplied scheme v1",
    });
    const result = await Assignment.updateOne(
      {
        _id: id,
        files: { $elemMatch: { _id: file, gradingVersionId: prior } },
      },
      {
        $set: {
          "files.$.gradingVersionId": v._id,
          "files.$.gradingStatus": "ready",
        },
      },
    );
    if (!result.modifiedCount) throw Error("Concurrent edit, check versions");
    await records.Audit.create({
      action: "install",
      reference: file,
      details: { prior, next: v._id },
    });
  }
  return plan.length;
}
if (process.argv[1]?.endsWith("/iosh/install.js")) {
  await mongoose.connect(process.env.MONGO_URI);
  try {
    console.log(
      "Changed or planned:",
      await install(process.argv.includes("--apply")),
    );
  } finally {
    await mongoose.disconnect();
  }
}
