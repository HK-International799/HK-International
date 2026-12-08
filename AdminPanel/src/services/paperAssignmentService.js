// import api from "./api";

// // ─── Multi-variant assessment / assignment papers ──────────────────────────
// // A "slot" is one assessment/assignment (Assignment document). Each slot can
// // hold several PDF variants; every learner is given exactly one of them.

// // ── Files of a slot ──────────────────────────────────────────────

// // → { slot, files[], limits: { maxFiles, maxFileMb, strategy }, stats }
// export const getSlotFiles = async (assignmentId) => {
//   const res = await api.get(`/paper-assignments/slots/${assignmentId}/files`);
//   return res.data.data;
// };

// /**
//  * Upload PDFs to a slot. Pass ONE file per call for per-file progress and
//  * per-file error reporting (also keeps each request under the hosting
//  * body-size limit).
//  */
// export const uploadSlotFiles = async (
//   assignmentId,
//   files,
//   { onProgress } = {},
// ) => {
//   const fd = new FormData();
//   [].concat(files).forEach((f) => fd.append("files", f));
//   const res = await api.post(
//     `/paper-assignments/slots/${assignmentId}/files`,
//     fd,
//     {
//       headers: { "Content-Type": "multipart/form-data" },
//       onUploadProgress: (e) => {
//         if (onProgress && e.total)
//           onProgress(Math.round((e.loaded / e.total) * 100));
//       },
//     },
//   );
//   return res.data.data;
// };

// export const setSlotFileActive = async (assignmentId, fileId, isActive) => {
//   const res = await api.patch(
//     `/paper-assignments/slots/${assignmentId}/files/${fileId}`,
//     {
//       isActive,
//     },
//   );
//   return res.data;
// };

// // → data.deleted = { mode: "soft" | "hard", assignedCount, submissionRefs }
// export const deleteSlotFile = async (assignmentId, fileId) => {
//   const res = await api.delete(
//     `/paper-assignments/slots/${assignmentId}/files/${fileId}`,
//   );
//   return res.data;
// };

// // ── Learner ↔ paper ──────────────────────────────────────────────

// // params: { search, filter: "all" | "assigned" | "unassigned", page, limit }
// export const getSlotLearners = async (assignmentId, params = {}) => {
//   const res = await api.get(
//     `/paper-assignments/slots/${assignmentId}/learners`,
//     { params },
//   );
//   return res.data.data;
// };

// // HTTP 409 = learner already submitted → retry with force: true after confirming
// export const assignPaper = async (
//   assignmentId,
//   { studentId, fileId, force = false },
// ) => {
//   const res = await api.post(
//     `/paper-assignments/slots/${assignmentId}/assign`,
//     {
//       studentId,
//       fileId,
//       force,
//     },
//   );
//   return res.data;
// };

// export const rerandomizePaper = async (
//   assignmentId,
//   { studentId, force = false },
// ) => {
//   const res = await api.post(
//     `/paper-assignments/slots/${assignmentId}/rerandomize`,
//     {
//       studentId,
//       force,
//     },
//   );
//   return res.data;
// };

// // mode: "random" | "specific" | "unassigned"
// export const bulkAssignPapers = async (
//   assignmentId,
//   { mode, studentIds = [], fileId, force = false },
// ) => {
//   const res = await api.post(`/paper-assignments/slots/${assignmentId}/bulk`, {
//     mode,
//     studentIds,
//     fileId,
//     force,
//   });
//   return res.data;
// };

// export const getPaperHistory = async (assignmentId, studentId) => {
//   const res = await api.get(
//     `/paper-assignments/slots/${assignmentId}/history/${studentId}`,
//   );
//   return res.data.data;
// };

// // ── Overviews ────────────────────────────────────────────────────

// export const getCoursePaperSlots = async (courseId) => {
//   const res = await api.get(`/paper-assignments/courses/${courseId}/slots`);
//   return res.data.data;
// };

// export const getLearnerPapers = async (studentId, params = {}) => {
//   const res = await api.get(`/paper-assignments/learners/${studentId}`, {
//     params,
//   });
//   return res.data.data;
// };






import api from "./api";

// ─── Multi-variant assessment / assignment papers ──────────────────────────
// A "slot" is one assessment/assignment (Assignment document). Each slot can
// hold several PDF variants; every learner is given exactly one of them.

// ── Files of a slot ──────────────────────────────────────────────

// → { slot, files[], limits: { maxFiles, maxFileMb, strategy }, stats }
export const getSlotFiles = async (assignmentId) => {
  const res = await api.get(`/paper-assignments/slots/${assignmentId}/files`);
  return res.data.data;
};

/**
 * Upload PDFs to a slot. Pass ONE file per call for per-file progress and
 * per-file error reporting (also keeps each request under the hosting
 * body-size limit).
 */
export const uploadSlotFiles = async (
  assignmentId,
  files,
  { onProgress } = {},
) => {
  const fd = new FormData();
  [].concat(files).forEach((f) => fd.append("files", f));
  const res = await api.post(
    `/paper-assignments/slots/${assignmentId}/files`,
    fd,
    {
      headers: { "Content-Type": "multipart/form-data" },
      onUploadProgress: (e) => {
        if (onProgress && e.total)
          onProgress(Math.round((e.loaded / e.total) * 100));
      },
    },
  );
  return res.data.data;
};

export const setSlotFileActive = async (assignmentId, fileId, isActive) => {
  const res = await api.patch(
    `/paper-assignments/slots/${assignmentId}/files/${fileId}`,
    {
      isActive,
    },
  );
  return res.data;
};

// → data.deleted = { mode: "soft" | "hard", assignedCount, submissionRefs }
export const deleteSlotFile = async (assignmentId, fileId) => {
  const res = await api.delete(
    `/paper-assignments/slots/${assignmentId}/files/${fileId}`,
  );
  return res.data;
};

// ── Learner ↔ paper ──────────────────────────────────────────────

// params: { search, filter: "all" | "assigned" | "unassigned", page, limit }
export const getSlotLearners = async (assignmentId, params = {}) => {
  const res = await api.get(
    `/paper-assignments/slots/${assignmentId}/learners`,
    { params },
  );
  return res.data.data;
};

// HTTP 409 = learner already submitted → retry with force: true after confirming
export const assignPaper = async (
  assignmentId,
  { studentId, fileId, force = false },
) => {
  const res = await api.post(
    `/paper-assignments/slots/${assignmentId}/assign`,
    {
      studentId,
      fileId,
      force,
    },
  );
  return res.data;
};

export const rerandomizePaper = async (
  assignmentId,
  { studentId, force = false },
) => {
  const res = await api.post(
    `/paper-assignments/slots/${assignmentId}/rerandomize`,
    {
      studentId,
      force,
    },
  );
  return res.data;
};

// mode: "random" | "specific" | "unassigned"
export const bulkAssignPapers = async (
  assignmentId,
  { mode, studentIds = [], fileId, force = false },
) => {
  const res = await api.post(`/paper-assignments/slots/${assignmentId}/bulk`, {
    mode,
    studentIds,
    fileId,
    force,
  });
  return res.data;
};

export const getPaperHistory = async (assignmentId, studentId) => {
  const res = await api.get(
    `/paper-assignments/slots/${assignmentId}/history/${studentId}`,
  );
  return res.data.data;
};

// ── Overviews ────────────────────────────────────────────────────

export const getCoursePaperSlots = async (courseId) => {
  const res = await api.get(`/paper-assignments/courses/${courseId}/slots`);
  return res.data.data;
};

export const getLearnerPapers = async (studentId, params = {}) => {
  const res = await api.get(`/paper-assignments/learners/${studentId}`, {
    params,
  });
  return res.data.data;
};

const gradingPath = (assignmentId, fileId) => `/paper-assignments/slots/${assignmentId}/files/${fileId}/grading`;
export const getVariantGrading = async (assignmentId, fileId) => (await api.get(gradingPath(assignmentId, fileId))).data.data;
export const saveVariantGrading = async (assignmentId, fileId, payload) => (await api.put(gradingPath(assignmentId, fileId), payload)).data.data;
export const testVariantGrading = async (assignmentId, fileId, payload) => (await api.post(`${gradingPath(assignmentId, fileId)}/test`, payload)).data.data;
