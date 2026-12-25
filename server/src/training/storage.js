import { PNG } from "pngjs";
import jpeg from "jpeg-js";
import { PDFDocument } from "pdf-lib";
import { valid, check } from "./domain.js";
import { execFile } from "node:child_process";
export async function inspectFile(value) {
  const match =
    typeof value === "string" &&
    /^data:(image\/png|image\/jpeg|application\/pdf);base64,([a-zA-Z0-9+/]+={0,2})$/.exec(
      value,
    );
  valid(
    match && match[2].length <= 1398104,
    "Choose a valid image or PDF below 1 MiB.",
  );
  const b = Buffer.from(match[2], "base64");
  valid(b.length <= 1048576 && b.toString("base64") === match[2]);
  try {
    if (match[1] === "image/png") {
      valid(
        b.readUInt32BE(16) * b.readUInt32BE(20) <= 8000000 &&
          b.subarray(-8, -4).toString() === "IEND",
      );
      PNG.sync.read(b, { checkCRC: true });
    } else if (match[1] === "image/jpeg") {
      valid(
        b.readUInt16BE(0) === 0xffd8 && b.readUInt16BE(b.length - 2) === 0xffd9,
      );
      jpeg.decode(b, {
        maxResolutionInMP: 8,
        maxMemoryUsageInMB: 96,
        tolerantDecoding: false,
      });
    } else {
      const text = b.toString("latin1");
      valid(
        text.startsWith("%PDF-") &&
          text.trimEnd().endsWith("%%EOF") &&
          !/\/(JavaScript|JS|Launch|OpenAction|AA|EmbeddedFile|RichMedia|XFA)\b/i.test(
            text,
          ),
      );
      const pdf = await PDFDocument.load(b, { throwOnInvalidObject: true });
      valid(pdf.getPageCount() > 0);
    }
  } catch {
    valid(false, "Invalid or unsafe supporting document.");
  }
  if (process.env.TRAINING_SCANNER) {
    const ok = await new Promise((resolve) => {
      const child = execFile(
        process.env.TRAINING_SCANNER,
        ["--no-summary", "-"],
        { timeout: 12000 },
        (e) => resolve(!e),
      );
      child.stdin.on("error", () => {});
      child.stdin.end(b);
    });
    check(ok, "File scan failed. Please contact support.", 422);
  } else
    check(
      process.env.NODE_ENV !== "production",
      "Attachment scanning is unavailable.",
      503,
    );
}
