import { scheme, total, pass } from "./scheme.js";
import { digest } from "./documents.js";
import ApiError from "../utils/ApiError.js";
export function settings() {
  const {
    IOSH_COURSE_ID: course,
    IOSH_PAPER_SLOT: paper,
    IOSH_RISK_SLOT: risk,
    IOSH_FILE_IDS = "",
  } = process.env;
  const files = IOSH_FILE_IDS.split(",").map((x) => x.trim());
  if (
    files.length !== 5 ||
    new Set(files).size !== 5 ||
    paper === risk ||
    ![course, paper, risk, ...files].every((x) => /^[a-f0-9]{24}$/.test(x))
  )
    throw new ApiError(503, "Configure IOSH course, slots and five file IDs");
  return { course, paper, risk, files };
}
export const managed = (id) =>
  !!id &&
  [process.env.IOSH_PAPER_SLOT, process.env.IOSH_RISK_SLOT].includes(
    String(id),
  );
export function identify(slot, file) {
  const c = settings(),
    p = c.files.indexOf(String(file)) + 1;
  if (!p || String(slot) !== (p === 5 ? c.risk : c.paper))
    throw new ApiError(
      409,
      "Unmapped IOSH paper. Check variant configuration.",
    );
  return p;
}
export const fingerprint = (p) =>
  digest(
    JSON.stringify({
      revision: 1,
      p,
      key: scheme(p),
      total: total(p),
      pass: pass(p),
    }),
  );
