
// import { useEffect } from "react";
// import DocumentAnnotator from "./DocumentAnnotator";
// import { saveAnnotations } from "../../services/assignmentService";

// export default function DocumentAnnotatorModal({
//   open,
//   onClose,
//   fileUrl,
//   fileName,
//   fileType,
//   submissionId,
//   annotations = [],
//   onChange,
//   readOnly = false,
//   feedback = "",
//   totalScore = null,
//   maxMarks = null,
//   // FIX: Optional rich context the parent can pass so the "Download Reviewed"
//   // PDF includes student, assignment, submission, evaluation and review meta.
//   reportContext = null,
// }) {
//   // Lock body scroll when open
//   useEffect(() => {
//     if (open) {
//       document.body.style.overflow = "hidden";
//     } else {
//       document.body.style.overflow = "";
//     }
//     return () => {
//       document.body.style.overflow = "";
//     };
//   }, [open]);

//   // Close on Escape — only when no annotation type is active.
//   // DocumentAnnotator's own Escape handler runs first (capture phase)
//   // and stops propagation when cancelling an active annotation type.
//   useEffect(() => {
//     if (!open) return;
//     const handler = (e) => {
//       if (e.key === "Escape") onClose?.();
//     };
//     window.addEventListener("keydown", handler);
//     return () => window.removeEventListener("keydown", handler);
//   }, [open, onClose]);

//   // FIX: Only bail if not open — let DocumentAnnotator handle missing fileUrl
//   if (!open) return null;

//   return (
//     <div
//       style={{
//         position: "fixed",
//         inset: 0,
//         zIndex: 9999,
//         display: "flex",
//         alignItems: "stretch",
//         background: "rgba(15,23,42,0.7)",
//         backdropFilter: "blur(6px)",
//         animation: "daFadeIn 0.15s ease",
//       }}
//       onClick={(e) => {
//         // Close on backdrop click
//         if (e.target === e.currentTarget) onClose?.();
//       }}
//     >
//       <div
//         style={{
//           flex: 1,
//           height: "100%",
//           margin: 20,
//           borderRadius: 20,
//           overflow: "hidden",
//           display: "flex",
//           flexDirection: "column",
//           background: "#0f172a",
//           boxShadow: "0 32px 80px rgba(0,0,0,0.7), 0 0 0 1px rgba(255,255,255,0.05)",
//           animation: "daSlideUp 0.2s ease",
//         }}
//       >
//         <DocumentAnnotator
//           fileUrl={fileUrl}
//           fileName={fileName}
//           fileType={fileType}
//           annotations={annotations}
//           onChange={onChange}
//           readOnly={readOnly}
//           onClose={onClose}
//           feedback={feedback}
//           totalScore={totalScore}
//           maxMarks={maxMarks}
//           reportContext={reportContext}
//           onSave={async (updatedAnnotations) => {
//             if (!submissionId) return;
//             await saveAnnotations(submissionId, updatedAnnotations);
//           }}
//         />
//       </div>

//       <style>{`
//         @keyframes daFadeIn  { from { opacity: 0 } to { opacity: 1 } }
//         @keyframes daSlideUp { from { transform: translateY(20px); opacity: 0 } to { transform: translateY(0); opacity: 1 } }
//       `}</style>
//     </div>
//   );
// }






/**
 * DocumentAnnotatorModal.jsx
 *
 * Full-screen modal wrapping <DocumentAnnotator>.
 *
 * FIX: Removed `!fileUrl` guard from the early-return so that when fileUrl
 * arrives asynchronously the modal still mounts and DocumentAnnotator shows
 * its own "no URL" error state rather than a blank modal.
 *
 * Also passes feedback, totalScore, and maxMarks down so the
 * "Download Reviewed Assignment" button can include them in the final PDF.
 */

import { useCallback, useEffect, useRef } from "react";
import DocumentAnnotator from "./DocumentAnnotator";
import { saveAnnotations } from "../../services/assignmentService";

export default function DocumentAnnotatorModal({
  open,
  onClose,
  fileUrl,
  fileName,
  fileType,
  submissionId,
  annotations = [],
  onChange,
  readOnly = false,
  feedback = "",
  totalScore = null,
  maxMarks = null,
  // FIX: Optional rich context the parent can pass so the "Download Reviewed"
  // PDF includes student, assignment, submission, evaluation and review meta.
  reportContext = null,
}) {
  // FIX: DocumentAnnotator registers a "commit open editor" function here.
  // Every close path (Esc, backdrop, X) flushes it first so a half-typed
  // text/mark annotation reaches `onChange` before the parent auto-saves.
  const flushRef = useRef(null);
  const requestClose = useCallback(() => {
    try {
      flushRef.current?.();
    } finally {
      onClose?.();
    }
  }, [onClose]);

  // Lock body scroll when open
  useEffect(() => {
    if (open) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  // Close on Escape — only when no annotation type is active.
  // DocumentAnnotator's own Escape handler runs first (capture phase)
  // and stops propagation when cancelling an active annotation type.
  useEffect(() => {
    if (!open) return;
    const handler = (e) => {
      if (e.key === "Escape") requestClose();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [open, requestClose]);

  // FIX: Only bail if not open — let DocumentAnnotator handle missing fileUrl
  if (!open) return null;

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 9999,
        display: "flex",
        alignItems: "stretch",
        background: "rgba(15,23,42,0.7)",
        backdropFilter: "blur(6px)",
        animation: "daFadeIn 0.15s ease",
      }}
      onClick={(e) => {
        // Close on backdrop click
        if (e.target === e.currentTarget) requestClose();
      }}
    >
      <div
        style={{
          flex: 1,
          height: "100%",
          margin: 20,
          borderRadius: 20,
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
          background: "#0f172a",
          boxShadow: "0 32px 80px rgba(0,0,0,0.7), 0 0 0 1px rgba(255,255,255,0.05)",
          animation: "daSlideUp 0.2s ease",
        }}
      >
        <DocumentAnnotator
          fileUrl={fileUrl}
          fileName={fileName}
          fileType={fileType}
          annotations={annotations}
          onChange={onChange}
          readOnly={readOnly}
          onClose={requestClose}
          flushRef={flushRef}
          feedback={feedback}
          totalScore={totalScore}
          maxMarks={maxMarks}
          reportContext={reportContext}
          onSave={async (updatedAnnotations) => {
            if (!submissionId) return;
            await saveAnnotations(submissionId, updatedAnnotations);
          }}
        />
      </div>

      <style>{`
        @keyframes daFadeIn  { from { opacity: 0 } to { opacity: 1 } }
        @keyframes daSlideUp { from { transform: translateY(20px); opacity: 0 } to { transform: translateY(0); opacity: 1 } }
      `}</style>
    </div>
  );
}
