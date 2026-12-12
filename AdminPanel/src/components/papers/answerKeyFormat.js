// // ── Short answer key parser (shared server ↔ AdminPanel) ────────────────────
// // The admin pastes the key as ONE block, one line per question:
// //
// //   Q1 - a
// //   Q2: c
// //   Q3 = b, d
// //   Q4. financial
// //   5) any two of Time / Effort / Cost / Inconvenience
// //   Q6 – Planning=2, Learn lessons=4, centre=1
// //
// // Tolerant: "Q" optional (then a separator is required), case-insensitive,
// // extra spaces, separators - – — : = . ) . Blank lines and lines starting
// // with "#" are ignored. The text after the separator is kept verbatim.
// //
// //   ERRORS   (block saving):     duplicate question numbers, empty answers
// //   WARNINGS (admin may confirm): unparseable lines, gaps in numbering
// //
// // CLIENT COPY for the live preview. The server copy
// // (server/src/utils/answerKeyParser.js) is authoritative. Keep both in sync.

// export const ANSWER_KEY_MAX_CHARS = 20000;
// export const ANSWER_KEY_MAX_QUESTIONS = 200;

// const SEP = "[-\\u2013\\u2014:=.)]";
// const WITH_Q = new RegExp(`^\\s*Q\\s*(\\d{1,3})\\s*(?:${SEP}+\\s*|\\s+)(.*)$`, "i");
// const WITH_Q_EMPTY = new RegExp(`^\\s*Q\\s*(\\d{1,3})\\s*(?:${SEP}+)?\\s*$`, "i");
// const BARE = new RegExp(`^\\s*(\\d{1,3})\\s*${SEP}+\\s*(.*)$`);

// const NUMBER_WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };

// /** Split on commas that are not inside parentheses. */
// const splitTopLevel = (text) => {
//   const parts = [];
//   let depth = 0;
//   let current = "";
//   for (const ch of text) {
//     if (ch === "(") depth += 1;
//     if (ch === ")") depth = Math.max(0, depth - 1);
//     if (ch === "," && depth === 0) { parts.push(current); current = ""; } else current += ch;
//   }
//   parts.push(current);
//   return parts.map((p) => p.trim()).filter(Boolean);
// };

// /**
//  * Rough "1 mark per item" estimate for one answer. Only a HINT (shown in the
//  * preview and used when the AI omits a question); the variant's AI checking
//  * prompt defines the real marking.
//  */
// export const inferMarks = (answer) => {
//   const text = String(answer || "").trim();
//   if (!text) return 1;
//   const any = text.match(/\bany\s+(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten)\b/i);
//   if (any) {
//     const n = NUMBER_WORDS[any[1].toLowerCase()] ?? Number(any[1]);
//     if (Number.isFinite(n) && n > 0) return n;
//   }
//   const items = splitTopLevel(text);
//   const pairs = items.filter((i) => i.includes("="));
//   if (pairs.length) return pairs.length;
//   return Math.max(1, items.length);
// };

// /**
//  * @returns {{
//  *   questions: Array<{ number, id, answer, marks, line }>,
//  *   count: number,
//  *   errors: string[], warnings: string[],
//  *   lines: Array<{ line, text, status: "ok"|"error"|"warning"|"ignored", message?, number? }>,
//  *   totalMarks: number   // sum of inferred marks (hint only)
//  * }}
//  */
// export const parseAnswerKey = (rawText) => {
//   const errors = [];
//   const warnings = [];
//   const questions = [];
//   const lines = [];
//   const empty = { questions, count: 0, errors, warnings, lines, totalMarks: 0 };

//   if (typeof rawText !== "string" || !rawText.trim()) {
//     errors.push("Answer key is empty");
//     return empty;
//   }
//   if (rawText.length > ANSWER_KEY_MAX_CHARS) {
//     errors.push(`Answer key is longer than ${ANSWER_KEY_MAX_CHARS} characters`);
//     return empty;
//   }

//   const firstLine = new Map();
//   const mentioned = new Set(); // numbers seen on any line (incl. errored ones)
//   rawText.replace(/\r\n?/g, "\n").split("\n").forEach((text, index) => {
//     const line = index + 1;
//     const trimmed = text.trim();
//     if (!trimmed || trimmed.startsWith("#")) {
//       lines.push({ line, text, status: "ignored" });
//       return;
//     }
//     const m = trimmed.match(WITH_Q) || trimmed.match(BARE);
//     const emptyQ = !m && trimmed.match(WITH_Q_EMPTY);
//     if (!m && !emptyQ) {
//       const message = `Line ${line}: not recognised as "Q<number> - <answer>" (ignored)`;
//       warnings.push(message);
//       lines.push({ line, text, status: "warning", message });
//       return;
//     }
//     const number = Number((m || emptyQ)[1]);
//     const answer = m ? (m[2] || "").trim() : "";
//     mentioned.add(number);
//     if (!number) {
//       const message = `Line ${line}: question number must be 1 or more`;
//       errors.push(message);
//       lines.push({ line, text, status: "error", message });
//       return;
//     }
//     if (!answer) {
//       const message = `Line ${line}: Q${number} has no answer`;
//       errors.push(message);
//       lines.push({ line, text, status: "error", message, number });
//       return;
//     }
//     if (firstLine.has(number)) {
//       const message = `Line ${line}: Q${number} is duplicated (first on line ${firstLine.get(number)})`;
//       errors.push(message);
//       lines.push({ line, text, status: "error", message, number });
//       return;
//     }
//     firstLine.set(number, line);
//     questions.push({ number, id: `Q${number}`, answer, marks: inferMarks(answer), line });
//     lines.push({ line, text, status: "ok", number });
//   });

//   if (questions.length > ANSWER_KEY_MAX_QUESTIONS) errors.push(`At most ${ANSWER_KEY_MAX_QUESTIONS} questions are supported`);
//   if (!questions.length && !errors.length) errors.push("No answers found. Use one line per question, e.g. \"Q1 - a\"");

//   questions.sort((a, b) => a.number - b.number);
//   const max = questions.length ? questions[questions.length - 1].number : 0;
//   const missing = [];
//   for (let n = 1; n <= max; n += 1) if (!mentioned.has(n)) missing.push(`Q${n}`);
//   if (missing.length) warnings.push(`Gaps in numbering: ${missing.slice(0, 10).join(", ")}${missing.length > 10 ? "…" : ""} missing`);

//   return {
//     questions,
//     count: questions.length,
//     errors,
//     warnings,
//     lines,
//     totalMarks: questions.reduce((s, q) => s + q.marks, 0),
//   };
// };

// /** Valid enough to grade with (errors block; warnings do not). */
// export const isValidAnswerKey = (text) => {
//   const p = parseAnswerKey(text || "");
//   return p.errors.length === 0 && p.count > 0;
// };

// /** Warning when the key's estimated marks differ from the configured total. */
// export const totalMismatchWarning = (parsedTotal, totalMarks) =>
//   Number.isFinite(totalMarks) && totalMarks > 0 && parsedTotal > 0 && Math.abs(parsedTotal - totalMarks) > 0.000001
//     ? `At 1 mark per item the key adds up to about ${parsedTotal} marks, but total marks is ${totalMarks}. Check the key or explain the marking in the AI checking prompt.`
//     : null;

// // ── "Paste all answer keys at once" ─────────────────────────────────────────
// // Sections start with a header line such as "--- Paper 1 ---" (2+ dashes or
// // "=" on both sides, or "## Paper 1").
// const HEADER = /^\s*(?:[-=]{2,}\s*(.+?)\s*[-=]{2,}|#{2,}\s*(.+?))\s*$/;
// const norm = (s) => String(s || "").toLowerCase().replace(/\.pdf$/i, "").replace(/[^a-z0-9]+/g, " ").trim();

// /**
//  * Split one big block into per-variant keys.
//  * @param {string} text
//  * @param {string[]} labels  variant labels, in row order
//  * @returns {{ assignments: Array<{ index:number, header:string, text:string, matchedBy:"label"|"order" }>,
//  *             unmatched: Array<{ header:string, text:string }>, sectionCount:number }}
//  */
// export const splitAnswerKeys = (text, labels = []) => {
//   const sections = [];
//   let current = null;
//   String(text || "").replace(/\r\n?/g, "\n").split("\n").forEach((line) => {
//     const h = line.match(HEADER);
//     if (h) {
//       current = { header: (h[1] || h[2] || "").trim(), lines: [] };
//       sections.push(current);
//     } else if (current) current.lines.push(line);
//   });
//   const blocks = sections.map((s) => ({ header: s.header, text: s.lines.join("\n").trim() }));

//   const taken = new Set();
//   const assignments = [];
//   const leftover = [];
//   const normLabels = labels.map(norm);
//   for (const b of blocks) {
//     const h = norm(b.header);
//     let idx = normLabels.findIndex((l, i) => !taken.has(i) && l && l === h);
//     // "Paper 1" matches "Assessment Paper 1" (and vice versa) when unique.
//     if (idx < 0 && h) {
//       const loose = normLabels.map((l, i) => (!taken.has(i) && l && (l.endsWith(h) || h.endsWith(l)) ? i : -1)).filter((i) => i >= 0);
//       if (loose.length === 1) [idx] = loose;
//     }
//     if (idx >= 0) { taken.add(idx); assignments.push({ index: idx, header: b.header, text: b.text, matchedBy: "label" }); } else leftover.push(b);
//   }
//   const unmatched = [];
//   for (const b of leftover) {
//     const idx = labels.findIndex((_, i) => !taken.has(i));
//     if (idx >= 0) { taken.add(idx); assignments.push({ index: idx, header: b.header, text: b.text, matchedBy: "order" }); } else unmatched.push(b);
//   }
//   return { assignments: assignments.sort((a, b) => a.index - b.index), unmatched, sectionCount: blocks.length };
// };

// // Shown by "Show example format" / "Use example" (Paper 1's key — format only).
// export const EXAMPLE_ANSWER_KEY = `Q1 - financial
// Q2 - b
// Q3 - c
// Q4 - anything
// Q5 - b, c
// Q6 - c
// Q7 - a, d
// Q8 - any two of Time / Effort / Money-cost / Inconvenience
// Q9 - residual
// Q10 - any three of Eliminate hazard / Reduce hazard / Prevent contact / Safe system of work / Wear PPE
// Q11 - c
// Q12 - industry, expert
// Q13 - a, c
// Q14 - Planning=2, Learn lessons=4, centre=1, Collect data=3
// Q15 - Leadership
// Q16 - a, c
// Q17 - any two of the six groups (Mechanical, Physical, Chemical, Biological, Environmental, Organisational)
// Q18 - a, b
// Q19 - a, c
// Q20 - incident, event
// Q21 - accident
// Q22 - Immediate, Underlying, Root
// Q23 - c, d
// Q24 - a, d
// Q25 - preserve scene=2, injured looked after=1, report=3, assemble team=4, investigate=5, external relations=6
// Q26 - b, c
// Q27 - integration=Strong and active leadership, upward communication=Worker involvement, competent advice=Assessment and review
// Q28 - Proactive
// Q29 - Auditing, Evidence, Policy
// Q30 - Internal, External`;

// export const EXAMPLE_SPLIT_KEYS = `--- Paper 1 ---
// Q1 - a
// Q2 - b, d
// --- Paper 2 ---
// Q1 - c
// Q2 - financial`;







// ── Answer key helpers (shared server ↔ AdminPanel) ─────────────────────────
// The answer key is FREE TEXT: MCQ lines, short answers, paragraphs, model
// answers, rubrics, bullet points or "key points to look for". Nothing here
// ever blocks saving. The raw text is sent to the AI exactly as written.
//
// detectAnswerKey() is the best-effort, NON-BLOCKING helper used everywhere
// now: it only reports whether the key LOOKS like a "Q1 - a" list (then the
// question numbers drive the per-question completeness check).
//
// parseAnswerKey() below is the original strict "Q-format" parser. It is kept
// unchanged for compatibility; the UI no longer shows its errors or warnings.
//
// Q-format example (one line per question):
//
//   Q1 - a
//   Q2: c
//   Q3 = b, d
//   Q4. financial
//   5) any two of Time / Effort / Cost / Inconvenience
//   Q6 – Planning=2, Learn lessons=4, centre=1
//
// Tolerant: "Q" optional (then a separator is required), case-insensitive,
// extra spaces, separators - – — : = . ) . Blank lines and lines starting
// with "#" are ignored. The text after the separator is kept verbatim.
//
//   ERRORS   (block saving):     duplicate question numbers, empty answers
//   WARNINGS (admin may confirm): unparseable lines, gaps in numbering
//
// CLIENT COPY for the live preview. The server copy
// (server/src/utils/answerKeyParser.js) is authoritative. Keep both in sync.

export const ANSWER_KEY_MAX_CHARS = 20000;
export const ANSWER_KEY_MAX_QUESTIONS = 200;

const SEP = "[-\\u2013\\u2014:=.)]";
const WITH_Q = new RegExp(`^\\s*Q\\s*(\\d{1,3})\\s*(?:${SEP}+\\s*|\\s+)(.*)$`, "i");
const WITH_Q_EMPTY = new RegExp(`^\\s*Q\\s*(\\d{1,3})\\s*(?:${SEP}+)?\\s*$`, "i");
const BARE = new RegExp(`^\\s*(\\d{1,3})\\s*${SEP}+\\s*(.*)$`);

const NUMBER_WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };

/** Split on commas that are not inside parentheses. */
const splitTopLevel = (text) => {
  const parts = [];
  let depth = 0;
  let current = "";
  for (const ch of text) {
    if (ch === "(") depth += 1;
    if (ch === ")") depth = Math.max(0, depth - 1);
    if (ch === "," && depth === 0) { parts.push(current); current = ""; } else current += ch;
  }
  parts.push(current);
  return parts.map((p) => p.trim()).filter(Boolean);
};

/**
 * Rough "1 mark per item" estimate for one answer. Only a HINT (shown in the
 * preview and used when the AI omits a question); the variant's AI checking
 * prompt defines the real marking.
 */
export const inferMarks = (answer) => {
  const text = String(answer || "").trim();
  if (!text) return 1;
  const any = text.match(/\bany\s+(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten)\b/i);
  if (any) {
    const n = NUMBER_WORDS[any[1].toLowerCase()] ?? Number(any[1]);
    if (Number.isFinite(n) && n > 0) return n;
  }
  const items = splitTopLevel(text);
  const pairs = items.filter((i) => i.includes("="));
  if (pairs.length) return pairs.length;
  return Math.max(1, items.length);
};

/**
 * @returns {{
 *   questions: Array<{ number, id, answer, marks, line }>,
 *   count: number,
 *   errors: string[], warnings: string[],
 *   lines: Array<{ line, text, status: "ok"|"error"|"warning"|"ignored", message?, number? }>,
 *   totalMarks: number   // sum of inferred marks (hint only)
 * }}
 */
export const parseAnswerKey = (rawText) => {
  const errors = [];
  const warnings = [];
  const questions = [];
  const lines = [];
  const empty = { questions, count: 0, errors, warnings, lines, totalMarks: 0 };

  if (typeof rawText !== "string" || !rawText.trim()) {
    errors.push("Answer key is empty");
    return empty;
  }
  if (rawText.length > ANSWER_KEY_MAX_CHARS) {
    errors.push(`Answer key is longer than ${ANSWER_KEY_MAX_CHARS} characters`);
    return empty;
  }

  const firstLine = new Map();
  const mentioned = new Set(); // numbers seen on any line (incl. errored ones)
  rawText.replace(/\r\n?/g, "\n").split("\n").forEach((text, index) => {
    const line = index + 1;
    const trimmed = text.trim();
    if (!trimmed || trimmed.startsWith("#")) {
      lines.push({ line, text, status: "ignored" });
      return;
    }
    const m = trimmed.match(WITH_Q) || trimmed.match(BARE);
    const emptyQ = !m && trimmed.match(WITH_Q_EMPTY);
    if (!m && !emptyQ) {
      const message = `Line ${line}: not recognised as "Q<number> - <answer>" (ignored)`;
      warnings.push(message);
      lines.push({ line, text, status: "warning", message });
      return;
    }
    const number = Number((m || emptyQ)[1]);
    const answer = m ? (m[2] || "").trim() : "";
    mentioned.add(number);
    if (!number) {
      const message = `Line ${line}: question number must be 1 or more`;
      errors.push(message);
      lines.push({ line, text, status: "error", message });
      return;
    }
    if (!answer) {
      const message = `Line ${line}: Q${number} has no answer`;
      errors.push(message);
      lines.push({ line, text, status: "error", message, number });
      return;
    }
    if (firstLine.has(number)) {
      const message = `Line ${line}: Q${number} is duplicated (first on line ${firstLine.get(number)})`;
      errors.push(message);
      lines.push({ line, text, status: "error", message, number });
      return;
    }
    firstLine.set(number, line);
    questions.push({ number, id: `Q${number}`, answer, marks: inferMarks(answer), line });
    lines.push({ line, text, status: "ok", number });
  });

  if (questions.length > ANSWER_KEY_MAX_QUESTIONS) errors.push(`At most ${ANSWER_KEY_MAX_QUESTIONS} questions are supported`);
  if (!questions.length && !errors.length) errors.push("No answers found. Use one line per question, e.g. \"Q1 - a\"");

  questions.sort((a, b) => a.number - b.number);
  const max = questions.length ? questions[questions.length - 1].number : 0;
  const missing = [];
  for (let n = 1; n <= max; n += 1) if (!mentioned.has(n)) missing.push(`Q${n}`);
  if (missing.length) warnings.push(`Gaps in numbering: ${missing.slice(0, 10).join(", ")}${missing.length > 10 ? "…" : ""} missing`);

  return {
    questions,
    count: questions.length,
    errors,
    warnings,
    lines,
    totalMarks: questions.reduce((s, q) => s + q.marks, 0),
  };
};

/** Valid enough to grade with (errors block; warnings do not). Legacy strict check. */
export const isValidAnswerKey = (text) => {
  const p = parseAnswerKey(text || "");
  return p.errors.length === 0 && p.count > 0;
};

/** Share of non-blank, non-comment lines that must be "Q<n> - answer" lines. */
const NUMBERED_MIN_RATIO = 0.6;

/**
 * Best-effort, NON-BLOCKING answer key detection. Never returns errors.
 *
 *   format "numbered"  — the text looks like a "Q1 - a" list: every question
 *                        number appears once and such lines make up most of
 *                        the text. Keys written in the usual Q-format
 *                        (the only format accepted before) are numbered.
 *   format "free_text" — anything else (paragraphs, rubrics, bullet points…)
 *   format "empty"     — blank
 *
 * @returns {{ format:"numbered"|"free_text"|"empty", numbered:boolean, count:number,
 *             questions:Array<{ number, id, answer, marks, line }>, totalMarks:number }}
 */
export const detectAnswerKey = (rawText) => {
  const none = (format) => ({ format, numbered: false, count: 0, questions: [], totalMarks: 0 });
  if (typeof rawText !== "string" || !rawText.trim()) return none("empty");
  if (rawText.length > ANSWER_KEY_MAX_CHARS) return none("free_text");

  const questions = [];
  const seen = new Set();
  let content = 0;
  let duplicate = false;
  rawText.replace(/\r\n?/g, "\n").split("\n").forEach((text, index) => {
    const trimmed = text.trim();
    if (!trimmed || trimmed.startsWith("#")) return;
    content += 1;
    const m = trimmed.match(WITH_Q) || trimmed.match(BARE);
    if (!m) return;
    const number = Number(m[1]);
    const answer = (m[2] || "").trim();
    if (!number || !answer) return;
    if (seen.has(number)) { duplicate = true; return; }
    seen.add(number);
    questions.push({ number, id: `Q${number}`, answer, marks: inferMarks(answer), line: index + 1 });
  });

  const numbered = !duplicate && questions.length > 0 && questions.length <= ANSWER_KEY_MAX_QUESTIONS && questions.length / Math.max(content, 1) >= NUMBERED_MIN_RATIO;
  if (!numbered) return none("free_text");
  questions.sort((a, b) => a.number - b.number);
  return { format: "numbered", numbered: true, count: questions.length, questions, totalMarks: questions.reduce((s, q) => s + q.marks, 0) };
};

/** Non-empty key text (the only requirement on an answer key). */
export const hasKeyText = (text) => typeof text === "string" && text.trim().length > 0;

/** Warning when the key's estimated marks differ from the configured total. */
export const totalMismatchWarning = (parsedTotal, totalMarks) =>
  Number.isFinite(totalMarks) && totalMarks > 0 && parsedTotal > 0 && Math.abs(parsedTotal - totalMarks) > 0.000001
    ? `At 1 mark per item the key adds up to about ${parsedTotal} marks, but total marks is ${totalMarks}. Check the key or explain the marking in the AI checking prompt.`
    : null;

// ── "Paste all answer keys at once" ─────────────────────────────────────────
// Sections start with a header line such as "--- Paper 1 ---" (2+ dashes or
// "=" on both sides). "## Paper 1" headers are used only when the text has no
// dash headers, so markdown headings or "-----" rules INSIDE a free-text key
// never split it. Section text is kept verbatim (any key format).
const DASH_HEADER = /^\s*[-=]{2,}\s*([^-=\s](?:.*?[^-=\s])?)\s*[-=]{2,}\s*$/;
const HASH_HEADER = /^\s*#{2,}\s*(\S.*?)\s*$/;
const norm = (s) => String(s || "").toLowerCase().replace(/\.pdf$/i, "").replace(/[^a-z0-9]+/g, " ").trim();

/**
 * Split one big block into per-variant keys.
 * @param {string} text
 * @param {string[]} labels  variant labels, in row order
 * @returns {{ assignments: Array<{ index:number, header:string, text:string, matchedBy:"label"|"order" }>,
 *             unmatched: Array<{ header:string, text:string }>, sectionCount:number }}
 */
export const splitAnswerKeys = (text, labels = []) => {
  const lines = String(text || "").replace(/\r\n?/g, "\n").split("\n");
  const header = lines.some((l) => DASH_HEADER.test(l)) ? DASH_HEADER : HASH_HEADER;
  const sections = [];
  let current = null;
  lines.forEach((line) => {
    const h = line.match(header);
    if (h && /[a-z0-9]/i.test(h[1])) {
      current = { header: h[1].trim(), lines: [] };
      sections.push(current);
    } else if (current) current.lines.push(line);
  });
  const blocks = sections.map((s) => ({ header: s.header, text: s.lines.join("\n").trim() }));

  const taken = new Set();
  const assignments = [];
  const leftover = [];
  const normLabels = labels.map(norm);
  for (const b of blocks) {
    const h = norm(b.header);
    let idx = normLabels.findIndex((l, i) => !taken.has(i) && l && l === h);
    // "Paper 1" matches "Assessment Paper 1" (and vice versa) when unique.
    if (idx < 0 && h) {
      const loose = normLabels.map((l, i) => (!taken.has(i) && l && (l.endsWith(h) || h.endsWith(l)) ? i : -1)).filter((i) => i >= 0);
      if (loose.length === 1) [idx] = loose;
    }
    if (idx >= 0) { taken.add(idx); assignments.push({ index: idx, header: b.header, text: b.text, matchedBy: "label" }); } else leftover.push(b);
  }
  const unmatched = [];
  for (const b of leftover) {
    const idx = labels.findIndex((_, i) => !taken.has(i));
    if (idx >= 0) { taken.add(idx); assignments.push({ index: idx, header: b.header, text: b.text, matchedBy: "order" }); } else unmatched.push(b);
  }
  return { assignments: assignments.sort((a, b) => a.index - b.index), unmatched, sectionCount: blocks.length };
};


// ── Free-text answer key examples (placeholder + "Show examples") ──────────
// Any format works; these are only illustrations.
export const KEY_EXAMPLES = [
  {
    title: "Multiple choice (one line per question)",
    text: "Q1 - b\nQ2 - a, c\nQ3 - d",
  },
  {
    title: "Short answer",
    text: "Q4 - Residual risk (accept: remaining risk after controls)",
  },
  {
    title: "Paragraph / key points to look for",
    text: "Q5 (6 marks) - Explain why accidents should be investigated.\nLook for: find the root cause; prevent recurrence; legal duty;\nlearn lessons; morale; insurance / civil claims. 1 mark per point.",
  },
];

export const KEY_PLACEHOLDER = [
  "Write the answers in any format, for example:",
  "",
  "Q1 - b",
  "Q2 - a, c",
  "Q4 - Residual risk (accept: remaining risk)",
  "Q5 - Look for: root cause; prevent recurrence; legal duty (1 mark each)",
  "",
  "…or paste a model answer, rubric or bullet points.",
].join("\n");

// Shown by "Show example format" / "Use example" (Paper 1's key — format only).
export const EXAMPLE_ANSWER_KEY = `Q1 - financial
Q2 - b
Q3 - c
Q4 - anything
Q5 - b, c
Q6 - c
Q7 - a, d
Q8 - any two of Time / Effort / Money-cost / Inconvenience
Q9 - residual
Q10 - any three of Eliminate hazard / Reduce hazard / Prevent contact / Safe system of work / Wear PPE
Q11 - c
Q12 - industry, expert
Q13 - a, c
Q14 - Planning=2, Learn lessons=4, centre=1, Collect data=3
Q15 - Leadership
Q16 - a, c
Q17 - any two of the six groups (Mechanical, Physical, Chemical, Biological, Environmental, Organisational)
Q18 - a, b
Q19 - a, c
Q20 - incident, event
Q21 - accident
Q22 - Immediate, Underlying, Root
Q23 - c, d
Q24 - a, d
Q25 - preserve scene=2, injured looked after=1, report=3, assemble team=4, investigate=5, external relations=6
Q26 - b, c
Q27 - integration=Strong and active leadership, upward communication=Worker involvement, competent advice=Assessment and review
Q28 - Proactive
Q29 - Auditing, Evidence, Policy
Q30 - Internal, External`;

export const EXAMPLE_SPLIT_KEYS = `--- Paper 1 ---
Q1 - a
Q2 - b, d
--- Paper 2 ---
Q1 - c
Q2 - financial`;
