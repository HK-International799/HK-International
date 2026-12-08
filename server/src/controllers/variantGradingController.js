import asyncHandler from "../utils/asyncHandler.js";
import apiResponse from "../utils/apiResponse.js";
import { getVariantGrading, saveVariantGrading, testVariantGrading } from "../services/variantGradingService.js";
import { syncLegacyFileMirror } from "../services/paperAssignmentService.js";

export const getGradingPackage = asyncHandler(async (req, res) => apiResponse(res, 200, "Grading package fetched", await getVariantGrading(req.params.assignmentId, req.params.fileId, req.user)));
export const saveGradingPackage = asyncHandler(async (req, res) => {
  const data = await saveVariantGrading(req.params.assignmentId, req.params.fileId, req.body, req.user);
  await syncLegacyFileMirror(req.params.assignmentId);
  return apiResponse(res, 200, "Grading package saved", data);
});
export const testGradingPackage = asyncHandler(async (req, res) => apiResponse(res, 200, "Test grading complete", await testVariantGrading(req.params.assignmentId, req.params.fileId, req.body, req.user)));
