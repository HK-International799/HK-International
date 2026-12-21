import { PDFDocument } from "pdf-lib";
import { Original } from "./records.js";
import { digest } from "./documents.js";
import {
  checkPdf,
  fetchSubmissionPdf,
} from "../services/gradingPromptBuilder.js";
import { managed } from "./config.js";
import ApiError from "../utils/ApiError.js";
export async function preserve(slot, pdf) {
  if (!managed(slot)) return;
  if (pdf?.includes(Buffer.from("%IOSH-CALIBRATION")))
    throw new ApiError(422, "Practice PDFs cannot be submitted");
  if (!pdf) throw new ApiError(422, "Upload the assigned IOSH PDF");
  const hash = digest(checkPdf(pdf, 4 * 1024 * 1024));
  if (
    (await PDFDocument.load(pdf, { updateMetadata: false }))
      .getSubject()
      ?.startsWith("IOSH-CALIBRATION-")
  )
    throw new ApiError(422, "Practice PDFs cannot be submitted");
  await Original.updateOne(
    { hash },
    { $setOnInsert: { pdf } },
    { upsert: true },
  );
  return hash;
}
export async function original(sub) {
  if (!sub.ioshHash) return fetchSubmissionPdf(sub.submissionFile.url);
  const data = await Original.findOne({ hash: sub.ioshHash }).select("+pdf");
  if (!data || digest(data.pdf) !== sub.ioshHash)
    throw new ApiError(409, "Original failed integrity check");
  return Buffer.from(data.pdf);
}
