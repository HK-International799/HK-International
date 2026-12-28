import { OfflineAttempt } from "./models.js";
import { round2 } from "./helpers.js";

export const totalMarks = (questions) =>
  round2(questions.reduce((sum, q) => sum + (q.marks || 0), 0));

/** Highest attempt number this learner may start. */
export const attemptsAllowed = (enrolment, paperId) =>
  Math.max(
    1,
    ...enrolment.retakes
      .filter((r) => String(r.paper) === String(paperId))
      .map((r) => r.attemptNo),
  );

/** The only question shape a learner may receive during a test. */
export const publicQuestion = (question) => ({
  id: String(question._id),
  text: question.text,
  options: question.options,
  marks: question.marks,
});

/** Copy stored in the attempt. */
export const snapshotOf = (paper) =>
  paper.questions.map((q) => ({
    _id: String(q._id),
    text: q.text,
    options: [...q.options],
    correctIndex: q.correctIndex,
    marks: q.marks,
    modelAnswer: q.modelAnswer,
    type: paper.type,
  }));

export const isMcq = (attempt) => attempt.questionSnapshot[0]?.type === "mcq";

const autoMark = (attempt) =>
  round2(
    attempt.questionSnapshot.reduce(
      (sum, q) =>
        q.type === "mcq" && attempt.answers?.[q._id] === q.correctIndex ? sum + q.marks : sum,
      0,
    ),
  );

export const marksOf = (attempt) =>
  round2(
    (attempt.autoMarks || 0) +
      Object.values(attempt.manualMarks || {}).reduce((sum, m) => sum + (Number(m) || 0), 0),
  );

export const questionMarks = (attempt, question) =>
  question.type === "mcq"
    ? attempt.answers?.[question._id] === question.correctIndex
      ? question.marks
      : 0
    : attempt.manualMarks?.[question._id] ?? null;

const isOverdue = (attempt) =>
  attempt.status === "in_progress" && new Date(attempt.expiresAt) <= new Date();

/**
 * Brings one attempt up to date. Works without a background job: it runs whenever
 * the attempt is read. Two steps, so an answer saved at the same moment as the
 * submission is either refused or counted, never lost.
 */
export const settleAttempt = async (attempt) => {
  let current = attempt;

  if (isOverdue(current)) {
    current =
      (await OfflineAttempt.findOneAndUpdate(
        { _id: current._id, status: "in_progress" },
        { $set: { status: "submitted", submittedAt: current.expiresAt } },
        { new: true },
      )) || (await OfflineAttempt.findById(current._id));
  }

  if (current.status === "submitted" && current.autoMarks === null) {
    current = await OfflineAttempt.findOneAndUpdate(
      { _id: current._id },
      {
        $set: {
          autoMarks: autoMark(current),
          ...(isMcq(current) ? { status: "marked" } : {}),
        },
      },
      { new: true },
    );
  }
  return current;
};

/** Learner pressed Submit. */
export const submitAttempt = async (attempt) => {
  const submitted = await OfflineAttempt.findOneAndUpdate(
    { _id: attempt._id, status: "in_progress", expiresAt: { $gt: new Date() } },
    { $set: { status: "submitted", submittedAt: new Date() } },
    { new: true },
  );
  return settleAttempt(submitted || (await OfflineAttempt.findById(attempt._id)));
};

/** Finalises every overdue attempt of a programme (optionally one learner's). */
export const settleProgramme = async (programmeId, extra = {}) => {
  const pending = await OfflineAttempt.find({
    programme: programmeId,
    ...extra,
    $or: [
      { status: "in_progress", expiresAt: { $lte: new Date() } },
      { status: "submitted", autoMarks: null },
    ],
  });
  for (const attempt of pending) await settleAttempt(attempt);
};
