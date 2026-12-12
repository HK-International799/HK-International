// import { useEffect, useMemo, useRef, useState } from "react";
// import {
//   AlertTriangle,
//   CheckCircle,
//   ChevronDown,
//   ChevronUp,
//   ClipboardPaste,
//   Copy,
//   FileText,
//   FlaskConical,
//   Loader2,
//   RefreshCw,
//   Sparkles,
//   Trash2,
//   Undo2,
//   Users,
//   X,
//   Files,
// } from "lucide-react";
// import { Button, Badge } from "../ui";
// import { Portal, errMsg, formatBytes } from "./paperUi";
// import { PdfDropZone, validatePaperFiles } from "./PaperVariantsModal";
// import { TestResult } from "./AnswerKeyModal";
// import { testVariantDraft } from "../../services/paperAssignmentService";
// import { parseAnswerKey, splitAnswerKeys, totalMismatchWarning, EXAMPLE_ANSWER_KEY, EXAMPLE_SPLIT_KEYS } from "./answerKeyFormat";

// /* ─────────────────────────────────────────────────────────
//    "Variants" section of the create / edit assignment form.
//    Every variant = its own PDF + answer key + AI checking
//    prompt + totals + active flag. Saved together with the
//    assignment in ONE request (see Assignments.jsx).
// ───────────────────────────────────────────────────────── */

// const field =
//   "w-full px-3 py-2 bg-gray-50 border rounded-xl text-sm focus:ring-2 focus:ring-indigo-200 focus:border-indigo-500 outline-none disabled:opacity-60";
// const fieldBorder = (err) => (err ? "border-red-300 bg-red-50/40" : "border-gray-200");

// let seq = 0;
// const newClientId = () => `v${Date.now().toString(36)}${(seq += 1)}`;
// export const labelFromFileName = (name) =>
//   String(name || "Paper").replace(/\.pdf$/i, "").replace(/_+/g, " ").trim().slice(0, 120) || "Paper";
// const num = (v) => (v === "" || v === null || v === undefined ? null : Number(v));

// /** A new, empty variant row. */
// export const makeVariant = (overrides = {}) => ({
//   clientId: newClientId(),
//   _id: null,
//   label: "",
//   file: null, // File chosen in this session (new PDF or replacement)
//   existingFile: null, // { originalName, size, url } of the saved PDF
//   answerKeyText: "",
//   aiPrompt: "",
//   totalMarks: "",
//   passMark: "",
//   isActive: false,
//   remove: false,
//   assignedCount: 0,
//   submissionCount: 0,
//   isLegacyFormat: false,
//   open: true,
//   ...overrides,
// });

// /** Rows for the edit form from GET /paper-assignments/slots/:id/variants. */
// export const variantsFromServer = (list = []) =>
//   list
//     .filter((v) => !v.isDeleted)
//     .map((v) =>
//       makeVariant({
//         _id: v._id,
//         label: v.label || labelFromFileName(v.originalName),
//         existingFile: { originalName: v.originalName, size: v.size, url: v.url },
//         answerKeyText: v.answerKeyText || "",
//         aiPrompt: v.aiPrompt || "",
//         totalMarks: v.totalMarks ?? "",
//         passMark: v.passMark ?? "",
//         isActive: !!v.isActive,
//         assignedCount: v.assignedCount || 0,
//         submissionCount: v.submissionCount || 0,
//         isLegacyFormat: !!v.isLegacyFormat,
//         open: false,
//       }),
//     );

// /** Client-side readiness (same rules as the server). */
// export const readinessOf = (v, slotDefaults) => {
//   const missing = [];
//   if (!v.file && !v.existingFile) missing.push("PDF");
//   const p = parseAnswerKey(v.answerKeyText || "");
//   if (!v.answerKeyText?.trim() || p.errors.length || !p.count) missing.push("answer key");
//   const total = num(v.totalMarks) ?? (Number(slotDefaults.totalMarks) > 0 ? Number(slotDefaults.totalMarks) : null);
//   const pass = num(v.passMark) ?? (Number(slotDefaults.passingMarks) > 0 ? Number(slotDefaults.passingMarks) : null);
//   if (total == null) missing.push("total marks");
//   if (pass == null) missing.push("pass mark");
//   else if (total != null && pass > total) missing.push("valid pass mark");
//   return { ready: !missing.length, missing, parsed: p, total, pass };
// };

// /** JSON + files for the one-request save. Returns { json, files, indexToClientId }. */
// export const serializeVariants = (rows, { isAdmin }) => {
//   const files = [];
//   const indexToClientId = [];
//   const json = rows
//     .filter((r) => r._id || !r.remove)
//     .map((r) => {
//       indexToClientId.push(r.clientId);
//       const out = { label: r.label.trim(), isActive: !!r.isActive && !r.remove };
//       if (r._id) out._id = r._id;
//       if (r.remove) out.remove = true;
//       if (r.file && !r.remove) {
//         out.fileIndex = files.length;
//         files.push(r.file);
//       }
//       if (isAdmin && !r.remove) {
//         out.answerKeyText = r.answerKeyText;
//         out.aiPrompt = r.aiPrompt;
//         out.totalMarks = num(r.totalMarks);
//         out.passMark = num(r.passMark);
//       }
//       return out;
//     });
//   return { json, files, indexToClientId };
// };

// /* ─────────────────────────────────────────────────────────
//    Test-with-sample-answer modal (nothing is saved)
// ───────────────────────────────────────────────────────── */
// const toBase64 = (file) =>
//   new Promise((resolve, reject) => {
//     const reader = new FileReader();
//     reader.onload = () => resolve(String(reader.result).split(",")[1]);
//     reader.onerror = () => reject(new Error("Could not read the PDF"));
//     reader.readAsDataURL(file);
//   });

// function VariantTestModal({ variant, slotDefaults, assignmentId, testPdfMaxMb = 7, onClose }) {
//   const [text, setText] = useState("");
//   const [pdf, setPdf] = useState(null);
//   const [busy, setBusy] = useState(false);
//   const [error, setError] = useState("");
//   const [result, setResult] = useState(null);
//   const input = useRef(null);

//   useEffect(() => {
//     const onKey = (e) => {
//       if (e.key !== "Escape") return;
//       e.stopImmediatePropagation();
//       if (!busy) onClose();
//     };
//     window.addEventListener("keydown", onKey, true);
//     return () => window.removeEventListener("keydown", onKey, true);
//   }, [busy, onClose]);

//   const run = async () => {
//     setError("");
//     setResult(null);
//     if (!text.trim() && !pdf) return setError("Paste a sample answer or choose a sample PDF.");
//     if (pdf && pdf.size > testPdfMaxMb * 1024 * 1024) return setError(`Sample PDF must be at most ${testPdfMaxMb} MB.`);
//     setBusy(true);
//     try {
//       const body = {
//         answerKeyText: variant.answerKeyText,
//         aiPrompt: variant.aiPrompt,
//         totalMarks: num(variant.totalMarks),
//         passMark: num(variant.passMark),
//         text,
//         ...(assignmentId
//           ? { assignmentId }
//           : { slotTotalMarks: slotDefaults.totalMarks, slotPassMark: slotDefaults.passingMarks, slotPrompt: slotDefaults.gradingPrompt }),
//       };
//       if (pdf) body.pdf = await toBase64(pdf);
//       setResult(await testVariantDraft(body));
//     } catch (e) {
//       setError(errMsg(e, "Test grading failed"));
//     } finally {
//       setBusy(false);
//     }
//   };

//   return (
//     <Portal>
//       <div className="fixed inset-0 z-[60] flex items-center justify-center p-2 sm:p-4">
//         <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => !busy && onClose()} />
//         <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col">
//           <div className="flex items-start justify-between gap-3 px-4 sm:px-6 py-4 border-b border-gray-100">
//             <div className="min-w-0">
//               <h2 className="text-base font-bold text-gray-800 flex items-center gap-2">
//                 <FlaskConical size={17} className="text-indigo-500" /> Test with sample answer
//               </h2>
//               <p className="text-xs text-gray-500 truncate">
//                 {variant.label || "Variant"} · uses this variant's key and AI prompt as they are in the form (saved or not). Nothing is saved.
//               </p>
//             </div>
//             <button onClick={() => !busy && onClose()} className="p-2 hover:bg-gray-100 rounded-lg" aria-label="Close">
//               <X size={18} />
//             </button>
//           </div>
//           <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-3">
//             <textarea
//               rows={5}
//               className={`${field} ${fieldBorder(false)} resize-y`}
//               placeholder={"Paste a sample learner answer, e.g.\nQ1 financial\nQ2 b\n…\nor upload a completed paper PDF below"}
//               value={text}
//               onChange={(e) => setText(e.target.value)}
//             />
//             <div className="flex flex-col sm:flex-row sm:items-center gap-2">
//               <input
//                 ref={input}
//                 type="file"
//                 accept="application/pdf,.pdf"
//                 className="hidden"
//                 onChange={(e) => {
//                   setPdf(e.target.files?.[0] || null);
//                   e.target.value = "";
//                 }}
//               />
//               <Button size="sm" variant="outline" type="button" onClick={() => input.current?.click()}>
//                 <FileText size={14} /> {pdf ? "Change PDF" : `Upload sample PDF (max ${testPdfMaxMb} MB)`}
//               </Button>
//               {pdf && (
//                 <span className="text-xs text-gray-600 flex items-center gap-2 min-w-0">
//                   <span className="truncate">{pdf.name}</span>
//                   <button type="button" className="text-red-600 hover:underline" onClick={() => setPdf(null)}>
//                     Remove
//                   </button>
//                 </span>
//               )}
//               <Button size="sm" className="sm:ml-auto" onClick={run} disabled={busy}>
//                 {busy ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
//                 {busy ? "Grading…" : "Run test grading"}
//               </Button>
//             </div>
//             {error && <p className="text-xs text-red-600">{error}</p>}
//             {result?.aiPromptSource && (
//               <p className="text-xs text-gray-400">
//                 AI prompt used:{" "}
//                 {result.aiPromptSource === "variant" ? "this variant's prompt" : result.aiPromptSource === "slot" ? "the assignment's grading prompt" : "the built-in default template"}
//               </p>
//             )}
//             <TestResult result={result} />
//           </div>
//         </div>
//       </div>
//     </Portal>
//   );
// }

// /* ─────────────────────────────────────────────────────────
//    Answer key editor with live feedback
// ───────────────────────────────────────────────────────── */
// function AnswerKeyField({ value, onChange, disabled, error, totalForWarning }) {
//   const [showPreview, setShowPreview] = useState(false);
//   const [showExample, setShowExample] = useState(false);
//   const parsed = useMemo(() => parseAnswerKey(value || ""), [value]);
//   const has = !!value?.trim();
//   const problems = parsed.lines.filter((l) => l.status === "error" || l.status === "warning");
//   const mismatch = has && !parsed.errors.length ? totalMismatchWarning(parsed.totalMarks, totalForWarning) : null;

//   return (
//     <div>
//       <div className="flex flex-wrap items-end justify-between gap-2 mb-1">
//         <span className="text-sm font-medium text-gray-700">Answer key</span>
//         <button type="button" className="text-xs text-indigo-600 hover:underline" onClick={() => setShowExample((s) => !s)}>
//           {showExample ? "Hide example format" : "Show example format"}
//         </button>
//       </div>
//       {showExample && (
//         <div className="text-xs text-gray-600 bg-indigo-50/60 border border-indigo-100 rounded-xl px-3 py-2 mb-2 space-y-1">
//           <p>
//             One line per question: <code>Q1 - a</code>. Also accepted: <code>Q1: a</code>, <code>Q1 = a</code>, <code>Q1. a</code>,{" "}
//             <code>1) a</code>. Blank lines and lines starting with <code>#</code> are ignored. Write the answer as it should be
//             accepted, e.g. <code>Q3 - b, d</code>, <code>Q5 - any two of Time / Effort / Cost</code>,{" "}
//             <code>Q6 - Planning=2, Learn lessons=4</code>.
//           </p>
//           {!disabled && (
//             <button type="button" className="text-indigo-600 hover:underline" onClick={() => onChange(EXAMPLE_ANSWER_KEY)}>
//               Use Paper 1's key as an example
//             </button>
//           )}
//         </div>
//       )}
//       <textarea
//         rows={8}
//         spellCheck={false}
//         disabled={disabled}
//         className={`${field} ${fieldBorder(error || parsed.errors.length && has)} font-mono text-xs leading-5 resize-y`}
//         placeholder={"Q1 - a\nQ2 - c\nQ3 - b, d\nQ4 - financial\nQ5 - any two of Time / Effort / Cost / Inconvenience\nQ6 - Planning=2, Learn lessons=4, centre=1"}
//         value={value}
//         onChange={(e) => onChange(e.target.value)}
//       />
//       <div className="mt-1 space-y-0.5 text-xs">
//         {has && parsed.count > 0 && (
//           <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
//             <span className={`flex items-center gap-1 ${parsed.errors.length ? "text-gray-500" : "text-emerald-700"}`}>
//               <CheckCircle size={12} /> {parsed.count} answer{parsed.count === 1 ? "" : "s"} detected
//             </span>
//             <button type="button" className="text-indigo-600 hover:underline" onClick={() => setShowPreview((s) => !s)}>
//               {showPreview ? "Hide preview" : "Preview parsed answers"}
//             </button>
//           </div>
//         )}
//         {problems.slice(0, 8).map((l) => (
//           <p key={l.line} className={l.status === "error" ? "text-red-600" : "text-amber-700"}>
//             <span className="font-mono bg-white/70 px-1 rounded border border-current/20 mr-1">{l.text.trim().slice(0, 40) || "(blank)"}</span>
//             {l.message}
//           </p>
//         ))}
//         {problems.length > 8 && <p className="text-gray-500">…and {problems.length - 8} more</p>}
//         {parsed.warnings.filter((w) => w.startsWith("Gaps")).map((w) => (
//           <p key={w} className="text-amber-700">{w}</p>
//         ))}
//         {mismatch && <p className="text-amber-700">{mismatch}</p>}
//         {error && <p className="text-red-600">{error}</p>}
//       </div>
//       {showPreview && parsed.count > 0 && (
//         <div className="mt-2 border border-gray-100 rounded-xl max-h-56 overflow-y-auto">
//           <table className="w-full text-xs">
//             <thead className="bg-gray-50 text-gray-400 uppercase sticky top-0">
//               <tr className="text-left">
//                 <th className="px-3 py-1.5 w-16">Q</th>
//                 <th className="px-3 py-1.5">Expected answer</th>
//               </tr>
//             </thead>
//             <tbody className="divide-y divide-gray-50">
//               {parsed.questions.map((q) => (
//                 <tr key={q.id}>
//                   <td className="px-3 py-1 font-medium text-gray-700">{q.id}</td>
//                   <td className="px-3 py-1 text-gray-600 break-words">{q.answer}</td>
//                 </tr>
//               ))}
//             </tbody>
//           </table>
//         </div>
//       )}
//     </div>
//   );
// }

// /* ─────────────────────────────────────────────────────────
//    One variant card
// ───────────────────────────────────────────────────────── */
// function VariantCard({
//   v,
//   index,
//   isAdmin,
//   disabled,
//   slotDefaults,
//   defaultPrompt,
//   firstPrompt,
//   samePrompt,
//   errors,
//   maxFileMb,
//   onChange,
//   onDuplicate,
//   onRemove,
//   onUndoRemove,
//   onTest,
//   onReplaceFile,
// }) {
//   const replaceRef = useRef(null);
//   const r = readinessOf(v, slotDefaults);
//   const err = errors || {};
//   const fileInfo = v.file ? { name: v.file.name, size: v.file.size, pending: true } : v.existingFile ? { name: v.existingFile.originalName, size: v.existingFile.size, url: v.existingFile.url } : null;
//   const promptLocked = samePrompt && index > 0;

//   if (v.remove) {
//     return (
//       <div className="border border-dashed border-red-200 bg-red-50/40 rounded-2xl px-4 py-3 flex flex-wrap items-center gap-2 text-sm">
//         <Trash2 size={14} className="text-red-400" />
//         <span className="font-medium text-gray-700">{v.label || `Variant ${index + 1}`}</span>
//         <span className="text-xs text-red-600">
//           will be removed on save{v.assignedCount ? ` · ${v.assignedCount} assigned learner(s) keep this paper` : ""}
//         </span>
//         <button type="button" className="ml-auto text-xs text-indigo-600 hover:underline flex items-center gap-1" onClick={onUndoRemove} disabled={disabled}>
//           <Undo2 size={12} /> Undo
//         </button>
//       </div>
//     );
//   }

//   return (
//     <div className={`border rounded-2xl bg-white ${Object.keys(err).length ? "border-red-200" : "border-gray-200"}`}>
//       {/* Header */}
//       <div className="flex flex-wrap items-center gap-2 px-3 sm:px-4 py-3">
//         <button type="button" onClick={() => onChange({ open: !v.open })} className="flex items-center gap-2 min-w-0 flex-1 text-left" aria-expanded={v.open}>
//           <span className="w-7 h-7 rounded-lg bg-indigo-50 text-indigo-600 text-xs font-bold flex items-center justify-center flex-shrink-0">{index + 1}</span>
//           <span className="min-w-0">
//             <span className="block text-sm font-semibold text-gray-800 truncate">{v.label || `Variant ${index + 1}`}</span>
//             <span className="block text-xs text-gray-400 truncate">
//               {fileInfo ? `${fileInfo.name} · ${formatBytes(fileInfo.size)}` : "No PDF yet"}
//               {v.file && v.existingFile ? " (replacement)" : ""}
//             </span>
//           </span>
//         </button>
//         <div className="flex flex-wrap items-center gap-2">
//           {r.ready ? <Badge variant="success">Ready</Badge> : <Badge variant="warning">Missing: {r.missing.join(", ")}</Badge>}
//           {v._id && (
//             <span className="text-xs text-gray-500 flex items-center gap-1" title="Learners assigned to this paper">
//               <Users size={12} /> {v.assignedCount}
//             </span>
//           )}
//           <label className={`flex items-center gap-1.5 text-xs ${r.ready ? "text-gray-700" : "text-gray-400"}`} title={r.ready ? "Active papers are given to new learners at random" : `Can't activate — missing: ${r.missing.join(", ")}`}>
//             <input type="checkbox" checked={!!v.isActive && r.ready} disabled={disabled || !r.ready} onChange={(e) => onChange({ isActive: e.target.checked })} />
//             Active
//           </label>
//           <button type="button" onClick={() => onChange({ open: !v.open })} className="p-1 text-gray-400 hover:text-gray-600" aria-label={v.open ? "Collapse" : "Expand"}>
//             {v.open ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
//           </button>
//         </div>
//       </div>
//       {err.isActive && <p className="px-4 -mt-1 pb-2 text-xs text-red-600">{err.isActive}</p>}

//       {v.open && (
//         <div className="border-t border-gray-100 px-3 sm:px-4 py-4 space-y-4">
//           {v.isLegacyFormat && (
//             <p className="text-xs bg-amber-50 border border-amber-200 text-amber-800 rounded-xl px-3 py-2">
//               This paper still uses the old grading setup. It keeps grading as before; edit the key below (one line per question) and save to switch it to the new format.
//             </p>
//           )}
//           <div className="grid gap-3 sm:grid-cols-2">
//             <label className="block">
//               <span className="text-sm font-medium text-gray-700">Label</span>
//               <input
//                 className={`${field} ${fieldBorder(err.label)} mt-1`}
//                 value={v.label}
//                 maxLength={120}
//                 disabled={disabled}
//                 placeholder="e.g. Paper 1"
//                 onChange={(e) => onChange({ label: e.target.value })}
//               />
//               {err.label && <span className="text-xs text-red-600">{err.label}</span>}
//             </label>
//             <div>
//               <span className="text-sm font-medium text-gray-700">PDF</span>
//               <div className={`mt-1 flex items-center gap-2 px-3 py-2 rounded-xl border text-sm ${fieldBorder(err.file)}`}>
//                 <FileText size={14} className="text-gray-400 flex-shrink-0" />
//                 {fileInfo?.url && !v.file ? (
//                   <a href={fileInfo.url} target="_blank" rel="noreferrer" className="truncate text-indigo-600 hover:underline flex-1">{fileInfo.name}</a>
//                 ) : (
//                   <span className="truncate flex-1 text-gray-700">{fileInfo?.name || "Choose a PDF"}</span>
//                 )}
//                 <input
//                   ref={replaceRef}
//                   type="file"
//                   accept="application/pdf,.pdf"
//                   className="hidden"
//                   onChange={(e) => {
//                     const f = e.target.files?.[0];
//                     e.target.value = "";
//                     if (f) onReplaceFile(f);
//                   }}
//                 />
//                 <button type="button" disabled={disabled} className="text-xs text-indigo-600 hover:underline flex items-center gap-1 flex-shrink-0" onClick={() => replaceRef.current?.click()}>
//                   <RefreshCw size={11} /> {fileInfo ? "Replace" : "Choose"}
//                 </button>
//               </div>
//               {v.file && v.existingFile && v.assignedCount > 0 && (
//                 <span className="text-xs text-amber-700 flex items-start gap-1 mt-1">
//                   <AlertTriangle size={11} className="mt-0.5 flex-shrink-0" /> {v.assignedCount} learner(s) already have this paper — they will see the new PDF. You will be asked to confirm on save.
//                 </span>
//               )}
//               {err.file && <span className="text-xs text-red-600">{err.file}</span>}
//               {!err.file && <span className="text-xs text-gray-400">PDF only, max {maxFileMb} MB</span>}
//             </div>
//           </div>

//           {isAdmin ? (
//             <>
//               <AnswerKeyField value={v.answerKeyText} onChange={(t) => onChange({ answerKeyText: t })} disabled={disabled} error={err.answerKeyText} totalForWarning={r.total} />

//               <div>
//                 <div className="flex flex-wrap items-end justify-between gap-2 mb-1">
//                   <span className="text-sm font-medium text-gray-700">AI checking prompt</span>
//                   {!promptLocked && (
//                     <span className="flex gap-3 text-xs">
//                       {index > 0 && (
//                         <button type="button" className="text-indigo-600 hover:underline" disabled={disabled} onClick={() => onChange({ aiPrompt: firstPrompt })}>
//                           Copy from Variant 1
//                         </button>
//                       )}
//                       <button
//                         type="button"
//                         className="text-indigo-600 hover:underline"
//                         disabled={disabled || !defaultPrompt}
//                         onClick={() => {
//                           if (v.aiPrompt.trim() && !window.confirm("Replace this prompt with the default template?")) return;
//                           onChange({ aiPrompt: defaultPrompt });
//                         }}
//                       >
//                         Use default template
//                       </button>
//                     </span>
//                   )}
//                 </div>
//                 <textarea
//                   rows={5}
//                   disabled={disabled || promptLocked}
//                   className={`${field} ${fieldBorder(err.aiPrompt)} resize-y`}
//                   placeholder={
//                     slotDefaults.gradingPrompt?.trim()
//                       ? "Leave blank to use the assignment's grading prompt."
//                       : "Marking scheme and rules for the AI (leave blank to use the built-in default template)."
//                   }
//                   value={promptLocked ? firstPrompt : v.aiPrompt}
//                   onChange={(e) => onChange({ aiPrompt: e.target.value })}
//                 />
//                 <span className="text-xs text-gray-400">
//                   {promptLocked
//                     ? "Using Variant 1's prompt (\"Use same AI prompt for all variants\" is on)."
//                     : "The marking scheme and rules the AI must follow. It always runs inside a fixed safety wrapper."}
//                 </span>
//               </div>

//               <div className="grid grid-cols-2 gap-3 max-w-sm">
//                 <label className="block">
//                   <span className="text-sm font-medium text-gray-700">Total marks</span>
//                   <input type="number" min="1" max="1000" disabled={disabled} className={`${field} ${fieldBorder(err.totalMarks)} mt-1`} value={v.totalMarks}
//                     placeholder={Number(slotDefaults.totalMarks) > 0 ? `Default ${slotDefaults.totalMarks}` : "e.g. 60"} onChange={(e) => onChange({ totalMarks: e.target.value })} />
//                 </label>
//                 <label className="block">
//                   <span className="text-sm font-medium text-gray-700">Pass mark</span>
//                   <input type="number" min="0" max="1000" disabled={disabled} className={`${field} ${fieldBorder(err.passMark)} mt-1`} value={v.passMark}
//                     placeholder={Number(slotDefaults.passingMarks) > 0 ? `Default ${slotDefaults.passingMarks}` : "e.g. 36"} onChange={(e) => onChange({ passMark: e.target.value })} />
//                 </label>
//               </div>
//               {(err.totalMarks || err.passMark) && <p className="text-xs text-red-600">{err.totalMarks || err.passMark}</p>}
//             </>
//           ) : (
//             <p className="text-xs text-gray-500 bg-gray-50 rounded-xl px-3 py-2">Answer keys and AI prompts are managed by administrators.</p>
//           )}

//           <div className="flex flex-wrap items-center gap-2 pt-1">
//             {isAdmin && (
//               <Button size="sm" variant="secondary" type="button" disabled={disabled || !r.parsed.count || !!r.parsed.errors.length} onClick={onTest}
//                 title={!r.parsed.count ? "Add an answer key first" : "Run the real AI grading on a sample answer"}>
//                 <FlaskConical size={14} /> Test with sample answer
//               </Button>
//             )}
//             <Button size="sm" variant="ghost" type="button" disabled={disabled} onClick={onDuplicate}>
//               <Copy size={14} /> Duplicate
//             </Button>
//             <Button size="sm" variant="ghost" type="button" disabled={disabled} onClick={onRemove} className="text-red-600 hover:bg-red-50 sm:ml-auto">
//               <Trash2 size={14} /> Remove
//             </Button>
//           </div>
//         </div>
//       )}
//     </div>
//   );
// }

// /* ─────────────────────────────────────────────────────────
//    Section
// ───────────────────────────────────────────────────────── */
// export default function VariantsSection({
//   variants,
//   setVariants,
//   isAdmin,
//   disabled,
//   loading,
//   loadError,
//   config,
//   slotDefaults,
//   assignmentId,
//   fieldErrors = {},
//   globalErrors = [],
//   toast,
//   confirm,
// }) {
//   const [dropErrors, setDropErrors] = useState([]);
//   const [showPasteAll, setShowPasteAll] = useState(false);
//   const [pasteText, setPasteText] = useState("");
//   const [pasteReport, setPasteReport] = useState(null);
//   const [samePrompt, setSamePrompt] = useState(false);
//   const [testing, setTesting] = useState(null);

//   const limits = config?.limits || { maxFiles: 10, maxFileMb: 4, maxRequestMb: 4.4, testPdfMaxMb: 7 };
//   const visible = variants.filter((v) => !v.remove);
//   const firstPrompt = visible[0]?.aiPrompt || "";
//   const uploadBytes = variants.reduce((s, v) => s + (v.file && !v.remove ? v.file.size : 0), 0);
//   const overRequest = uploadBytes > limits.maxRequestMb * 1024 * 1024;
//   const activeNotReady = visible.filter((v) => v.isActive && !readinessOf(v, slotDefaults).ready);

//   const update = (clientId, patch) => setVariants((rows) => rows.map((r) => (r.clientId === clientId ? { ...r, ...patch } : r)));

//   // "Use same AI prompt for all variants": variant 1's prompt drives every row.
//   useEffect(() => {
//     if (!samePrompt) return;
//     setVariants((rows) => {
//       const first = rows.find((r) => !r.remove)?.aiPrompt ?? "";
//       return rows.some((r) => !r.remove && r.aiPrompt !== first) ? rows.map((r) => (r.remove ? r : { ...r, aiPrompt: first })) : rows;
//     });
//   }, [samePrompt, firstPrompt, setVariants]);

//   const addFiles = (list) => {
//     const { accepted, errors } = validatePaperFiles(list, { maxFileMb: limits.maxFileMb, remaining: limits.maxFiles - visible.length });
//     setDropErrors(errors);
//     if (!accepted.length) return;
//     setVariants((rows) => [
//       ...rows.map((r) => ({ ...r, open: false })),
//       ...accepted.map((f, i) =>
//         makeVariant({
//           label: labelFromFileName(f.name),
//           file: f,
//           aiPrompt: samePrompt ? rows.find((r) => !r.remove)?.aiPrompt || "" : "",
//           totalMarks: Number(slotDefaults.totalMarks) > 0 ? String(slotDefaults.totalMarks) : "",
//           passMark: Number(slotDefaults.passingMarks) > 0 ? String(slotDefaults.passingMarks) : "",
//           open: rows.length === 0 && i === 0,
//         }),
//       ),
//     ]);
//   };

//   const replaceFile = (clientId, f) => {
//     const { accepted, errors } = validatePaperFiles([f], { maxFileMb: limits.maxFileMb, remaining: 1 });
//     if (errors.length) return toast?.(errors[0], "error");
//     update(clientId, { file: accepted[0], ...(variants.find((r) => r.clientId === clientId)?.label ? {} : { label: labelFromFileName(f.name) }) });
//   };

//   const duplicate = (v) => {
//     if (visible.length >= limits.maxFiles) return toast?.(`An assignment can hold at most ${limits.maxFiles} variants.`, "error");
//     setVariants((rows) => {
//       const idx = rows.findIndex((r) => r.clientId === v.clientId);
//       const copy = makeVariant({
//         label: `${v.label || "Variant"} (copy)`.slice(0, 120),
//         // A local (unsaved) PDF can be reused; a saved PDF must be chosen again.
//         file: v.file && !v.existingFile ? v.file : null,
//         answerKeyText: v.answerKeyText,
//         aiPrompt: v.aiPrompt,
//         totalMarks: v.totalMarks,
//         passMark: v.passMark,
//         open: true,
//       });
//       return [...rows.slice(0, idx + 1), copy, ...rows.slice(idx + 1)];
//     });
//   };

//   const remove = async (v) => {
//     if (!v._id) {
//       if (v.answerKeyText.trim() && !(await confirm({ title: "Remove variant?", message: `Remove "${v.label || "this variant"}" and its answer key from the form?`, confirmLabel: "Remove", danger: true }))) return;
//       return setVariants((rows) => rows.filter((r) => r.clientId !== v.clientId));
//     }
//     const ok = await confirm({
//       title: "Remove variant?",
//       message: [
//         `"${v.label}" will be removed when you save (soft delete — it can no longer be given to new learners).`,
//         v.assignedCount ? `${v.assignedCount} learner(s) already assigned to it keep this paper, and existing submissions and grades are not changed.` : "No learners are assigned to it yet.",
//       ],
//       confirmLabel: "Remove on save",
//       danger: true,
//     });
//     if (ok) update(v.clientId, { remove: true, isActive: false });
//   };

//   const splitKeys = async () => {
//     const labels = visible.map((v) => v.label || "");
//     const { assignments, unmatched, sectionCount } = splitAnswerKeys(pasteText, labels);
//     if (!sectionCount) {
//       setPasteReport({ error: 'No sections found. Start each key with a header line like "--- Paper 1 ---".' });
//       return;
//     }
//     const overwriting = assignments.filter((a) => visible[a.index]?.answerKeyText.trim());
//     if (overwriting.length && !(await confirm({ title: "Replace existing keys?", message: `${overwriting.length} variant(s) already have an answer key. Replace them with the pasted keys?`, confirmLabel: "Replace" }))) return;
//     const byClient = new Map(assignments.map((a) => [visible[a.index].clientId, a.text]));
//     setVariants((rows) => rows.map((r) => (byClient.has(r.clientId) ? { ...r, answerKeyText: byClient.get(r.clientId) } : r)));
//     const byLabel = assignments.filter((a) => a.matchedBy === "label").length;
//     setPasteReport({
//       filled: assignments.map((a) => ({ label: visible[a.index].label || `Variant ${a.index + 1}`, header: a.header, matchedBy: a.matchedBy, count: parseAnswerKey(a.text).count })),
//       unmatched,
//     });
//     toast?.(`Filled ${assignments.length} variant(s): ${byLabel} by label, ${assignments.length - byLabel} by order. Check each before saving.`, unmatched.length ? "info" : "success");
//   };

//   return (
//     <div className="border-t border-gray-100 pt-4 space-y-3">
//       <div className="flex flex-wrap items-start justify-between gap-2">
//         <div>
//           <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide flex items-center gap-1.5">
//             <Files size={13} /> Variants ({visible.length})
//           </p>
//           <p className="text-xs text-gray-400 mt-0.5">
//             Add every version of the paper here. Each learner is given one active variant at random and is graded only against that variant's key and prompt.
//           </p>
//         </div>
//         {isAdmin && visible.length > 0 && (
//           <div className="flex flex-wrap items-center gap-3 text-xs">
//             <label className="flex items-center gap-1.5 text-gray-700">
//               <input type="checkbox" checked={samePrompt} disabled={disabled} onChange={(e) => setSamePrompt(e.target.checked)} />
//               Use same AI prompt for all variants
//             </label>
//             <button type="button" className="text-indigo-600 hover:underline flex items-center gap-1" onClick={() => setShowPasteAll((s) => !s)}>
//               <ClipboardPaste size={12} /> {showPasteAll ? "Hide paste all keys" : "Paste all answer keys at once"}
//             </button>
//           </div>
//         )}
//       </div>

//       {loading ? (
//         <div className="py-6 text-center text-sm text-gray-400">
//           <Loader2 size={15} className="animate-spin inline mr-2" /> Loading variants…
//         </div>
//       ) : loadError ? (
//         <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-xl px-3 py-2">{loadError}</p>
//       ) : (
//         <>
//           {showPasteAll && isAdmin && (
//             <div className="border border-indigo-100 bg-indigo-50/40 rounded-2xl p-3 space-y-2">
//               <p className="text-xs text-gray-600">
//                 Paste the keys for all variants, each starting with a header line such as <code>--- Paper 1 ---</code>. Keys are matched to variants by label, then by order.
//               </p>
//               <textarea rows={7} spellCheck={false} disabled={disabled} className={`${field} ${fieldBorder(false)} font-mono text-xs bg-white`} placeholder={EXAMPLE_SPLIT_KEYS} value={pasteText} onChange={(e) => setPasteText(e.target.value)} />
//               <div className="flex flex-wrap items-center gap-2">
//                 <Button size="sm" type="button" disabled={disabled || !pasteText.trim() || !visible.length} onClick={splitKeys}>
//                   Split into variants
//                 </Button>
//                 {pasteReport?.error && <span className="text-xs text-red-600">{pasteReport.error}</span>}
//               </div>
//               {pasteReport?.filled && (
//                 <ul className="text-xs text-gray-600 space-y-0.5">
//                   {pasteReport.filled.map((f) => (
//                     <li key={f.label}>
//                       <strong>{f.label}</strong> ← "{f.header}" ({f.count} answers, matched by {f.matchedBy})
//                     </li>
//                   ))}
//                   {pasteReport.unmatched.map((u) => (
//                     <li key={u.header} className="text-amber-700">"{u.header}" was not used — there is no variant left for it.</li>
//                   ))}
//                 </ul>
//               )}
//             </div>
//           )}

//           {activeNotReady.length > 0 && (
//             <p className="text-xs text-red-700 bg-red-50 border border-red-100 rounded-xl px-3 py-2 flex gap-1.5">
//               <AlertTriangle size={13} className="flex-shrink-0 mt-0.5" />
//               {activeNotReady.length} active variant(s) are not ready: {activeNotReady.map((v) => v.label).join(", ")}. Complete them or turn them off.
//             </p>
//           )}
//           {globalErrors.map((e) => (
//             <p key={e} className="text-xs text-red-600 flex gap-1"><AlertTriangle size={12} className="mt-0.5" /> {e}</p>
//           ))}

//           <div className="space-y-2">
//             {variants.map((v) => {
//               const index = visible.indexOf(v);
//               return (
//                 <VariantCard
//                   key={v.clientId}
//                   v={v}
//                   index={index < 0 ? variants.indexOf(v) : index}
//                   isAdmin={isAdmin}
//                   disabled={disabled}
//                   slotDefaults={slotDefaults}
//                   defaultPrompt={config?.defaultPrompt}
//                   firstPrompt={firstPrompt}
//                   samePrompt={samePrompt}
//                   errors={fieldErrors[v.clientId]}
//                   maxFileMb={limits.maxFileMb}
//                   onChange={(patch) => update(v.clientId, patch)}
//                   onDuplicate={() => duplicate(v)}
//                   onRemove={() => remove(v)}
//                   onUndoRemove={() => update(v.clientId, { remove: false })}
//                   onTest={() => setTesting(v)}
//                   onReplaceFile={(f) => replaceFile(v.clientId, f)}
//                 />
//               );
//             })}
//           </div>

//           {visible.length === 0 && (
//             <p className="text-xs text-gray-500 text-center">No variants yet. Drop the PDFs of all versions of this paper below — one variant is created per file.</p>
//           )}
//           {visible.length < limits.maxFiles && (
//             <PdfDropZone
//               onFiles={addFiles}
//               disabled={disabled}
//               hint={`Select or drop ALL variant PDFs at once · PDF only · max ${limits.maxFileMb} MB each · up to ${limits.maxFiles} variants`}
//             />
//           )}
//           {dropErrors.length > 0 && (
//             <div className="text-xs text-red-600 space-y-0.5">
//               {dropErrors.map((e) => (
//                 <p key={e} className="flex items-start gap-1"><AlertTriangle size={11} className="mt-0.5 flex-shrink-0" /> {e}</p>
//               ))}
//             </div>
//           )}
//           {uploadBytes > 0 && (
//             <p className={`text-xs ${overRequest ? "text-red-600" : "text-gray-400"}`}>
//               New PDFs in this save: {formatBytes(uploadBytes)} of {limits.maxRequestMb} MB per save.
//               {overRequest && " Too large for one save — remove some files now and add them after saving."}
//             </p>
//           )}
//         </>
//       )}

//       {testing && (
//         <VariantTestModal
//           variant={variants.find((r) => r.clientId === testing.clientId) || testing}
//           slotDefaults={slotDefaults}
//           assignmentId={assignmentId}
//           testPdfMaxMb={limits.testPdfMaxMb || 7}
//           onClose={() => setTesting(null)}
//         />
//       )}
//     </div>
//   );
// }







import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  Copy,
  FileText,
  FlaskConical,
  Hand,
  Info,
  Loader2,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  Undo2,
  Users,
  X,
  Files,
} from "lucide-react";
import { Button, Badge } from "../ui";
import { Portal, errMsg, formatBytes } from "./paperUi";
import { PdfDropZone, validatePaperFiles } from "./PaperVariantsModal";
import { TestResult } from "./AnswerKeyModal";
import { testVariantDraft } from "../../services/paperAssignmentService";
import { detectAnswerKey, splitAnswerKeys, KEY_EXAMPLES, KEY_PLACEHOLDER, EXAMPLE_SPLIT_KEYS } from "./answerKeyFormat";

/* ─────────────────────────────────────────────────────────
   Paper section of the create / edit assignment form.

   • SINGLE-FILE mode (one PDF): a plain upload. Answer key,
     AI checking prompt, total and pass mark are all optional
     (collapsed). The file goes to every enrolled learner — no
     Active toggle, no readiness rule.
   • VARIANT mode (2+ PDFs): every variant = its own PDF +
     answer key + AI prompt + totals + Active flag. Only rule:
     an Active variant needs a PDF and a non-empty key.

   Both modes edit the SAME rows, so switching never loses
   typed data. Saved together with the assignment in ONE
   request (see Assignments.jsx).
───────────────────────────────────────────────────────── */

const field =
  "w-full px-3 py-2 bg-gray-50 border rounded-xl text-sm focus:ring-2 focus:ring-indigo-200 focus:border-indigo-500 outline-none disabled:opacity-60";
const fieldBorder = (err) => (err ? "border-red-300 bg-red-50/40" : "border-gray-200");

let seq = 0;
const newClientId = () => `v${Date.now().toString(36)}${(seq += 1)}`;
export const labelFromFileName = (name) =>
  String(name || "Paper").replace(/\.pdf$/i, "").replace(/_+/g, " ").trim().slice(0, 120) || "Paper";
const num = (v) => (v === "" || v === null || v === undefined ? null : Number(v));
const positiveOrNull = (v) => (Number(v) > 0 ? Number(v) : null);

function OptionalTag() {
  return <span className="ml-1.5 text-[10px] font-medium uppercase tracking-wide text-gray-400 bg-gray-100 rounded px-1.5 py-0.5">Optional</span>;
}

/** A new, empty variant row. */
export const makeVariant = (overrides = {}) => ({
  clientId: newClientId(),
  _id: null,
  label: "",
  file: null, // File chosen in this session (new PDF or replacement)
  existingFile: null, // { originalName, size, url } of the saved PDF
  answerKeyText: "",
  aiPrompt: "",
  totalMarks: "",
  passMark: "",
  isActive: false,
  remove: false,
  assignedCount: 0,
  submissionCount: 0,
  isLegacyFormat: false,
  open: true,
  ...overrides,
});

/** Rows for the edit form from GET /paper-assignments/slots/:id/variants. */
export const variantsFromServer = (list = []) =>
  list
    .filter((v) => !v.isDeleted)
    .map((v) =>
      makeVariant({
        _id: v._id,
        label: v.label || labelFromFileName(v.originalName),
        existingFile: { originalName: v.originalName, size: v.size, url: v.url },
        answerKeyText: v.answerKeyText || "",
        aiPrompt: v.aiPrompt || "",
        totalMarks: v.totalMarks ?? "",
        passMark: v.passMark ?? "",
        isActive: !!v.isActive,
        assignedCount: v.assignedCount || 0,
        submissionCount: v.submissionCount || 0,
        isLegacyFormat: !!v.isLegacyFormat,
        open: false,
      }),
    );

/**
 * Client-side readiness (same rule as the server, multi-variant mode only):
 * a PDF and a non-empty answer key. Totals are optional and only reported.
 */
export const readinessOf = (v, slotDefaults = {}) => {
  const missing = [];
  if (!v.file && !v.existingFile) missing.push("PDF");
  if (!v.answerKeyText?.trim()) missing.push("answer key");
  const total = num(v.totalMarks) ?? positiveOrNull(slotDefaults.totalMarks);
  const rawPass = num(v.passMark) ?? positiveOrNull(slotDefaults.passingMarks);
  const pass = rawPass != null && (total == null || rawPass <= total) ? rawPass : null;
  return { ready: !missing.length, missing, parsed: detectAnswerKey(v.answerKeyText || ""), total, pass };
};

/** JSON + files for the one-request save. Returns { json, files, indexToClientId }. */
export const serializeVariants = (rows, { isAdmin }) => {
  const files = [];
  const indexToClientId = [];
  const json = rows
    .filter((r) => r._id || !r.remove)
    .map((r) => {
      indexToClientId.push(r.clientId);
      const label = r.label.trim() || labelFromFileName(r.file?.name || r.existingFile?.originalName);
      const out = { label, isActive: !!r.isActive && !r.remove };
      if (r._id) out._id = r._id;
      if (r.remove) out.remove = true;
      if (r.file && !r.remove) {
        out.fileIndex = files.length;
        files.push(r.file);
      }
      if (isAdmin && !r.remove) {
        out.answerKeyText = r.answerKeyText;
        out.aiPrompt = r.aiPrompt;
        out.totalMarks = num(r.totalMarks);
        out.passMark = num(r.passMark);
      }
      return out;
    });
  return { json, files, indexToClientId };
};

/* ─────────────────────────────────────────────────────────
   How this paper will be graded (shown in both modes)
───────────────────────────────────────────────────────── */
export function GradingBehaviourNote({ v, slotDefaults = {}, single }) {
  const hasKey = !!v.answerKeyText?.trim();
  const hasPrompt = !!v.aiPrompt?.trim();
  const slotPrompt = !!String(slotDefaults.gradingPrompt || "").trim();
  const slotKey = single && !!String(slotDefaults.answerKey || "").trim();
  const r = readinessOf(v, slotDefaults);
  const ai = single ? hasKey || hasPrompt || slotKey || slotPrompt : hasKey;

  const lines = [];
  if (ai) {
    const what = [hasKey ? "the answer key" : slotKey ? "the assignment's answer key" : null, hasPrompt ? "this AI prompt" : slotPrompt ? "the assignment's grading prompt" : null].filter(Boolean);
    lines.push(`AI grading runs using ${what.length ? what.join(" and ") : "the built-in default prompt"}.`);
    if (!hasPrompt && !slotPrompt) lines.push("The AI prompt is blank, so the built-in default checking prompt is used.");
    if (!hasKey && !slotKey) lines.push("No answer key: the AI marks from the prompt and the paper, and flags anything it is unsure about for human review.");
    lines.push(r.total == null ? "No total marks: the AI gives marks per question only." : `Marked out of ${r.total}.`);
    lines.push(r.pass == null ? "No pass mark: marks are shown without pass / fail." : `Pass mark ${r.pass}.`);
  } else if (single) {
    lines.push("No answer key or AI prompt, so AI grading is skipped.");
    lines.push("Each submission is marked “Pending manual review” for an admin to grade by hand. The learner just sees “Submitted”.");
  } else {
    lines.push("Add an answer key to make this variant ready. Without one it can't be active, and its submissions wait for a key.");
  }

  return (
    <div className={`text-xs rounded-xl px-3 py-2 border flex gap-2 ${ai ? "bg-indigo-50/60 border-indigo-100 text-indigo-800" : single ? "bg-amber-50 border-amber-200 text-amber-800" : "bg-gray-50 border-gray-200 text-gray-600"}`}>
      {ai ? <Sparkles size={14} className="flex-shrink-0 mt-0.5" /> : single ? <Hand size={14} className="flex-shrink-0 mt-0.5" /> : <Info size={14} className="flex-shrink-0 mt-0.5" />}
      <div>
        <p className="font-semibold">{ai ? "AI grading" : single ? "Manual grading" : "Not ready for AI grading"}</p>
        {lines.map((l) => (
          <p key={l}>{l}</p>
        ))}
      </div>
    </div>
  );
}

/* ─────────────────────────────────────────────────────────
   Test-with-sample-answer modal (nothing is saved)
───────────────────────────────────────────────────────── */
const toBase64 = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.onerror = () => reject(new Error("Could not read the PDF"));
    reader.readAsDataURL(file);
  });

function VariantTestModal({ variant, slotDefaults, assignmentId, single, testPdfMaxMb = 7, onClose }) {
  const [text, setText] = useState("");
  const [pdf, setPdf] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);
  const input = useRef(null);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== "Escape") return;
      e.stopImmediatePropagation();
      if (!busy) onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [busy, onClose]);

  const run = async () => {
    setError("");
    setResult(null);
    if (!text.trim() && !pdf) return setError("Paste a sample answer or choose a sample PDF.");
    if (pdf && pdf.size > testPdfMaxMb * 1024 * 1024) return setError(`Sample PDF must be at most ${testPdfMaxMb} MB.`);
    setBusy(true);
    try {
      const body = {
        answerKeyText: variant.answerKeyText,
        aiPrompt: variant.aiPrompt,
        totalMarks: num(variant.totalMarks),
        passMark: num(variant.passMark),
        singleFile: !!single,
        text,
        ...(assignmentId
          ? { assignmentId }
          : {
              slotTotalMarks: slotDefaults.totalMarks,
              slotPassMark: slotDefaults.passingMarks,
              slotPrompt: slotDefaults.gradingPrompt,
              slotAnswerKey: slotDefaults.answerKey,
            }),
      };
      if (pdf) body.pdf = await toBase64(pdf);
      setResult(await testVariantDraft(body));
    } catch (e) {
      setError(errMsg(e, "Test grading failed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Portal>
      <div className="fixed inset-0 z-[60] flex items-center justify-center p-2 sm:p-4">
        <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => !busy && onClose()} />
        <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col">
          <div className="flex items-start justify-between gap-3 px-4 sm:px-6 py-4 border-b border-gray-100">
            <div className="min-w-0">
              <h2 className="text-base font-bold text-gray-800 flex items-center gap-2">
                <FlaskConical size={17} className="text-indigo-500" /> Test with sample answer
              </h2>
              <p className="text-xs text-gray-500 truncate">
                {single ? "Paper file" : variant.label || "Variant"} · uses the key and AI prompt as they are in the form (saved or not). Nothing is saved.
              </p>
            </div>
            <button onClick={() => !busy && onClose()} className="p-2 hover:bg-gray-100 rounded-lg" aria-label="Close">
              <X size={18} />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-3">
            <textarea
              rows={5}
              className={`${field} ${fieldBorder(false)} resize-y`}
              placeholder={"Paste a sample learner answer (any format)\nor upload a completed paper PDF below"}
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
              <input
                ref={input}
                type="file"
                accept="application/pdf,.pdf"
                className="hidden"
                onChange={(e) => {
                  setPdf(e.target.files?.[0] || null);
                  e.target.value = "";
                }}
              />
              <Button size="sm" variant="outline" type="button" onClick={() => input.current?.click()}>
                <FileText size={14} /> {pdf ? "Change PDF" : `Upload sample PDF (max ${testPdfMaxMb} MB)`}
              </Button>
              {pdf && (
                <span className="text-xs text-gray-600 flex items-center gap-2 min-w-0">
                  <span className="truncate">{pdf.name}</span>
                  <button type="button" className="text-red-600 hover:underline" onClick={() => setPdf(null)}>
                    Remove
                  </button>
                </span>
              )}
              <Button size="sm" className="sm:ml-auto" onClick={run} disabled={busy}>
                {busy ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
                {busy ? "Grading…" : "Run test grading"}
              </Button>
            </div>
            {error && <p className="text-xs text-red-600">{error}</p>}
            {result?.aiPromptSource && (
              <p className="text-xs text-gray-400">
                AI prompt used:{" "}
                {result.aiPromptSource === "variant" ? "this paper's prompt" : result.aiPromptSource === "slot" ? "the assignment's grading prompt" : "the built-in default template"}
                {result.keyFormat ? ` · answer key: ${result.keyFormat === "numbered" ? "numbered list" : result.keyFormat === "free_text" ? "free text" : "none"}` : ""}
              </p>
            )}
            <TestResult result={result} />
          </div>
        </div>
      </div>
    </Portal>
  );
}

/* ─────────────────────────────────────────────────────────
   Answer key editor: FREE TEXT. Best-effort detection only —
   never errors, never highlighted problem lines.
───────────────────────────────────────────────────────── */
function AnswerKeyField({ value, onChange, disabled, error, optional = true, requiredHint = "" }) {
  const [showPreview, setShowPreview] = useState(false);
  const [showExamples, setShowExamples] = useState(false);
  const detected = useMemo(() => detectAnswerKey(value || ""), [value]);

  const insert = (text) => onChange(value?.trim() ? `${value.replace(/\s+$/, "")}\n${text}` : text);

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-2 mb-1">
        <span className="text-sm font-medium text-gray-700">
          Answer key
          {optional ? <OptionalTag /> : null}
          {requiredHint && <span className="ml-1.5 text-xs font-normal text-gray-400">{requiredHint}</span>}
        </span>
        <button type="button" className="text-xs text-indigo-600 hover:underline" onClick={() => setShowExamples((s) => !s)}>
          {showExamples ? "Hide examples" : "Show examples"}
        </button>
      </div>
      {showExamples && (
        <div className="text-xs text-gray-600 bg-indigo-50/60 border border-indigo-100 rounded-xl px-3 py-2 mb-2 space-y-2">
          <p>Any format works — the key is sent to the AI exactly as you write it. For example:</p>
          {KEY_EXAMPLES.map((ex) => (
            <div key={ex.title}>
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-gray-700">{ex.title}</span>
                {!disabled && (
                  <button type="button" className="text-indigo-600 hover:underline" onClick={() => insert(ex.text)}>
                    Insert
                  </button>
                )}
              </div>
              <pre className="whitespace-pre-wrap font-mono text-[11px] bg-white/70 border border-indigo-100 rounded-lg px-2 py-1 mt-0.5">{ex.text}</pre>
            </div>
          ))}
        </div>
      )}
      <textarea
        rows={7}
        spellCheck={false}
        disabled={disabled}
        className={`${field} ${fieldBorder(error)} font-mono text-xs leading-5 resize-y`}
        placeholder={KEY_PLACEHOLDER}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      <div className="mt-1 text-xs flex flex-wrap items-center gap-x-3 gap-y-1">
        {detected.numbered && (
          <>
            <span className="flex items-center gap-1 text-emerald-700">
              <CheckCircle size={12} /> {detected.count} answer{detected.count === 1 ? "" : "s"} detected
            </span>
            <button type="button" className="text-indigo-600 hover:underline" onClick={() => setShowPreview((s) => !s)}>
              {showPreview ? "Hide preview" : "Preview"}
            </button>
          </>
        )}
        {detected.format === "free_text" && <span className="text-gray-500">Free-text answer key · sent to the AI exactly as written</span>}
        {error && <span className="text-red-600">{error}</span>}
      </div>
      {showPreview && detected.numbered && (
        <div className="mt-2 border border-gray-100 rounded-xl max-h-56 overflow-y-auto">
          <table className="w-full text-xs">
            <thead className="bg-gray-50 text-gray-400 uppercase sticky top-0">
              <tr className="text-left">
                <th className="px-3 py-1.5 w-16">Q</th>
                <th className="px-3 py-1.5">Expected answer</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {detected.questions.map((q) => (
                <tr key={q.id}>
                  <td className="px-3 py-1 font-medium text-gray-700">{q.id}</td>
                  <td className="px-3 py-1 text-gray-600 break-words">{q.answer}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/* ─────────────────────────────────────────────────────────
   AI prompt + totals (shared by both modes)
───────────────────────────────────────────────────────── */
function PromptAndTotals({ v, index, disabled, slotDefaults, defaultPrompt, firstPrompt, promptLocked, err, onChange, showCopyFromFirst }) {
  return (
    <>
      <div>
        <div className="flex flex-wrap items-end justify-between gap-2 mb-1">
          <span className="text-sm font-medium text-gray-700">
            AI checking prompt
            <OptionalTag />
          </span>
          {!promptLocked && (
            <span className="flex gap-3 text-xs">
              {showCopyFromFirst && index > 0 && (
                <button type="button" className="text-indigo-600 hover:underline" disabled={disabled} onClick={() => onChange({ aiPrompt: firstPrompt })}>
                  Copy from Variant 1
                </button>
              )}
              <button
                type="button"
                className="text-indigo-600 hover:underline"
                disabled={disabled || !defaultPrompt}
                onClick={() => {
                  if (v.aiPrompt.trim() && !window.confirm("Replace this prompt with the default template?")) return;
                  onChange({ aiPrompt: defaultPrompt });
                }}
              >
                Use default template
              </button>
            </span>
          )}
        </div>
        <textarea
          rows={4}
          disabled={disabled || promptLocked}
          className={`${field} ${fieldBorder(err.aiPrompt)} resize-y`}
          placeholder={
            String(slotDefaults.gradingPrompt || "").trim()
              ? "Leave blank to use the assignment's grading prompt."
              : "Marking scheme and rules for the AI. Leave blank to use the built-in default template."
          }
          value={promptLocked ? firstPrompt : v.aiPrompt}
          onChange={(e) => onChange({ aiPrompt: e.target.value })}
        />
        <span className="text-xs text-gray-400">
          {promptLocked
            ? "Using Variant 1's prompt (\"Use same AI prompt for all variants\" is on)."
            : "How the AI should mark (e.g. 1 mark per key point, accept synonyms). It always runs inside a fixed safety wrapper."}
        </span>
        {err.aiPrompt && <p className="text-xs text-red-600">{err.aiPrompt}</p>}
      </div>

      <div className="grid grid-cols-2 gap-3 max-w-sm">
        <label className="block">
          <span className="text-sm font-medium text-gray-700">
            Total marks
            <OptionalTag />
          </span>
          <input type="number" min="1" max="1000" disabled={disabled} className={`${field} ${fieldBorder(err.totalMarks)} mt-1`} value={v.totalMarks}
            placeholder={Number(slotDefaults.totalMarks) > 0 ? `Default ${slotDefaults.totalMarks}` : "Not set"} onChange={(e) => onChange({ totalMarks: e.target.value })} />
        </label>
        <label className="block">
          <span className="text-sm font-medium text-gray-700">
            Pass mark
            <OptionalTag />
          </span>
          <input type="number" min="0" max="1000" disabled={disabled} className={`${field} ${fieldBorder(err.passMark)} mt-1`} value={v.passMark}
            placeholder={Number(slotDefaults.passingMarks) > 0 ? `Default ${slotDefaults.passingMarks}` : "Not set"} onChange={(e) => onChange({ passMark: e.target.value })} />
        </label>
      </div>
      {(err.totalMarks || err.passMark) && <p className="text-xs text-red-600">{err.totalMarks || err.passMark}</p>}
    </>
  );
}

/* ─────────────────────────────────────────────────────────
   SINGLE-FILE mode panel
───────────────────────────────────────────────────────── */
function SingleFilePanel({ v, isAdmin, disabled, slotDefaults, defaultPrompt, errors, onChange, onRemove, onTest, onReplaceFile, onAddVariants }) {
  const replaceRef = useRef(null);
  const err = errors || {};
  const hasGradingErrors = !!(err.answerKeyText || err.aiPrompt || err.totalMarks || err.passMark);
  const hasGradingData = !!(v.answerKeyText?.trim() || v.aiPrompt?.trim() || String(v.totalMarks ?? "") !== "" || String(v.passMark ?? "") !== "");
  const [open, setOpen] = useState(false);
  const showGrading = open || hasGradingErrors;
  const fileInfo = v.file ? { name: v.file.name, size: v.file.size } : v.existingFile ? { name: v.existingFile.originalName, size: v.existingFile.size, url: v.existingFile.url } : null;
  const canTest = !!(v.answerKeyText?.trim() || v.aiPrompt?.trim() || String(slotDefaults.gradingPrompt || "").trim() || String(slotDefaults.answerKey || "").trim());
  const aiOn = canTest;

  return (
    <div className={`border rounded-2xl bg-white ${Object.keys(err).length ? "border-red-200" : "border-gray-200"}`}>
      <div className="flex flex-wrap items-center gap-3 px-3 sm:px-4 py-3">
        <div className="w-9 h-9 rounded-xl bg-indigo-50 flex items-center justify-center flex-shrink-0">
          <FileText size={16} className="text-indigo-600" />
        </div>
        <div className="min-w-0 flex-1">
          {fileInfo?.url && !v.file ? (
            <a href={fileInfo.url} target="_blank" rel="noreferrer" className="block text-sm font-semibold text-indigo-700 hover:underline truncate">
              {fileInfo.name}
            </a>
          ) : (
            <span className="block text-sm font-semibold text-gray-800 truncate">{fileInfo?.name || "No PDF yet"}</span>
          )}
          <span className="block text-xs text-gray-400">
            {fileInfo ? formatBytes(fileInfo.size) : ""}
            {v.file && v.existingFile ? " · replacement, saved on Save" : ""}
            {fileInfo ? " · " : ""}Given to every enrolled learner
          </span>
        </div>
        {v._id && (
          <span className="text-xs text-gray-500 flex items-center gap-1" title="Learners who have this paper">
            <Users size={12} /> {v.assignedCount}
          </span>
        )}
        <input
          ref={replaceRef}
          type="file"
          accept="application/pdf,.pdf"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) onReplaceFile(f);
          }}
        />
        <div className="flex items-center gap-1">
          <Button size="sm" variant="ghost" type="button" disabled={disabled} onClick={() => replaceRef.current?.click()}>
            <RefreshCw size={13} /> Replace
          </Button>
          <Button size="sm" variant="ghost" type="button" disabled={disabled} onClick={onRemove} className="text-red-600 hover:bg-red-50">
            <Trash2 size={13} /> Remove
          </Button>
        </div>
      </div>
      {err.file && <p className="px-4 -mt-1 pb-2 text-xs text-red-600">{err.file}</p>}
      {v.file && v.existingFile && v.assignedCount > 0 && (
        <p className="px-4 -mt-1 pb-2 text-xs text-amber-700 flex items-start gap-1">
          <AlertTriangle size={11} className="mt-0.5 flex-shrink-0" /> {v.assignedCount} learner(s) already have this paper — they will see the new PDF. You will be asked to confirm on save.
        </p>
      )}

      {isAdmin ? (
        <div className="border-t border-gray-100">
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            className="w-full flex flex-wrap items-center gap-2 px-3 sm:px-4 py-2.5 text-left hover:bg-gray-50/70"
            aria-expanded={showGrading}
          >
            <span className="text-sm font-medium text-gray-700 flex items-center gap-1.5">
              <Sparkles size={13} className="text-indigo-500" /> Add answer key / AI prompt
              <OptionalTag />
            </span>
            <span className="ml-auto flex items-center gap-2">
              {aiOn ? <Badge variant="primary">AI grading</Badge> : <Badge variant="warning">Manual review</Badge>}
              {hasGradingData && !showGrading && <span className="text-xs text-gray-400 hidden sm:inline">Saved setup</span>}
              {showGrading ? <ChevronUp size={16} className="text-gray-400" /> : <ChevronDown size={16} className="text-gray-400" />}
            </span>
          </button>
          {showGrading && (
            <div className="px-3 sm:px-4 pb-4 pt-1 space-y-4">
              {v.isLegacyFormat && (
                <p className="text-xs bg-amber-50 border border-amber-200 text-amber-800 rounded-xl px-3 py-2">
                  This paper still uses the old grading setup and keeps grading as before. Edit the key below (any format) and save to switch it to the new setup.
                </p>
              )}
              <AnswerKeyField value={v.answerKeyText} onChange={(t) => onChange({ answerKeyText: t })} disabled={disabled} error={err.answerKeyText} />
              <PromptAndTotals v={v} index={0} disabled={disabled} slotDefaults={slotDefaults} defaultPrompt={defaultPrompt} firstPrompt="" promptLocked={false} err={err} onChange={onChange} showCopyFromFirst={false} />
              <GradingBehaviourNote v={v} slotDefaults={slotDefaults} single />
              <Button size="sm" variant="secondary" type="button" disabled={disabled || !canTest} onClick={onTest}
                title={canTest ? "Run the real AI grading on a sample answer" : "Add an answer key or an AI prompt first"}>
                <FlaskConical size={14} /> Test with sample answer
              </Button>
            </div>
          )}
          {!showGrading && (
            <p className="px-3 sm:px-4 pb-3 -mt-1 text-xs text-gray-400">
              {aiOn
                ? "Submissions can be AI-graded. Open to review the key, prompt and marks."
                : "Without a key or prompt, submissions are marked “Pending manual review” and graded by hand."}
            </p>
          )}
        </div>
      ) : (
        <p className="border-t border-gray-100 text-xs text-gray-500 px-4 py-2.5">Answer keys and AI prompts are managed by administrators.</p>
      )}

      <div className="border-t border-gray-100 px-3 sm:px-4 py-2.5 flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" type="button" disabled={disabled} onClick={onAddVariants}>
          <Plus size={14} /> Add more variants
        </Button>
        <span className="text-xs text-gray-400">Different versions of the paper, one given to each learner at random.</span>
      </div>
    </div>
  );
}

/* ─────────────────────────────────────────────────────────
   One variant card (VARIANT mode)
───────────────────────────────────────────────────────── */
function VariantCard({
  v,
  index,
  isAdmin,
  disabled,
  slotDefaults,
  defaultPrompt,
  firstPrompt,
  samePrompt,
  errors,
  maxFileMb,
  onChange,
  onDuplicate,
  onRemove,
  onUndoRemove,
  onTest,
  onReplaceFile,
}) {
  const replaceRef = useRef(null);
  const r = readinessOf(v, slotDefaults);
  const err = errors || {};
  const fileInfo = v.file ? { name: v.file.name, size: v.file.size, pending: true } : v.existingFile ? { name: v.existingFile.originalName, size: v.existingFile.size, url: v.existingFile.url } : null;
  const promptLocked = samePrompt && index > 0;

  if (v.remove) {
    return (
      <div className="border border-dashed border-red-200 bg-red-50/40 rounded-2xl px-4 py-3 flex flex-wrap items-center gap-2 text-sm">
        <Trash2 size={14} className="text-red-400" />
        <span className="font-medium text-gray-700">{v.label || `Variant ${index + 1}`}</span>
        <span className="text-xs text-red-600">
          will be removed on save{v.assignedCount ? ` · ${v.assignedCount} assigned learner(s) keep this paper` : ""}
        </span>
        <button type="button" className="ml-auto text-xs text-indigo-600 hover:underline flex items-center gap-1" onClick={onUndoRemove} disabled={disabled}>
          <Undo2 size={12} /> Undo
        </button>
      </div>
    );
  }

  return (
    <div className={`border rounded-2xl bg-white ${Object.keys(err).length ? "border-red-200" : "border-gray-200"}`}>
      {/* Header */}
      <div className="flex flex-wrap items-center gap-2 px-3 sm:px-4 py-3">
        <button type="button" onClick={() => onChange({ open: !v.open })} className="flex items-center gap-2 min-w-0 flex-1 text-left" aria-expanded={v.open}>
          <span className="w-7 h-7 rounded-lg bg-indigo-50 text-indigo-600 text-xs font-bold flex items-center justify-center flex-shrink-0">{index + 1}</span>
          <span className="min-w-0">
            <span className="block text-sm font-semibold text-gray-800 truncate">{v.label || `Variant ${index + 1}`}</span>
            <span className="block text-xs text-gray-400 truncate">
              {fileInfo ? `${fileInfo.name} · ${formatBytes(fileInfo.size)}` : "No PDF yet"}
              {v.file && v.existingFile ? " (replacement)" : ""}
            </span>
          </span>
        </button>
        <div className="flex flex-wrap items-center gap-2">
          {r.ready ? <Badge variant="success">Ready</Badge> : <Badge variant="warning">Missing: {r.missing.join(", ")}</Badge>}
          {v._id && (
            <span className="text-xs text-gray-500 flex items-center gap-1" title="Learners assigned to this paper">
              <Users size={12} /> {v.assignedCount}
            </span>
          )}
          <label className={`flex items-center gap-1.5 text-xs ${r.ready ? "text-gray-700" : "text-gray-400"}`} title={r.ready ? "Active papers are given to new learners at random" : `Can't activate — missing: ${r.missing.join(", ")}`}>
            <input type="checkbox" checked={!!v.isActive && r.ready} disabled={disabled || !r.ready} onChange={(e) => onChange({ isActive: e.target.checked })} />
            Active
          </label>
          <button type="button" onClick={() => onChange({ open: !v.open })} className="p-1 text-gray-400 hover:text-gray-600" aria-label={v.open ? "Collapse" : "Expand"}>
            {v.open ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>
        </div>
      </div>
      {err.isActive && <p className="px-4 -mt-1 pb-2 text-xs text-red-600">{err.isActive}</p>}

      {v.open && (
        <div className="border-t border-gray-100 px-3 sm:px-4 py-4 space-y-4">
          {v.isLegacyFormat && (
            <p className="text-xs bg-amber-50 border border-amber-200 text-amber-800 rounded-xl px-3 py-2">
              This paper still uses the old grading setup. It keeps grading as before; edit the key below (any format) and save to switch it to the new setup.
            </p>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="text-sm font-medium text-gray-700">Label</span>
              <input
                className={`${field} ${fieldBorder(err.label)} mt-1`}
                value={v.label}
                maxLength={120}
                disabled={disabled}
                placeholder="e.g. Paper 1"
                onChange={(e) => onChange({ label: e.target.value })}
              />
              {err.label && <span className="text-xs text-red-600">{err.label}</span>}
            </label>
            <div>
              <span className="text-sm font-medium text-gray-700">PDF</span>
              <div className={`mt-1 flex items-center gap-2 px-3 py-2 rounded-xl border text-sm ${fieldBorder(err.file)}`}>
                <FileText size={14} className="text-gray-400 flex-shrink-0" />
                {fileInfo?.url && !v.file ? (
                  <a href={fileInfo.url} target="_blank" rel="noreferrer" className="truncate text-indigo-600 hover:underline flex-1">{fileInfo.name}</a>
                ) : (
                  <span className="truncate flex-1 text-gray-700">{fileInfo?.name || "Choose a PDF"}</span>
                )}
                <input
                  ref={replaceRef}
                  type="file"
                  accept="application/pdf,.pdf"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    if (f) onReplaceFile(f);
                  }}
                />
                <button type="button" disabled={disabled} className="text-xs text-indigo-600 hover:underline flex items-center gap-1 flex-shrink-0" onClick={() => replaceRef.current?.click()}>
                  <RefreshCw size={11} /> {fileInfo ? "Replace" : "Choose"}
                </button>
              </div>
              {v.file && v.existingFile && v.assignedCount > 0 && (
                <span className="text-xs text-amber-700 flex items-start gap-1 mt-1">
                  <AlertTriangle size={11} className="mt-0.5 flex-shrink-0" /> {v.assignedCount} learner(s) already have this paper — they will see the new PDF. You will be asked to confirm on save.
                </span>
              )}
              {err.file && <span className="text-xs text-red-600">{err.file}</span>}
              {!err.file && <span className="text-xs text-gray-400">PDF only, max {maxFileMb} MB</span>}
            </div>
          </div>

          {isAdmin ? (
            <>
              <AnswerKeyField
                value={v.answerKeyText}
                onChange={(t) => onChange({ answerKeyText: t })}
                disabled={disabled}
                error={err.answerKeyText}
                optional={false}
                requiredHint="(needed to make this variant Active)"
              />
              <PromptAndTotals v={v} index={index} disabled={disabled} slotDefaults={slotDefaults} defaultPrompt={defaultPrompt} firstPrompt={firstPrompt} promptLocked={promptLocked} err={err} onChange={onChange} showCopyFromFirst />
              <GradingBehaviourNote v={promptLocked ? { ...v, aiPrompt: firstPrompt } : v} slotDefaults={slotDefaults} single={false} />
            </>
          ) : (
            <p className="text-xs text-gray-500 bg-gray-50 rounded-xl px-3 py-2">Answer keys and AI prompts are managed by administrators.</p>
          )}

          <div className="flex flex-wrap items-center gap-2 pt-1">
            {isAdmin && (
              <Button size="sm" variant="secondary" type="button" disabled={disabled || !v.answerKeyText?.trim()} onClick={onTest}
                title={!v.answerKeyText?.trim() ? "Add an answer key first" : "Run the real AI grading on a sample answer"}>
                <FlaskConical size={14} /> Test with sample answer
              </Button>
            )}
            <Button size="sm" variant="ghost" type="button" disabled={disabled} onClick={onDuplicate}>
              <Copy size={14} /> Duplicate
            </Button>
            <Button size="sm" variant="ghost" type="button" disabled={disabled} onClick={onRemove} className="text-red-600 hover:bg-red-50 sm:ml-auto">
              <Trash2 size={14} /> Remove
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ─────────────────────────────────────────────────────────
   Section
───────────────────────────────────────────────────────── */
export default function VariantsSection({
  variants,
  setVariants,
  isAdmin,
  disabled,
  loading,
  loadError,
  config,
  slotDefaults,
  assignmentId,
  fieldErrors = {},
  globalErrors = [],
  toast,
  confirm,
}) {
  const [dropErrors, setDropErrors] = useState([]);
  const [showPasteAll, setShowPasteAll] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [pasteReport, setPasteReport] = useState(null);
  const [samePrompt, setSamePrompt] = useState(false);
  const [testing, setTesting] = useState(null);
  // Variant mode is chosen by the admin ("Add more variants") or implied by
  // 2+ files. Going back to one file returns to single-file mode.
  const [variantMode, setVariantMode] = useState(false);

  const limits = config?.limits || { maxFiles: 10, maxFileMb: 4, maxRequestMb: 4.4, testPdfMaxMb: 7 };
  const visible = variants.filter((v) => !v.remove);
  const removed = variants.filter((v) => v.remove);
  const firstPrompt = visible[0]?.aiPrompt || "";
  const uploadBytes = variants.reduce((s, v) => s + (v.file && !v.remove ? v.file.size : 0), 0);
  const overRequest = uploadBytes > limits.maxRequestMb * 1024 * 1024;
  const singleMode = !variantMode && visible.length <= 1;
  const activeNotReady = singleMode ? [] : visible.filter((v) => v.isActive && !readinessOf(v, slotDefaults).ready);

  const prevCount = useRef(visible.length);
  useEffect(() => {
    if (visible.length >= 2) setVariantMode(true);
    else if (prevCount.current >= 2 && visible.length <= 1) setVariantMode(false);
    prevCount.current = visible.length;
  }, [visible.length]);

  const update = (clientId, patch) => setVariants((rows) => rows.map((r) => (r.clientId === clientId ? { ...r, ...patch } : r)));

  // "Use same AI prompt for all variants": variant 1's prompt drives every row.
  useEffect(() => {
    if (!samePrompt || singleMode) return;
    setVariants((rows) => {
      const first = rows.find((r) => !r.remove)?.aiPrompt ?? "";
      return rows.some((r) => !r.remove && r.aiPrompt !== first) ? rows.map((r) => (r.remove ? r : { ...r, aiPrompt: first })) : rows;
    });
  }, [samePrompt, firstPrompt, setVariants, singleMode]);

  const addFiles = (list) => {
    const { accepted, errors } = validatePaperFiles(list, { maxFileMb: limits.maxFileMb, remaining: limits.maxFiles - visible.length });
    setDropErrors(errors);
    if (!accepted.length) return;
    // In single-file mode the first file inherits the assignment totals
    // (fields stay blank); variants get the totals pre-filled as before.
    const prefill = !(singleMode && visible.length === 0 && accepted.length === 1);
    setVariants((rows) => [
      ...rows.map((r) => ({ ...r, open: false })),
      ...accepted.map((f, i) =>
        makeVariant({
          label: labelFromFileName(f.name),
          file: f,
          aiPrompt: samePrompt ? rows.find((r) => !r.remove)?.aiPrompt || "" : "",
          totalMarks: prefill && Number(slotDefaults.totalMarks) > 0 ? String(slotDefaults.totalMarks) : "",
          passMark: prefill && Number(slotDefaults.passingMarks) > 0 ? String(slotDefaults.passingMarks) : "",
          open: rows.length === 0 && i === 0,
        }),
      ),
    ]);
  };

  const replaceFile = (clientId, f) => {
    const { accepted, errors } = validatePaperFiles([f], { maxFileMb: limits.maxFileMb, remaining: 1 });
    if (errors.length) return toast?.(errors[0], "error");
    update(clientId, { file: accepted[0], ...(variants.find((r) => r.clientId === clientId)?.label ? {} : { label: labelFromFileName(f.name) }) });
  };

  const duplicate = (v) => {
    if (visible.length >= limits.maxFiles) return toast?.(`An assignment can hold at most ${limits.maxFiles} variants.`, "error");
    setVariants((rows) => {
      const idx = rows.findIndex((r) => r.clientId === v.clientId);
      const copy = makeVariant({
        label: `${v.label || "Variant"} (copy)`.slice(0, 120),
        // A local (unsaved) PDF can be reused; a saved PDF must be chosen again.
        file: v.file && !v.existingFile ? v.file : null,
        answerKeyText: v.answerKeyText,
        aiPrompt: v.aiPrompt,
        totalMarks: v.totalMarks,
        passMark: v.passMark,
        open: true,
      });
      return [...rows.slice(0, idx + 1), copy, ...rows.slice(idx + 1)];
    });
  };

  const remove = async (v) => {
    const what = singleMode ? "the paper file" : `"${v.label || "this variant"}"`;
    if (!v._id) {
      if ((v.answerKeyText.trim() || v.aiPrompt.trim()) && !(await confirm({ title: singleMode ? "Remove paper file?" : "Remove variant?", message: `Remove ${what} and its answer key / prompt from the form?`, confirmLabel: "Remove", danger: true }))) return;
      return setVariants((rows) => rows.filter((r) => r.clientId !== v.clientId));
    }
    const ok = await confirm({
      title: singleMode ? "Remove paper file?" : "Remove variant?",
      message: [
        `${singleMode ? "The paper file" : `"${v.label}"`} will be removed when you save (soft delete — it can no longer be given to new learners).`,
        v.assignedCount ? `${v.assignedCount} learner(s) already assigned to it keep this paper, and existing submissions and grades are not changed.` : "No learners are assigned to it yet.",
      ],
      confirmLabel: "Remove on save",
      danger: true,
    });
    if (ok) update(v.clientId, { remove: true, isActive: false });
  };

  const switchToVariants = () => {
    setVariantMode(true);
    // The original file becomes Variant 1 (same row, nothing is lost).
    setVariants((rows) => rows.map((r) => (r.remove ? r : { ...r, open: false, label: r.label || labelFromFileName(r.file?.name || r.existingFile?.originalName) })));
  };

  const splitKeys = async () => {
    const labels = visible.map((v) => v.label || "");
    const { assignments, unmatched, sectionCount } = splitAnswerKeys(pasteText, labels);
    if (!sectionCount) {
      setPasteReport({ error: 'No sections found. Start each key with a header line like "--- Paper 1 ---".' });
      return;
    }
    const overwriting = assignments.filter((a) => visible[a.index]?.answerKeyText.trim());
    if (overwriting.length && !(await confirm({ title: "Replace existing keys?", message: `${overwriting.length} variant(s) already have an answer key. Replace them with the pasted keys?`, confirmLabel: "Replace" }))) return;
    const byClient = new Map(assignments.map((a) => [visible[a.index].clientId, a.text]));
    setVariants((rows) => rows.map((r) => (byClient.has(r.clientId) ? { ...r, answerKeyText: byClient.get(r.clientId) } : r)));
    const byLabel = assignments.filter((a) => a.matchedBy === "label").length;
    setPasteReport({
      filled: assignments.map((a) => {
        const d = detectAnswerKey(a.text);
        return { label: visible[a.index].label || `Variant ${a.index + 1}`, header: a.header, matchedBy: a.matchedBy, summary: d.numbered ? `${d.count} answers` : d.format === "free_text" ? "free text" : "empty" };
      }),
      unmatched,
    });
    toast?.(`Filled ${assignments.length} variant(s): ${byLabel} by label, ${assignments.length - byLabel} by order. Check each before saving.`, unmatched.length ? "info" : "success");
  };

  const testingRow = testing ? variants.find((r) => r.clientId === testing.clientId) || testing : null;

  return (
    <div className="border-t border-gray-100 pt-4 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide flex items-center gap-1.5">
            {singleMode ? (
              <>
                <FileText size={13} /> Paper file
              </>
            ) : (
              <>
                <Files size={13} /> Variants ({visible.length})
              </>
            )}
          </p>
          <p className="text-xs text-gray-400 mt-0.5">
            {singleMode
              ? "Upload the paper. Every enrolled learner gets this file automatically. Answer key, AI prompt and marks are optional."
              : "Add every version of the paper here. Each learner is given one active variant at random and is graded only against that variant's key and prompt."}
          </p>
        </div>
        {!singleMode && isAdmin && visible.length > 0 && (
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <label className="flex items-center gap-1.5 text-gray-700">
              <input type="checkbox" checked={samePrompt} disabled={disabled} onChange={(e) => setSamePrompt(e.target.checked)} />
              Use same AI prompt for all variants
            </label>
            <button type="button" className="text-indigo-600 hover:underline flex items-center gap-1" onClick={() => setShowPasteAll((s) => !s)}>
              <ClipboardPaste size={12} /> {showPasteAll ? "Hide paste all keys" : "Paste all answer keys at once"}
            </button>
          </div>
        )}
      </div>

      {loading ? (
        <div className="py-6 text-center text-sm text-gray-400">
          <Loader2 size={15} className="animate-spin inline mr-2" /> Loading paper files…
        </div>
      ) : loadError ? (
        <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-xl px-3 py-2">{loadError}</p>
      ) : (
        <>
          {!singleMode && showPasteAll && isAdmin && (
            <div className="border border-indigo-100 bg-indigo-50/40 rounded-2xl p-3 space-y-2">
              <p className="text-xs text-gray-600">
                Optional helper: paste the keys for all variants, each starting with a header line such as <code>--- Paper 1 ---</code>. Any key format works. Keys are matched to variants by label, then by order.
              </p>
              <textarea rows={7} spellCheck={false} disabled={disabled} className={`${field} ${fieldBorder(false)} font-mono text-xs bg-white`} placeholder={EXAMPLE_SPLIT_KEYS} value={pasteText} onChange={(e) => setPasteText(e.target.value)} />
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" type="button" disabled={disabled || !pasteText.trim() || !visible.length} onClick={splitKeys}>
                  Split into variants
                </Button>
                {pasteReport?.error && <span className="text-xs text-gray-600">{pasteReport.error}</span>}
              </div>
              {pasteReport?.filled && (
                <ul className="text-xs text-gray-600 space-y-0.5">
                  {pasteReport.filled.map((f) => (
                    <li key={f.label}>
                      <strong>{f.label}</strong> ← "{f.header}" ({f.summary}, matched by {f.matchedBy})
                    </li>
                  ))}
                  {pasteReport.unmatched.map((u) => (
                    <li key={u.header} className="text-amber-700">"{u.header}" was not used — there is no variant left for it.</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {activeNotReady.length > 0 && (
            <p className="text-xs text-red-700 bg-red-50 border border-red-100 rounded-xl px-3 py-2 flex gap-1.5">
              <AlertTriangle size={13} className="flex-shrink-0 mt-0.5" />
              {activeNotReady.length} active variant(s) have no answer key: {activeNotReady.map((v) => v.label).join(", ")}. Add a key or turn them off.
            </p>
          )}
          {globalErrors.map((e) => (
            <p key={e} className="text-xs text-red-600 flex gap-1"><AlertTriangle size={12} className="mt-0.5" /> {e}</p>
          ))}

          {singleMode ? (
            <div className="space-y-2">
              {visible[0] && (
                <SingleFilePanel
                  key={visible[0].clientId}
                  v={visible[0]}
                  isAdmin={isAdmin}
                  disabled={disabled}
                  slotDefaults={slotDefaults}
                  defaultPrompt={config?.defaultPrompt}
                  errors={fieldErrors[visible[0].clientId]}
                  onChange={(patch) => update(visible[0].clientId, patch)}
                  onRemove={() => remove(visible[0])}
                  onTest={() => setTesting(visible[0])}
                  onReplaceFile={(f) => replaceFile(visible[0].clientId, f)}
                  onAddVariants={switchToVariants}
                />
              )}
              {removed.map((v) => (
                <VariantCard
                  key={v.clientId}
                  v={v}
                  index={variants.indexOf(v)}
                  isAdmin={isAdmin}
                  disabled={disabled}
                  slotDefaults={slotDefaults}
                  errors={fieldErrors[v.clientId]}
                  maxFileMb={limits.maxFileMb}
                  onChange={(patch) => update(v.clientId, patch)}
                  onUndoRemove={() => update(v.clientId, { remove: false })}
                />
              ))}
            </div>
          ) : (
            <div className="space-y-2">
              {visible.length <= 1 && (
                <p className="text-xs text-indigo-700 bg-indigo-50/60 border border-indigo-100 rounded-xl px-3 py-2 flex flex-wrap items-center gap-2">
                  <Info size={13} className="flex-shrink-0" />
                  Add at least one more PDF below. Until there are 2 variants, the assignment is saved as a single-file assignment.
                  <button type="button" className="ml-auto text-indigo-600 hover:underline" onClick={() => setVariantMode(false)} disabled={disabled}>
                    Back to single file
                  </button>
                </p>
              )}
              {variants.map((v) => {
                const index = visible.indexOf(v);
                return (
                  <VariantCard
                    key={v.clientId}
                    v={v}
                    index={index < 0 ? variants.indexOf(v) : index}
                    isAdmin={isAdmin}
                    disabled={disabled}
                    slotDefaults={slotDefaults}
                    defaultPrompt={config?.defaultPrompt}
                    firstPrompt={firstPrompt}
                    samePrompt={samePrompt}
                    errors={fieldErrors[v.clientId]}
                    maxFileMb={limits.maxFileMb}
                    onChange={(patch) => update(v.clientId, patch)}
                    onDuplicate={() => duplicate(v)}
                    onRemove={() => remove(v)}
                    onUndoRemove={() => update(v.clientId, { remove: false })}
                    onTest={() => setTesting(v)}
                    onReplaceFile={(f) => replaceFile(v.clientId, f)}
                  />
                );
              })}
            </div>
          )}

          {visible.length === 0 && !singleMode && (
            <p className="text-xs text-gray-500 text-center">No variants yet. Drop the PDFs of all versions of this paper below — one variant is created per file.</p>
          )}
          {(singleMode ? visible.length === 0 : visible.length < limits.maxFiles) && (
            <PdfDropZone
              onFiles={addFiles}
              disabled={disabled}
              hint={
                singleMode
                  ? `Upload the paper · PDF only · max ${limits.maxFileMb} MB · dropping several PDFs creates variants`
                  : `Select or drop variant PDFs · PDF only · max ${limits.maxFileMb} MB each · up to ${limits.maxFiles} variants`
              }
            />
          )}
          {dropErrors.length > 0 && (
            <div className="text-xs text-red-600 space-y-0.5">
              {dropErrors.map((e) => (
                <p key={e} className="flex items-start gap-1"><AlertTriangle size={11} className="mt-0.5 flex-shrink-0" /> {e}</p>
              ))}
            </div>
          )}
          {uploadBytes > 0 && (
            <p className={`text-xs ${overRequest ? "text-red-600" : "text-gray-400"}`}>
              New PDFs in this save: {formatBytes(uploadBytes)} of {limits.maxRequestMb} MB per save.
              {overRequest && " Too large for one save — remove some files now and add them after saving."}
            </p>
          )}
        </>
      )}

      {testingRow && (
        <VariantTestModal
          variant={testingRow}
          slotDefaults={slotDefaults}
          assignmentId={assignmentId}
          single={singleMode}
          testPdfMaxMb={limits.testPdfMaxMb || 7}
          onClose={() => setTesting(null)}
        />
      )}
    </div>
  );
}
