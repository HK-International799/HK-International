// import { useEffect, useMemo, useRef, useState } from "react";
// import {
//   X,
//   KeyRound,
//   Loader2,
//   Sparkles,
//   CheckCircle,
//   AlertTriangle,
//   FileText,
//   Save,
//   FlaskConical,
// } from "lucide-react";
// import { Button, Badge } from "../ui";
// import { Portal, errMsg, fmtDateTime } from "./paperUi";
// import { getAnswerKey, saveAnswerKey, testAnswerKey } from "../../services/paperAssignmentService";
// import { parseAnswerKey, totalMismatchWarning, EXAMPLE_ANSWER_KEY, ANSWER_KEY_MAX_CHARS } from "./answerKeyFormat";

// /* ─────────────────────────────────────────────────────────
//    Answer Key modal — ONE simple panel per paper variant:
//    short answer key, total marks, pass mark, optional notes
//    for the AI, and "Test with sample answer".
// ───────────────────────────────────────────────────────── */

// const TEST_PDF_MAX_MB = 7;
// const field =
//   "w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:ring-2 focus:ring-indigo-200 focus:border-indigo-500 outline-none";

// const toBase64 = (file) =>
//   new Promise((resolve, reject) => {
//     const reader = new FileReader();
//     reader.onload = () => resolve(String(reader.result).split(",")[1]);
//     reader.onerror = () => reject(new Error("Could not read the PDF"));
//     reader.readAsDataURL(file);
//   });

// const numOrBlank = (v) => (v === null || v === undefined ? "" : String(v));
// const blankToNull = (v) => (String(v).trim() === "" ? null : Number(v));

// export function TestResult({ result }) {
//   if (!result) return null;
//   return (
//     <div className="space-y-3">
//       <div className="flex flex-wrap items-center gap-2">
//         <span className="text-lg font-bold text-gray-800">
//           {result.totalAwarded} / {result.totalMax ?? "—"}
//         </span>
//         <Badge variant={result.passed ? "success" : "danger"}>
//           {result.passed ? "PASS" : "FAIL"}
//           {result.passMark != null ? ` (pass mark ${result.passMark})` : ""}
//         </Badge>
//         {result.questions?.some((q) => q.missing) && <Badge variant="danger">Some questions not marked</Badge>}
//         {result.needsHumanReview ? (
//           <Badge variant="warning">Needs human review</Badge>
//         ) : (
//           <Badge variant="primary">Confident</Badge>
//         )}
//         <span className="text-xs text-gray-400">
//           {result.usedDraft ? "Tested with the unsaved key in this form" : "Tested with the saved key"} · nothing was saved
//         </span>
//       </div>
//       {result.reviewReasons?.length > 0 && (
//         <ul className="text-xs text-amber-700 list-disc pl-5 space-y-0.5">
//           {result.reviewReasons.map((r) => (
//             <li key={r}>{r}</li>
//           ))}
//         </ul>
//       )}
//       {result.overallFeedback && <p className="text-xs text-gray-600">{result.overallFeedback}</p>}
//       <div className="border border-gray-100 rounded-xl overflow-x-auto">
//         <table className="w-full text-xs">
//           <thead className="bg-gray-50 text-gray-400 uppercase">
//             <tr className="text-left">
//               <th className="px-3 py-2">Q</th>
//               <th className="px-3 py-2">Marks</th>
//               <th className="px-3 py-2 hidden sm:table-cell">AI read</th>
//               <th className="px-3 py-2">Feedback</th>
//             </tr>
//           </thead>
//           <tbody className="divide-y divide-gray-100">
//             {result.questions.map((q) => (
//               <tr key={q.id} className={q.unclear ? "bg-amber-50" : ""}>
//                 <td className="px-3 py-1.5 font-medium text-gray-700 whitespace-nowrap">
//                   {q.id}
//                   {q.unclear && <AlertTriangle size={11} className="inline ml-1 text-amber-600" />}
//                 </td>
//                 <td
//                   className={`px-3 py-1.5 font-semibold whitespace-nowrap ${
//                     q.awarded === q.max ? "text-emerald-600" : q.awarded === 0 ? "text-red-600" : "text-amber-600"
//                   }`}
//                 >
//                   {q.awarded} / {q.max}
//                 </td>
//                 <td className="px-3 py-1.5 text-gray-500 hidden sm:table-cell">{q.learnerAnswer || "—"}</td>
//                 <td className="px-3 py-1.5 text-gray-600">{q.feedback}</td>
//               </tr>
//             ))}
//           </tbody>
//         </table>
//       </div>
//     </div>
//   );
// }

// export default function AnswerKeyModal({ open, onClose, assignmentId, file, toast, onSaved }) {
//   const [data, setData] = useState(null);
//   const [form, setForm] = useState(null);
//   const [loadError, setLoadError] = useState("");
//   const [saving, setSaving] = useState(false);
//   const [formError, setFormError] = useState("");
//   const [showHelp, setShowHelp] = useState(false);
//   const [sampleText, setSampleText] = useState("");
//   const [samplePdf, setSamplePdf] = useState(null);
//   const [testing, setTesting] = useState(false);
//   const [testError, setTestError] = useState("");
//   const [testResult, setTestResult] = useState(null);
//   const pdfInput = useRef(null);

//   const hydrate = (d) => {
//     setData(d);
//     setForm({
//       answerKeyText: d.answerKeyText || "",
//       totalMarks: numOrBlank(d.totalMarks ?? d.defaults?.totalMarks),
//       passMark: numOrBlank(d.passMark ?? d.defaults?.passMark),
//       aiNotes: d.aiNotes || "",
//       aiPrompt: d.aiPrompt || "",
//     });
//   };

//   useEffect(() => {
//     if (!open || !file?._id) return;
//     let live = true;
//     setData(null);
//     setForm(null);
//     setLoadError("");
//     setFormError("");
//     setTestResult(null);
//     setTestError("");
//     setSampleText("");
//     setSamplePdf(null);
//     getAnswerKey(assignmentId, file._id)
//       .then((d) => live && hydrate(d))
//       .catch((e) => live && setLoadError(errMsg(e, "Could not load the answer key")));
//     return () => {
//       live = false;
//     };
//   }, [open, assignmentId, file?._id]);

//   const dirty = useMemo(() => {
//     if (!data || !form) return false;
//     return (
//       form.answerKeyText.trim() !== (data.answerKeyText || "").trim() ||
//       form.aiNotes.trim() !== (data.aiNotes || "").trim() ||
//       form.aiPrompt.trim() !== (data.aiPrompt || "").trim() ||
//       blankToNull(form.totalMarks) !== (data.totalMarks ?? data.defaults?.totalMarks ?? null) ||
//       blankToNull(form.passMark) !== (data.passMark ?? data.defaults?.passMark ?? null)
//     );
//   }, [data, form]);

//   const requestClose = () => {
//     if (saving || testing) return;
//     if (dirty && !window.confirm("Discard unsaved changes to this answer key?")) return;
//     onClose();
//   };

//   // Escape closes only THIS modal (not the variants modal underneath).
//   useEffect(() => {
//     if (!open) return;
//     const onKey = (e) => {
//       if (e.key !== "Escape") return;
//       e.stopImmediatePropagation();
//       requestClose();
//     };
//     window.addEventListener("keydown", onKey, true);
//     return () => window.removeEventListener("keydown", onKey, true);
//   });

//   const parsed = useMemo(() => parseAnswerKey(form?.answerKeyText || ""), [form?.answerKeyText]);
//   const totalNum = blankToNull(form?.totalMarks ?? "");
//   const passNum = blankToNull(form?.passMark ?? "");
//   const effectiveTotal = totalNum ?? data?.defaults?.slotTotalMarks ?? null;
//   const effectivePass = passNum ?? data?.defaults?.slotPassMark ?? null;
//   const mismatch = form?.answerKeyText.trim() ? totalMismatchWarning(parsed.totalMarks, effectiveTotal) : null;

//   const validationError = (() => {
//     if (!form) return "";
//     if (!form.answerKeyText.trim()) return "Answer key is required.";
//     if (form.answerKeyText.length > ANSWER_KEY_MAX_CHARS) return `Answer key must be at most ${ANSWER_KEY_MAX_CHARS} characters.`;
//     if (parsed.errors.length) return parsed.errors[0];
//     if (totalNum !== null && (!Number.isFinite(totalNum) || totalNum < 1 || totalNum > 1000)) return "Total marks must be between 1 and 1000.";
//     if (passNum !== null && (!Number.isFinite(passNum) || passNum < 0 || passNum > 1000)) return "Pass mark must be between 0 and 1000.";
//     if (effectiveTotal == null || effectivePass == null) return "Enter total marks and pass mark.";
//     if (effectivePass > effectiveTotal) return "Pass mark cannot be higher than total marks.";
//     if (form.aiNotes.length > 2000) return "Extra notes must be at most 2000 characters.";
//     return "";
//   })();

//   const payload = () => ({
//     answerKeyText: form.answerKeyText,
//     totalMarks: totalNum,
//     passMark: passNum,
//     aiNotes: form.aiNotes,
//     aiPrompt: form.aiPrompt,
//   });

//   const update = (k, v) => setForm((f) => ({ ...f, [k]: v }));

//   const useExample = () => {
//     if (form.answerKeyText.trim() && !window.confirm("Replace the current key with the example? (Paper 1's key — use it as a format guide only.)")) return;
//     update("answerKeyText", EXAMPLE_ANSWER_KEY);
//   };

//   const save = async () => {
//     if (validationError) return setFormError(validationError);
//     setSaving(true);
//     setFormError("");
//     try {
//       let d;
//       try {
//         d = await saveAnswerKey(assignmentId, file._id, { ...payload(), expectedVersionId: data.versionId });
//       } catch (e) {
//         // 422 = only warnings (gaps / unrecognised lines): ask, then save anyway.
//         const w = e?.response?.status === 422 ? e.response.data?.details?.warnings?.[0]?.warnings : null;
//         if (!w || !window.confirm(`The answer key has warnings:\n\n• ${w.join("\n• ")}\n\nSave anyway?`)) throw e;
//         d = await saveAnswerKey(assignmentId, file._id, { ...payload(), expectedVersionId: data.versionId, confirmWarnings: true });
//       }
//       hydrate(d);
//       toast?.(`Answer key saved for "${file.originalName}"`, "success");
//       onSaved?.();
//     } catch (e) {
//       setFormError(errMsg(e, "Could not save the answer key"));
//     } finally {
//       setSaving(false);
//     }
//   };

//   const runTest = async () => {
//     setTestError("");
//     setTestResult(null);
//     if (validationError) return setTestError(`Fix the key first: ${validationError}`);
//     if (!sampleText.trim() && !samplePdf) return setTestError("Paste a sample answer or choose a sample PDF.");
//     if (samplePdf && samplePdf.size > TEST_PDF_MAX_MB * 1024 * 1024) return setTestError(`Sample PDF must be at most ${TEST_PDF_MAX_MB} MB.`);
//     setTesting(true);
//     try {
//       const body = { text: sampleText, draft: payload() };
//       if (samplePdf) body.pdf = await toBase64(samplePdf);
//       setTestResult(await testAnswerKey(assignmentId, file._id, body));
//     } catch (e) {
//       setTestError(errMsg(e, "Test grading failed"));
//     } finally {
//       setTesting(false);
//     }
//   };

//   if (!open) return null;

//   return (
//     <Portal>
//       <div className="fixed inset-0 z-[60] flex items-center justify-center p-2 sm:p-4">
//         <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={requestClose} />
//         <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col">
//           {/* Header */}
//           <div className="flex items-start justify-between gap-3 px-4 sm:px-6 py-4 border-b border-gray-100">
//             <div className="min-w-0">
//               <h2 className="text-base sm:text-lg font-bold text-gray-800 flex items-center gap-2">
//                 <KeyRound size={18} className="text-indigo-500 flex-shrink-0" /> Answer Key
//               </h2>
//               <p className="text-xs text-gray-500 truncate" title={file?.originalName}>
//                 {file?.originalName}
//               </p>
//             </div>
//             <div className="flex items-center gap-2 flex-shrink-0">
//               {data && (
//                 <Badge variant={data.hasAnswerKey ? "success" : "warning"}>
//                   {data.hasAnswerKey ? "Key saved" : "No key yet"}
//                 </Badge>
//               )}
//               <button onClick={requestClose} className="p-2 hover:bg-gray-100 rounded-lg" aria-label="Close">
//                 <X size={18} />
//               </button>
//             </div>
//           </div>

//           {/* Body */}
//           <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-5">
//             {loadError ? (
//               <p className="text-sm text-red-600">{loadError}</p>
//             ) : !form ? (
//               <div className="py-10 text-center text-sm text-gray-400">
//                 <Loader2 size={16} className="animate-spin inline mr-2" /> Loading…
//               </div>
//             ) : (
//               <>
//                 {data.isLegacyFormat && (
//                   <div className="flex gap-2 text-xs bg-amber-50 border border-amber-200 text-amber-800 rounded-xl px-3 py-2">
//                     <AlertTriangle size={14} className="flex-shrink-0 mt-0.5" />
//                     <span>
//                       This paper still uses the old grading setup
//                       {data.legacyHasPdfKey ? " (with a PDF answer key)" : ""}. Paste the short key below in the
//                       "Q1: answer" format and save to switch it to the simple setup.
//                     </span>
//                   </div>
//                 )}

//                 {/* Answer key */}
//                 <div>
//                   <div className="flex flex-wrap items-end justify-between gap-2 mb-1">
//                     <label htmlFor="answer-key-text" className="text-sm font-medium text-gray-700">
//                       Short answer key <span className="text-red-500">*</span>
//                     </label>
//                     <div className="flex gap-2">
//                       <button type="button" className="text-xs text-indigo-600 hover:underline" onClick={() => setShowHelp((s) => !s)}>
//                         {showHelp ? "Hide format help" : "Format help"}
//                       </button>
//                       <Button size="sm" variant="outline" onClick={useExample} type="button">
//                         Use example
//                       </Button>
//                     </div>
//                   </div>
//                   {showHelp && (
//                     <div className="text-xs text-gray-600 bg-indigo-50/60 border border-indigo-100 rounded-xl px-3 py-2 mb-2 space-y-1">
//                       <p>One line per question: <code>Q1: answer</code>. Marks per question are optional — by default every correct item is 1 mark:</p>
//                       <ul className="list-disc pl-5 space-y-0.5">
//                         <li><code>Q2: b</code> — single choice (1 mark)</li>
//                         <li><code>Q5: b, c</code> — "select two" (1 mark per correct tick)</li>
//                         <li><code>Q8: any two of Time / Effort / Money</code> — any 2 valid items</li>
//                         <li><code>Q14: Planning=2, Learn lessons=4</code> — ordering / numbered boxes / matching (1 per item)</li>
//                         <li><code>Q4 (2): anything</code> — "(2)" overrides the marks for that question</li>
//                       </ul>
//                     </div>
//                   )}
//                   <textarea
//                     id="answer-key-text"
//                     rows={12}
//                     spellCheck={false}
//                     className={`${field} font-mono text-xs leading-5 resize-y`}
//                     placeholder={EXAMPLE_ANSWER_KEY}
//                     value={form.answerKeyText}
//                     onChange={(e) => update("answerKeyText", e.target.value)}
//                   />
//                   <div className="mt-1 space-y-0.5 text-xs">
//                     {form.answerKeyText.trim() && !parsed.errors.length && (
//                       <p className="text-gray-500 flex items-center gap-1">
//                         <CheckCircle size={12} className="text-emerald-500" />
//                         {parsed.questions.length} questions detected · key implies {parsed.totalMarks} marks
//                       </p>
//                     )}
//                     {parsed.errors.slice(0, 3).map((e) => (
//                       <p key={e} className="text-red-600">{e}</p>
//                     ))}
//                     {[...parsed.warnings, ...(mismatch ? [mismatch] : [])].map((w) => (
//                       <p key={w} className="text-amber-700">{w}</p>
//                     ))}
//                   </div>
//                 </div>

//                 {/* Marks */}
//                 <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
//                   <label className="block">
//                     <span className="text-sm font-medium text-gray-700">Total marks</span>
//                     <input
//                       type="number"
//                       min="1"
//                       max="1000"
//                       className={`${field} mt-1`}
//                       value={form.totalMarks}
//                       placeholder={data.defaults?.slotTotalMarks ? `Slot default: ${data.defaults.slotTotalMarks}` : "e.g. 60"}
//                       onChange={(e) => update("totalMarks", e.target.value)}
//                     />
//                   </label>
//                   <label className="block">
//                     <span className="text-sm font-medium text-gray-700">Pass mark</span>
//                     <input
//                       type="number"
//                       min="0"
//                       max="1000"
//                       className={`${field} mt-1`}
//                       value={form.passMark}
//                       placeholder={data.defaults?.slotPassMark ? `Slot default: ${data.defaults.slotPassMark}` : "e.g. 36"}
//                       onChange={(e) => update("passMark", e.target.value)}
//                     />
//                   </label>
//                 </div>

//                 {/* AI checking prompt */}
//                 <div>
//                   <div className="flex flex-wrap items-end justify-between gap-2 mb-1">
//                     <span className="text-sm font-medium text-gray-700">AI checking prompt (marking scheme and rules)</span>
//                     <button
//                       type="button"
//                       className="text-xs text-indigo-600 hover:underline"
//                       onClick={() => {
//                         if (form.aiPrompt.trim() && !window.confirm("Replace this prompt with the default template?")) return;
//                         update("aiPrompt", data.defaultPrompt || "");
//                       }}
//                     >
//                       Use default template
//                     </button>
//                   </div>
//                   <textarea
//                     rows={5}
//                     className={`${field} resize-y`}
//                     placeholder={data.defaults?.hasSlotPrompt ? "Leave blank to use the assignment's grading prompt." : "Leave blank to use the built-in default template."}
//                     value={form.aiPrompt}
//                     onChange={(e) => update("aiPrompt", e.target.value)}
//                   />
//                 </div>

//                 {/* Notes */}
//                 <label className="block">
//                   <span className="text-sm font-medium text-gray-700">Extra notes for the AI (optional)</span>
//                   <textarea
//                     rows={2}
//                     className={`${field} mt-1 resize-y`}
//                     placeholder="e.g. Accept minor spelling mistakes."
//                     value={form.aiNotes}
//                     onChange={(e) => update("aiNotes", e.target.value)}
//                   />
//                 </label>

//                 {formError && (
//                   <div className="text-xs bg-red-50 border border-red-200 text-red-700 rounded-xl px-3 py-2">{formError}</div>
//                 )}

//                 <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2">
//                   <p className="text-xs text-gray-400">
//                     {data.updatedAt ? `Last saved ${fmtDateTime(data.updatedAt)}${data.updatedBy ? ` by ${data.updatedBy}` : ""}` : "Not saved yet"}
//                     {" · "}Editing the key never changes grades already given.
//                   </p>
//                   <Button onClick={save} disabled={saving || !!validationError || (!dirty && data.hasAnswerKey && !data.isLegacyFormat)}>
//                     {saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />} Save
//                   </Button>
//                 </div>

//                 {/* Test grading */}
//                 <div className="border-t border-gray-100 pt-5 space-y-3">
//                   <div>
//                     <h3 className="text-sm font-semibold text-gray-800 flex items-center gap-1.5">
//                       <FlaskConical size={15} className="text-indigo-500" /> Test with sample answer
//                     </h3>
//                     <p className="text-xs text-gray-500">
//                       Runs the real AI grading with the key in this form (saved or not). Nothing is saved to any learner.
//                     </p>
//                   </div>
//                   <textarea
//                     rows={3}
//                     className={`${field} resize-y`}
//                     placeholder="Paste a sample learner answer (e.g. Q1 financial, Q2 b …) — or upload a completed paper PDF below"
//                     value={sampleText}
//                     onChange={(e) => setSampleText(e.target.value)}
//                   />
//                   <div className="flex flex-col sm:flex-row sm:items-center gap-2">
//                     <input
//                       ref={pdfInput}
//                       type="file"
//                       accept="application/pdf,.pdf"
//                       className="hidden"
//                       onChange={(e) => {
//                         setSamplePdf(e.target.files?.[0] || null);
//                         e.target.value = "";
//                       }}
//                     />
//                     <Button size="sm" variant="outline" type="button" onClick={() => pdfInput.current?.click()}>
//                       <FileText size={14} /> {samplePdf ? "Change PDF" : `Upload sample PDF (max ${TEST_PDF_MAX_MB} MB)`}
//                     </Button>
//                     {samplePdf && (
//                       <span className="text-xs text-gray-600 flex items-center gap-2 min-w-0">
//                         <span className="truncate">{samplePdf.name}</span>
//                         <button type="button" className="text-red-600 hover:underline" onClick={() => setSamplePdf(null)}>
//                           Remove
//                         </button>
//                       </span>
//                     )}
//                     <Button size="sm" variant="secondary" className="sm:ml-auto" onClick={runTest} disabled={testing}>
//                       {testing ? (
//                         <>
//                           <Loader2 size={14} className="animate-spin" /> Grading…
//                         </>
//                       ) : (
//                         <>
//                           <Sparkles size={14} /> Run test grading
//                         </>
//                       )}
//                     </Button>
//                   </div>
//                   {testError && <p className="text-xs text-red-600">{testError}</p>}
//                   <TestResult result={testResult} />
//                 </div>
//               </>
//             )}
//           </div>
//         </div>
//       </div>
//     </Portal>
//   );
// }




import { useEffect, useMemo, useRef, useState } from "react";
import {
  X,
  KeyRound,
  Loader2,
  Sparkles,
  CheckCircle,
  AlertTriangle,
  FileText,
  Save,
  FlaskConical,
} from "lucide-react";
import { Button, Badge } from "../ui";
import { Portal, errMsg, fmtDateTime } from "./paperUi";
import { getAnswerKey, saveAnswerKey, testAnswerKey } from "../../services/paperAssignmentService";
import { detectAnswerKey, KEY_EXAMPLES, KEY_PLACEHOLDER, ANSWER_KEY_MAX_CHARS } from "./answerKeyFormat";

/* ─────────────────────────────────────────────────────────
   Answer Key modal — ONE simple panel per paper:
   free-text answer key, AI checking prompt, total marks,
   pass mark, optional notes for the AI, and "Test with
   sample answer". Everything is optional; only an ACTIVE
   variant of a multi-variant assignment needs a key.
───────────────────────────────────────────────────────── */

const TEST_PDF_MAX_MB = 7;
const field =
  "w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:ring-2 focus:ring-indigo-200 focus:border-indigo-500 outline-none";

const toBase64 = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.onerror = () => reject(new Error("Could not read the PDF"));
    reader.readAsDataURL(file);
  });

const numOrBlank = (v) => (v === null || v === undefined ? "" : String(v));
const blankToNull = (v) => (String(v).trim() === "" ? null : Number(v));

export function TestResult({ result }) {
  if (!result) return null;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-lg font-bold text-gray-800">
          {result.totalAwarded}
          {result.totalMax != null ? ` / ${result.totalMax}` : result.sumMax ? ` (of ${result.sumMax} available)` : ""}
        </span>
        {typeof result.passed === "boolean" ? (
          <Badge variant={result.passed ? "success" : "danger"}>
            {result.passed ? "PASS" : "FAIL"}
            {result.passMark != null ? ` (pass mark ${result.passMark})` : ""}
          </Badge>
        ) : (
          <Badge>Marks only · no pass mark</Badge>
        )}
        {result.questions?.some((q) => q.missing) && <Badge variant="danger">Some questions not marked</Badge>}
        {result.needsHumanReview ? (
          <Badge variant="warning">Needs human review</Badge>
        ) : (
          <Badge variant="primary">Confident</Badge>
        )}
        <span className="text-xs text-gray-400">
          {result.usedDraft ? "Tested with the unsaved key in this form" : "Tested with the saved key"} · nothing was saved
        </span>
      </div>
      {result.reviewReasons?.length > 0 && (
        <ul className="text-xs text-amber-700 list-disc pl-5 space-y-0.5">
          {result.reviewReasons.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      )}
      {result.overallFeedback && <p className="text-xs text-gray-600">{result.overallFeedback}</p>}
      <div className="border border-gray-100 rounded-xl overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-gray-50 text-gray-400 uppercase">
            <tr className="text-left">
              <th className="px-3 py-2">Q</th>
              <th className="px-3 py-2">Marks</th>
              <th className="px-3 py-2 hidden sm:table-cell">AI read</th>
              <th className="px-3 py-2">Feedback</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {result.questions.map((q) => (
              <tr key={q.id} className={q.unclear ? "bg-amber-50" : ""}>
                <td className="px-3 py-1.5 font-medium text-gray-700 whitespace-nowrap">
                  {q.id}
                  {q.unclear && <AlertTriangle size={11} className="inline ml-1 text-amber-600" />}
                </td>
                <td
                  className={`px-3 py-1.5 font-semibold whitespace-nowrap ${
                    q.awarded === q.max ? "text-emerald-600" : q.awarded === 0 ? "text-red-600" : "text-amber-600"
                  }`}
                >
                  {q.awarded} / {q.max}
                </td>
                <td className="px-3 py-1.5 text-gray-500 hidden sm:table-cell">{q.learnerAnswer || "—"}</td>
                <td className="px-3 py-1.5 text-gray-600">{q.feedback}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function AnswerKeyModal({ open, onClose, assignmentId, file, toast, onSaved }) {
  const [data, setData] = useState(null);
  const [form, setForm] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [showHelp, setShowHelp] = useState(false);
  const [sampleText, setSampleText] = useState("");
  const [samplePdf, setSamplePdf] = useState(null);
  const [testing, setTesting] = useState(false);
  const [testError, setTestError] = useState("");
  const [testResult, setTestResult] = useState(null);
  const pdfInput = useRef(null);

  const hydrate = (d) => {
    setData(d);
    // Own values only: blank = use the assignment default (shown as placeholder) or "not set".
    setForm({
      answerKeyText: d.answerKeyText || "",
      totalMarks: numOrBlank(d.totalMarks),
      passMark: numOrBlank(d.passMark),
      aiNotes: d.aiNotes || "",
      aiPrompt: d.aiPrompt || "",
    });
  };

  useEffect(() => {
    if (!open || !file?._id) return;
    let live = true;
    setData(null);
    setForm(null);
    setLoadError("");
    setFormError("");
    setTestResult(null);
    setTestError("");
    setSampleText("");
    setSamplePdf(null);
    getAnswerKey(assignmentId, file._id)
      .then((d) => live && hydrate(d))
      .catch((e) => live && setLoadError(errMsg(e, "Could not load the answer key")));
    return () => {
      live = false;
    };
  }, [open, assignmentId, file?._id]);

  const dirty = useMemo(() => {
    if (!data || !form) return false;
    return (
      form.answerKeyText.trim() !== (data.answerKeyText || "").trim() ||
      form.aiNotes.trim() !== (data.aiNotes || "").trim() ||
      form.aiPrompt.trim() !== (data.aiPrompt || "").trim() ||
      blankToNull(form.totalMarks) !== (data.totalMarks ?? null) ||
      blankToNull(form.passMark) !== (data.passMark ?? null)
    );
  }, [data, form]);

  const requestClose = () => {
    if (saving || testing) return;
    if (dirty && !window.confirm("Discard unsaved changes to this answer key?")) return;
    onClose();
  };

  // Escape closes only THIS modal (not the variants modal underneath).
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key !== "Escape") return;
      e.stopImmediatePropagation();
      requestClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  });

  const detected = useMemo(() => detectAnswerKey(form?.answerKeyText || ""), [form?.answerKeyText]);
  const totalNum = blankToNull(form?.totalMarks ?? "");
  const passNum = blankToNull(form?.passMark ?? "");
  const effectiveTotal = totalNum ?? data?.defaults?.slotTotalMarks ?? null;
  const effectivePass = passNum ?? data?.defaults?.slotPassMark ?? null;
  const keyRequired = !!data && !data.singleFile && data.isActive;
  const hasKey = !!form?.answerKeyText.trim();
  const hasPrompt = !!form?.aiPrompt.trim() || !!data?.defaults?.hasSlotPrompt;
  const aiOn = data?.singleFile ? hasKey || hasPrompt || !!data?.defaults?.hasSlotAnswerKey : hasKey;

  // Only real input problems block saving. The key's format never does.
  const validationError = (() => {
    if (!form) return "";
    if (keyRequired && !hasKey) return "This variant is active, so it needs an answer key (any format). Deactivate it first to save without one.";
    if (form.answerKeyText.length > ANSWER_KEY_MAX_CHARS) return `Answer key must be at most ${ANSWER_KEY_MAX_CHARS} characters.`;
    if (totalNum !== null && (!Number.isFinite(totalNum) || totalNum < 1 || totalNum > 1000)) return "Total marks must be between 1 and 1000.";
    if (passNum !== null && (!Number.isFinite(passNum) || passNum < 0 || passNum > 1000)) return "Pass mark must be between 0 and 1000.";
    if (form.aiNotes.length > 2000) return "Extra notes must be at most 2000 characters.";
    return "";
  })();
  const passAboveTotal = effectiveTotal != null && effectivePass != null && effectivePass > effectiveTotal;

  const payload = () => ({
    answerKeyText: form.answerKeyText,
    totalMarks: totalNum,
    passMark: passNum,
    aiNotes: form.aiNotes,
    aiPrompt: form.aiPrompt,
  });

  const update = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const insertExample = (text) =>
    update("answerKeyText", form.answerKeyText.trim() ? `${form.answerKeyText.replace(/\s+$/, "")}\n${text}` : text);

  const save = async () => {
    if (validationError) return setFormError(validationError);
    setSaving(true);
    setFormError("");
    try {
      let d;
      try {
        d = await saveAnswerKey(assignmentId, file._id, { ...payload(), expectedVersionId: data.versionId });
      } catch (e) {
        // 422 = only soft warnings (e.g. pass mark above total): ask, then save anyway.
        const w = e?.response?.status === 422 ? e.response.data?.details?.warnings?.[0]?.warnings : null;
        if (!w || !window.confirm(`Please check:\n\n• ${w.join("\n• ")}\n\nSave anyway?`)) throw e;
        d = await saveAnswerKey(assignmentId, file._id, { ...payload(), expectedVersionId: data.versionId, confirmWarnings: true });
      }
      hydrate(d);
      toast?.(`Answer key saved for "${file.originalName}"`, "success");
      onSaved?.();
    } catch (e) {
      setFormError(errMsg(e, "Could not save the answer key"));
    } finally {
      setSaving(false);
    }
  };

  const runTest = async () => {
    setTestError("");
    setTestResult(null);
    if (validationError) return setTestError(`Fix this first: ${validationError}`);
    if (!aiOn) return setTestError(data.singleFile ? "Add an answer key or an AI checking prompt to test AI grading." : "Add an answer key to test AI grading for this variant.");
    if (!sampleText.trim() && !samplePdf) return setTestError("Paste a sample answer or choose a sample PDF.");
    if (samplePdf && samplePdf.size > TEST_PDF_MAX_MB * 1024 * 1024) return setTestError(`Sample PDF must be at most ${TEST_PDF_MAX_MB} MB.`);
    setTesting(true);
    try {
      const body = { text: sampleText, draft: payload() };
      if (samplePdf) body.pdf = await toBase64(samplePdf);
      setTestResult(await testAnswerKey(assignmentId, file._id, body));
    } catch (e) {
      setTestError(errMsg(e, "Test grading failed"));
    } finally {
      setTesting(false);
    }
  };

  if (!open) return null;

  return (
    <Portal>
      <div className="fixed inset-0 z-[60] flex items-center justify-center p-2 sm:p-4">
        <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={requestClose} />
        <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col">
          {/* Header */}
          <div className="flex items-start justify-between gap-3 px-4 sm:px-6 py-4 border-b border-gray-100">
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold text-gray-800 flex items-center gap-2">
                <KeyRound size={18} className="text-indigo-500 flex-shrink-0" /> Answer Key
              </h2>
              <p className="text-xs text-gray-500 truncate" title={file?.originalName}>
                {file?.originalName}
              </p>
            </div>
            <div className="flex items-center gap-2 flex-shrink-0">
              {data?.singleFile && <Badge variant="primary">Original file · all learners</Badge>}
              {data && (
                <Badge variant={data.hasAnswerKey ? "success" : data.singleFile ? "default" : "warning"}>
                  {data.hasAnswerKey ? "Key saved" : "No key yet"}
                </Badge>
              )}
              <button onClick={requestClose} className="p-2 hover:bg-gray-100 rounded-lg" aria-label="Close">
                <X size={18} />
              </button>
            </div>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-5">
            {loadError ? (
              <p className="text-sm text-red-600">{loadError}</p>
            ) : !form ? (
              <div className="py-10 text-center text-sm text-gray-400">
                <Loader2 size={16} className="animate-spin inline mr-2" /> Loading…
              </div>
            ) : (
              <>
                {data.isLegacyFormat && (
                  <div className="flex gap-2 text-xs bg-amber-50 border border-amber-200 text-amber-800 rounded-xl px-3 py-2">
                    <AlertTriangle size={14} className="flex-shrink-0 mt-0.5" />
                    <span>
                      This paper still uses the old grading setup
                      {data.legacyHasPdfKey ? " (with a PDF answer key)" : ""}. Paste the key below (any format)
                      and save to switch it to the simple setup.
                    </span>
                  </div>
                )}

                {/* Answer key (free text) */}
                <div>
                  <div className="flex flex-wrap items-end justify-between gap-2 mb-1">
                    <label htmlFor="answer-key-text" className="text-sm font-medium text-gray-700">
                      Answer key{" "}
                      {keyRequired ? (
                        <span className="text-xs font-normal text-gray-500">(required while this variant is active)</span>
                      ) : (
                        <span className="text-[10px] font-medium uppercase tracking-wide text-gray-400 bg-gray-100 rounded px-1.5 py-0.5">Optional</span>
                      )}
                    </label>
                    <button type="button" className="text-xs text-indigo-600 hover:underline" onClick={() => setShowHelp((s) => !s)}>
                      {showHelp ? "Hide examples" : "Show examples"}
                    </button>
                  </div>
                  {showHelp && (
                    <div className="text-xs text-gray-600 bg-indigo-50/60 border border-indigo-100 rounded-xl px-3 py-2 mb-2 space-y-2">
                      <p>Any format works — MCQ lines, short answers, model answers, rubrics or key points. It is sent to the AI exactly as written.</p>
                      {KEY_EXAMPLES.map((ex) => (
                        <div key={ex.title}>
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium text-gray-700">{ex.title}</span>
                            <button type="button" className="text-indigo-600 hover:underline" onClick={() => insertExample(ex.text)}>
                              Insert
                            </button>
                          </div>
                          <pre className="whitespace-pre-wrap font-mono text-[11px] bg-white/70 border border-indigo-100 rounded-lg px-2 py-1 mt-0.5">{ex.text}</pre>
                        </div>
                      ))}
                    </div>
                  )}
                  <textarea
                    id="answer-key-text"
                    rows={10}
                    spellCheck={false}
                    className={`${field} font-mono text-xs leading-5 resize-y`}
                    placeholder={KEY_PLACEHOLDER}
                    value={form.answerKeyText}
                    onChange={(e) => update("answerKeyText", e.target.value)}
                  />
                  <div className="mt-1 text-xs">
                    {detected.numbered && (
                      <p className="text-gray-500 flex items-center gap-1">
                        <CheckCircle size={12} className="text-emerald-500" />
                        {detected.count} answers detected
                      </p>
                    )}
                    {detected.format === "free_text" && <p className="text-gray-500">Free-text answer key · sent to the AI exactly as written</p>}
                    {!hasKey && data.singleFile && data.defaults?.hasSlotAnswerKey && (
                      <p className="text-gray-500">Blank: the assignment's answer key (AI Grading section) is used.</p>
                    )}
                  </div>
                </div>

                {/* Marks */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block">
                    <span className="text-sm font-medium text-gray-700">Total marks <span className="text-[10px] font-medium uppercase tracking-wide text-gray-400 bg-gray-100 rounded px-1.5 py-0.5">Optional</span></span>
                    <input
                      type="number"
                      min="1"
                      max="1000"
                      className={`${field} mt-1`}
                      value={form.totalMarks}
                      placeholder={data.defaults?.slotTotalMarks ? `Default: ${data.defaults.slotTotalMarks}` : "Not set (marks per question only)"}
                      onChange={(e) => update("totalMarks", e.target.value)}
                    />
                  </label>
                  <label className="block">
                    <span className="text-sm font-medium text-gray-700">Pass mark <span className="text-[10px] font-medium uppercase tracking-wide text-gray-400 bg-gray-100 rounded px-1.5 py-0.5">Optional</span></span>
                    <input
                      type="number"
                      min="0"
                      max="1000"
                      className={`${field} mt-1`}
                      value={form.passMark}
                      placeholder={data.defaults?.slotPassMark ? `Default: ${data.defaults.slotPassMark}` : "Not set (no pass / fail)"}
                      onChange={(e) => update("passMark", e.target.value)}
                    />
                  </label>
                </div>

                {passAboveTotal && (
                  <p className="text-xs text-amber-700 -mt-2">Pass mark is higher than total marks, so pass / fail will be skipped.</p>
                )}

                {/* AI checking prompt */}
                <div>
                  <div className="flex flex-wrap items-end justify-between gap-2 mb-1">
                    <span className="text-sm font-medium text-gray-700">
                      AI checking prompt (marking scheme and rules){" "}
                      <span className="text-[10px] font-medium uppercase tracking-wide text-gray-400 bg-gray-100 rounded px-1.5 py-0.5">Optional</span>
                    </span>
                    <button
                      type="button"
                      className="text-xs text-indigo-600 hover:underline"
                      onClick={() => {
                        if (form.aiPrompt.trim() && !window.confirm("Replace this prompt with the default template?")) return;
                        update("aiPrompt", data.defaultPrompt || "");
                      }}
                    >
                      Use default template
                    </button>
                  </div>
                  <textarea
                    rows={5}
                    className={`${field} resize-y`}
                    placeholder={data.defaults?.hasSlotPrompt ? "Leave blank to use the assignment's grading prompt." : "Leave blank to use the built-in default template."}
                    value={form.aiPrompt}
                    onChange={(e) => update("aiPrompt", e.target.value)}
                  />
                </div>

                {/* Notes */}
                <label className="block">
                  <span className="text-sm font-medium text-gray-700">Extra notes for the AI (optional)</span>
                  <textarea
                    rows={2}
                    className={`${field} mt-1 resize-y`}
                    placeholder="e.g. Accept minor spelling mistakes."
                    value={form.aiNotes}
                    onChange={(e) => update("aiNotes", e.target.value)}
                  />
                </label>

                {/* How this paper will be graded */}
                <div className={`text-xs rounded-xl px-3 py-2 border ${aiOn ? "bg-indigo-50/60 border-indigo-100 text-indigo-800" : data.singleFile ? "bg-amber-50 border-amber-200 text-amber-800" : "bg-gray-50 border-gray-200 text-gray-600"}`}>
                  <p className="font-semibold">{aiOn ? "AI grading" : data.singleFile ? "Manual grading" : "Not ready for AI grading"}</p>
                  {aiOn ? (
                    <>
                      <p>{form.aiPrompt.trim() || data.defaults?.hasSlotPrompt ? "Uses the AI checking prompt" : "The AI prompt is blank, so the built-in default checking prompt is used"}{hasKey ? " and the answer key." : "."}</p>
                      <p>{effectiveTotal == null ? "No total marks: the AI gives marks per question only." : `Marked out of ${effectiveTotal}.`} {effectivePass == null || passAboveTotal ? "No pass mark: marks only, no pass / fail." : `Pass mark ${effectivePass}.`}</p>
                    </>
                  ) : data.singleFile ? (
                    <p>No answer key or prompt: AI grading is skipped and submissions are marked “Pending manual review” for an admin to grade by hand. Learners see “Submitted”.</p>
                  ) : (
                    <p>Add an answer key so this variant can be activated and AI-graded.</p>
                  )}
                </div>

                {formError && (
                  <div className="text-xs bg-red-50 border border-red-200 text-red-700 rounded-xl px-3 py-2">{formError}</div>
                )}

                <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2">
                  <p className="text-xs text-gray-400">
                    {data.updatedAt ? `Last saved ${fmtDateTime(data.updatedAt)}${data.updatedBy ? ` by ${data.updatedBy}` : ""}` : "Not saved yet"}
                    {" · "}Editing the key never changes grades already given.
                  </p>
                  <Button onClick={save} disabled={saving || !!validationError || (!dirty && !!data.versionId && !data.isLegacyFormat)}>
                    {saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />} Save
                  </Button>
                </div>

                {/* Test grading */}
                <div className="border-t border-gray-100 pt-5 space-y-3">
                  <div>
                    <h3 className="text-sm font-semibold text-gray-800 flex items-center gap-1.5">
                      <FlaskConical size={15} className="text-indigo-500" /> Test with sample answer
                    </h3>
                    <p className="text-xs text-gray-500">
                      Runs the real AI grading with the key and prompt in this form (saved or not). Nothing is saved to any learner.
                    </p>
                  </div>
                  <textarea
                    rows={3}
                    className={`${field} resize-y`}
                    placeholder="Paste a sample learner answer (any format) — or upload a completed paper PDF below"
                    value={sampleText}
                    onChange={(e) => setSampleText(e.target.value)}
                  />
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                    <input
                      ref={pdfInput}
                      type="file"
                      accept="application/pdf,.pdf"
                      className="hidden"
                      onChange={(e) => {
                        setSamplePdf(e.target.files?.[0] || null);
                        e.target.value = "";
                      }}
                    />
                    <Button size="sm" variant="outline" type="button" onClick={() => pdfInput.current?.click()}>
                      <FileText size={14} /> {samplePdf ? "Change PDF" : `Upload sample PDF (max ${TEST_PDF_MAX_MB} MB)`}
                    </Button>
                    {samplePdf && (
                      <span className="text-xs text-gray-600 flex items-center gap-2 min-w-0">
                        <span className="truncate">{samplePdf.name}</span>
                        <button type="button" className="text-red-600 hover:underline" onClick={() => setSamplePdf(null)}>
                          Remove
                        </button>
                      </span>
                    )}
                    <Button size="sm" variant="secondary" className="sm:ml-auto" onClick={runTest} disabled={testing}>
                      {testing ? (
                        <>
                          <Loader2 size={14} className="animate-spin" /> Grading…
                        </>
                      ) : (
                        <>
                          <Sparkles size={14} /> Run test grading
                        </>
                      )}
                    </Button>
                  </div>
                  {testError && <p className="text-xs text-red-600">{testError}</p>}
                  <TestResult result={testResult} />
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </Portal>
  );
}
