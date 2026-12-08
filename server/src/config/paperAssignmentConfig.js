// ── Multi-variant assessment / assignment papers: configuration ────────────
// Every value can be overridden with an environment variable so ops can tune
// limits without a code change. The AdminPanel reads the effective values
// from GET /api/paper-assignments/slots/:assignmentId/files (`limits`), so
// client-side validation always matches the server.

const toPositiveInt = (value, fallback) => {
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

// Max number of (non-deleted) PDF variants per assessment / assignment slot.
export const PAPER_MAX_FILES_PER_SLOT = toPositiveInt(
  process.env.PAPER_MAX_FILES_PER_SLOT,
  10,
);

// Max size of a single PDF variant, in MB.
// NOTE: Vercel serverless functions reject request bodies larger than ~4.5 MB,
// and the AdminPanel uploads one file per request, so 4 MB is the safe
// default on Vercel. Raise PAPER_MAX_FILE_MB if the API runs elsewhere.
export const PAPER_MAX_FILE_MB = toPositiveInt(
  process.env.PAPER_MAX_FILE_MB,
  4,
);

// Selection strategy used for automatic / random assignment:
//   "random"          — uniform pick among the slot's ACTIVE files
//   "balanced-random" — uniform pick among the ACTIVE files that currently
//                       have the FEWEST learners assigned (keeps the
//                       distribution even over time)
export const PAPER_STRATEGIES = ["random", "balanced-random"];

export const PAPER_ASSIGNMENT_STRATEGY = PAPER_STRATEGIES.includes(
  (process.env.PAPER_ASSIGNMENT_STRATEGY || "").trim(),
)
  ? process.env.PAPER_ASSIGNMENT_STRATEGY.trim()
  : "random";

// Cloudinary folder for the uploaded paper variants.
export const PAPER_CLOUDINARY_FOLDER = "assignments/papers";

// Max learners a single bulk request may touch (protects the API).
export const PAPER_BULK_MAX_LEARNERS = 500;

// Assessment types that the UI labels as "Assessment" (everything else is
// labelled "Assignment"). Purely presentational — both kinds behave the same.
export const ASSESSMENT_KIND_TYPES = ["mcq_exam", "written_assessment"];

export const slotKindOf = (assessmentType) =>
  ASSESSMENT_KIND_TYPES.includes(assessmentType) ? "assessment" : "assignment";

export default {
  PAPER_MAX_FILES_PER_SLOT,
  PAPER_MAX_FILE_MB,
  PAPER_ASSIGNMENT_STRATEGY,
  PAPER_STRATEGIES,
  PAPER_CLOUDINARY_FOLDER,
  PAPER_BULK_MAX_LEARNERS,
  slotKindOf,
};
