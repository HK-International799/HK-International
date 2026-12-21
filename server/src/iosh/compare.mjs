// Read-only comparison with independently scored, authorised assessment records.
import "dotenv/config";
import mongoose from "mongoose";
import { readFile } from "node:fs/promises";
import { z } from "zod";
import Submission from "../models/Submission.js";
import { settings, identify } from "./config.js";
import { validate, pass } from "./scheme.js";
const input = z
  .array(
    z.object({
      submission: z.string().regex(/^[a-f0-9]{24}$/),
      version: z.string(),
      assessorReference: z.string().min(1),
      scores: z.array(z.number().int()),
    }),
  )
  .min(1);
const rows = input.parse(JSON.parse(await readFile(process.argv[2], "utf8")));
await mongoose.connect(process.env.MONGO_URI);
try {
  const result = {};
  const seen = new Set();
  for (const row of rows) {
    if (seen.has(row.submission)) throw Error("Duplicate submission");
    seen.add(row.submission);
    const s = await Submission.findById(row.submission).select(
      "assignmentId variantId aiDraft",
    );
    const p = identify(s.assignmentId, s.variantId);
    if (
      String(s.aiDraft.snapshot?.answerKeyVersionId) !== row.version ||
      s.aiDraft.variantQuestions.length !== row.scores.length
    )
      throw Error("Draft or version mismatch");
    const q = s.aiDraft.variantQuestions;
    const predicted = validate(p, q),
      actual = validate(
        p,
        q.map((x, i) => ({ ...x, score: row.scores[i] })),
      );
    const r = (result[p] ??= {
      cases: 0,
      items: 0,
      exactItems: 0,
      totalAbsoluteError: 0,
      outcomeDifferences: 0,
    });
    r.cases++;
    r.items += q.length;
    r.exactItems += q.filter((v, i) => v.score === row.scores[i]).length;
    r.totalAbsoluteError += Math.abs(predicted - actual);
    const threshold = s.aiDraft.snapshot.passingMarks ?? pass(p);
    if (predicted >= threshold !== actual >= threshold) r.outcomeDifferences++;
  }
  console.log(JSON.stringify(result, null, 2));
} finally {
  await mongoose.disconnect();
}
