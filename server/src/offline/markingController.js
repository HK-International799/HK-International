import asyncHandler from "../utils/asyncHandler.js";
import ApiError from "../utils/ApiError.js";
import apiResponse from "../utils/apiResponse.js";
import { OfflineAttempt, OfflineEnrolment, OfflinePaper } from "./models.js";
import {
  audit,
  cleanId,
  cleanNumber,
  cleanReason,
  cleanText,
  personOf,
} from "./helpers.js";
import {
  attemptsAllowed,
  isMcq,
  marksOf,
  settleAttempt,
  settleProgramme,
  totalMarks,
} from "./attemptService.js";

const summaryOf = (attempt) => ({
  _id: attempt._id,
  paper: attempt.paper,
  learner: personOf(attempt.learner),
  attemptNo: attempt.attemptNo,
  status: attempt.status,
  startedAt: attempt.startedAt,
  expiresAt: attempt.expiresAt,
  submittedAt: attempt.submittedAt,
  marks: attempt.status === "marked" ? marksOf(attempt) : null,
  total: totalMarks(attempt.questionSnapshot),
});

export const listAttempts = asyncHandler(async (req, res) => {
  await settleProgramme(req.programme._id);
  const filter = { programme: req.programme._id };
  if (req.query.paperId) filter.paper = cleanId(req.query.paperId, "paper ID");
  const attempts = await OfflineAttempt.find(filter)
    .populate("learner", "name email mobile")
    .sort({ startedAt: -1 })
    .lean();
  return apiResponse(res, 200, "Attempts fetched", attempts.map(summaryOf));
});

const findAttempt = async (req) => {
  const attempt = await OfflineAttempt.findOne({
    _id: cleanId(req.params.attemptId, "attempt ID"),
    programme: req.programme._id,
  });
  if (!attempt) throw new ApiError(404, "Attempt not found");
  return settleAttempt(attempt);
};

export const getAttempt = asyncHandler(async (req, res) => {
  const attempt = await findAttempt(req);
  await attempt.populate([
    { path: "learner", select: "name email mobile" },
    { path: "markedBy", select: "name" },
    { path: "paper", select: "title type" },
  ]);
  return apiResponse(res, 200, "Attempt fetched", {
    ...summaryOf(attempt),
    paper: attempt.paper,
    questions: attempt.questionSnapshot,
    answers: attempt.answers,
    manualMarks: attempt.manualMarks,
    comments: attempt.comments,
    markedBy: attempt.markedBy?.name || "",
  });
});

/** Written answers only. Changing marks that were already given needs a reason. */
export const markAttempt = asyncHandler(async (req, res) => {
  const attempt = await findAttempt(req);
  if (attempt.status === "in_progress") {
    throw new ApiError(409, "This learner is still taking the test");
  }
  if (isMcq(attempt)) throw new ApiError(409, "MCQ tests are marked automatically");

  const { marks = {}, comments = {} } = req.body || {};
  if (!marks || typeof marks !== "object" || !comments || typeof comments !== "object") {
    throw new ApiError(400, "Invalid marks");
  }

  const nextMarks = { ...attempt.manualMarks };
  const nextComments = { ...attempt.comments };
  let changedExisting = false;
  attempt.questionSnapshot.forEach((question, index) => {
    const label = `Question ${index + 1}`;
    const value = marks[question._id];
    if (value !== undefined && value !== null && value !== "") {
      const mark = cleanNumber(value, `${label} marks`, { min: 0, max: question.marks });
      const old = attempt.manualMarks?.[question._id];
      if (old !== undefined && old !== mark) changedExisting = true;
      nextMarks[question._id] = mark;
    }
    if (comments[question._id] !== undefined) {
      nextComments[question._id] = cleanText(comments[question._id], `${label} comment`, {
        max: 2000,
        required: false,
        multiline: true,
      });
    }
  });

  const reason = changedExisting
    ? cleanReason(req.body.reason)
    : cleanText(req.body.reason, "Reason", { max: 500, required: false, multiline: true });
  const complete = attempt.questionSnapshot.every((q) => nextMarks[q._id] !== undefined);

  // The version check stops two tutors from overwriting each other's marks.
  const updated = await OfflineAttempt.findOneAndUpdate(
    { _id: attempt._id, updatedAt: attempt.updatedAt },
    {
      $set: {
        manualMarks: nextMarks,
        comments: nextComments,
        status: complete ? "marked" : "submitted",
        markedBy: req.user._id,
      },
    },
    { new: true },
  ).populate("learner", "name email mobile");
  if (!updated) {
    throw new ApiError(409, "Someone else has just marked this attempt. Reopen it and try again.");
  }

  await audit(req, changedExisting ? "marks_changed" : "marks_given", {
    target: `${updated.learner?.name || "Learner"} (${updated.learner?.email || ""}), attempt ${updated.attemptNo}`,
    before: { marks: attempt.manualMarks },
    after: { marks: nextMarks },
    reason,
  });
  return apiResponse(
    res,
    200,
    complete ? "Marks saved" : "Saved. Some answers still need marks.",
    summaryOf(updated),
  );
});

/** Allows one more attempt. Earlier attempts are kept. */
export const allowRetake = asyncHandler(async (req, res) => {
  const paperId = cleanId(req.body?.paperId, "paper ID");
  const learnerId = cleanId(req.body?.learnerId, "learner ID");
  const reason = cleanReason(req.body?.reason);

  const [paper, enrolment] = await Promise.all([
    OfflinePaper.findOne({ _id: paperId, programme: req.programme._id }),
    OfflineEnrolment.findOne({
      programme: req.programme._id,
      learner: learnerId,
      status: "active",
    }).populate("learner", "name email"),
  ]);
  if (!paper) throw new ApiError(404, "Paper not found");
  if (!enrolment) throw new ApiError(404, "Learner not found in this programme");

  await settleProgramme(req.programme._id, { learner: learnerId });
  const attempts = await OfflineAttempt.find({ paper: paperId, learner: learnerId })
    .select("status")
    .lean();
  const allowed = attemptsAllowed(enrolment, paperId);
  if (attempts.some((a) => a.status === "in_progress")) {
    throw new ApiError(409, "This learner is still taking the test");
  }
  if (attempts.length < allowed) {
    throw new ApiError(409, "This learner can already take this test");
  }

  await OfflineEnrolment.updateOne(
    { _id: enrolment._id },
    {
      $push: {
        retakes: { paper: paperId, attemptNo: allowed + 1, by: req.user._id, at: new Date() },
      },
    },
  );

  await audit(req, "retake_allowed", {
    target: `${enrolment.learner?.name} (${enrolment.learner?.email}), ${paper.title}`,
    before: { attemptsAllowed: allowed },
    after: { attemptsAllowed: allowed + 1 },
    reason,
  });
  return apiResponse(
    res,
    200,
    paper.isOpen ? "Retake allowed" : "Retake allowed. Open the test so the learner can start.",
  );
});
