// import express from "express";
// import {
//   listSlotFiles,
//   uploadSlotFiles,
//   updateSlotFile,
//   deleteSlotFile,
//   listSlotLearners,
//   manualAssign,
//   rerandomize,
//   bulkAssign,
//   getAssignmentHistory,
//   getCourseSlotsSummary,
//   getLearnerPaperOverview,
//   getMyPaper,
// } from "../controllers/paperAssignmentController.js";
// import authMiddleware from "../middleware/authMiddleware.js";
// import roleMiddleware from "../middleware/roleMiddleware.js";
// import { uploadPaperFiles } from "../middleware/upload.js";
// import { PAPER_MAX_FILES_PER_SLOT } from "../config/paperAssignmentConfig.js";

// const router = express.Router();

// router.use(authMiddleware);

// // Same roles as assignment CRUD (tutors limited to their own slots in the service).
// const staff = roleMiddleware(["tutor", "admin", "super_admin"]);
// // Changing which learner gets which paper is an admin decision.
// const admin = roleMiddleware(["admin", "super_admin"]);

// // ── Learner ───────────────────────────────────────────────────────────────
// router.get("/my/:assignmentId", roleMiddleware(["student"]), getMyPaper);

// // ── Files of a slot ───────────────────────────────────────────────────────
// router.get("/slots/:assignmentId/files", staff, listSlotFiles);
// router.post(
//   "/slots/:assignmentId/files",
//   staff,
//   uploadPaperFiles.array("files", PAPER_MAX_FILES_PER_SLOT),
//   uploadSlotFiles,
// );
// router.patch("/slots/:assignmentId/files/:fileId", staff, updateSlotFile);
// router.delete("/slots/:assignmentId/files/:fileId", staff, deleteSlotFile);

// // ── Learner ↔ paper assignment ────────────────────────────────────────────
// router.get("/slots/:assignmentId/learners", admin, listSlotLearners);
// router.post("/slots/:assignmentId/assign", admin, manualAssign);
// router.post("/slots/:assignmentId/rerandomize", admin, rerandomize);
// router.post("/slots/:assignmentId/bulk", admin, bulkAssign);
// router.get(
//   "/slots/:assignmentId/history/:studentId",
//   admin,
//   getAssignmentHistory,
// );

// // ── Overviews ─────────────────────────────────────────────────────────────
// router.get("/courses/:courseId/slots", admin, getCourseSlotsSummary);
// router.get("/learners/:studentId", admin, getLearnerPaperOverview);

// export default router;





import express from "express";
import {
  listSlotFiles,
  uploadSlotFiles,
  updateSlotFile,
  deleteSlotFile,
  listSlotLearners,
  manualAssign,
  rerandomize,
  bulkAssign,
  getAssignmentHistory,
  getCourseSlotsSummary,
  getLearnerPaperOverview,
  getMyPaper,
} from "../controllers/paperAssignmentController.js";
import authMiddleware from "../middleware/authMiddleware.js";
import roleMiddleware from "../middleware/roleMiddleware.js";
import { uploadPaperFiles } from "../middleware/upload.js";
import { PAPER_MAX_FILES_PER_SLOT } from "../config/paperAssignmentConfig.js";

import { getGradingPackage, saveGradingPackage, testGradingPackage } from "../controllers/variantGradingController.js";
import variantGradingLimit from "../middleware/variantGradingLimit.js";
const router = express.Router();

router.use(authMiddleware);

// Same roles as assignment CRUD (tutors limited to their own slots in the service).
const staff = roleMiddleware(["tutor", "admin", "super_admin"]);
// Changing which learner gets which paper is an admin decision.
const admin = roleMiddleware(["admin", "super_admin"]);

router.get("/slots/:assignmentId/files/:fileId/grading", admin, getGradingPackage);
router.put("/slots/:assignmentId/files/:fileId/grading", admin, saveGradingPackage);
router.post("/slots/:assignmentId/files/:fileId/grading/test", admin, variantGradingLimit, testGradingPackage);

// ── Learner ───────────────────────────────────────────────────────────────
router.get("/my/:assignmentId", roleMiddleware(["student"]), getMyPaper);

// ── Files of a slot ───────────────────────────────────────────────────────
router.get("/slots/:assignmentId/files", staff, listSlotFiles);
router.post(
  "/slots/:assignmentId/files",
  staff,
  uploadPaperFiles.array("files", PAPER_MAX_FILES_PER_SLOT),
  uploadSlotFiles,
);
router.patch("/slots/:assignmentId/files/:fileId", staff, updateSlotFile);
router.delete("/slots/:assignmentId/files/:fileId", staff, deleteSlotFile);

// ── Learner ↔ paper assignment ────────────────────────────────────────────
router.get("/slots/:assignmentId/learners", admin, listSlotLearners);
router.post("/slots/:assignmentId/assign", admin, manualAssign);
router.post("/slots/:assignmentId/rerandomize", admin, rerandomize);
router.post("/slots/:assignmentId/bulk", admin, bulkAssign);
router.get(
  "/slots/:assignmentId/history/:studentId",
  admin,
  getAssignmentHistory,
);

// ── Overviews ─────────────────────────────────────────────────────────────
router.get("/courses/:courseId/slots", admin, getCourseSlotsSummary);
router.get("/learners/:studentId", admin, getLearnerPaperOverview);

export default router;
