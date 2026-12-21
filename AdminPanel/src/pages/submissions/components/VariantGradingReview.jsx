


// import { useState } from "react";
// import { AlertTriangle, Clock, FileText, Hand, History, KeyRound, Loader2, ChevronDown, ChevronUp } from "lucide-react";
// import { Badge } from "../../../components/ui";

// /* ─────────────────────────────────────────────────────────
//    Review pieces for submissions on a multi-variant paper
//    (e.g. IOSH Managing Safely — Assessment Paper 1/2/3/4).
//    Used inside the "AI Grading" card of SubmissionReview.
// ───────────────────────────────────────────────────────── */

// const STATE_LABEL = {
//   running: "AI grading in progress…",
//   draft_ready: "AI draft ready for review",
//   awaiting_grading_setup: "Awaiting answer key",
//   pending_manual_review: "Pending manual review",
//   failed: "AI grading failed",
// };

// const ACTION_LABEL = {
//   ai_run: "AI grading run",
//   accept_ai_draft: "Published reviewed AI draft",
//   manual_grade: "Manual grade / edit",
// };

// /** Paper the learner answered, grading status, review flags, reason + confirmation. */
// export function VariantGradingStatus({ submission, gradingReason, setGradingReason, reviewConfirmed, setReviewConfirmed }) {
//   // "Original file" on single-file assignments, else the variant label.
//   const paperName =
//     submission.paperLabel ||
//     submission.aiDraft?.snapshot?.variantName ||
//     submission.gradingSnapshot?.variantName ||
//     submission.paperFile?.originalName ||
//     "Unknown paper";
//   const fileName = submission.paperFile?.originalName;
//   const state = submission.gradingState;
//   const reasons = submission.aiDraft?.generatedAt && !submission.aiDraft.accepted ? submission.aiDraft.reviewReasons || [] : [];

//   return (
//     <div className="space-y-2.5 mb-3 text-xs">
//       <div className="flex flex-wrap items-center gap-1.5">
//         <FileText size={13} className="text-indigo-500" />
//         <span className="text-gray-500">Paper answered:</span>
//         <span className="font-semibold text-gray-800 break-all">{paperName}</span>
//         {fileName && fileName !== paperName && <span className="text-gray-400 break-all">({fileName})</span>}
//       </div>

//       {submission.paperReassignedTo && (
//         <p className="bg-amber-50 border border-amber-200 text-amber-800 rounded-lg px-2.5 py-1.5">
//           The learner has since been moved to <strong>{submission.paperReassignedTo}</strong>. This submission and its
//           grade stay with the paper above.
//         </p>
//       )}

//       {state && state !== "idle" && (
//         <div
//           className={`rounded-lg px-2.5 py-1.5 border flex gap-1.5 ${
//             state === "failed"
//               ? "bg-red-50 border-red-200 text-red-700"
//               : state === "awaiting_grading_setup" || state === "pending_manual_review"
//                 ? "bg-amber-50 border-amber-200 text-amber-800"
//                 : "bg-indigo-50 border-indigo-100 text-indigo-700"
//           }`}
//         >
//           {state === "running" ? <Loader2 size={13} className="animate-spin flex-shrink-0 mt-0.5" /> : state === "draft_ready" ? <Clock size={13} className="flex-shrink-0 mt-0.5" /> : state === "pending_manual_review" ? <Hand size={13} className="flex-shrink-0 mt-0.5" /> : <AlertTriangle size={13} className="flex-shrink-0 mt-0.5" />}
//           <span>
//             <strong>{STATE_LABEL[state] || state.replaceAll("_", " ")}</strong>
//             {state !== "pending_manual_review" && submission.gradingError ? ` — ${submission.gradingError}` : ""}
//             {state === "awaiting_grading_setup" && " Add the key in Assessments → Paper variants → Answer Key, then run AI grading here."}
//             {state === "pending_manual_review" && " — no answer key or AI prompt is set for this paper, so it was not AI-graded. Enter the score and feedback by hand below. (To use AI instead, add a key or prompt to the assignment.) The learner sees “Submitted”."}
//             {state === "failed" && " Use “Re-run AI grading” to retry."}
//           </span>
//         </div>
//       )}

//       {submission.needsHumanReview && (
//         <div className="bg-amber-50 border border-amber-200 text-amber-800 rounded-lg px-2.5 py-1.5">
//           <p className="font-semibold flex items-center gap-1">
//             <AlertTriangle size={12} /> Human review required
//           </p>
//           {reasons.length > 0 && (
//             <ul className="list-disc pl-4 mt-0.5 space-y-0.5">
//               {reasons.map((r) => (
//                 <li key={r}>{r}</li>
//               ))}
//             </ul>
//           )}
//         </div>
//       )}

//       {submission.gradingSnapshot?.historical && (
//         <p className="text-amber-700">Historical grading material was not verified during migration.</p>
//       )}

//       <label className="block">
// <span className="text-gray-600">Note for grading history <span className="text-gray-400">(optional)</span></span>
//         <input
//           className="mt-0.5 w-full border border-gray-200 rounded-lg px-2 py-1.5 text-xs"
//           placeholder="e.g. Initial AI grading, corrected Q14 ordering"
//           value={gradingReason}
//           onChange={(e) => setGradingReason(e.target.value)}
//         />
//       </label>
      
//     </div>
//   );
// }

// /** Editable per-question marks + feedback with live total and pass/fail. */
// export function VariantQuestionGrades({ submission, variantGrades, setVariantGrades, setTotalScore, maxMarks }) {
//   if (!variantGrades?.length) return null;
//   const draftOpen = submission.aiDraft?.generatedAt && !submission.aiDraft.accepted;
//   const passMark = Number((draftOpen ? submission.aiDraft.snapshot?.passingMarks : null) ?? submission.variantPassingMarks ?? submission.assignmentId?.passingMarks ?? 0);
//   const total = variantGrades.reduce((sum, q) => sum + (Number(q.score) || 0), 0);
//   const passed = passMark > 0 ? total >= passMark : null;

//   const setScore = (index, raw) => {
//     const q = variantGrades[index];
//     let value = raw === "" ? 0 : Number(raw);
//     if (!Number.isFinite(value) || value < 0) value = 0;
//     if (value > q.maxScore) value = q.maxScore;
//     const next = variantGrades.map((v, i) => (i === index ? { ...v, score: value } : v));
//     setVariantGrades(next);
//     setTotalScore(String(next.reduce((sum, v) => sum + (Number(v.score) || 0), 0)));
//   };

//   return (
//     <div className="border-t border-indigo-100 pt-2 space-y-2">
//       <div className="flex flex-wrap items-center gap-2 text-xs">
//         <span className="font-semibold text-indigo-900">
//           Total {total} / {maxMarks || "—"}
//         </span>
//         {passed !== null && (
//           <Badge variant={passed ? "success" : "danger"}>
//             {passed ? "PASS" : "FAIL"} (pass mark {passMark})
//           </Badge>
//         )}
//       </div>
//       <div className="max-h-[28rem] overflow-y-auto pr-1 space-y-1.5">
//         {variantGrades.map((q, index) => (
//           <div key={q.id} className={`rounded-lg px-2 py-1.5 text-xs ${q.unclear ? "bg-amber-50 border border-amber-200" : "bg-white/70 border border-indigo-100"}`}>
//             <div className="flex items-center gap-2">
//               <span className="font-semibold text-gray-700 w-9">{q.id}</span>
//               <input
//                 type="number"
//                 min="0"
//                 max={q.maxScore}
//                 step="0.5"
//                 aria-label={`${q.id} marks`}
//                 className="w-14 rounded border border-gray-200 px-1.5 py-0.5"
//                 value={q.score}
//                 onChange={(e) => setScore(index, e.target.value)}
//               />
//               <span className="text-gray-500">/ {q.maxScore}</span>
//               {q.unclear && (
//                 <span className="text-amber-700 flex items-center gap-0.5" title="The AI was unsure about this answer">
//                   <AlertTriangle size={11} /> unclear
//                 </span>
//               )}
//               {q.aiScore !== undefined && q.aiScore !== q.score && <span className="text-gray-400">AI: {q.aiScore}</span>}
//             </div>
//             {q.learnerAnswer && <p className="text-gray-500 mt-0.5">Read: {q.learnerAnswer}</p>}
//             <input
//               className="mt-1 w-full border border-gray-200 rounded px-1.5 py-0.5"
//               aria-label={`${q.id} feedback`}
//               value={q.feedback || ""}
//               onChange={(e) => setVariantGrades((prev) => prev.map((v, i) => (i === index ? { ...v, feedback: e.target.value } : v)))}
//             />
//           </div>
//         ))}
//       </div>
//     </div>
//   );
// }

// /** Answer key used (admin only) + audit trail of AI runs and grade edits. */
// export function VariantGradingHistory({ submission }) {
//   const [showKey, setShowKey] = useState(false);
//   const [showAll, setShowAll] = useState(false);
//   const history = [...(submission.gradingHistory || [])].reverse();
//   const shown = showAll ? history : history.slice(0, 5);
//   const key = submission.gradingKeySnapshot;
//   if (!key && !history.length) return null;

//   return (
//     <div className="mt-4 space-y-3 text-xs">
//       {key && (
//         <div className="border border-gray-100 rounded-xl">
//           <button
//             type="button"
//             className="w-full flex items-center justify-between px-3 py-2 text-gray-600 hover:bg-gray-50 rounded-xl"
//             onClick={() => setShowKey((s) => !s)}
//           >
//             <span className="flex items-center gap-1.5 font-medium">
//               <KeyRound size={12} /> Answer key and prompt used ({key.variantName || "this paper"} · {key.totalMarks != null ? `${key.totalMarks} marks` : "no total"} · {key.passMark != null ? `pass ${key.passMark}` : "no pass mark"})
//             </span>
//             {showKey ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
//           </button>
//           {showKey && (
//             <div className="px-3 pb-3 space-y-1">
//               {key.answerKeyText ? (
//                 <pre className="whitespace-pre-wrap font-mono text-[11px] bg-gray-50 rounded-lg p-2 max-h-60 overflow-y-auto">{key.answerKeyText}</pre>
//               ) : (
//                 <p className="text-gray-500 italic">No answer key — the AI used the checking prompt only.</p>
//               )}
//               {key.keySource === "slot" && <p className="text-gray-500">Key taken from the assignment's AI Grading section.</p>}
//               {key.aiPrompt && (
//                 <>
//                   <p className="text-gray-500 font-medium pt-1">
//                     AI checking prompt used
//                     {key.aiPromptSource === "slot" ? " (assignment's grading prompt)" : key.aiPromptSource === "default" ? " (built-in default template)" : " (this variant's prompt)"}
//                   </p>
//                   <pre className="whitespace-pre-wrap text-[11px] bg-gray-50 rounded-lg p-2 max-h-48 overflow-y-auto">{key.aiPrompt}</pre>
//                 </>
//               )}
//               {key.aiNotes && <p className="text-gray-500">Notes for AI: {key.aiNotes}</p>}
//               <p className="text-gray-400">Snapshot taken {key.at ? new Date(key.at).toLocaleString() : "—"} · staff only, never shown to learners.</p>
//             </div>
//           )}
//         </div>
//       )}

//       {history.length > 0 && (
//         <div>
//           <p className="font-semibold text-gray-500 uppercase tracking-wide mb-1.5 flex items-center gap-1">
//             <History size={12} /> Grading history
//           </p>
//           <ul className="space-y-1.5">
//             {shown.map((h, i) => (
//               <li key={`${h.at}-${i}`} className="border-l-2 border-indigo-200 pl-2">
//                 <p className="text-gray-700">
//                   <strong>{ACTION_LABEL[h.action] || h.action}</strong> · {h.actorName || "Unknown"} ·{" "}
//                   {h.at ? new Date(h.at).toLocaleString() : "—"}
//                 </p>
//                 <p className="text-gray-500">
//                   Score {h.oldScore ?? "—"} → {h.newScore ?? "—"}
//                   {h.variantName ? ` · ${h.variantName}` : ""}
//                   {h.reason ? ` · “${h.reason}”` : ""}
//                 </p>
//                 {h.changedQuestions?.length > 0 && <p className="text-gray-400">Changed: {h.changedQuestions.join(", ")}</p>}
//               </li>
//             ))}
//           </ul>
//           {history.length > 5 && (
//             <button type="button" className="mt-1 text-indigo-600 hover:underline" onClick={() => setShowAll((s) => !s)}>
//               {showAll ? "Show less" : `Show all ${history.length}`}
//             </button>
//           )}
//         </div>
//       )}
//     </div>
//   );
// }







import { useState } from "react";
import { AlertTriangle, Clock, FileText, Hand, History, KeyRound, Loader2, ChevronDown, ChevronUp } from "lucide-react";
import { Badge } from "../../../components/ui";

/* ─────────────────────────────────────────────────────────
   Review pieces for submissions on a multi-variant paper
   (e.g. IOSH Managing Safely — Assessment Paper 1/2/3/4).
   Used inside the "AI Grading" card of SubmissionReview.
───────────────────────────────────────────────────────── */

const STATE_LABEL = {
  running: "AI grading in progress…",
  draft_ready: "AI draft ready for review",
  awaiting_grading_setup: "Awaiting answer key",
  pending_manual_review: "Pending manual review",
  failed: "AI grading failed",
};

const ACTION_LABEL = {
  ai_run: "AI grading run",
  accept_ai_draft: "Published reviewed AI draft",
  manual_grade: "Manual grade / edit",
};

/** Paper the learner answered, grading status, review flags, reason + confirmation. */
export function VariantGradingStatus({ submission, gradingReason, setGradingReason, reviewConfirmed, setReviewConfirmed }) {
  // "Original file" on single-file assignments, else the variant label.
  const paperName =
    submission.paperLabel ||
    submission.aiDraft?.snapshot?.variantName ||
    submission.gradingSnapshot?.variantName ||
    submission.paperFile?.originalName ||
    "Unknown paper";
  const fileName = submission.paperFile?.originalName;
  const state = submission.gradingState;
  const reasons = submission.aiDraft?.generatedAt && !submission.aiDraft.accepted ? submission.aiDraft.reviewReasons || [] : [];

  return (
    <div className="space-y-2.5 mb-3 text-xs">
      <div className="flex flex-wrap items-center gap-1.5">
        <FileText size={13} className="text-indigo-500" />
        <span className="text-gray-500">Paper answered:</span>
        <span className="font-semibold text-gray-800 break-all">{paperName}</span>
        {fileName && fileName !== paperName && <span className="text-gray-400 break-all">({fileName})</span>}
      </div>

      {submission.paperReassignedTo && (
        <p className="bg-amber-50 border border-amber-200 text-amber-800 rounded-lg px-2.5 py-1.5">
          The learner has since been moved to <strong>{submission.paperReassignedTo}</strong>. This submission and its
          grade stay with the paper above.
        </p>
      )}

      {state && state !== "idle" && (
        <div
          className={`rounded-lg px-2.5 py-1.5 border flex gap-1.5 ${
            state === "failed"
              ? "bg-red-50 border-red-200 text-red-700"
              : state === "awaiting_grading_setup" || state === "pending_manual_review"
                ? "bg-amber-50 border-amber-200 text-amber-800"
                : "bg-indigo-50 border-indigo-100 text-indigo-700"
          }`}
        >
          {state === "running" ? <Loader2 size={13} className="animate-spin flex-shrink-0 mt-0.5" /> : state === "draft_ready" ? <Clock size={13} className="flex-shrink-0 mt-0.5" /> : state === "pending_manual_review" ? <Hand size={13} className="flex-shrink-0 mt-0.5" /> : <AlertTriangle size={13} className="flex-shrink-0 mt-0.5" />}
          <span>
            <strong>{STATE_LABEL[state] || state.replaceAll("_", " ")}</strong>
            {state !== "pending_manual_review" && submission.gradingError ? ` — ${submission.gradingError}` : ""}
            {state === "awaiting_grading_setup" && " Add the key in Assessments → Paper variants → Answer Key, then run AI grading here."}
            {state === "pending_manual_review" && " — no answer key or AI prompt is set for this paper, so it was not AI-graded. Enter the score and feedback by hand below. (To use AI instead, add a key or prompt to the assignment.) The learner sees “Submitted”."}
            {state === "failed" && " Use “Re-run AI grading” to retry."}
          </span>
        </div>
      )}

      {submission.needsHumanReview && (
        <div className="bg-amber-50 border border-amber-200 text-amber-800 rounded-lg px-2.5 py-1.5">
          <p className="font-semibold flex items-center gap-1">
            <AlertTriangle size={12} /> Human review required
          </p>
          {reasons.length > 0 && (
            <ul className="list-disc pl-4 mt-0.5 space-y-0.5">
              {reasons.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {submission.gradingSnapshot?.historical && (
        <p className="text-amber-700">Historical grading material was not verified during migration.</p>
      )}

      <label className="block">
<span className="text-gray-600">Note for grading history <span className="text-gray-400">(optional)</span></span>
        <input
          className="mt-0.5 w-full border border-gray-200 rounded-lg px-2 py-1.5 text-xs"
          placeholder="e.g. Initial AI grading, corrected Q14 ordering"
          value={gradingReason}
          onChange={(e) => setGradingReason(e.target.value)}
        />
      </label>
      
      {submission.aiDraft?.snapshot?.originalSHA256 && !submission.aiDraft?.accepted && <label className="flex items-center gap-2 text-indigo-700"><input type="checkbox" checked={reviewConfirmed} onChange={e=>setReviewConfirmed(e.target.checked)}/>I verified the IOSH marks against the original submission.</label>}
    </div>
  );
}

/** Editable per-question marks + feedback with live total and pass/fail. */
export function VariantQuestionGrades({ submission, variantGrades, setVariantGrades, setTotalScore, maxMarks }) {
  if (!variantGrades?.length) return null;
  const draftOpen = submission.aiDraft?.generatedAt && !submission.aiDraft.accepted;
  const passMark = Number((draftOpen ? submission.aiDraft.snapshot?.passingMarks : null) ?? submission.variantPassingMarks ?? submission.assignmentId?.passingMarks ?? 0);
  const total = variantGrades.reduce((sum, q) => sum + (Number(q.score) || 0), 0);
  const passed = passMark > 0 ? total >= passMark : null;

  const setScore = (index, raw) => {
    const q = variantGrades[index];
    let value = raw === "" ? 0 : Number(raw);
    if (!Number.isFinite(value) || value < 0) value = 0;
    if (value > q.maxScore) value = q.maxScore;
    const next = variantGrades.map((v, i) => (i === index ? { ...v, score: value } : v));
    setVariantGrades(next);
    setTotalScore(String(next.reduce((sum, v) => sum + (Number(v.score) || 0), 0)));
  };

  return (
    <div className="border-t border-indigo-100 pt-2 space-y-2">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="font-semibold text-indigo-900">
          Total {total} / {maxMarks || "—"}
        </span>
        {passed !== null && (
          <Badge variant={passed ? "success" : "danger"}>
            {passed ? "PASS" : "FAIL"} (pass mark {passMark})
          </Badge>
        )}
      </div>
      <div className="max-h-[28rem] overflow-y-auto pr-1 space-y-1.5">
        {variantGrades.map((q, index) => (
          <div key={q.id} className={`rounded-lg px-2 py-1.5 text-xs ${q.unclear ? "bg-amber-50 border border-amber-200" : "bg-white/70 border border-indigo-100"}`}>
            <div className="flex items-center gap-2">
              <span className="font-semibold text-gray-700 w-9">{q.id}</span>
              <input
                type="number"
                min="0"
                max={q.maxScore}
                step="0.5"
                aria-label={`${q.id} marks`}
                className="w-14 rounded border border-gray-200 px-1.5 py-0.5"
                value={q.score}
                onChange={(e) => setScore(index, e.target.value)}
              />
              <span className="text-gray-500">/ {q.maxScore}</span>
              {q.unclear && (
                <span className="text-amber-700 flex items-center gap-0.5" title="The AI was unsure about this answer">
                  <AlertTriangle size={11} /> unclear
                </span>
              )}
              {q.aiScore !== undefined && q.aiScore !== q.score && <span className="text-gray-400">AI: {q.aiScore}</span>}
            </div>
            {q.learnerAnswer && <p className="text-gray-500 mt-0.5">Read: {q.learnerAnswer}</p>}
            <input
              className="mt-1 w-full border border-gray-200 rounded px-1.5 py-0.5"
              aria-label={`${q.id} feedback`}
              value={q.feedback || ""}
              onChange={(e) => setVariantGrades((prev) => prev.map((v, i) => (i === index ? { ...v, feedback: e.target.value } : v)))}
            />
          </div>
        ))}
      </div>
    </div>
  );
}

/** Answer key used (admin only) + audit trail of AI runs and grade edits. */
export function VariantGradingHistory({ submission }) {
  const [showKey, setShowKey] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const history = [...(submission.gradingHistory || [])].reverse();
  const shown = showAll ? history : history.slice(0, 5);
  const key = submission.gradingKeySnapshot;
  if (!key && !history.length) return null;

  return (
    <div className="mt-4 space-y-3 text-xs">
      {key && (
        <div className="border border-gray-100 rounded-xl">
          <button
            type="button"
            className="w-full flex items-center justify-between px-3 py-2 text-gray-600 hover:bg-gray-50 rounded-xl"
            onClick={() => setShowKey((s) => !s)}
          >
            <span className="flex items-center gap-1.5 font-medium">
              <KeyRound size={12} /> Answer key and prompt used ({key.variantName || "this paper"} · {key.totalMarks != null ? `${key.totalMarks} marks` : "no total"} · {key.passMark != null ? `pass ${key.passMark}` : "no pass mark"})
            </span>
            {showKey ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          </button>
          {showKey && (
            <div className="px-3 pb-3 space-y-1">
              {key.answerKeyText ? (
                <pre className="whitespace-pre-wrap font-mono text-[11px] bg-gray-50 rounded-lg p-2 max-h-60 overflow-y-auto">{key.answerKeyText}</pre>
              ) : (
                <p className="text-gray-500 italic">No answer key — the AI used the checking prompt only.</p>
              )}
              {key.keySource === "slot" && <p className="text-gray-500">Key taken from the assignment's AI Grading section.</p>}
              {key.aiPrompt && (
                <>
                  <p className="text-gray-500 font-medium pt-1">
                    AI checking prompt used
                    {key.aiPromptSource === "slot" ? " (assignment's grading prompt)" : key.aiPromptSource === "default" ? " (built-in default template)" : " (this variant's prompt)"}
                  </p>
                  <pre className="whitespace-pre-wrap text-[11px] bg-gray-50 rounded-lg p-2 max-h-48 overflow-y-auto">{key.aiPrompt}</pre>
                </>
              )}
              {key.aiNotes && <p className="text-gray-500">Notes for AI: {key.aiNotes}</p>}
              <p className="text-gray-400">Snapshot taken {key.at ? new Date(key.at).toLocaleString() : "—"} · staff only, never shown to learners.</p>
            </div>
          )}
        </div>
      )}

      {history.length > 0 && (
        <div>
          <p className="font-semibold text-gray-500 uppercase tracking-wide mb-1.5 flex items-center gap-1">
            <History size={12} /> Grading history
          </p>
          <ul className="space-y-1.5">
            {shown.map((h, i) => (
              <li key={`${h.at}-${i}`} className="border-l-2 border-indigo-200 pl-2">
                <p className="text-gray-700">
                  <strong>{ACTION_LABEL[h.action] || h.action}</strong> · {h.actorName || "Unknown"} ·{" "}
                  {h.at ? new Date(h.at).toLocaleString() : "—"}
                </p>
                <p className="text-gray-500">
                  Score {h.oldScore ?? "—"} → {h.newScore ?? "—"}
                  {h.variantName ? ` · ${h.variantName}` : ""}
                  {h.reason ? ` · “${h.reason}”` : ""}
                </p>
                {h.changedQuestions?.length > 0 && <p className="text-gray-400">Changed: {h.changedQuestions.join(", ")}</p>}
              </li>
            ))}
          </ul>
          {history.length > 5 && (
            <button type="button" className="mt-1 text-indigo-600 hover:underline" onClick={() => setShowAll((s) => !s)}>
              {showAll ? "Show less" : `Show all ${history.length}`}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
