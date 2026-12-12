// ── Per-variant AI checking defaults (single source of truth) ───────────────
// Served to the AdminPanel via GET /api/paper-assignments/variant-config so
// the "Use default template" button and the server fallback never drift apart.

/**
 * Default AI checking prompt = the MARKING SCHEME and RULES the AI follows.
 * Admins may edit it per variant. It is always placed INSIDE the fixed safety
 * wrapper in gradingPromptBuilder.js, so it can never change the output
 * format or the trust rules.
 */
export const DEFAULT_AI_CHECKING_PROMPT = `Mark this paper strictly against the answer key. Follow these rules exactly:

1. Award 1 mark for each correct item unless the answer key says otherwise.
2. Single-choice questions (one letter, e.g. "c"): 1 mark if that option is ticked or circled.
3. "Select two" / multi-select questions (several letters, e.g. "b, d"): 1 mark for each correct option selected. If the learner selects more options than asked, award marks only for correct options, capped at the maximum, and mark the question as unclear for human review.
4. "Any N of ..." lists: accept any N valid, distinct items from the list or clear equivalents (synonyms, minor wording differences). 1 mark per valid item, up to N.
5. Fill-in-the-blank words: accept the key word with minor spelling mistakes, any capitalisation, singular or plural. Several words for one question = several blanks, 1 mark each, in order (any order if the blanks are clearly interchangeable).
6. Ordering / numbering questions (e.g. "Planning=2, Learn lessons=4"): 1 mark for each item in the correct position or box.
7. Matching grids (tick the correct column): 1 mark for each row ticked in the correct column; a row with more than one tick earns 0.
8. "anything" / "any answer": full marks for any non-blank attempt.
9. No negative marking. Blank, missing or illegible answers earn 0.
10. If an answer was crossed out and replaced, mark the final answer.
11. If a tick, number or word is unclear, use your best judgement and mark that question as unclear.`;

/** Defaults shown when neither the variant nor the slot has totals. */
export const VARIANT_DEFAULTS = Object.freeze({ totalMarks: null, passMark: null });

/** Max length for the per-variant AI checking prompt. */
export const AI_PROMPT_MAX_CHARS = 12000;

/** Max length for a variant label. */
export const VARIANT_LABEL_MAX_CHARS = 120;

/**
 * Max total size of ONE "Save assignment" request with all variant PDFs.
 * Vercel serverless functions reject request bodies above ~4.5 MB, so the
 * default is 4.4 MB there and 40 MB elsewhere. Override with
 * PAPER_MAX_REQUEST_MB. The AdminPanel checks this before sending.
 */
const envMb = Number.parseFloat(process.env.PAPER_MAX_REQUEST_MB);
export const VARIANT_SAVE_MAX_REQUEST_MB = Number.isFinite(envMb) && envMb > 0 ? envMb : process.env.VERCEL ? 4.4 : 40;
