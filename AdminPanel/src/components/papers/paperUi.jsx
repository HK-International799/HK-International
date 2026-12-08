// import { useCallback, useEffect, useRef, useState } from "react";
// import { createPortal } from "react-dom";
// import {
//   CheckCircle,
//   AlertTriangle,
//   Info,
//   X,
//   History,
//   Loader2,
// } from "lucide-react";
// import { Modal, Button, Badge } from "../ui";
// import { getPaperHistory } from "../../services/paperAssignmentService";

// /* ─────────────────────────────────────────────────────────
//    Small shared helpers for the multi-variant paper UI
// ───────────────────────────────────────────────────────── */

// export const formatBytes = (bytes) => {
//   if (!bytes) return "—";
//   if (bytes < 1024) return `${bytes} B`;
//   if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
//   return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
// };

// export const fmtDate = (d) => (d ? new Date(d).toLocaleDateString() : "—");
// export const fmtDateTime = (d) => (d ? new Date(d).toLocaleString() : "—");

// export const errMsg = (err, fallback = "Something went wrong") =>
//   err?.response?.data?.message || err?.message || fallback;

// export const KIND_LABEL = {
//   assessment: "Assessment",
//   assignment: "Assignment",
// };

// export const METHOD_LABEL = {
//   auto: "Auto (random)",
//   manual: "Manual",
//   rerandomize: "Re-randomized",
//   migration: "Legacy paper",
// };

// export const BY_LABEL = {
//   "system-auto": "System",
//   admin: "Admin",
//   migration: "Migration",
// };

// export function FileStateBadge({ state }) {
//   if (state === "active") return <Badge variant="success">Active</Badge>;
//   if (state === "inactive") return <Badge variant="warning">Inactive</Badge>;
//   if (state === "deleted") return <Badge variant="danger">Deleted</Badge>;
//   return <Badge>Missing</Badge>;
// }

// /**
//  * Renders children into <body>. Needed for dialogs opened from INSIDE another
//  * Modal: the Modal panel is animated with a CSS transform, which would
//  * otherwise trap a nested `position: fixed` overlay inside the panel.
//  */
// export const Portal = ({ children }) =>
//   typeof document === "undefined"
//     ? children
//     : createPortal(children, document.body);

// /* ─────────────────────────────────────────────────────────
//    Toasts (no extra library — the admin app has none)
// ───────────────────────────────────────────────────────── */

// export function useToasts() {
//   const [toasts, setToasts] = useState([]);
//   const timers = useRef([]);

//   useEffect(() => () => timers.current.forEach(clearTimeout), []);

//   const push = useCallback((message, type = "success") => {
//     const id = `${Date.now()}-${Math.random()}`;
//     setToasts((t) => [...t, { id, message, type }]);
//     timers.current.push(
//       setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 5000),
//     );
//   }, []);

//   const dismiss = useCallback(
//     (id) => setToasts((t) => t.filter((x) => x.id !== id)),
//     [],
//   );

//   return { toasts, push, dismiss };
// }

// export function Toasts({ toasts, onDismiss }) {
//   if (!toasts.length) return null;
//   return <Portal>{renderToasts(toasts, onDismiss)}</Portal>;
// }

// function renderToasts(toasts, onDismiss) {
//   const styles = {
//     success: "bg-emerald-50 border-emerald-200 text-emerald-800",
//     error: "bg-red-50 border-red-200 text-red-700",
//     info: "bg-indigo-50 border-indigo-200 text-indigo-700",
//   };
//   const icons = { success: CheckCircle, error: AlertTriangle, info: Info };
//   return (
//     <div className="fixed bottom-4 right-4 z-[70] flex flex-col gap-2 w-[min(92vw,380px)]">
//       {toasts.map((t) => {
//         const Icon = icons[t.type] || Info;
//         return (
//           <div
//             key={t.id}
//             className={`flex items-start gap-2 px-4 py-3 rounded-xl border shadow-lg text-sm ${styles[t.type] || styles.info}`}
//             role="status"
//           >
//             <Icon size={16} className="mt-0.5 flex-shrink-0" />
//             <p className="flex-1">{t.message}</p>
//             <button
//               onClick={() => onDismiss(t.id)}
//               className="opacity-60 hover:opacity-100"
//             >
//               <X size={14} />
//             </button>
//           </div>
//         );
//       })}
//     </div>
//   );
// }

// /* ─────────────────────────────────────────────────────────
//    Promise-based confirm dialog
// ───────────────────────────────────────────────────────── */

// export function useConfirm() {
//   const [state, setState] = useState(null);

//   const confirm = useCallback(
//     (opts) =>
//       new Promise((resolve) => {
//         setState({ ...opts, resolve });
//       }),
//     [],
//   );

//   const close = (value) => {
//     state?.resolve(value);
//     setState(null);
//   };

//   const dialog = (
//     <Portal>
//       <Modal
//         open={!!state}
//         onClose={() => close(false)}
//         title={state?.title || "Please confirm"}
//         size="sm"
//       >
//         {state && (
//           <div className="space-y-4">
//             <div
//               className={`flex gap-3 p-3 rounded-xl text-sm ${
//                 state.danger
//                   ? "bg-red-50 text-red-700"
//                   : "bg-amber-50 text-amber-800"
//               }`}
//             >
//               <AlertTriangle size={18} className="flex-shrink-0 mt-0.5" />
//               <div className="space-y-1">
//                 {[].concat(state.message).map((m, i) => (
//                   <p key={i}>{m}</p>
//                 ))}
//               </div>
//             </div>
//             <div className="flex justify-end gap-2">
//               <Button variant="secondary" onClick={() => close(false)}>
//                 Cancel
//               </Button>
//               <Button
//                 variant={state.danger ? "danger" : "accent"}
//                 onClick={() => close(true)}
//               >
//                 {state.confirmLabel || "Confirm"}
//               </Button>
//             </div>
//           </div>
//         )}
//       </Modal>
//     </Portal>
//   );

//   return { confirm, dialog };
// }

// /**
//  * Run an assignment change; if the server answers 409 (the learner already
//  * submitted), ask the admin to confirm and retry with force: true.
//  * Resolves to the API response, or null if the admin cancelled.
//  */
// export async function withForceConfirm(
//   run,
//   confirm,
//   learnerName = "This learner",
// ) {
//   try {
//     return await run(false);
//   } catch (err) {
//     if (err?.response?.status !== 409) throw err;
//     const ok = await confirm({
//       title: "Learner has already submitted",
//       message: [
//         `${learnerName} has already submitted this assessment/assignment.`,
//         "Their existing submission will NOT be changed and stays linked to the paper it was written against. If they need to answer the new paper, request a resubmission from Submissions afterwards.",
//         "Reassign anyway?",
//       ],
//       confirmLabel: "Force reassign",
//       danger: true,
//     });
//     if (!ok) return null;
//     return run(true);
//   }
// }

// /* ─────────────────────────────────────────────────────────
//    Assignment history modal (audit trail)
// ───────────────────────────────────────────────────────── */

// export function PaperHistoryModal({ open, onClose, assignmentId, student }) {
//   const [data, setData] = useState(null);
//   const [loading, setLoading] = useState(false);
//   const [error, setError] = useState("");

//   useEffect(() => {
//     if (!open || !assignmentId || !student?._id) return;
//     let alive = true;
//     setLoading(true);
//     setError("");
//     getPaperHistory(assignmentId, student._id)
//       .then((d) => alive && setData(d))
//       .catch((e) => alive && setError(errMsg(e, "Failed to load history")))
//       .finally(() => alive && setLoading(false));
//     return () => {
//       alive = false;
//     };
//   }, [open, assignmentId, student?._id]);

//   return (
//     <Portal>
//       <Modal
//         open={open}
//         onClose={onClose}
//         title={`Paper history — ${student?.name || "Learner"}`}
//         size="lg"
//       >
//         {loading ? (
//           <div className="flex items-center gap-2 text-sm text-gray-400 py-8 justify-center">
//             <Loader2 size={16} className="animate-spin" /> Loading history…
//           </div>
//         ) : error ? (
//           <p className="text-sm text-red-600">{error}</p>
//         ) : !data?.history?.length ? (
//           <p className="text-sm text-gray-500 py-6 text-center">
//             No paper has been assigned yet.
//           </p>
//         ) : (
//           <ol className="relative border-l border-gray-200 ml-2 space-y-4">
//             {data.history.map((h) => (
//               <li key={h._id} className="ml-4">
//                 <span className="absolute -left-1.5 mt-1.5 w-3 h-3 rounded-full bg-indigo-500 border-2 border-white" />
//                 <div className="flex flex-wrap items-center gap-2">
//                   <History size={13} className="text-gray-400" />
//                   <span className="text-xs text-gray-400">
//                     {fmtDateTime(h.at)}
//                   </span>
//                   <Badge variant="primary">
//                     {METHOD_LABEL[h.method] || h.method}
//                   </Badge>
//                   {h.forced && (
//                     <Badge variant="danger">Forced (had submission)</Badge>
//                   )}
//                 </div>
//                 <p className="text-sm text-gray-700 mt-1">
//                   {h.previousFileName ? (
//                     <>
//                       <span className="line-through text-gray-400">
//                         {h.previousFileName}
//                       </span>
//                       {" → "}
//                     </>
//                   ) : null}
//                   <span className="font-medium">{h.newFileName}</span>
//                 </p>
//                 <p className="text-xs text-gray-400 mt-0.5">
//                   By{" "}
//                   {h.assignedBy?.name
//                     ? `${h.assignedBy.name}${h.assignedBy.email ? ` (${h.assignedBy.email})` : ""}`
//                     : BY_LABEL[h.assignedByLabel] || "System"}
//                   {h.source ? ` · ${h.source}` : ""}
//                 </p>
//               </li>
//             ))}
//           </ol>
//         )}
//       </Modal>
//     </Portal>
//   );
// }




import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  CheckCircle,
  AlertTriangle,
  Info,
  X,
  History,
  Loader2,
} from "lucide-react";
import { Modal, Button, Badge } from "../ui";
import { getPaperHistory } from "../../services/paperAssignmentService";

/* ─────────────────────────────────────────────────────────
   Small shared helpers for the multi-variant paper UI
───────────────────────────────────────────────────────── */

export const formatBytes = (bytes) => {
  if (!bytes) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
};

export const fmtDate = (d) => (d ? new Date(d).toLocaleDateString() : "—");
export const fmtDateTime = (d) => (d ? new Date(d).toLocaleString() : "—");

export const errMsg = (err, fallback = "Something went wrong") =>
  err?.response?.data?.message || err?.message || fallback;

export const KIND_LABEL = {
  assessment: "Assessment",
  assignment: "Assignment",
};

export const METHOD_LABEL = {
  auto: "Auto (random)",
  manual: "Manual",
  rerandomize: "Re-randomized",
  migration: "Legacy paper",
};

export const BY_LABEL = {
  "system-auto": "System",
  admin: "Admin",
  migration: "Migration",
};

export function FileStateBadge({ state }) {
  if (state === "active") return <Badge variant="success">Active</Badge>;
  if (state === "inactive") return <Badge variant="warning">Inactive</Badge>;
  if (state === "deleted") return <Badge variant="danger">Deleted</Badge>;
  return <Badge>Missing</Badge>;
}

/**
 * Renders children into <body>. Needed for dialogs opened from INSIDE another
 * Modal: the Modal panel is animated with a CSS transform, which would
 * otherwise trap a nested `position: fixed` overlay inside the panel.
 */
export const Portal = ({ children }) =>
  typeof document === "undefined"
    ? children
    : createPortal(children, document.body);

/* ─────────────────────────────────────────────────────────
   Toasts (no extra library — the admin app has none)
───────────────────────────────────────────────────────── */

export function useToasts() {
  const [toasts, setToasts] = useState([]);
  const timers = useRef([]);

  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const push = useCallback((message, type = "success") => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((t) => [...t, { id, message, type }]);
    timers.current.push(
      setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 5000),
    );
  }, []);

  const dismiss = useCallback(
    (id) => setToasts((t) => t.filter((x) => x.id !== id)),
    [],
  );

  return { toasts, push, dismiss };
}

export function Toasts({ toasts, onDismiss }) {
  if (!toasts.length) return null;
  return <Portal>{renderToasts(toasts, onDismiss)}</Portal>;
}

function renderToasts(toasts, onDismiss) {
  const styles = {
    success: "bg-emerald-50 border-emerald-200 text-emerald-800",
    error: "bg-red-50 border-red-200 text-red-700",
    info: "bg-indigo-50 border-indigo-200 text-indigo-700",
  };
  const icons = { success: CheckCircle, error: AlertTriangle, info: Info };
  return (
    <div className="fixed bottom-4 right-4 z-[70] flex flex-col gap-2 w-[min(92vw,380px)]">
      {toasts.map((t) => {
        const Icon = icons[t.type] || Info;
        return (
          <div
            key={t.id}
            className={`flex items-start gap-2 px-4 py-3 rounded-xl border shadow-lg text-sm ${styles[t.type] || styles.info}`}
            role="status"
          >
            <Icon size={16} className="mt-0.5 flex-shrink-0" />
            <p className="flex-1">{t.message}</p>
            <button
              onClick={() => onDismiss(t.id)}
              className="opacity-60 hover:opacity-100"
            >
              <X size={14} />
            </button>
          </div>
        );
      })}
    </div>
  );
}

/* ─────────────────────────────────────────────────────────
   Promise-based confirm dialog
───────────────────────────────────────────────────────── */

export function useConfirm() {
  const [state, setState] = useState(null);

  const confirm = useCallback(
    (opts) =>
      new Promise((resolve) => {
        setState({ ...opts, resolve });
      }),
    [],
  );

  const close = (value) => {
    state?.resolve(value);
    setState(null);
  };

  const dialog = (
    <Portal>
      <Modal
        open={!!state}
        onClose={() => close(false)}
        title={state?.title || "Please confirm"}
        size="sm"
      >
        {state && (
          <div className="space-y-4">
            <div
              className={`flex gap-3 p-3 rounded-xl text-sm ${
                state.danger
                  ? "bg-red-50 text-red-700"
                  : "bg-amber-50 text-amber-800"
              }`}
            >
              <AlertTriangle size={18} className="flex-shrink-0 mt-0.5" />
              <div className="space-y-1">
                {[].concat(state.message).map((m, i) => (
                  <p key={i}>{m}</p>
                ))}
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => close(false)}>
                Cancel
              </Button>
              <Button
                variant={state.danger ? "danger" : "accent"}
                onClick={() => close(true)}
              >
                {state.confirmLabel || "Confirm"}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </Portal>
  );

  return { confirm, dialog };
}

/**
 * Run an assignment change; if the server answers 409 (the learner already
 * submitted), ask the admin to confirm and retry with force: true.
 * Resolves to the API response, or null if the admin cancelled.
 */
export async function withForceConfirm(
  run,
  confirm,
  learnerName = "This learner",
) {
  try {
    return await run(false);
  } catch (err) {
    if (err?.response?.status !== 409) throw err;
    const ok = await confirm({
      title: "Learner has already submitted",
      message: [
        `${learnerName} has already submitted this assessment/assignment.`,
        "Their existing submission will NOT be changed and stays linked to the paper it was written against. Any resubmission of the existing record must answer the original paper. The new assignment does not change its grade.",
        "Reassign anyway?",
      ],
      confirmLabel: "Force reassign",
      danger: true,
    });
    if (!ok) return null;
    return run(true);
  }
}

/* ─────────────────────────────────────────────────────────
   Assignment history modal (audit trail)
───────────────────────────────────────────────────────── */

export function PaperHistoryModal({ open, onClose, assignmentId, student }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open || !assignmentId || !student?._id) return;
    let alive = true;
    setLoading(true);
    setError("");
    getPaperHistory(assignmentId, student._id)
      .then((d) => alive && setData(d))
      .catch((e) => alive && setError(errMsg(e, "Failed to load history")))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [open, assignmentId, student?._id]);

  return (
    <Portal>
      <Modal
        open={open}
        onClose={onClose}
        title={`Paper history — ${student?.name || "Learner"}`}
        size="lg"
      >
        {loading ? (
          <div className="flex items-center gap-2 text-sm text-gray-400 py-8 justify-center">
            <Loader2 size={16} className="animate-spin" /> Loading history…
          </div>
        ) : error ? (
          <p className="text-sm text-red-600">{error}</p>
        ) : !data?.history?.length ? (
          <p className="text-sm text-gray-500 py-6 text-center">
            No paper has been assigned yet.
          </p>
        ) : (
          <ol className="relative border-l border-gray-200 ml-2 space-y-4">
            {data.history.map((h) => (
              <li key={h._id} className="ml-4">
                <span className="absolute -left-1.5 mt-1.5 w-3 h-3 rounded-full bg-indigo-500 border-2 border-white" />
                <div className="flex flex-wrap items-center gap-2">
                  <History size={13} className="text-gray-400" />
                  <span className="text-xs text-gray-400">
                    {fmtDateTime(h.at)}
                  </span>
                  <Badge variant="primary">
                    {METHOD_LABEL[h.method] || h.method}
                  </Badge>
                  {h.forced && (
                    <Badge variant="danger">Forced (had submission)</Badge>
                  )}
                </div>
                <p className="text-sm text-gray-700 mt-1">
                  {h.previousFileName ? (
                    <>
                      <span className="line-through text-gray-400">
                        {h.previousFileName}
                      </span>
                      {" → "}
                    </>
                  ) : null}
                  <span className="font-medium">{h.newFileName}</span>
                </p>
                <p className="text-xs text-gray-400 mt-0.5">
                  By{" "}
                  {h.assignedBy?.name
                    ? `${h.assignedBy.name}${h.assignedBy.email ? ` (${h.assignedBy.email})` : ""}`
                    : BY_LABEL[h.assignedByLabel] || "System"}
                  {h.source ? ` · ${h.source}` : ""}
                </p>
              </li>
            ))}
          </ol>
        )}
      </Modal>
    </Portal>
  );
}
