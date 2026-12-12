// // const validNumber = (n, max) => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= max;
// // const validText = (s) => typeof s === "string" && s.length <= 800;
// // export const validateGradingResult = (data, scheme) => {
// //   if (!data || !Array.isArray(data.questions) || data.questions.length !== scheme.questions.length || !validText(data.overallFeedback) || !validNumber(data.confidence, 1)) throw new Error("Invalid result schema");
// //   const seen = new Set(); let total = 0;
// //   const questions = data.questions.map(q => {
// //     const expected = scheme.questions.find(x => x.id === q.id);
// //     if (!expected || seen.has(q.id) || q.maxScore !== expected.marks || !validNumber(q.score, expected.marks) || !validNumber(q.confidence, 1) || !validText(q.feedback)) throw new Error("Invalid question result");
// //     seen.add(q.id); total += q.score;
// //     return { id: q.id, score: q.score, maxScore: q.maxScore, confidence: q.confidence, feedback: q.feedback };
// //   });
// //   if (!validNumber(data.total, scheme.totalMarks) || Math.abs(total - data.total) > 0.000001) throw new Error("Invalid total");
// //   return { questions, total, confidence: data.confidence, overallFeedback: data.overallFeedback,
// //     suggestedPass: total >= scheme.passingMarks,
// //     needsHumanReview: data.confidence < 0.75 || questions.some(q => q.confidence < 0.75) || Math.abs(total - scheme.passingMarks) <= scheme.totalMarks * 0.05 };
// // };



// const validNumber = (n, max) => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= max;
// const validText = (s) => typeof s === "string" && s.length <= 800;

// // ── Legacy (complex marking scheme) result validator — unchanged ───────────
// export const validateGradingResult = (data, scheme) => {
//   if (!data || !Array.isArray(data.questions) || data.questions.length !== scheme.questions.length || !validText(data.overallFeedback) || !validNumber(data.confidence, 1)) throw new Error("Invalid result schema");
//   const seen = new Set(); let total = 0;
//   const questions = data.questions.map(q => {
//     const expected = scheme.questions.find(x => x.id === q.id);
//     if (!expected || seen.has(q.id) || q.maxScore !== expected.marks || !validNumber(q.score, expected.marks) || !validNumber(q.confidence, 1) || !validText(q.feedback)) throw new Error("Invalid question result");
//     seen.add(q.id); total += q.score;
//     return { id: q.id, score: q.score, maxScore: q.maxScore, confidence: q.confidence, feedback: q.feedback };
//   });
//   if (!validNumber(data.total, scheme.totalMarks) || Math.abs(total - data.total) > 0.000001) throw new Error("Invalid total");
//   return { questions, total, confidence: data.confidence, overallFeedback: data.overallFeedback,
//     suggestedPass: total >= scheme.passingMarks,
//     needsHumanReview: data.confidence < 0.75 || questions.some(q => q.confidence < 0.75) || Math.abs(total - scheme.passingMarks) <= scheme.totalMarks * 0.05 };
// };

// // ── Simple per-variant (answer key + AI checking prompt) result validator ──
// // The AI returns { questions:[{ questionNumber, awarded, max, feedback,
// // unclear, learnerAnswer }], totalAwarded, totalMax, overallFeedback,
// // confidence, needsHumanReview, reviewReason }.
// //
// // STRUCTURALLY invalid output throws (→ the caller retries once). Content
// // problems never throw; they are repaired and flagged for human review:
// //   • a key question missing from the result → 0 / estimated max, unclear
// //   • unknown question numbers → dropped
// //   • awarded > max → capped
// // Totals and pass/fail are ALWAYS computed here, never taken from the AI.

// const clip = (s, n) => (typeof s === "string" ? s.replace(/\s+/g, " ").trim().slice(0, n) : "");
// const roundHalf = (n) => Math.round(n * 2) / 2;
// const finite = (n) => typeof n === "number" && Number.isFinite(n);

// /**
//  * @param {object} data  parsed JSON from the model
//  * @param {object} cfg   { questions:[{ number, id, marks }], totalMarks, passMark }
//  */
// export const validateSimpleGradingResult = (data, cfg) => {
//   if (!data || typeof data !== "object" || !Array.isArray(data.questions)) throw new Error("Invalid result schema");
//   if (data.questions.length > cfg.questions.length + 20) throw new Error("Too many question results");
//   if (!data.questions.length) throw new Error("No question results");
//   for (const q of data.questions) {
//     if (!q || typeof q !== "object") throw new Error("Invalid question entry");
//     if (!Number.isInteger(Number(q.questionNumber))) throw new Error("Invalid question number");
//     if (!finite(q.awarded) || q.awarded < 0) throw new Error(`Invalid marks for Q${q.questionNumber}`);
//     if (!finite(q.max) || q.max <= 0 || q.max > 100) throw new Error(`Invalid max for Q${q.questionNumber}`);
//   }

//   const expected = new Map(cfg.questions.map((q) => [q.number, q]));
//   const byNumber = new Map();
//   let unknown = 0;
//   let duplicates = 0;
//   for (const q of data.questions) {
//     const n = Number(q.questionNumber);
//     if (!expected.has(n)) { unknown += 1; continue; }
//     if (byNumber.has(n)) { duplicates += 1; continue; }
//     byNumber.set(n, q);
//   }

//   const reviewReasons = [];
//   const missing = [];
//   let unclearCount = 0;
//   let capped = 0;
//   const questions = cfg.questions.map((k) => {
//     const r = byNumber.get(k.number);
//     if (!r) {
//       missing.push(k.id);
//       return { id: k.id, questionNumber: k.number, score: 0, maxScore: k.marks, feedback: "Not marked by the AI. Please review this question.", learnerAnswer: "", unclear: true, missing: true, confidence: 0 };
//     }
//     const max = roundHalf(r.max);
//     let awarded = roundHalf(r.awarded);
//     if (awarded > max) { awarded = max; capped += 1; }
//     const unclear = r.unclear === true;
//     if (unclear) unclearCount += 1;
//     return { id: k.id, questionNumber: k.number, score: awarded, maxScore: max, feedback: clip(r.feedback, 300), learnerAnswer: clip(r.learnerAnswer, 200), unclear, confidence: unclear ? 0.5 : 1 };
//   });

//   const totalMax = cfg.totalMarks;
//   const sumMax = questions.reduce((s, q) => s + q.maxScore, 0);
//   let totalAwarded = questions.reduce((s, q) => s + q.score, 0);
//   if (totalAwarded > totalMax) totalAwarded = totalMax;
//   const passed = totalAwarded >= cfg.passMark;
//   const confidence = validNumber(data.confidence, 1) ? data.confidence : 0.5;

//   if (data.needsHumanReview === true) reviewReasons.push(clip(data.reviewReason, 200) || "The AI asked for human review");
//   if (missing.length) reviewReasons.push(`The AI returned no result for ${missing.join(", ")}`);
//   if (unknown) reviewReasons.push(`The AI returned ${unknown} result(s) for questions not in the answer key (ignored)`);
//   if (duplicates) reviewReasons.push(`The AI returned duplicate results for ${duplicates} question(s) (first one used)`);
//   if (unclearCount) reviewReasons.push(`${unclearCount} answer(s) were unclear (tick or handwriting)`);
//   if (capped) reviewReasons.push(`${capped} question(s) had more marks awarded than their maximum (capped)`);
//   if (Math.abs(sumMax - totalMax) > 0.000001) reviewReasons.push(`Question maximums add up to ${sumMax}, but total marks is ${totalMax}`);
//   if (finite(data.totalAwarded) && Math.abs(data.totalAwarded - questions.reduce((s, q) => s + q.score, 0)) > 0.000001) reviewReasons.push("The AI's own total did not match its per-question marks (server total used)");
//   if (confidence < 0.75) reviewReasons.push("Low overall AI confidence");
//   if (Math.abs(totalAwarded - cfg.passMark) <= Math.max(1, totalMax * 0.05)) reviewReasons.push("Score is close to the pass mark");

//   return {
//     questions,
//     total: totalAwarded,
//     totalAwarded,
//     totalMax,
//     passMark: cfg.passMark,
//     passed,
//     suggestedPass: passed,
//     confidence,
//     overallFeedback: clip(data.overallFeedback, 800),
//     needsHumanReview: reviewReasons.length > 0,
//     reviewReasons,
//     missingQuestions: missing,
//   };
// };



// const validNumber = (n, max) => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= max;
// const validText = (s) => typeof s === "string" && s.length <= 800;
// export const validateGradingResult = (data, scheme) => {
//   if (!data || !Array.isArray(data.questions) || data.questions.length !== scheme.questions.length || !validText(data.overallFeedback) || !validNumber(data.confidence, 1)) throw new Error("Invalid result schema");
//   const seen = new Set(); let total = 0;
//   const questions = data.questions.map(q => {
//     const expected = scheme.questions.find(x => x.id === q.id);
//     if (!expected || seen.has(q.id) || q.maxScore !== expected.marks || !validNumber(q.score, expected.marks) || !validNumber(q.confidence, 1) || !validText(q.feedback)) throw new Error("Invalid question result");
//     seen.add(q.id); total += q.score;
//     return { id: q.id, score: q.score, maxScore: q.maxScore, confidence: q.confidence, feedback: q.feedback };
//   });
//   if (!validNumber(data.total, scheme.totalMarks) || Math.abs(total - data.total) > 0.000001) throw new Error("Invalid total");
//   return { questions, total, confidence: data.confidence, overallFeedback: data.overallFeedback,
//     suggestedPass: total >= scheme.passingMarks,
//     needsHumanReview: data.confidence < 0.75 || questions.some(q => q.confidence < 0.75) || Math.abs(total - scheme.passingMarks) <= scheme.totalMarks * 0.05 };
// };



const validNumber = (n, max) => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= max;
const validText = (s) => typeof s === "string" && s.length <= 800;

// ── Legacy (complex marking scheme) result validator — unchanged ───────────
export const validateGradingResult = (data, scheme) => {
  if (!data || !Array.isArray(data.questions) || data.questions.length !== scheme.questions.length || !validText(data.overallFeedback) || !validNumber(data.confidence, 1)) throw new Error("Invalid result schema");
  const seen = new Set(); let total = 0;
  const questions = data.questions.map(q => {
    const expected = scheme.questions.find(x => x.id === q.id);
    if (!expected || seen.has(q.id) || q.maxScore !== expected.marks || !validNumber(q.score, expected.marks) || !validNumber(q.confidence, 1) || !validText(q.feedback)) throw new Error("Invalid question result");
    seen.add(q.id); total += q.score;
    return { id: q.id, score: q.score, maxScore: q.maxScore, confidence: q.confidence, feedback: q.feedback };
  });
  if (!validNumber(data.total, scheme.totalMarks) || Math.abs(total - data.total) > 0.000001) throw new Error("Invalid total");
  return { questions, total, confidence: data.confidence, overallFeedback: data.overallFeedback,
    suggestedPass: total >= scheme.passingMarks,
    needsHumanReview: data.confidence < 0.75 || questions.some(q => q.confidence < 0.75) || Math.abs(total - scheme.passingMarks) <= scheme.totalMarks * 0.05 };
};

// ── Simple per-variant (answer key + AI checking prompt) result validator ──
// The AI returns { questions:[{ questionNumber, awarded, max, feedback,
// unclear, learnerAnswer }], totalAwarded, totalMax?, overallFeedback,
// confidence, needsHumanReview, reviewReason }.
//
// STRUCTURALLY invalid output throws (→ the caller retries once). Content
// problems never throw; they are repaired and flagged for human review:
//   • numbered key: a key question missing from the result → 0 / estimated
//     max, unclear (the "completeness check"); unknown numbers → dropped
//   • free-text key (or no key): the AI's own questions are used, numbered in
//     paper order; no completeness check (needsHumanReview covers doubt)
//   • awarded > max → capped
// Totals and pass/fail are ALWAYS computed here, never taken from the AI.
//   • cfg.totalMarks null → marks only: no cap, totalMax null
//   • cfg.passMark  null → no pass/fail: passed / suggestedPass null

const clip = (s, n) => (typeof s === "string" ? s.replace(/\s+/g, " ").trim().slice(0, n) : "");
const roundHalf = (n) => Math.round(n * 2) / 2;
const finite = (n) => typeof n === "number" && Number.isFinite(n);
const MAX_FREE_QUESTIONS = 200;

/**
 * @param {object} data  parsed JSON from the model
 * @param {object} cfg   { questions:[{ number, id, marks }], keyNumbered?, totalMarks|null, passMark|null }
 *                       keyNumbered defaults to "questions were listed" (old callers).
 */
export const validateSimpleGradingResult = (data, cfg) => {
  const keyQuestions = Array.isArray(cfg?.questions) ? cfg.questions : [];
  const numbered = cfg?.keyNumbered ?? keyQuestions.length > 0;
  if (!data || typeof data !== "object" || !Array.isArray(data.questions)) throw new Error("Invalid result schema");
  if (data.questions.length > (numbered ? keyQuestions.length + 20 : MAX_FREE_QUESTIONS)) throw new Error("Too many question results");
  if (!data.questions.length) throw new Error("No question results");
  for (const q of data.questions) {
    if (!q || typeof q !== "object") throw new Error("Invalid question entry");
    if (!Number.isInteger(Number(q.questionNumber))) throw new Error("Invalid question number");
    if (!finite(q.awarded) || q.awarded < 0) throw new Error(`Invalid marks for Q${q.questionNumber}`);
    if (!finite(q.max) || q.max <= 0 || q.max > 100) throw new Error(`Invalid max for Q${q.questionNumber}`);
  }

  const reviewReasons = [];
  const missing = [];
  let unknown = 0;
  let duplicates = 0;
  let unclearCount = 0;
  let capped = 0;

  const fromResult = (r, number) => {
    const max = roundHalf(r.max);
    let awarded = roundHalf(r.awarded);
    if (awarded > max) { awarded = max; capped += 1; }
    const unclear = r.unclear === true;
    if (unclear) unclearCount += 1;
    return { id: `Q${number}`, questionNumber: number, score: awarded, maxScore: max, feedback: clip(r.feedback, 300), learnerAnswer: clip(r.learnerAnswer, 200), unclear, confidence: unclear ? 0.5 : 1 };
  };

  let questions;
  if (numbered) {
    const expected = new Map(keyQuestions.map((q) => [q.number, q]));
    const byNumber = new Map();
    for (const q of data.questions) {
      const n = Number(q.questionNumber);
      if (!expected.has(n)) { unknown += 1; continue; }
      if (byNumber.has(n)) { duplicates += 1; continue; }
      byNumber.set(n, q);
    }
    questions = keyQuestions.map((k) => {
      const r = byNumber.get(k.number);
      if (!r) {
        missing.push(k.id);
        return { id: k.id, questionNumber: k.number, score: 0, maxScore: k.marks, feedback: "Not marked by the AI. Please review this question.", learnerAnswer: "", unclear: true, missing: true, confidence: 0 };
      }
      return { ...fromResult(r, k.number), id: k.id };
    });
  } else {
    // Free-text key: keep the AI's items in paper order. Positive, unique
    // numbers are kept; anything else is renumbered after the highest one.
    const used = new Set();
    const ordered = [];
    for (const q of data.questions) {
      const n = Number(q.questionNumber);
      if (n > 0 && used.has(n)) { duplicates += 1; continue; }
      if (n > 0) used.add(n);
      ordered.push({ r: q, n: n > 0 ? n : null });
    }
    let next = Math.max(0, ...used);
    questions = ordered.map(({ r, n }) => fromResult(r, n ?? (next += 1)));
  }

  const totalMax = finite(cfg?.totalMarks) && cfg.totalMarks > 0 ? cfg.totalMarks : null;
  const passMark = finite(cfg?.passMark) && cfg.passMark >= 0 && (totalMax == null || cfg.passMark <= totalMax) ? cfg.passMark : null;
  const sumMax = questions.reduce((s, q) => s + q.maxScore, 0);
  const sumAwarded = questions.reduce((s, q) => s + q.score, 0);
  let totalAwarded = sumAwarded;
  if (totalMax != null && totalAwarded > totalMax) totalAwarded = totalMax;
  const passed = passMark == null ? null : totalAwarded >= passMark;
  const confidence = validNumber(data.confidence, 1) ? data.confidence : 0.5;

  if (data.needsHumanReview === true) reviewReasons.push(clip(data.reviewReason, 200) || "The AI asked for human review");
  if (missing.length) reviewReasons.push(`The AI returned no result for ${missing.join(", ")}`);
  if (unknown) reviewReasons.push(`The AI returned ${unknown} result(s) for questions not in the answer key (ignored)`);
  if (duplicates) reviewReasons.push(`The AI returned duplicate results for ${duplicates} question(s) (first one used)`);
  if (unclearCount) reviewReasons.push(`${unclearCount} answer(s) were unclear (tick or handwriting)`);
  if (capped) reviewReasons.push(`${capped} question(s) had more marks awarded than their maximum (capped)`);
  if (totalMax != null && Math.abs(sumMax - totalMax) > 0.000001) reviewReasons.push(`Question maximums add up to ${sumMax}, but total marks is ${totalMax}`);
  if (finite(data.totalAwarded) && Math.abs(data.totalAwarded - sumAwarded) > 0.000001) reviewReasons.push("The AI's own total did not match its per-question marks (server total used)");
  if (confidence < 0.75) reviewReasons.push("Low overall AI confidence");
  if (passMark != null && Math.abs(totalAwarded - passMark) <= Math.max(1, (totalMax ?? sumMax) * 0.05)) reviewReasons.push("Score is close to the pass mark");

  return {
    questions,
    total: totalAwarded,
    totalAwarded,
    totalMax,
    sumMax,
    passMark,
    passed,
    suggestedPass: passed,
    confidence,
    overallFeedback: clip(data.overallFeedback, 800),
    needsHumanReview: reviewReasons.length > 0,
    reviewReasons,
    missingQuestions: missing,
    keyNumbered: numbered,
  };
};
