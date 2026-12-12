// import asyncHandler from "../utils/asyncHandler.js";
// import apiResponse from "../utils/apiResponse.js";
// import { getVariantGrading, saveVariantGrading, testVariantGrading } from "../services/variantGradingService.js";
// import { syncLegacyFileMirror } from "../services/paperAssignmentService.js";

// export const getGradingPackage = asyncHandler(async (req, res) => apiResponse(res, 200, "Grading package fetched", await getVariantGrading(req.params.assignmentId, req.params.fileId, req.user)));
// export const saveGradingPackage = asyncHandler(async (req, res) => {
//   const data = await saveVariantGrading(req.params.assignmentId, req.params.fileId, req.body, req.user);
//   await syncLegacyFileMirror(req.params.assignmentId);
//   return apiResponse(res, 200, "Grading package saved", data);
// });
// export const testGradingPackage = asyncHandler(async (req, res) => apiResponse(res, 200, "Test grading complete", await testVariantGrading(req.params.assignmentId, req.params.fileId, req.body, req.user)));



import asyncHandler from "../utils/asyncHandler.js";
import apiResponse from "../utils/apiResponse.js";
import {
  getVariantGrading,
  saveVariantGrading,
  testVariantGrading,
  getAnswerKey,
  saveAnswerKey,
  testAnswerKey,
  testDraftGrading,
  getVariantConfig,
} from "../services/variantGradingService.js";
import { listSlotVariantsForEdit } from "../services/variantBatchService.js";
import { syncLegacyFileMirror } from "../services/paperAssignmentService.js";

// GET  /api/paper-assignments/variant-config — default AI prompt + limits
export const getVariantFormConfig = asyncHandler(async (req, res) =>
  apiResponse(res, 200, "Variant config fetched", getVariantConfig()));

// GET  /api/paper-assignments/slots/:assignmentId/variants — edit-form data
export const getSlotVariantsForEdit = asyncHandler(async (req, res) =>
  apiResponse(res, 200, "Variants fetched", await listSlotVariantsForEdit(req.params.assignmentId, req.user)));

// POST /api/paper-assignments/grading/test — test an (unsaved) variant
export const testVariantDraft = asyncHandler(async (req, res) =>
  apiResponse(res, 200, "Test grading complete (nothing was saved)", await testDraftGrading(req.body, req.user)));

// ── Simple per-variant answer key (Answer Key modal) ─────────────────────
// GET  /api/paper-assignments/slots/:assignmentId/files/:fileId/answer-key
export const getVariantAnswerKey = asyncHandler(async (req, res) =>
  apiResponse(res, 200, "Answer key fetched", await getAnswerKey(req.params.assignmentId, req.params.fileId, req.user)));

// PUT  /api/paper-assignments/slots/:assignmentId/files/:fileId/answer-key
export const saveVariantAnswerKey = asyncHandler(async (req, res) =>
  apiResponse(res, 200, "Answer key saved", await saveAnswerKey(req.params.assignmentId, req.params.fileId, req.body, req.user)));

// POST /api/paper-assignments/slots/:assignmentId/files/:fileId/answer-key/test
export const testVariantAnswerKey = asyncHandler(async (req, res) =>
  apiResponse(res, 200, "Test grading complete (nothing was saved)", await testAnswerKey(req.params.assignmentId, req.params.fileId, req.body, req.user)));

// ── Legacy complex grading package (kept for backward compatibility) ──────
export const getGradingPackage = asyncHandler(async (req, res) => apiResponse(res, 200, "Grading package fetched", await getVariantGrading(req.params.assignmentId, req.params.fileId, req.user)));
export const saveGradingPackage = asyncHandler(async (req, res) => {
  const data = await saveVariantGrading(req.params.assignmentId, req.params.fileId, req.body, req.user);
  await syncLegacyFileMirror(req.params.assignmentId);
  return apiResponse(res, 200, "Grading package saved", data);
});
export const testGradingPackage = asyncHandler(async (req, res) => apiResponse(res, 200, "Test grading complete", await testVariantGrading(req.params.assignmentId, req.params.fileId, req.body, req.user)));
