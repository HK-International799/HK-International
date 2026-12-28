import asyncHandler from "../utils/asyncHandler.js";
import ApiError from "../utils/ApiError.js";
import apiResponse from "../utils/apiResponse.js";
import {
  OfflineAttempt,
  OfflineAttendance,
  OfflineEnrolment,
  OfflineFeedbackForm,
  OfflineFeedbackResponse,
  OfflineMaterial,
  OfflinePaper,
} from "./models.js";
import { cleanId, cleanText, isDuplicateKey, programmeToday } from "./helpers.js";
import {
  attemptsAllowed,
  publicQuestion,
  settleAttempt,
  settleProgramme,
  snapshotOf,
  submitAttempt,
  totalMarks,
} from "./attemptService.js";
import { hasAttended } from "./attendanceService.js";
import { learnerResult } from "./resultService.js";

const programmeInfo = (programme) => {
  const today = programmeToday(programme);
  return {
    _id: programme._id,
    title: programme.title,
    description: programme.description,
    venue: programme.venue,
    client: programme.client,
    status: programme.status,
    joinCode: programme.joinCode,
    checkOut: programme.settings.checkOut,
    days: programme.days.map((d) => ({
      _id: d._id,
      date: d.date,
      label: d.label,
      isToday: !!today && today._id.equals(d._id),
    })),
  };
};

export const myProgrammes = asyncHandler(async (req, res) => {
  const enrolments = await OfflineEnrolment.find({ learner: req.user._id, status: "active" })
    .populate("programme")
    .sort({ createdAt: -1 });
  return apiResponse(
    res,
    200,
    "Programmes fetched",
    enrolments
      .filter((e) => e.programme && e.programme.status !== "draft")
      .map((e) => programmeInfo(e.programme)),
  );
});

export const myProgramme = asyncHandler(async (req, res) => {
  const records = await OfflineAttendance.find({
    programme: req.programme._id,
    learner: req.user._id,
  })
    .select("dayId status checkInAt checkOutAt method")
    .lean();
  return apiResponse(res, 200, "Programme fetched", {
    ...programmeInfo(req.programme),
    attendance: records,
  });
});

export const myMaterials = asyncHandler(async (req, res) => {
  const materials = await OfflineMaterial.find({ programme: req.programme._id, visible: true })
    .select("dayId title type url")
    .sort({ order: 1, _id: 1 })
    .lean();
  return apiResponse(res, 200, "Materials fetched", materials);
});

// ── Tests ──────────────────────────────────────────────────────────────────
export const myPapers = asyncHandler(async (req, res) => {
  const { programme, enrolment } = req;
  await settleProgramme(programme._id, { learner: req.user._id });
  const [papers, attempts, attended] = await Promise.all([
    OfflinePaper.find({ programme: programme._id }).sort({ createdAt: 1 }).lean(),
    OfflineAttempt.find({ programme: programme._id, learner: req.user._id })
      .select("paper status expiresAt submittedAt")
      .lean(),
    hasAttended(programme, req.user._id),
  ]);

  const list = papers
    .map((paper) => {
      const own = attempts.filter((a) => String(a.paper) === String(paper._id));
      const running = own.find((a) => a.status === "in_progress");
      const left = attemptsAllowed(enrolment, paper._id) - own.length;
      let state = "closed";
      if (running) state = "in_progress";
      else if (left <= 0) state = "submitted";
      else if (paper.isOpen && programme.status === "active") state = attended ? "ready" : "attendance_needed";
      return {
        _id: paper._id,
        title: paper.title,
        type: paper.type,
        instructions: paper.instructions,
        durationMinutes: paper.durationMinutes,
        questionCount: paper.questions.length,
        totalMarks: totalMarks(paper.questions),
        attemptsUsed: own.length,
        state,
      };
    })
    // A paper that was never opened is not announced to learners.
    .filter((p, i) => p.attemptsUsed > 0 || papers[i].isOpen || papers[i].resultsPublished);

  return apiResponse(res, 200, "Tests fetched", list);
});

const attemptView = (attempt, paper) => ({
  attemptId: attempt._id,
  paper: {
    _id: paper._id,
    title: paper.title,
    type: attempt.questionSnapshot[0]?.type || paper.type,
    instructions: paper.instructions,
  },
  attemptNo: attempt.attemptNo,
  status: attempt.status,
  // The client counts down from this number, so a wrong phone clock is harmless.
  secondsLeft:
    attempt.status === "in_progress"
      ? Math.max(0, Math.floor((new Date(attempt.expiresAt) - Date.now()) / 1000))
      : 0,
  questions: attempt.questionSnapshot.map(publicQuestion),
  answers: attempt.answers || {},
});

/** Starts a new attempt, or returns the one already running (page refresh). */
export const startAttempt = asyncHandler(async (req, res) => {
  const { programme, enrolment } = req;
  const paper = await OfflinePaper.findOne({
    _id: cleanId(req.params.paperId, "test ID"),
    programme: programme._id,
  });
  if (!paper) throw new ApiError(404, "Test not found");

  const key = { paper: paper._id, learner: req.user._id };
  const latest = await OfflineAttempt.findOne(key).sort({ attemptNo: -1 });
  if (latest?.status === "in_progress") {
    const current = await settleAttempt(latest);
    if (current.status === "in_progress") {
      return apiResponse(res, 200, "Test resumed", attemptView(current, paper));
    }
  }

  const used = latest?.attemptNo || 0;
  if (used >= attemptsAllowed(enrolment, paper._id)) {
    throw new ApiError(409, "You have already taken this test");
  }
  if (programme.status !== "active" || !paper.isOpen || !paper.questions.length) {
    throw new ApiError(409, "This test is not open");
  }
  if (!(await hasAttended(programme, req.user._id))) {
    throw new ApiError(403, "Your attendance must be recorded before you can take this test");
  }

  const startedAt = new Date();
  try {
    const attempt = await OfflineAttempt.create({
      ...key,
      programme: programme._id,
      attemptNo: used + 1,
      paperVersion: paper.version,
      questionSnapshot: snapshotOf(paper),
      answers: {},
      startedAt,
      expiresAt: new Date(startedAt.getTime() + paper.durationMinutes * 60 * 1000),
    });
    return apiResponse(res, 201, "Test started", attemptView(attempt, paper));
  } catch (err) {
    if (!isDuplicateKey(err)) throw err;
    // Double click or two tabs: both get the same attempt.
    const attempt = await OfflineAttempt.findOne({ ...key, attemptNo: used + 1 });
    return apiResponse(res, 200, "Test resumed", attemptView(attempt, paper));
  }
});

const findOwnAttempt = async (req) => {
  const attempt = await OfflineAttempt.findOne({
    _id: cleanId(req.params.attemptId, "attempt ID"),
    programme: req.programme._id,
    learner: req.user._id,
  });
  if (!attempt) throw new ApiError(404, "Attempt not found");
  return attempt;
};

export const saveAnswer = asyncHandler(async (req, res) => {
  const attempt = await findOwnAttempt(req);
  const questionId = cleanId(req.body?.questionId, "question ID");
  const question = attempt.questionSnapshot.find((q) => q._id === questionId);
  if (!question) throw new ApiError(400, "Question not found in this test");

  let { answer } = req.body;
  if (question.type === "written") {
    answer = cleanText(answer, "Answer", { max: 10000, required: false, multiline: true });
  } else if (answer !== null && !(Number.isInteger(answer) && answer >= 0 && answer < question.options.length)) {
    throw new ApiError(400, "Choose one of the options");
  }

  // The time check is part of the update itself, so a late save cannot slip in.
  const result = await OfflineAttempt.updateOne(
    { _id: attempt._id, status: "in_progress", expiresAt: { $gt: new Date() } },
    { $set: { [`answers.${questionId}`]: answer } },
  );
  if (!result.matchedCount) {
    await settleAttempt(attempt);
    throw new ApiError(410, "Time is up. The answers you had saved were submitted.");
  }
  return apiResponse(res, 200, "Answer saved");
});

export const submitMyAttempt = asyncHandler(async (req, res) => {
  const attempt = await submitAttempt(await findOwnAttempt(req));
  return apiResponse(res, 200, "Test submitted", {
    status: attempt.status === "in_progress" ? "in_progress" : "submitted",
    submittedAt: attempt.submittedAt,
  });
});

// ── Result ─────────────────────────────────────────────────────────────────
export const myResult = asyncHandler(async (req, res) => {
  const { programme, enrolment } = req;
  const published = await OfflinePaper.exists({ programme: programme._id, resultsPublished: true });
  if (!published) return apiResponse(res, 200, "Result not published", { state: "not_published" });

  if (programme.settings.feedbackBeforeResult) {
    const [form, response] = await Promise.all([
      OfflineFeedbackForm.findOne({ programme: programme._id }).select("isOpen").lean(),
      OfflineFeedbackResponse.exists({ programme: programme._id, learner: req.user._id }),
    ]);
    if (!response) {
      return apiResponse(res, 200, "Feedback needed", {
        state: "feedback_needed",
        feedbackOpen: !!form?.isOpen,
      });
    }
  }

  return apiResponse(res, 200, "Result fetched", {
    state: "published",
    ...(await learnerResult(programme, enrolment)),
  });
});
