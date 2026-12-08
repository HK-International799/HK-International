import asyncHandler from "../utils/asyncHandler.js";
import apiResponse from "../utils/apiResponse.js";
import {
  listSlotFilesService,
  uploadSlotFilesService,
  setSlotFileActiveService,
  deleteSlotFileService,
  listSlotLearnersService,
  manualAssignService,
  rerandomizeService,
  bulkAssignService,
  getAssignmentHistoryService,
  getCourseSlotsSummaryService,
  getLearnerPaperOverviewService,
  getMyPaperService,
} from "../services/paperAssignmentService.js";

const toBool = (v) =>
  v === true || v === "true" ? true : v === false || v === "false" ? false : v;

// ── Files of a slot (staff) ─────────────────────────────────────────────────

// GET /api/paper-assignments/slots/:assignmentId/files
export const listSlotFiles = asyncHandler(async (req, res) => {
  const data = await listSlotFilesService(req.params.assignmentId, req.user);
  return apiResponse(res, 200, "Paper files fetched", data);
});

// POST /api/paper-assignments/slots/:assignmentId/files   (multipart "files")
export const uploadSlotFiles = asyncHandler(async (req, res) => {
  const data = await uploadSlotFilesService(
    req.params.assignmentId,
    req.files,
    req.user,
  );
  return apiResponse(res, 201, "Paper files uploaded", data);
});

// PATCH /api/paper-assignments/slots/:assignmentId/files/:fileId   { isActive }
export const updateSlotFile = asyncHandler(async (req, res) => {
  const data = await setSlotFileActiveService(
    req.params.assignmentId,
    req.params.fileId,
    toBool(req.body?.isActive),
    req.user,
  );
  return apiResponse(res, 200, data.warning || "File updated", data);
});

// DELETE /api/paper-assignments/slots/:assignmentId/files/:fileId
export const deleteSlotFile = asyncHandler(async (req, res) => {
  const data = await deleteSlotFileService(
    req.params.assignmentId,
    req.params.fileId,
    req.user,
  );
  const msg =
    data.deleted.mode === "soft"
      ? "File hidden from new assignments and kept for learners who already have it"
      : "File deleted";
  return apiResponse(res, 200, msg, data);
});

// ── Learners of a slot (admin) ──────────────────────────────────────────────

// GET /api/paper-assignments/slots/:assignmentId/learners?search=&filter=&page=&limit=
export const listSlotLearners = asyncHandler(async (req, res) => {
  const data = await listSlotLearnersService(
    req.params.assignmentId,
    req.query,
    req.user,
  );
  return apiResponse(res, 200, "Learners fetched", data);
});

// POST /api/paper-assignments/slots/:assignmentId/assign   { studentId, fileId, force }
export const manualAssign = asyncHandler(async (req, res) => {
  const data = await manualAssignService(
    req.params.assignmentId,
    req.body || {},
    req.user,
  );
  return apiResponse(
    res,
    200,
    data.changed ? "Paper assigned" : "Learner already has this paper",
    data,
  );
});

// POST /api/paper-assignments/slots/:assignmentId/rerandomize   { studentId, force }
export const rerandomize = asyncHandler(async (req, res) => {
  const data = await rerandomizeService(
    req.params.assignmentId,
    req.body || {},
    req.user,
  );
  return apiResponse(
    res,
    200,
    data.message || "New random paper assigned",
    data,
  );
});

// POST /api/paper-assignments/slots/:assignmentId/bulk   { mode, studentIds, fileId, force }
export const bulkAssign = asyncHandler(async (req, res) => {
  const data = await bulkAssignService(
    req.params.assignmentId,
    req.body || {},
    req.user,
  );
  return apiResponse(
    res,
    200,
    `${data.updated.length} updated, ${data.unchanged.length} unchanged, ${data.skipped.length} skipped`,
    data,
  );
});

// GET /api/paper-assignments/slots/:assignmentId/history/:studentId
export const getAssignmentHistory = asyncHandler(async (req, res) => {
  const data = await getAssignmentHistoryService(
    req.params.assignmentId,
    req.params.studentId,
    req.user,
  );
  return apiResponse(res, 200, "History fetched", data);
});

// ── Overviews (admin) ───────────────────────────────────────────────────────

// GET /api/paper-assignments/courses/:courseId/slots
export const getCourseSlotsSummary = asyncHandler(async (req, res) => {
  const data = await getCourseSlotsSummaryService(req.params.courseId);
  return apiResponse(res, 200, "Course papers fetched", data);
});

// GET /api/paper-assignments/learners/:studentId?courseId=
export const getLearnerPaperOverview = asyncHandler(async (req, res) => {
  const data = await getLearnerPaperOverviewService(req.params.studentId, {
    courseId: req.query.courseId,
  });
  return apiResponse(res, 200, "Learner papers fetched", data);
});

// ── Learner ─────────────────────────────────────────────────────────────────

// GET /api/paper-assignments/my/:assignmentId
export const getMyPaper = asyncHandler(async (req, res) => {
  const data = await getMyPaperService(req.params.assignmentId, req.user);
  const msg =
    data.status === "assigned"
      ? "Paper fetched"
      : data.status === "unavailable"
        ? "Your paper is not available yet"
        : "This item has no paper file";
  return apiResponse(res, 200, msg, data);
});
