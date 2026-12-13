import asyncHandler from "../utils/asyncHandler.js";
import { getMyPaperFileService } from "../services/paperDownloadService.js";

// GET /api/paper-assignments/my/:assignmentId/download
// Streams the learner's OWN assigned paper (never another variant).
export const downloadMyPaper = asyncHandler(async (req, res) => {
  const { buffer, filename } = await getMyPaperFileService(req.params.assignmentId, req.user);

  const base = String(filename || "paper.pdf").replace(/[\r\n"\\/:*?<>|]+/g, "_");
  const name = /\.pdf$/i.test(base) ? base : `${base}.pdf`;
  const ascii = name.replace(/[^\x20-\x7E]/g, "_");

  res.status(200);
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`,
  );
  res.setHeader("Content-Length", buffer.length);
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  return res.end(buffer);
});

export default { downloadMyPaper };