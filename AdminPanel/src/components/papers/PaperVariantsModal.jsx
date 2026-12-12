

// import { useCallback, useEffect, useMemo, useRef, useState } from "react";
// import {
//   Upload,
//   FileText,
//   Trash2,
//   ExternalLink,
//   Loader2,
//   Shuffle,
//   History,
//   Users,
//   Files,
//   AlertTriangle,
//   CheckCircle,
//   X,
//   Search,
//   UserPlus,
//   RefreshCw,
//   KeyRound,
// } from "lucide-react";
// import AnswerKeyModal from "./AnswerKeyModal";
// import { Modal, Button, Badge } from "../ui";
// import {
//   getSlotFiles,
//   uploadSlotFiles,
//   setSlotFileActive,
//   deleteSlotFile,
//   getSlotLearners,
//   assignPaper,
//   rerandomizePaper,
//   bulkAssignPapers,
// } from "../../services/paperAssignmentService";
// import {
//   formatBytes,
//   fmtDate,
//   errMsg,
//   KIND_LABEL,
//   METHOD_LABEL,
//   FileStateBadge,
//   useToasts,
//   Toasts,
//   useConfirm,
//   withForceConfirm,
//   PaperHistoryModal,
// } from "./paperUi";

// /* ─────────────────────────────────────────────────────────
//    Client-side validation (mirrors the server; limits come from the API)
// ───────────────────────────────────────────────────────── */

// const isPdf = (f) =>
//   f &&
//   /\.pdf$/i.test(f.name || "") &&
//   (f.type === "application/pdf" || f.type === "");

// export function validatePaperFiles(
//   fileList,
//   { maxFileMb = 4, remaining = 10 } = {},
// ) {
//   const accepted = [];
//   const errors = [];
//   for (const f of Array.from(fileList || [])) {
//     if (!isPdf(f)) errors.push(`"${f.name}" is not a PDF.`);
//     else if (f.size > maxFileMb * 1024 * 1024)
//       errors.push(`"${f.name}" is larger than ${maxFileMb} MB.`);
//     else if (f.size === 0) errors.push(`"${f.name}" is empty.`);
//     else accepted.push(f);
//   }
//   if (accepted.length > remaining) {
//     errors.push(
//       remaining > 0
//         ? `Only ${remaining} more file(s) can be added to this slot — ${accepted.length - remaining} not queued.`
//         : "This slot already has the maximum number of files.",
//     );
//     accepted.length = Math.max(remaining, 0);
//   }
//   return { accepted, errors };
// }

// /* ─────────────────────────────────────────────────────────
//    Drop zone
// ───────────────────────────────────────────────────────── */

// export function PdfDropZone({ onFiles, disabled, hint }) {
//   const ref = useRef(null);
//   const [over, setOver] = useState(false);
//   return (
//     <div
//       onClick={() => !disabled && ref.current?.click()}
//       onDragOver={(e) => {
//         e.preventDefault();
//         if (!disabled) setOver(true);
//       }}
//       onDragLeave={() => setOver(false)}
//       onDrop={(e) => {
//         e.preventDefault();
//         setOver(false);
//         if (!disabled) onFiles(e.dataTransfer.files);
//       }}
//       className={`border-2 border-dashed rounded-2xl p-5 text-center transition ${
//         disabled
//           ? "opacity-50 cursor-not-allowed border-gray-200"
//           : over
//             ? "border-indigo-500 bg-indigo-50 cursor-copy"
//             : "border-gray-200 hover:border-indigo-400 hover:bg-indigo-50/40 cursor-pointer"
//       }`}
//     >
//       <Upload size={22} className="mx-auto text-indigo-400 mb-2" />
//       <p className="text-sm font-medium text-gray-700">
//         Drag & drop PDFs here, or click to choose
//       </p>
//       {hint && <p className="text-xs text-gray-400 mt-1">{hint}</p>}
//       <input
//         ref={ref}
//         type="file"
//         accept="application/pdf,.pdf"
//         multiple
//         className="hidden"
//         onChange={(e) => {
//           onFiles(e.target.files);
//           e.target.value = "";
//         }}
//       />
//     </div>
//   );
// }

// /* ─────────────────────────────────────────────────────────
//    Files tab
// ───────────────────────────────────────────────────────── */

// function FilesTab({ assignmentId, data, reload, toast, confirm, onChanged, canManageLearners }) {
//   // Variant whose Answer Key modal is open (replaces the old multi-tab grading panel).
//   const [keyFileId, setKeyFileId] = useState(null);
//   const [queue, setQueue] = useState([]); // { id, file, progress, status, error }
//   const [busy, setBusy] = useState(false);
//   const [rowBusy, setRowBusy] = useState(null);
//   const [errors, setErrors] = useState([]);

//   const limits = data?.limits || { maxFiles: 10, maxFileMb: 4 };
//   const nonDeleted = (data?.files || []).filter((f) => !f.isDeleted).length;
//   const pendingCount = queue.filter(
//     (q) => q.status !== "done" && q.status !== "error",
//   ).length;
//   const remaining = Math.max(limits.maxFiles - nonDeleted - pendingCount, 0);

//   const addFiles = (list) => {
//     const { accepted, errors: errs } = validatePaperFiles(list, {
//       maxFileMb: limits.maxFileMb,
//       remaining,
//     });
//     setErrors(errs);
//     if (accepted.length) {
//       setQueue((q) => [
//         ...q.filter((x) => x.status !== "done"),
//         ...accepted.map((file) => ({
//           id: `${file.name}-${file.size}-${Math.random()}`,
//           file,
//           progress: 0,
//           status: "queued",
//           error: "",
//         })),
//       ]);
//     }
//   };

//   // One request per file: per-file progress, and a failure only affects that
//   // file (the server rolls back its own partial upload).
//   const startUpload = async () => {
//     setBusy(true);
//     let ok = 0;
//     let failed = 0;
//     for (const item of queue) {
//       if (item.status === "done") continue;
//       setQueue((q) =>
//         q.map((x) =>
//           x.id === item.id
//             ? { ...x, status: "uploading", progress: 0, error: "" }
//             : x,
//         ),
//       );
//       try {
//         await uploadSlotFiles(assignmentId, [item.file], {
//           onProgress: (p) =>
//             setQueue((q) =>
//               q.map((x) => (x.id === item.id ? { ...x, progress: p } : x)),
//             ),
//         });
//         ok += 1;
//         setQueue((q) =>
//           q.map((x) =>
//             x.id === item.id ? { ...x, status: "done", progress: 100 } : x,
//           ),
//         );
//       } catch (err) {
//         failed += 1;
//         setQueue((q) =>
//           q.map((x) =>
//             x.id === item.id
//               ? { ...x, status: "error", error: errMsg(err, "Upload failed") }
//               : x,
//           ),
//         );
//       }
//     }
//     setBusy(false);
//     await reload();
//     onChanged?.();
//     if (ok) toast(`${ok} file(s) uploaded`, "success");
//     if (failed)
//       toast(`${failed} file(s) failed — see the list for details`, "error");
//     if (!failed)
//       setTimeout(
//         () => setQueue((q) => q.filter((x) => x.status !== "done")),
//         1500,
//       );
//   };

//   const toggleActive = async (f) => {
//     setRowBusy(f._id);
//     try {
//       const res = await setSlotFileActive(assignmentId, f._id, !f.isActive);
//       toast(
//         res.message || "File updated",
//         res.data?.warning ? "info" : "success",
//       );
//       await reload();
//       onChanged?.();
//     } catch (err) {
//       toast(errMsg(err, "Failed to update file"), "error");
//     } finally {
//       setRowBusy(null);
//     }
//   };

//   const remove = async (f) => {
//     const msg =
//       f.assignedCount > 0
//         ? [
//             `${f.assignedCount} learner(s) currently have "${f.originalName}" assigned.`,
//             "It will be hidden from new assignments (soft delete) and KEPT for those learners, so nobody loses access.",
//           ]
//         : [
//             `Permanently delete "${f.originalName}"? No learner has it assigned.`,
//           ];
//     const ok = await confirm({
//       title: "Delete paper file",
//       message: msg,
//       confirmLabel:
//         f.assignedCount > 0 ? "Hide from new assignments" : "Delete file",
//       danger: true,
//     });
//     if (!ok) return;
//     setRowBusy(f._id);
//     try {
//       const res = await deleteSlotFile(assignmentId, f._id);
//       toast(res.message || "File deleted", "success");
//       await reload();
//       onChanged?.();
//     } catch (err) {
//       toast(errMsg(err, "Failed to delete file"), "error");
//     } finally {
//       setRowBusy(null);
//     }
//   };

//   const files = data?.files || [];

//   return (
//     <div className="space-y-5">
//       {data?.stats?.unreadyActive > 0 && (
//         <p className="text-xs text-red-700 bg-red-50 border border-red-100 rounded-xl px-3 py-2">
//           Some active papers have no answer key. They are excluded from random assignment until a key is saved.
//         </p>
//       )}
//       {canManageLearners && keyFileId && (
//         <AnswerKeyModal
//           open
//           assignmentId={assignmentId}
//           file={(data?.files || []).find((f) => f._id === keyFileId) || { _id: keyFileId }}
//           toast={toast}
//           onClose={() => setKeyFileId(null)}
//           onSaved={() => {
//             reload();
//             onChanged?.();
//           }}
//         />
//       )}
//       <div className="flex flex-wrap gap-2 text-xs">
//         <Badge variant="primary">
//           {nonDeleted} / {limits.maxFiles} files
//         </Badge>
//         <Badge variant="success">{data?.stats?.active ?? 0} active</Badge>
//         <Badge>{data?.stats?.assignedLearners ?? 0} learners assigned</Badge>
//         <Badge>
//           Strategy:{" "}
//           {limits.strategy === "balanced-random" ? "balanced random" : "random"}
//         </Badge>
//       </div>

//       <PdfDropZone
//         onFiles={addFiles}
//         disabled={busy || remaining === 0}
//         hint={`PDF only · max ${limits.maxFileMb} MB each · ${remaining} more allowed`}
//       />

//       {errors.length > 0 && (
//         <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl p-3 text-xs space-y-1">
//           {errors.map((e, i) => (
//             <p key={i} className="flex items-start gap-1.5">
//               <AlertTriangle size={12} className="mt-0.5 flex-shrink-0" /> {e}
//             </p>
//           ))}
//         </div>
//       )}

//       {queue.length > 0 && (
//         <div className="border rounded-2xl divide-y">
//           {queue.map((q) => (
//             <div
//               key={q.id}
//               className="px-4 py-2.5 flex items-center gap-3 text-sm"
//             >
//               <FileText size={16} className="text-gray-400 flex-shrink-0" />
//               <div className="flex-1 min-w-0">
//                 <p className="truncate text-gray-700">{q.file.name}</p>
//                 {q.status === "uploading" && (
//                   <div className="h-1.5 bg-gray-100 rounded-full mt-1 overflow-hidden">
//                     <div
//                       className="h-full bg-indigo-500 transition-all"
//                       style={{ width: `${q.progress}%` }}
//                     />
//                   </div>
//                 )}
//                 {q.error && (
//                   <p className="text-xs text-red-600 mt-0.5">{q.error}</p>
//                 )}
//               </div>
//               <span className="text-xs text-gray-400 w-16 text-right">
//                 {formatBytes(q.file.size)}
//               </span>
//               {q.status === "done" ? (
//                 <CheckCircle size={16} className="text-emerald-500" />
//               ) : q.status === "uploading" ? (
//                 <Loader2 size={16} className="animate-spin text-indigo-500" />
//               ) : (
//                 <button
//                   disabled={busy}
//                   onClick={() =>
//                     setQueue((list) => list.filter((x) => x.id !== q.id))
//                   }
//                   className="p-1 rounded hover:bg-gray-100"
//                   title="Remove from queue"
//                 >
//                   <X size={14} className="text-gray-400" />
//                 </button>
//               )}
//             </div>
//           ))}
//           <div className="px-4 py-2.5 flex justify-end gap-2 bg-gray-50 rounded-b-2xl">
//             <Button
//               size="sm"
//               variant="secondary"
//               disabled={busy}
//               onClick={() => setQueue([])}
//             >
//               Clear
//             </Button>
//             <Button
//               size="sm"
//               loading={busy}
//               onClick={startUpload}
//               disabled={busy || !pendingCount}
//             >
//               <Upload size={14} /> Upload {pendingCount || ""} file
//               {pendingCount === 1 ? "" : "s"}
//             </Button>
//           </div>
//         </div>
//       )}

//       {files.length === 0 ? (
//         <p className="text-sm text-gray-400 text-center py-6">
//           No paper files yet. Upload one or more PDF variants above.
//         </p>
//       ) : (
//         <div className="border rounded-2xl overflow-hidden">
//           <div className="overflow-x-auto">
//             <table className="w-full text-sm">
//               <thead className="bg-gray-50">
//                 <tr className="text-left text-xs font-semibold text-gray-400 uppercase">
//                   <th className="px-4 py-2.5">File</th>
//                   <th className="px-4 py-2.5 hidden sm:table-cell">Uploaded</th>
//                   <th className="px-4 py-2.5 hidden md:table-cell">Size</th>
//                   <th className="px-4 py-2.5">Learners</th>
//                   <th className="px-4 py-2.5">Active</th>
//                   <th className="px-4 py-2.5" />
//                 </tr>
//               </thead>
//               <tbody className="divide-y">
//                 {files.map((f) => (
//                   <tr
//                     key={f._id}
//                     className={f.isDeleted ? "bg-gray-50/70 text-gray-400" : ""}
//                   >
//                     <td className="px-4 py-2.5">
//                       <div className="flex items-center gap-2 min-w-0">
//                         <FileText
//                           size={15}
//                           className="text-gray-400 flex-shrink-0"
//                         />
//                         <span
//                           className="truncate max-w-[220px]"
//                           title={f.originalName}
//                         >
//                           {f.originalName}
//                         </span>
//                         {f.isLegacy && <Badge variant="accent">Original</Badge>}
//                         {!f.isDeleted && (
//                           <Badge variant={f.gradingStatus === "ready" ? "success" : "warning"}>
//                             {f.gradingStatus === "ready" ? "Key ✓" : "No key"}
//                           </Badge>
//                         )}
//                         {f.isDeleted && <FileStateBadge state="deleted" />}
//                         {canManageLearners && !f.isDeleted && (
//                           <button
//                             type="button"
//                             className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-800 whitespace-nowrap"
//                             onClick={() => setKeyFileId(f._id)}
//                           >
//                             <KeyRound size={12} /> Answer Key
//                           </button>
//                         )}
//                       </div>
//                     </td>
//                     <td className="px-4 py-2.5 hidden sm:table-cell text-gray-500">
//                       {fmtDate(f.uploadedAt)}
//                     </td>
//                     <td className="px-4 py-2.5 hidden md:table-cell text-gray-500">
//                       {formatBytes(f.size)}
//                     </td>
//                     <td className="px-4 py-2.5">
//                       <span className="inline-flex items-center gap-1 text-gray-600">
//                         <Users size={12} /> {f.assignedCount}
//                       </span>
//                     </td>
//                     <td className="px-4 py-2.5">
//                       {f.isDeleted ? (
//                         <span className="text-xs">—</span>
//                       ) : (
//                         <button
//                           role="switch"
//                           aria-checked={f.isActive}
//                           disabled={rowBusy === f._id || (!f.isActive && f.gradingStatus !== "ready")}
//                           onClick={() => toggleActive(f)}
//                           title={
//                             f.isActive
//                               ? "Active — used for new assignments"
//                               : f.gradingStatus !== "ready" ? "Add an answer key before activating this paper" : "Inactive — excluded from new assignments"
//                           }
//                           className={`relative inline-flex h-5 w-9 items-center rounded-full transition ${
//                             f.isActive ? "bg-emerald-500" : "bg-gray-300"
//                           }`}
//                         >
//                           <span
//                             className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition ${
//                               f.isActive ? "translate-x-4" : "translate-x-0.5"
//                             }`}
//                           />
//                         </button>
//                       )}
//                     </td>
//                     <td className="px-4 py-2.5">
//                       <div className="flex justify-end gap-1">
//                         <a
//                           href={f.url}
//                           target="_blank"
//                           rel="noopener noreferrer"
//                           className="p-1.5 rounded-lg hover:bg-indigo-50"
//                           title="Preview / download"
//                         >
//                           <ExternalLink size={14} className="text-indigo-600" />
//                         </a>
//                         {!f.isDeleted && (
//                           <button
//                             onClick={() => remove(f)}
//                             disabled={rowBusy === f._id}
//                             className="p-1.5 rounded-lg hover:bg-red-50"
//                             title="Delete"
//                           >
//                             {rowBusy === f._id ? (
//                               <Loader2
//                                 size={14}
//                                 className="animate-spin text-red-500"
//                               />
//                             ) : (
//                               <Trash2 size={14} className="text-red-500" />
//                             )}
//                           </button>
//                         )}
//                       </div>
//                     </td>
//                   </tr>
//                 ))}
//               </tbody>
//             </table>
//           </div>
//         </div>
//       )}
//       <p className="text-xs text-gray-400">
//         Deactivated or deleted files are only excluded from future random picks.
//         Learners who already have them keep access.
//       </p>
//     </div>
//   );
// }

// /* ─────────────────────────────────────────────────────────
//    Learners tab
// ───────────────────────────────────────────────────────── */

// function LearnersTab({ assignmentId, toast, confirm, onChanged }) {
//   const [data, setData] = useState(null);
//   const [loading, setLoading] = useState(true);
//   const [search, setSearch] = useState("");
//   const [query, setQuery] = useState("");
//   const [filter, setFilter] = useState("all");
//   const [page, setPage] = useState(1);
//   const [selected, setSelected] = useState(new Set());
//   const [rowBusy, setRowBusy] = useState(null);
//   const [bulkBusy, setBulkBusy] = useState(false);
//   const [bulkFile, setBulkFile] = useState("");
//   const [bulkResult, setBulkResult] = useState(null);
//   const [historyFor, setHistoryFor] = useState(null);

//   const load = useCallback(async () => {
//     setLoading(true);
//     try {
//       setData(
//         await getSlotLearners(assignmentId, {
//           search: query,
//           filter,
//           page,
//           limit: 25,
//         }),
//       );
//     } catch (err) {
//       toast(errMsg(err, "Failed to load learners"), "error");
//     } finally {
//       setLoading(false);
//     }
//   }, [assignmentId, query, filter, page, toast]);

//   useEffect(() => {
//     load();
//   }, [load]);

//   useEffect(() => {
//     const t = setTimeout(() => {
//       setPage(1);
//       setQuery(search.trim());
//     }, 350);
//     return () => clearTimeout(t);
//   }, [search]);

//   const activeFiles = useMemo(
//     () => (data?.files || []).filter((f) => f.state === "active"),
//     [data],
//   );
//   const rows = data?.learners || [];
//   const allOnPage =
//     rows.length > 0 && rows.every((r) => selected.has(r.student._id));

//   const refresh = async () => {
//     await load();
//     onChanged?.();
//   };

//   const changeFile = async (row, fileId) => {
//     if (!fileId || fileId === String(row.assignment?.fileId || "")) return;
//     setRowBusy(row.student._id);
//     try {
//       const res = await withForceConfirm(
//         (force) =>
//           assignPaper(assignmentId, {
//             studentId: row.student._id,
//             fileId,
//             force,
//           }),
//         confirm,
//         row.student.name,
//       );
//       if (res) {
//         toast(res.message || "Paper assigned", "success");
//         await refresh();
//       }
//     } catch (err) {
//       toast(errMsg(err, "Failed to assign paper"), "error");
//     } finally {
//       setRowBusy(null);
//     }
//   };

//   const reRandomize = async (row) => {
//     setRowBusy(row.student._id);
//     try {
//       const res = await withForceConfirm(
//         (force) =>
//           rerandomizePaper(assignmentId, { studentId: row.student._id, force }),
//         confirm,
//         row.student.name,
//       );
//       if (res) {
//         toast(
//           res.message || "New random paper assigned",
//           res.data?.changed ? "success" : "info",
//         );
//         await refresh();
//       }
//     } catch (err) {
//       toast(errMsg(err, "Failed to re-randomize"), "error");
//     } finally {
//       setRowBusy(null);
//     }
//   };

//   const runBulk = async (mode, { force = false, ids } = {}) => {
//     const studentIds = ids || [...selected];
//     if (mode === "specific" && !bulkFile) {
//       toast("Choose the file to assign first", "error");
//       return;
//     }
//     if (mode !== "unassigned" || studentIds.length === 0) {
//       const label =
//         mode === "random"
//           ? `Randomly (re)assign a paper to ${studentIds.length} learner(s)? Learners who already have a paper get a different one where possible.`
//           : mode === "specific"
//             ? `Assign "${activeFiles.find((f) => f._id === bulkFile)?.originalName}" to ${studentIds.length} learner(s)?`
//             : "Randomly assign a paper to EVERY enrolled learner who has none yet? Existing assignments are not changed.";
//       if (!force) {
//         const ok = await confirm({
//           title: "Bulk assign",
//           message: label,
//           confirmLabel: "Continue",
//         });
//         if (!ok) return;
//       }
//     }
//     setBulkBusy(true);
//     setBulkResult(null);
//     try {
//       const res = await bulkAssignPapers(assignmentId, {
//         mode,
//         studentIds,
//         fileId: bulkFile,
//         force,
//       });
//       setBulkResult({ ...res.data, mode });
//       toast(res.message, res.data.skipped.length ? "info" : "success");
//       setSelected(new Set());
//       await refresh();
//     } catch (err) {
//       toast(errMsg(err, "Bulk action failed"), "error");
//     } finally {
//       setBulkBusy(false);
//     }
//   };

//   const retrySkippedWithForce = async () => {
//     const ids = (bulkResult?.skipped || [])
//       .filter((s) => /submitted/i.test(s.reason))
//       .map((s) => s.studentId);
//     if (!ids.length) return;
//     const ok = await confirm({
//       title: "Force reassign",
//       message: [
//         `${ids.length} learner(s) were skipped because they already submitted.`,
//         "Their submissions will NOT be changed and stay linked to the paper they answered. Reassign anyway?",
//       ],
//       confirmLabel: "Force reassign",
//       danger: true,
//     });
//     if (!ok) return;
//     runBulk(bulkResult.mode, { force: true, ids });
//   };

//   const toggleRow = (id) =>
//     setSelected((s) => {
//       const n = new Set(s);
//       n.has(id) ? n.delete(id) : n.add(id);
//       return n;
//     });

//   const toggleAll = () =>
//     setSelected((s) => {
//       const n = new Set(s);
//       if (allOnPage) rows.forEach((r) => n.delete(r.student._id));
//       else rows.forEach((r) => n.add(r.student._id));
//       return n;
//     });

//   return (
//     <div className="space-y-4">
//       {/* summary + global action */}
//       <div className="flex flex-wrap items-center gap-2 justify-between">
//         <div className="flex flex-wrap gap-2 text-xs">
//           <Badge>{data?.summary?.enrolled ?? "—"} enrolled</Badge>
//           <Badge variant="success">
//             {data?.summary?.assigned ?? "—"} assigned
//           </Badge>
//           <Badge variant={data?.summary?.unassigned ? "warning" : "default"}>
//             {data?.summary?.unassigned ?? "—"} unassigned
//           </Badge>
//         </div>
//         <Button
//           size="sm"
//           variant="outline"
//           disabled={
//             bulkBusy || !activeFiles.length || !data?.summary?.unassigned
//           }
//           onClick={() => runBulk("unassigned", { ids: [] })}
//         >
//           <UserPlus size={14} /> Assign to all unassigned
//         </Button>
//       </div>

//       {!activeFiles.length && (
//         <div className="bg-amber-50 border border-amber-200 text-amber-800 rounded-xl p-3 text-xs flex gap-2">
//           <AlertTriangle size={14} className="flex-shrink-0" />
//           This slot has no active files, so nothing can be assigned. Upload or
//           activate a file in the Files tab.
//         </div>
//       )}

//       {/* filters */}
//       <div className="flex flex-col sm:flex-row gap-2">
//         <div className="flex items-center gap-2 bg-gray-50 border rounded-xl px-3 py-2 flex-1">
//           <Search size={14} className="text-gray-400" />
//           <input
//             value={search}
//             onChange={(e) => setSearch(e.target.value)}
//             placeholder="Search learners…"
//             className="bg-transparent outline-none text-sm flex-1 min-w-0"
//           />
//         </div>
//         <select
//           value={filter}
//           onChange={(e) => {
//             setPage(1);
//             setFilter(e.target.value);
//           }}
//           className="border rounded-xl px-3 py-2 text-sm bg-gray-50"
//         >
//           <option value="all">All learners</option>
//           <option value="assigned">Assigned</option>
//           <option value="unassigned">Unassigned</option>
//         </select>
//         <Button size="sm" variant="ghost" onClick={load} title="Refresh">
//           <RefreshCw size={14} />
//         </Button>
//       </div>

//       {/* bulk bar */}
//       {selected.size > 0 && (
//         <div className="flex flex-wrap items-center gap-2 bg-indigo-50 border border-indigo-100 rounded-xl px-3 py-2 text-sm">
//           <span className="font-medium text-indigo-700">
//             {selected.size} selected
//           </span>
//           <Button
//             size="sm"
//             disabled={bulkBusy || !activeFiles.length}
//             onClick={() => runBulk("random")}
//           >
//             <Shuffle size={13} /> Randomly assign
//           </Button>
//           <select
//             value={bulkFile}
//             onChange={(e) => setBulkFile(e.target.value)}
//             className="border rounded-lg px-2 py-1.5 text-xs bg-white max-w-[200px]"
//           >
//             <option value="">Choose file…</option>
//             {activeFiles.map((f) => (
//               <option key={f._id} value={f._id}>
//                 {f.originalName}
//               </option>
//             ))}
//           </select>
//           <Button
//             size="sm"
//             variant="accent"
//             disabled={bulkBusy || !bulkFile}
//             onClick={() => runBulk("specific")}
//           >
//             Assign file
//           </Button>
//           <Button
//             size="sm"
//             variant="outline"
//             disabled={bulkBusy}
//             onClick={() => runBulk("unassigned")}
//           >
//             Assign unassigned only
//           </Button>
//           <button
//             className="ml-auto text-xs text-indigo-600 hover:underline"
//             onClick={() => setSelected(new Set())}
//           >
//             Clear selection
//           </button>
//           {bulkBusy && (
//             <Loader2 size={14} className="animate-spin text-indigo-500" />
//           )}
//         </div>
//       )}

//       {bulkResult && (
//         <div className="border rounded-xl p-3 text-xs bg-white space-y-1">
//           <div className="flex items-center justify-between">
//             <p className="font-medium text-gray-700">
//               Bulk result: {bulkResult.updated.length} updated ·{" "}
//               {bulkResult.unchanged.length} unchanged ·{" "}
//               {bulkResult.skipped.length} skipped
//             </p>
//             <button onClick={() => setBulkResult(null)}>
//               <X size={12} className="text-gray-400" />
//             </button>
//           </div>
//           {bulkResult.skipped.slice(0, 8).map((s) => (
//             <p key={s.studentId} className="text-amber-700">
//               • {s.name || s.studentId}: {s.reason}
//             </p>
//           ))}
//           {bulkResult.skipped.some((s) => /submitted/i.test(s.reason)) && (
//             <button
//               className="text-red-600 hover:underline font-medium"
//               onClick={retrySkippedWithForce}
//             >
//               Force reassign learners who already submitted…
//             </button>
//           )}
//         </div>
//       )}

//       {/* table */}
//       <div className="border rounded-2xl overflow-hidden">
//         <div className="overflow-x-auto">
//           <table className="w-full text-sm">
//             <thead className="bg-gray-50">
//               <tr className="text-left text-xs font-semibold text-gray-400 uppercase">
//                 <th className="px-3 py-2.5 w-8">
//                   <input
//                     type="checkbox"
//                     checked={allOnPage}
//                     onChange={toggleAll}
//                     aria-label="Select all on page"
//                   />
//                 </th>
//                 <th className="px-3 py-2.5">Learner</th>
//                 <th className="px-3 py-2.5">Assigned paper</th>
//                 <th className="px-3 py-2.5 hidden md:table-cell">Submission</th>
//                 <th className="px-3 py-2.5" />
//               </tr>
//             </thead>
//             <tbody className="divide-y">
//               {loading ? (
//                 <tr>
//                   <td colSpan={5} className="py-10 text-center text-gray-400">
//                     <Loader2 size={16} className="animate-spin inline mr-2" />{" "}
//                     Loading…
//                   </td>
//                 </tr>
//               ) : rows.length === 0 ? (
//                 <tr>
//                   <td colSpan={5} className="py-10 text-center text-gray-400">
//                     No learners match.
//                   </td>
//                 </tr>
//               ) : (
//                 rows.map((r) => {
//                   const a = r.assignment;
//                   const busy = rowBusy === r.student._id;
//                   // Current file must be selectable even if it is inactive/deleted.
//                   const options = [...activeFiles];
//                   if (a && !options.some((f) => f._id === String(a.fileId))) {
//                     options.unshift({
//                       _id: String(a.fileId),
//                       originalName: `${a.fileName} (${a.fileState})`,
//                     });
//                   }
//                   return (
//                     <tr
//                       key={r.student._id}
//                       className={
//                         selected.has(r.student._id) ? "bg-indigo-50/40" : ""
//                       }
//                     >
//                       <td className="px-3 py-2.5">
//                         <input
//                           type="checkbox"
//                           checked={selected.has(r.student._id)}
//                           onChange={() => toggleRow(r.student._id)}
//                           aria-label={`Select ${r.student.name}`}
//                         />
//                       </td>
//                       <td className="px-3 py-2.5">
//                         <p className="font-medium text-gray-800 truncate max-w-[180px]">
//                           {r.student.name}
//                         </p>
//                         <p className="text-xs text-gray-400 truncate max-w-[180px]">
//                           {r.student.email}
//                         </p>
//                       </td>
//                       <td className="px-3 py-2.5">
//                         <div className="flex items-center gap-2">
//                           <select
//                             value={a ? String(a.fileId) : ""}
//                             disabled={busy || !activeFiles.length}
//                             onChange={(e) => changeFile(r, e.target.value)}
//                             className={`border rounded-lg px-2 py-1.5 text-xs bg-white max-w-[200px] ${
//                               a ? "" : "text-amber-700 border-amber-300"
//                             }`}
//                           >
//                             {!a && (
//                               <option value="">Not assigned — choose…</option>
//                             )}
//                             {options.map((f) => (
//                               <option key={f._id} value={f._id}>
//                                 {f.originalName}
//                               </option>
//                             ))}
//                           </select>
//                           {busy && (
//                             <Loader2
//                               size={13}
//                               className="animate-spin text-indigo-500"
//                             />
//                           )}
//                         </div>
//                         {a && (
//                           <p className="text-[11px] text-gray-400 mt-0.5">
//                             {METHOD_LABEL[a.method] || a.method} ·{" "}
//                             {fmtDate(a.assignedAt)}
//                             {a.changes > 0 ? ` · changed ${a.changes}×` : ""}
//                           </p>
//                         )}
//                       </td>
//                       <td className="px-3 py-2.5 hidden md:table-cell">
//                         {r.submission ? (
//                           <Badge variant="primary">
//                             {r.submission.status.replace(/_/g, " ")}
//                           </Badge>
//                         ) : (
//                           <span className="text-xs text-gray-400">
//                             Not submitted
//                           </span>
//                         )}
//                       </td>
//                       <td className="px-3 py-2.5">
//                         <div className="flex justify-end gap-1">
//                           <button
//                             onClick={() => reRandomize(r)}
//                             disabled={busy || !activeFiles.length}
//                             className="p-1.5 rounded-lg hover:bg-indigo-50 disabled:opacity-40"
//                             title={
//                               a
//                                 ? "Re-randomize (pick a different file)"
//                                 : "Assign a random file"
//                             }
//                           >
//                             <Shuffle size={14} className="text-indigo-600" />
//                           </button>
//                           <button
//                             onClick={() => setHistoryFor(r.student)}
//                             className="p-1.5 rounded-lg hover:bg-gray-100"
//                             title="Assignment history"
//                           >
//                             <History size={14} className="text-gray-500" />
//                           </button>
//                         </div>
//                       </td>
//                     </tr>
//                   );
//                 })
//               )}
//             </tbody>
//           </table>
//         </div>
//       </div>

//       {data && data.totalPages > 1 && (
//         <div className="flex items-center justify-between text-xs text-gray-500">
//           <span>
//             Page {data.page} of {data.totalPages} · {data.total} learners
//           </span>
//           <div className="flex gap-2">
//             <Button
//               size="sm"
//               variant="outline"
//               disabled={page <= 1}
//               onClick={() => setPage((p) => p - 1)}
//             >
//               Previous
//             </Button>
//             <Button
//               size="sm"
//               variant="outline"
//               disabled={page >= data.totalPages}
//               onClick={() => setPage((p) => p + 1)}
//             >
//               Next
//             </Button>
//           </div>
//         </div>
//       )}

//       <PaperHistoryModal
//         open={!!historyFor}
//         onClose={() => setHistoryFor(null)}
//         assignmentId={assignmentId}
//         student={historyFor}
//       />
//     </div>
//   );
// }

// /* ─────────────────────────────────────────────────────────
//    Modal shell
// ───────────────────────────────────────────────────────── */

// /**
//  * Manage the PDF variants of one assessment/assignment slot and which
//  * learner has which variant.
//  *
//  * Props: open, onClose, assignmentId, title, initialTab ("files" | "learners"),
//  *        canManageLearners (admins only — tutors get the Files tab),
//  *        onChanged (called after any change so the parent can refresh counts)
//  */
// export default function PaperVariantsModal({
//   open,
//   onClose,
//   assignmentId,
//   title,
//   initialTab = "files",
//   canManageLearners = true,
//   onChanged,
// }) {
//   const [tab, setTab] = useState(initialTab);
//   const [data, setData] = useState(null);
//   const [loading, setLoading] = useState(false);
//   const [loadError, setLoadError] = useState("");
//   const { toasts, push: toast, dismiss } = useToasts();
//   const { confirm, dialog } = useConfirm();

//   const reload = useCallback(async () => {
//     if (!assignmentId) return;
//     try {
//       setLoadError("");
//       setData(await getSlotFiles(assignmentId));
//     } catch (err) {
//       setLoadError(errMsg(err, "Failed to load paper files"));
//     }
//   }, [assignmentId]);

//   useEffect(() => {
//     if (!open) return;
//     setTab(initialTab);
//     setLoading(true);
//     reload().finally(() => setLoading(false));
//   }, [open, initialTab, reload]);

//   const slot = data?.slot;

//   return (
//     <>
//       <Modal
//         open={open}
//         onClose={onClose}
//         title={`Paper variants — ${title || slot?.title || ""}`}
//         size="xl"
//       >
//         {slot && (
//           <p className="text-xs text-gray-400 -mt-2 mb-4">
//             {KIND_LABEL[slot.kind]} · each learner sees only the one file
//             assigned to them.
//           </p>
//         )}

//         <div className="flex gap-1 border-b border-gray-100 mb-5">
//           {[
//             { key: "files", label: "Files", icon: Files },
//             ...(canManageLearners
//               ? [{ key: "learners", label: "Learners", icon: Users }]
//               : []),
//           ].map((t) => {
//             const Icon = t.icon;
//             return (
//               <button
//                 key={t.key}
//                 onClick={() => setTab(t.key)}
//                 className={`flex items-center gap-1.5 px-4 py-2 text-sm font-medium border-b-2 -mb-px transition ${
//                   tab === t.key
//                     ? "border-indigo-600 text-indigo-600"
//                     : "border-transparent text-gray-500 hover:text-gray-700"
//                 }`}
//               >
//                 <Icon size={14} /> {t.label}
//               </button>
//             );
//           })}
//         </div>

//         {loading ? (
//           <div className="py-12 text-center text-gray-400 text-sm">
//             <Loader2 size={18} className="animate-spin inline mr-2" /> Loading…
//           </div>
//         ) : loadError ? (
//           <div className="py-8 text-center">
//             <p className="text-sm text-red-600">{loadError}</p>
//             <Button
//               size="sm"
//               variant="outline"
//               className="mt-3"
//               onClick={reload}
//             >
//               Retry
//             </Button>
//           </div>
//         ) : tab === "files" ? (
//           <FilesTab
//             assignmentId={assignmentId}
//             data={data}
//             reload={reload}
//             toast={toast}
//             confirm={confirm}
//             onChanged={onChanged}
//             canManageLearners={canManageLearners}
//           />
//         ) : (
//           <LearnersTab
//             assignmentId={assignmentId}
//             toast={toast}
//             confirm={confirm}
//             onChanged={() => {
//               reload();
//               onChanged?.();
//             }}
//           />
//         )}
//       </Modal>
//       {dialog}
//       <Toasts toasts={toasts} onDismiss={dismiss} />
//     </>
//   );
// }








import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Upload,
  FileText,
  Trash2,
  ExternalLink,
  Loader2,
  Shuffle,
  History,
  Users,
  Files,
  AlertTriangle,
  CheckCircle,
  X,
  Search,
  UserPlus,
  RefreshCw,
  KeyRound,
} from "lucide-react";
import AnswerKeyModal from "./AnswerKeyModal";
import { Modal, Button, Badge } from "../ui";
import {
  getSlotFiles,
  uploadSlotFiles,
  setSlotFileActive,
  deleteSlotFile,
  getSlotLearners,
  assignPaper,
  rerandomizePaper,
  bulkAssignPapers,
} from "../../services/paperAssignmentService";
import {
  formatBytes,
  fmtDate,
  errMsg,
  KIND_LABEL,
  METHOD_LABEL,
  FileStateBadge,
  useToasts,
  Toasts,
  useConfirm,
  withForceConfirm,
  PaperHistoryModal,
} from "./paperUi";

/* ─────────────────────────────────────────────────────────
   Client-side validation (mirrors the server; limits come from the API)
───────────────────────────────────────────────────────── */

const isPdf = (f) =>
  f &&
  /\.pdf$/i.test(f.name || "") &&
  (f.type === "application/pdf" || f.type === "");

export function validatePaperFiles(
  fileList,
  { maxFileMb = 4, remaining = 10 } = {},
) {
  const accepted = [];
  const errors = [];
  for (const f of Array.from(fileList || [])) {
    if (!isPdf(f)) errors.push(`"${f.name}" is not a PDF.`);
    else if (f.size > maxFileMb * 1024 * 1024)
      errors.push(`"${f.name}" is larger than ${maxFileMb} MB.`);
    else if (f.size === 0) errors.push(`"${f.name}" is empty.`);
    else accepted.push(f);
  }
  if (accepted.length > remaining) {
    errors.push(
      remaining > 0
        ? `Only ${remaining} more file(s) can be added to this slot — ${accepted.length - remaining} not queued.`
        : "This slot already has the maximum number of files.",
    );
    accepted.length = Math.max(remaining, 0);
  }
  return { accepted, errors };
}

/* ─────────────────────────────────────────────────────────
   Drop zone
───────────────────────────────────────────────────────── */

export function PdfDropZone({ onFiles, disabled, hint }) {
  const ref = useRef(null);
  const [over, setOver] = useState(false);
  return (
    <div
      onClick={() => !disabled && ref.current?.click()}
      onDragOver={(e) => {
        e.preventDefault();
        if (!disabled) setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        if (!disabled) onFiles(e.dataTransfer.files);
      }}
      className={`border-2 border-dashed rounded-2xl p-5 text-center transition ${
        disabled
          ? "opacity-50 cursor-not-allowed border-gray-200"
          : over
            ? "border-indigo-500 bg-indigo-50 cursor-copy"
            : "border-gray-200 hover:border-indigo-400 hover:bg-indigo-50/40 cursor-pointer"
      }`}
    >
      <Upload size={22} className="mx-auto text-indigo-400 mb-2" />
      <p className="text-sm font-medium text-gray-700">
        Drag & drop PDFs here, or click to choose
      </p>
      {hint && <p className="text-xs text-gray-400 mt-1">{hint}</p>}
      <input
        ref={ref}
        type="file"
        accept="application/pdf,.pdf"
        multiple
        className="hidden"
        onChange={(e) => {
          onFiles(e.target.files);
          e.target.value = "";
        }}
      />
    </div>
  );
}

/* ─────────────────────────────────────────────────────────
   Files tab
───────────────────────────────────────────────────────── */

function FilesTab({ assignmentId, data, reload, toast, confirm, onChanged, canManageLearners }) {
  // Variant whose Answer Key modal is open (replaces the old multi-tab grading panel).
  const [keyFileId, setKeyFileId] = useState(null);
  const [queue, setQueue] = useState([]); // { id, file, progress, status, error }
  const [busy, setBusy] = useState(false);
  const [rowBusy, setRowBusy] = useState(null);
  const [errors, setErrors] = useState([]);

  const limits = data?.limits || { maxFiles: 10, maxFileMb: 4 };
  const nonDeleted = (data?.files || []).filter((f) => !f.isDeleted).length;
  const pendingCount = queue.filter(
    (q) => q.status !== "done" && q.status !== "error",
  ).length;
  const remaining = Math.max(limits.maxFiles - nonDeleted - pendingCount, 0);

  const addFiles = (list) => {
    const { accepted, errors: errs } = validatePaperFiles(list, {
      maxFileMb: limits.maxFileMb,
      remaining,
    });
    setErrors(errs);
    if (accepted.length) {
      setQueue((q) => [
        ...q.filter((x) => x.status !== "done"),
        ...accepted.map((file) => ({
          id: `${file.name}-${file.size}-${Math.random()}`,
          file,
          progress: 0,
          status: "queued",
          error: "",
        })),
      ]);
    }
  };

  // One request per file: per-file progress, and a failure only affects that
  // file (the server rolls back its own partial upload).
  const startUpload = async () => {
    setBusy(true);
    let ok = 0;
    let failed = 0;
    for (const item of queue) {
      if (item.status === "done") continue;
      setQueue((q) =>
        q.map((x) =>
          x.id === item.id
            ? { ...x, status: "uploading", progress: 0, error: "" }
            : x,
        ),
      );
      try {
        await uploadSlotFiles(assignmentId, [item.file], {
          onProgress: (p) =>
            setQueue((q) =>
              q.map((x) => (x.id === item.id ? { ...x, progress: p } : x)),
            ),
        });
        ok += 1;
        setQueue((q) =>
          q.map((x) =>
            x.id === item.id ? { ...x, status: "done", progress: 100 } : x,
          ),
        );
      } catch (err) {
        failed += 1;
        setQueue((q) =>
          q.map((x) =>
            x.id === item.id
              ? { ...x, status: "error", error: errMsg(err, "Upload failed") }
              : x,
          ),
        );
      }
    }
    setBusy(false);
    await reload();
    onChanged?.();
    if (ok) toast(`${ok} file(s) uploaded`, "success");
    if (failed)
      toast(`${failed} file(s) failed — see the list for details`, "error");
    if (!failed)
      setTimeout(
        () => setQueue((q) => q.filter((x) => x.status !== "done")),
        1500,
      );
  };

  const toggleActive = async (f) => {
    setRowBusy(f._id);
    try {
      const res = await setSlotFileActive(assignmentId, f._id, !f.isActive);
      toast(
        res.message || "File updated",
        res.data?.warning ? "info" : "success",
      );
      await reload();
      onChanged?.();
    } catch (err) {
      toast(errMsg(err, "Failed to update file"), "error");
    } finally {
      setRowBusy(null);
    }
  };

  const remove = async (f) => {
    const msg =
      f.assignedCount > 0
        ? [
            `${f.assignedCount} learner(s) currently have "${f.originalName}" assigned.`,
            "It will be hidden from new assignments (soft delete) and KEPT for those learners, so nobody loses access.",
          ]
        : [
            `Permanently delete "${f.originalName}"? No learner has it assigned.`,
          ];
    const ok = await confirm({
      title: "Delete paper file",
      message: msg,
      confirmLabel:
        f.assignedCount > 0 ? "Hide from new assignments" : "Delete file",
      danger: true,
    });
    if (!ok) return;
    setRowBusy(f._id);
    try {
      const res = await deleteSlotFile(assignmentId, f._id);
      toast(res.message || "File deleted", "success");
      await reload();
      onChanged?.();
    } catch (err) {
      toast(errMsg(err, "Failed to delete file"), "error");
    } finally {
      setRowBusy(null);
    }
  };

  const files = data?.files || [];
  // Single-file assignment: the one file goes to every learner; the Active
  // switch and the answer-key rule only matter once there are 2+ variants.
  const singleFile = !!data?.singleFile;

  return (
    <div className="space-y-5">
      {singleFile && nonDeleted === 1 && (
        <p className="text-xs text-indigo-800 bg-indigo-50/60 border border-indigo-100 rounded-xl px-3 py-2">
          Single paper file: it is given to every enrolled learner automatically. The answer key and AI prompt are optional — without them,
          submissions are marked “Pending manual review”. The Active switch is only used once you upload more variants.
        </p>
      )}
      {data?.stats?.unreadyActive > 0 && (
        <p className="text-xs text-red-700 bg-red-50 border border-red-100 rounded-xl px-3 py-2">
          Some active papers have no answer key. They are excluded from random assignment until a key is saved.
        </p>
      )}
      {canManageLearners && keyFileId && (
        <AnswerKeyModal
          open
          assignmentId={assignmentId}
          file={(data?.files || []).find((f) => f._id === keyFileId) || { _id: keyFileId }}
          toast={toast}
          onClose={() => setKeyFileId(null)}
          onSaved={() => {
            reload();
            onChanged?.();
          }}
        />
      )}
      <div className="flex flex-wrap gap-2 text-xs">
        <Badge variant="primary">
          {nonDeleted} / {limits.maxFiles} files
        </Badge>
        <Badge variant="success">{data?.stats?.active ?? 0} active</Badge>
        <Badge>{data?.stats?.assignedLearners ?? 0} learners assigned</Badge>
        <Badge>
          Strategy:{" "}
          {limits.strategy === "balanced-random" ? "balanced random" : "random"}
        </Badge>
      </div>

      <PdfDropZone
        onFiles={addFiles}
        disabled={busy || remaining === 0}
        hint={`PDF only · max ${limits.maxFileMb} MB each · ${remaining} more allowed`}
      />

      {errors.length > 0 && (
        <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl p-3 text-xs space-y-1">
          {errors.map((e, i) => (
            <p key={i} className="flex items-start gap-1.5">
              <AlertTriangle size={12} className="mt-0.5 flex-shrink-0" /> {e}
            </p>
          ))}
        </div>
      )}

      {queue.length > 0 && (
        <div className="border rounded-2xl divide-y">
          {queue.map((q) => (
            <div
              key={q.id}
              className="px-4 py-2.5 flex items-center gap-3 text-sm"
            >
              <FileText size={16} className="text-gray-400 flex-shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="truncate text-gray-700">{q.file.name}</p>
                {q.status === "uploading" && (
                  <div className="h-1.5 bg-gray-100 rounded-full mt-1 overflow-hidden">
                    <div
                      className="h-full bg-indigo-500 transition-all"
                      style={{ width: `${q.progress}%` }}
                    />
                  </div>
                )}
                {q.error && (
                  <p className="text-xs text-red-600 mt-0.5">{q.error}</p>
                )}
              </div>
              <span className="text-xs text-gray-400 w-16 text-right">
                {formatBytes(q.file.size)}
              </span>
              {q.status === "done" ? (
                <CheckCircle size={16} className="text-emerald-500" />
              ) : q.status === "uploading" ? (
                <Loader2 size={16} className="animate-spin text-indigo-500" />
              ) : (
                <button
                  disabled={busy}
                  onClick={() =>
                    setQueue((list) => list.filter((x) => x.id !== q.id))
                  }
                  className="p-1 rounded hover:bg-gray-100"
                  title="Remove from queue"
                >
                  <X size={14} className="text-gray-400" />
                </button>
              )}
            </div>
          ))}
          <div className="px-4 py-2.5 flex justify-end gap-2 bg-gray-50 rounded-b-2xl">
            <Button
              size="sm"
              variant="secondary"
              disabled={busy}
              onClick={() => setQueue([])}
            >
              Clear
            </Button>
            <Button
              size="sm"
              loading={busy}
              onClick={startUpload}
              disabled={busy || !pendingCount}
            >
              <Upload size={14} /> Upload {pendingCount || ""} file
              {pendingCount === 1 ? "" : "s"}
            </Button>
          </div>
        </div>
      )}

      {files.length === 0 ? (
        <p className="text-sm text-gray-400 text-center py-6">
          No paper files yet. Upload one or more PDF variants above.
        </p>
      ) : (
        <div className="border rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-50">
                <tr className="text-left text-xs font-semibold text-gray-400 uppercase">
                  <th className="px-4 py-2.5">File</th>
                  <th className="px-4 py-2.5 hidden sm:table-cell">Uploaded</th>
                  <th className="px-4 py-2.5 hidden md:table-cell">Size</th>
                  <th className="px-4 py-2.5">Learners</th>
                  <th className="px-4 py-2.5">Active</th>
                  <th className="px-4 py-2.5" />
                </tr>
              </thead>
              <tbody className="divide-y">
                {files.map((f) => (
                  <tr
                    key={f._id}
                    className={f.isDeleted ? "bg-gray-50/70 text-gray-400" : ""}
                  >
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-2 min-w-0">
                        <FileText
                          size={15}
                          className="text-gray-400 flex-shrink-0"
                        />
                        <span
                          className="truncate max-w-[220px]"
                          title={f.originalName}
                        >
                          {f.originalName}
                        </span>
                        {(f.isLegacy || (singleFile && !f.isDeleted)) && <Badge variant="accent">Original</Badge>}
                        {!f.isDeleted && !singleFile && (
                          <Badge variant={(f.hasAnswerKey ?? f.gradingStatus === "ready") ? "success" : "warning"}>
                            {(f.hasAnswerKey ?? f.gradingStatus === "ready") ? "Key ✓" : "No key"}
                          </Badge>
                        )}
                        {!f.isDeleted && singleFile && (
                          <Badge variant={f.gradingMode === "manual" ? "warning" : "primary"}>
                            {f.gradingMode === "manual" ? "Manual review" : "AI grading"}
                          </Badge>
                        )}
                        {f.isDeleted && <FileStateBadge state="deleted" />}
                        {canManageLearners && !f.isDeleted && (
                          <button
                            type="button"
                            className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-800 whitespace-nowrap"
                            onClick={() => setKeyFileId(f._id)}
                          >
                            <KeyRound size={12} /> Answer Key
                          </button>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 hidden sm:table-cell text-gray-500">
                      {fmtDate(f.uploadedAt)}
                    </td>
                    <td className="px-4 py-2.5 hidden md:table-cell text-gray-500">
                      {formatBytes(f.size)}
                    </td>
                    <td className="px-4 py-2.5">
                      <span className="inline-flex items-center gap-1 text-gray-600">
                        <Users size={12} /> {f.assignedCount}
                      </span>
                    </td>
                    <td className="px-4 py-2.5">
                      {f.isDeleted ? (
                        <span className="text-xs">—</span>
                      ) : singleFile ? (
                        <span className="text-xs text-emerald-700 whitespace-nowrap" title="Single-file assignment: every learner gets this file">
                          All learners
                        </span>
                      ) : (
                        <button
                          role="switch"
                          aria-checked={f.isActive}
                          disabled={rowBusy === f._id || (!f.isActive && !(f.hasAnswerKey ?? f.gradingStatus === "ready"))}
                          onClick={() => toggleActive(f)}
                          title={
                            f.isActive
                              ? "Active — used for new assignments"
                              : !(f.hasAnswerKey ?? f.gradingStatus === "ready") ? "Add an answer key before activating this paper" : "Inactive — excluded from new assignments"
                          }
                          className={`relative inline-flex h-5 w-9 items-center rounded-full transition ${
                            f.isActive ? "bg-emerald-500" : "bg-gray-300"
                          }`}
                        >
                          <span
                            className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition ${
                              f.isActive ? "translate-x-4" : "translate-x-0.5"
                            }`}
                          />
                        </button>
                      )}
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex justify-end gap-1">
                        <a
                          href={f.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="p-1.5 rounded-lg hover:bg-indigo-50"
                          title="Preview / download"
                        >
                          <ExternalLink size={14} className="text-indigo-600" />
                        </a>
                        {!f.isDeleted && (
                          <button
                            onClick={() => remove(f)}
                            disabled={rowBusy === f._id}
                            className="p-1.5 rounded-lg hover:bg-red-50"
                            title="Delete"
                          >
                            {rowBusy === f._id ? (
                              <Loader2
                                size={14}
                                className="animate-spin text-red-500"
                              />
                            ) : (
                              <Trash2 size={14} className="text-red-500" />
                            )}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      <p className="text-xs text-gray-400">
        Deactivated or deleted files are only excluded from future random picks.
        Learners who already have them keep access.
      </p>
    </div>
  );
}

/* ─────────────────────────────────────────────────────────
   Learners tab
───────────────────────────────────────────────────────── */

function LearnersTab({ assignmentId, toast, confirm, onChanged }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState(new Set());
  const [rowBusy, setRowBusy] = useState(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkFile, setBulkFile] = useState("");
  const [bulkResult, setBulkResult] = useState(null);
  const [historyFor, setHistoryFor] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(
        await getSlotLearners(assignmentId, {
          search: query,
          filter,
          page,
          limit: 25,
        }),
      );
    } catch (err) {
      toast(errMsg(err, "Failed to load learners"), "error");
    } finally {
      setLoading(false);
    }
  }, [assignmentId, query, filter, page, toast]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const t = setTimeout(() => {
      setPage(1);
      setQuery(search.trim());
    }, 350);
    return () => clearTimeout(t);
  }, [search]);

  const activeFiles = useMemo(
    () => (data?.files || []).filter((f) => f.state === "active"),
    [data],
  );
  const rows = data?.learners || [];
  const allOnPage =
    rows.length > 0 && rows.every((r) => selected.has(r.student._id));

  const refresh = async () => {
    await load();
    onChanged?.();
  };

  const changeFile = async (row, fileId) => {
    if (!fileId || fileId === String(row.assignment?.fileId || "")) return;
    setRowBusy(row.student._id);
    try {
      const res = await withForceConfirm(
        (force) =>
          assignPaper(assignmentId, {
            studentId: row.student._id,
            fileId,
            force,
          }),
        confirm,
        row.student.name,
      );
      if (res) {
        toast(res.message || "Paper assigned", "success");
        await refresh();
      }
    } catch (err) {
      toast(errMsg(err, "Failed to assign paper"), "error");
    } finally {
      setRowBusy(null);
    }
  };

  const reRandomize = async (row) => {
    setRowBusy(row.student._id);
    try {
      const res = await withForceConfirm(
        (force) =>
          rerandomizePaper(assignmentId, { studentId: row.student._id, force }),
        confirm,
        row.student.name,
      );
      if (res) {
        toast(
          res.message || "New random paper assigned",
          res.data?.changed ? "success" : "info",
        );
        await refresh();
      }
    } catch (err) {
      toast(errMsg(err, "Failed to re-randomize"), "error");
    } finally {
      setRowBusy(null);
    }
  };

  const runBulk = async (mode, { force = false, ids } = {}) => {
    const studentIds = ids || [...selected];
    if (mode === "specific" && !bulkFile) {
      toast("Choose the file to assign first", "error");
      return;
    }
    if (mode !== "unassigned" || studentIds.length === 0) {
      const label =
        mode === "random"
          ? `Randomly (re)assign a paper to ${studentIds.length} learner(s)? Learners who already have a paper get a different one where possible.`
          : mode === "specific"
            ? `Assign "${activeFiles.find((f) => f._id === bulkFile)?.originalName}" to ${studentIds.length} learner(s)?`
            : "Randomly assign a paper to EVERY enrolled learner who has none yet? Existing assignments are not changed.";
      if (!force) {
        const ok = await confirm({
          title: "Bulk assign",
          message: label,
          confirmLabel: "Continue",
        });
        if (!ok) return;
      }
    }
    setBulkBusy(true);
    setBulkResult(null);
    try {
      const res = await bulkAssignPapers(assignmentId, {
        mode,
        studentIds,
        fileId: bulkFile,
        force,
      });
      setBulkResult({ ...res.data, mode });
      toast(res.message, res.data.skipped.length ? "info" : "success");
      setSelected(new Set());
      await refresh();
    } catch (err) {
      toast(errMsg(err, "Bulk action failed"), "error");
    } finally {
      setBulkBusy(false);
    }
  };

  const retrySkippedWithForce = async () => {
    const ids = (bulkResult?.skipped || [])
      .filter((s) => /submitted/i.test(s.reason))
      .map((s) => s.studentId);
    if (!ids.length) return;
    const ok = await confirm({
      title: "Force reassign",
      message: [
        `${ids.length} learner(s) were skipped because they already submitted.`,
        "Their submissions will NOT be changed and stay linked to the paper they answered. Reassign anyway?",
      ],
      confirmLabel: "Force reassign",
      danger: true,
    });
    if (!ok) return;
    runBulk(bulkResult.mode, { force: true, ids });
  };

  const toggleRow = (id) =>
    setSelected((s) => {
      const n = new Set(s);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });

  const toggleAll = () =>
    setSelected((s) => {
      const n = new Set(s);
      if (allOnPage) rows.forEach((r) => n.delete(r.student._id));
      else rows.forEach((r) => n.add(r.student._id));
      return n;
    });

  return (
    <div className="space-y-4">
      {/* summary + global action */}
      <div className="flex flex-wrap items-center gap-2 justify-between">
        <div className="flex flex-wrap gap-2 text-xs">
          <Badge>{data?.summary?.enrolled ?? "—"} enrolled</Badge>
          <Badge variant="success">
            {data?.summary?.assigned ?? "—"} assigned
          </Badge>
          <Badge variant={data?.summary?.unassigned ? "warning" : "default"}>
            {data?.summary?.unassigned ?? "—"} unassigned
          </Badge>
        </div>
        <Button
          size="sm"
          variant="outline"
          disabled={
            bulkBusy || !activeFiles.length || !data?.summary?.unassigned
          }
          onClick={() => runBulk("unassigned", { ids: [] })}
        >
          <UserPlus size={14} /> Assign to all unassigned
        </Button>
      </div>

      {!activeFiles.length && (
        <div className="bg-amber-50 border border-amber-200 text-amber-800 rounded-xl p-3 text-xs flex gap-2">
          <AlertTriangle size={14} className="flex-shrink-0" />
          This slot has no active files, so nothing can be assigned. Upload or
          activate a file in the Files tab.
        </div>
      )}

      {/* filters */}
      <div className="flex flex-col sm:flex-row gap-2">
        <div className="flex items-center gap-2 bg-gray-50 border rounded-xl px-3 py-2 flex-1">
          <Search size={14} className="text-gray-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search learners…"
            className="bg-transparent outline-none text-sm flex-1 min-w-0"
          />
        </div>
        <select
          value={filter}
          onChange={(e) => {
            setPage(1);
            setFilter(e.target.value);
          }}
          className="border rounded-xl px-3 py-2 text-sm bg-gray-50"
        >
          <option value="all">All learners</option>
          <option value="assigned">Assigned</option>
          <option value="unassigned">Unassigned</option>
        </select>
        <Button size="sm" variant="ghost" onClick={load} title="Refresh">
          <RefreshCw size={14} />
        </Button>
      </div>

      {/* bulk bar */}
      {selected.size > 0 && (
        <div className="flex flex-wrap items-center gap-2 bg-indigo-50 border border-indigo-100 rounded-xl px-3 py-2 text-sm">
          <span className="font-medium text-indigo-700">
            {selected.size} selected
          </span>
          <Button
            size="sm"
            disabled={bulkBusy || !activeFiles.length}
            onClick={() => runBulk("random")}
          >
            <Shuffle size={13} /> Randomly assign
          </Button>
          <select
            value={bulkFile}
            onChange={(e) => setBulkFile(e.target.value)}
            className="border rounded-lg px-2 py-1.5 text-xs bg-white max-w-[200px]"
          >
            <option value="">Choose file…</option>
            {activeFiles.map((f) => (
              <option key={f._id} value={f._id}>
                {f.originalName}
              </option>
            ))}
          </select>
          <Button
            size="sm"
            variant="accent"
            disabled={bulkBusy || !bulkFile}
            onClick={() => runBulk("specific")}
          >
            Assign file
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={bulkBusy}
            onClick={() => runBulk("unassigned")}
          >
            Assign unassigned only
          </Button>
          <button
            className="ml-auto text-xs text-indigo-600 hover:underline"
            onClick={() => setSelected(new Set())}
          >
            Clear selection
          </button>
          {bulkBusy && (
            <Loader2 size={14} className="animate-spin text-indigo-500" />
          )}
        </div>
      )}

      {bulkResult && (
        <div className="border rounded-xl p-3 text-xs bg-white space-y-1">
          <div className="flex items-center justify-between">
            <p className="font-medium text-gray-700">
              Bulk result: {bulkResult.updated.length} updated ·{" "}
              {bulkResult.unchanged.length} unchanged ·{" "}
              {bulkResult.skipped.length} skipped
            </p>
            <button onClick={() => setBulkResult(null)}>
              <X size={12} className="text-gray-400" />
            </button>
          </div>
          {bulkResult.skipped.slice(0, 8).map((s) => (
            <p key={s.studentId} className="text-amber-700">
              • {s.name || s.studentId}: {s.reason}
            </p>
          ))}
          {bulkResult.skipped.some((s) => /submitted/i.test(s.reason)) && (
            <button
              className="text-red-600 hover:underline font-medium"
              onClick={retrySkippedWithForce}
            >
              Force reassign learners who already submitted…
            </button>
          )}
        </div>
      )}

      {/* table */}
      <div className="border rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50">
              <tr className="text-left text-xs font-semibold text-gray-400 uppercase">
                <th className="px-3 py-2.5 w-8">
                  <input
                    type="checkbox"
                    checked={allOnPage}
                    onChange={toggleAll}
                    aria-label="Select all on page"
                  />
                </th>
                <th className="px-3 py-2.5">Learner</th>
                <th className="px-3 py-2.5">Assigned paper</th>
                <th className="px-3 py-2.5 hidden md:table-cell">Submission</th>
                <th className="px-3 py-2.5" />
              </tr>
            </thead>
            <tbody className="divide-y">
              {loading ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-gray-400">
                    <Loader2 size={16} className="animate-spin inline mr-2" />{" "}
                    Loading…
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-gray-400">
                    No learners match.
                  </td>
                </tr>
              ) : (
                rows.map((r) => {
                  const a = r.assignment;
                  const busy = rowBusy === r.student._id;
                  // Current file must be selectable even if it is inactive/deleted.
                  const options = [...activeFiles];
                  if (a && !options.some((f) => f._id === String(a.fileId))) {
                    options.unshift({
                      _id: String(a.fileId),
                      originalName: `${a.fileName} (${a.fileState})`,
                    });
                  }
                  return (
                    <tr
                      key={r.student._id}
                      className={
                        selected.has(r.student._id) ? "bg-indigo-50/40" : ""
                      }
                    >
                      <td className="px-3 py-2.5">
                        <input
                          type="checkbox"
                          checked={selected.has(r.student._id)}
                          onChange={() => toggleRow(r.student._id)}
                          aria-label={`Select ${r.student.name}`}
                        />
                      </td>
                      <td className="px-3 py-2.5">
                        <p className="font-medium text-gray-800 truncate max-w-[180px]">
                          {r.student.name}
                        </p>
                        <p className="text-xs text-gray-400 truncate max-w-[180px]">
                          {r.student.email}
                        </p>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-2">
                          <select
                            value={a ? String(a.fileId) : ""}
                            disabled={busy || !activeFiles.length}
                            onChange={(e) => changeFile(r, e.target.value)}
                            className={`border rounded-lg px-2 py-1.5 text-xs bg-white max-w-[200px] ${
                              a ? "" : "text-amber-700 border-amber-300"
                            }`}
                          >
                            {!a && (
                              <option value="">Not assigned — choose…</option>
                            )}
                            {options.map((f) => (
                              <option key={f._id} value={f._id}>
                                {f.originalName}
                              </option>
                            ))}
                          </select>
                          {busy && (
                            <Loader2
                              size={13}
                              className="animate-spin text-indigo-500"
                            />
                          )}
                        </div>
                        {a && (
                          <p className="text-[11px] text-gray-400 mt-0.5">
                            {METHOD_LABEL[a.method] || a.method} ·{" "}
                            {fmtDate(a.assignedAt)}
                            {a.changes > 0 ? ` · changed ${a.changes}×` : ""}
                          </p>
                        )}
                      </td>
                      <td className="px-3 py-2.5 hidden md:table-cell">
                        {r.submission ? (
                          <Badge variant="primary">
                            {r.submission.status.replace(/_/g, " ")}
                          </Badge>
                        ) : (
                          <span className="text-xs text-gray-400">
                            Not submitted
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex justify-end gap-1">
                          <button
                            onClick={() => reRandomize(r)}
                            disabled={busy || !activeFiles.length}
                            className="p-1.5 rounded-lg hover:bg-indigo-50 disabled:opacity-40"
                            title={
                              a
                                ? "Re-randomize (pick a different file)"
                                : "Assign a random file"
                            }
                          >
                            <Shuffle size={14} className="text-indigo-600" />
                          </button>
                          <button
                            onClick={() => setHistoryFor(r.student)}
                            className="p-1.5 rounded-lg hover:bg-gray-100"
                            title="Assignment history"
                          >
                            <History size={14} className="text-gray-500" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {data && data.totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-gray-500">
          <span>
            Page {data.page} of {data.totalPages} · {data.total} learners
          </span>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
            >
              Previous
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={page >= data.totalPages}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      )}

      <PaperHistoryModal
        open={!!historyFor}
        onClose={() => setHistoryFor(null)}
        assignmentId={assignmentId}
        student={historyFor}
      />
    </div>
  );
}

/* ─────────────────────────────────────────────────────────
   Modal shell
───────────────────────────────────────────────────────── */

/**
 * Manage the PDF variants of one assessment/assignment slot and which
 * learner has which variant.
 *
 * Props: open, onClose, assignmentId, title, initialTab ("files" | "learners"),
 *        canManageLearners (admins only — tutors get the Files tab),
 *        onChanged (called after any change so the parent can refresh counts)
 */
export default function PaperVariantsModal({
  open,
  onClose,
  assignmentId,
  title,
  initialTab = "files",
  canManageLearners = true,
  onChanged,
}) {
  const [tab, setTab] = useState(initialTab);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");
  const { toasts, push: toast, dismiss } = useToasts();
  const { confirm, dialog } = useConfirm();

  const reload = useCallback(async () => {
    if (!assignmentId) return;
    try {
      setLoadError("");
      setData(await getSlotFiles(assignmentId));
    } catch (err) {
      setLoadError(errMsg(err, "Failed to load paper files"));
    }
  }, [assignmentId]);

  useEffect(() => {
    if (!open) return;
    setTab(initialTab);
    setLoading(true);
    reload().finally(() => setLoading(false));
  }, [open, initialTab, reload]);

  const slot = data?.slot;

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title={`Paper variants — ${title || slot?.title || ""}`}
        size="xl"
      >
        {slot && (
          <p className="text-xs text-gray-400 -mt-2 mb-4">
            {KIND_LABEL[slot.kind]} · each learner sees only the one file
            assigned to them.
          </p>
        )}

        <div className="flex gap-1 border-b border-gray-100 mb-5">
          {[
            { key: "files", label: "Files", icon: Files },
            ...(canManageLearners
              ? [{ key: "learners", label: "Learners", icon: Users }]
              : []),
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.key}
                onClick={() => setTab(t.key)}
                className={`flex items-center gap-1.5 px-4 py-2 text-sm font-medium border-b-2 -mb-px transition ${
                  tab === t.key
                    ? "border-indigo-600 text-indigo-600"
                    : "border-transparent text-gray-500 hover:text-gray-700"
                }`}
              >
                <Icon size={14} /> {t.label}
              </button>
            );
          })}
        </div>

        {loading ? (
          <div className="py-12 text-center text-gray-400 text-sm">
            <Loader2 size={18} className="animate-spin inline mr-2" /> Loading…
          </div>
        ) : loadError ? (
          <div className="py-8 text-center">
            <p className="text-sm text-red-600">{loadError}</p>
            <Button
              size="sm"
              variant="outline"
              className="mt-3"
              onClick={reload}
            >
              Retry
            </Button>
          </div>
        ) : tab === "files" ? (
          <FilesTab
            assignmentId={assignmentId}
            data={data}
            reload={reload}
            toast={toast}
            confirm={confirm}
            onChanged={onChanged}
            canManageLearners={canManageLearners}
          />
        ) : (
          <LearnersTab
            assignmentId={assignmentId}
            toast={toast}
            confirm={confirm}
            onChanged={() => {
              reload();
              onChanged?.();
            }}
          />
        )}
      </Modal>
      {dialog}
      <Toasts toasts={toasts} onDismiss={dismiss} />
    </>
  );
}
