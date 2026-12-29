import express from "express";
import authMiddleware from "../middleware/authMiddleware.js";
import roleMiddleware from "../middleware/roleMiddleware.js";
import { uploadMemory } from "../middleware/upload.js";
import { loadEnrolment, loadProgramme, notArchived, programmeIsActive } from "./access.js";
import { claimLimiter, floodLimiter, joinLimiter, scanLimiter, userLimiter } from "./limits.js";
import { claim, join, scan } from "./publicController.js";
import {
  addLearnerToProgramme,
  createProgramme,
  deleteProgramme,
  downloadImportTemplate,
  getCode,
  getLive,
  getProgramme,
  getQr,
  importLearners,
  listAudit,
  listLearners,
  listProgrammes,
  listTutors,
  removeLearner,
  setTutors,
  updateProgramme,
} from "./programmeController.js";
import { editAttendance, getAttendance } from "./attendanceController.js";
import {
  createMaterial,
  deleteMaterial,
  listMaterials,
  reorderMaterials,
  signUpload,
  updateMaterial,
} from "./materialController.js";
import {
  createPaper,
  deletePaper,
  listPapers,
  publishResults,
  setPaperOpen,
  updatePaper,
} from "./paperController.js";
import { allowRetake, getAttempt, listAttempts, markAttempt } from "./markingController.js";
import {
  getFeedback,
  getMyFeedback,
  saveFeedbackForm,
  setFeedbackOpen,
  submitMyFeedback,
} from "./feedbackController.js";
import {
  myMaterials,
  myPapers,
  myProgramme,
  myProgrammes,
  myResult,
  saveAnswer,
  startAttempt,
  submitMyAttempt,
} from "./learnerController.js";
import { downloadReport, getResults } from "./reportController.js";

const router = express.Router();

router.use(floodLimiter, (_req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  next();
});

// ── Public ─────────────────────────────────────────────────────────────────
router.post("/scan", scanLimiter, scan);
router.post("/join", joinLimiter, join);

// ── Everything below needs a login ─────────────────────────────────────────
router.use(authMiddleware, userLimiter);

const learnerOnly = roleMiddleware(["student"]);
const staffOnly = roleMiddleware(["admin", "super_admin", "tutor"]);
const adminOnly = roleMiddleware(["admin", "super_admin"]);

// ── Learner ────────────────────────────────────────────────────────────────
router.post("/claim", learnerOnly, claimLimiter, claim);

const me = express.Router();
me.get("/", myProgrammes);
me.get("/:id", loadEnrolment, myProgramme);
me.get("/:id/materials", loadEnrolment, myMaterials);
me.get("/:id/papers", loadEnrolment, myPapers);
me.post("/:id/papers/:paperId/start", loadEnrolment, startAttempt);
me.patch("/:id/attempts/:attemptId/answer", loadEnrolment, saveAnswer);
me.post("/:id/attempts/:attemptId/submit", loadEnrolment, submitMyAttempt);
me.get("/:id/feedback", loadEnrolment, getMyFeedback);
me.post("/:id/feedback", loadEnrolment, submitMyFeedback);
me.get("/:id/result", loadEnrolment, myResult);
router.use("/me/programmes", learnerOnly, me);

// ── Staff: admins everywhere, tutors on assigned programmes only ───────────
router.get("/tutors", adminOnly, listTutors);
router.get("/programmes", staffOnly, listProgrammes);
router.post("/programmes", adminOnly, createProgramme);

const programme = express.Router({ mergeParams: true });
programme.use(loadProgramme);

programme.get("/", getProgramme);
programme.put("/", updateProgramme);
programme.delete("/", adminOnly, deleteProgramme);
programme.put("/tutors", adminOnly, notArchived, setTutors);

programme.get("/learners", listLearners);
programme.post("/learners", notArchived, addLearnerToProgramme);
programme.get("/learners/import-template", downloadImportTemplate);
programme.post("/learners/import", notArchived, uploadMemory.single("file"), importLearners);
programme.delete("/learners/:learnerId", notArchived, removeLearner);

programme.get("/qr", getQr);
programme.get("/code", getCode);
programme.get("/live", getLive);
programme.get("/attendance", getAttendance);
programme.put("/attendance", notArchived, editAttendance);

programme.get("/materials", listMaterials);
programme.post("/materials", notArchived, createMaterial);
programme.post("/materials/upload", notArchived, signUpload);
programme.put("/materials/order", notArchived, reorderMaterials);
programme.put("/materials/:materialId", notArchived, updateMaterial);
programme.delete("/materials/:materialId", notArchived, deleteMaterial);

programme.get("/papers", listPapers);
programme.post("/papers", notArchived, createPaper);
programme.put("/papers/:paperId", notArchived, updatePaper);
programme.patch("/papers/:paperId/open", notArchived, setPaperOpen);
programme.delete("/papers/:paperId", notArchived, deletePaper);

programme.get("/attempts", listAttempts);
programme.post("/attempts/retake", notArchived, programmeIsActive, allowRetake);
programme.get("/attempts/:attemptId", getAttempt);
programme.put("/attempts/:attemptId/marks", notArchived, markAttempt);

programme.get("/feedback", getFeedback);
programme.put("/feedback", notArchived, saveFeedbackForm);
programme.patch("/feedback/open", notArchived, setFeedbackOpen);

programme.post("/publish", notArchived, publishResults);
programme.get("/results", getResults);
programme.get("/reports/:report", downloadReport);
programme.get("/audit", listAudit);

router.use("/programmes/:id", staffOnly, programme);

export default router;
