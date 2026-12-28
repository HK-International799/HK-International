import { OfflineAttempt, OfflineEnrolment, OfflinePaper } from "./models.js";
import { personOf, round2 } from "./helpers.js";
import { attemptsAllowed, marksOf, settleProgramme, totalMarks } from "./attemptService.js";

const percent = (marks, total) => (total > 0 ? round2((marks / total) * 100) : 0);

/** A paper counts towards the result once it has been opened, taken or published. */
const counts = (paper, attempts) =>
  paper.isOpen ||
  paper.resultsPublished ||
  attempts.some((a) => String(a.paper) === String(paper._id));

/** Best marked attempt; if none is marked yet, the latest submitted one. */
const pickAttempt = (attempts) => {
  const marked = attempts.filter((a) => a.status === "marked");
  if (marked.length) {
    return marked.reduce((best, a) =>
      percent(marksOf(a), totalMarks(a.questionSnapshot)) >
      percent(marksOf(best), totalMarks(best.questionSnapshot))
        ? a
        : best,
    );
  }
  return attempts.find((a) => a.status === "submitted") || attempts[0] || null;
};

const RESULT_LABELS = {
  pass: "Pass",
  fail: "Fail",
  awaiting: "Awaiting marking",
  incomplete: "Incomplete",
  none: "No tests",
};
export const resultLabel = (result) => RESULT_LABELS[result];

const resultFor = (papers, attempts, passMark) => {
  const items = papers.map((paper) => {
    const own = attempts.filter((a) => String(a.paper) === String(paper._id));
    const attempt = pickAttempt(own);
    const isMarked = attempt?.status === "marked";
    const total = totalMarks(attempt ? attempt.questionSnapshot : paper.questions);
    const marks = isMarked ? marksOf(attempt) : null;
    return {
      paperId: String(paper._id),
      title: paper.title,
      type: paper.type,
      published: paper.resultsPublished,
      attempt,
      attempts: own.length,
      state: !attempt
        ? "not_attempted"
        : isMarked
          ? "marked"
          : attempt.status === "in_progress"
            ? "in_progress"
            : "submitted",
      marks,
      total,
      percent: isMarked ? percent(marks, total) : null,
    };
  });

  const marks = round2(items.reduce((sum, i) => sum + (i.marks || 0), 0));
  const total = round2(items.reduce((sum, i) => sum + i.total, 0));
  const overall = percent(marks, total);

  let result = overall >= passMark ? "pass" : "fail";
  if (!items.length) result = "none";
  else if (items.some((i) => ["not_attempted", "in_progress"].includes(i.state))) result = "incomplete";
  else if (items.some((i) => i.state === "submitted")) result = "awaiting";

  return { items, marks, total, percent: overall, result };
};

const load = async (programme, extra = {}) => {
  await settleProgramme(programme._id, extra);
  const [papers, attempts] = await Promise.all([
    OfflinePaper.find({ programme: programme._id }).sort({ createdAt: 1 }).lean(),
    OfflineAttempt.find({ programme: programme._id, ...extra }).sort({ attemptNo: -1 }).lean(),
  ]);
  return { papers, attempts };
};

/** Every active learner's result, for staff and reports. */
export const programmeResults = async (programme) => {
  const [{ papers, attempts }, enrolments] = await Promise.all([
    load(programme),
    OfflineEnrolment.find({ programme: programme._id, status: "active" })
      .populate("learner", "name email mobile")
      .lean(),
  ]);
  const counted = papers.filter((p) => counts(p, attempts));
  const rows = enrolments
    .filter((e) => e.learner)
    .map((e) => ({
      learner: personOf(e.learner),
      ...resultFor(
        counted,
        attempts.filter((a) => String(a.learner) === String(e.learner._id)),
        programme.passMark,
      ),
    }))
    .sort((a, b) => a.learner.name.localeCompare(b.learner.name));
  return { papers: counted, attempts, rows };
};

/** One learner's own result, from published papers only. */
export const learnerResult = async (programme, enrolment) => {
  const { papers, attempts } = await load(programme, { learner: enrolment.learner });
  // Papers other learners have taken count too, so the result is not shown as
  // complete while this learner still has a test to take.
  const taken = (await OfflineAttempt.distinct("paper", { programme: programme._id })).map(String);
  const counted = papers.filter(
    (p) => p.isOpen || p.resultsPublished || taken.includes(String(p._id)),
  );
  const visible = counted.filter((p) => p.resultsPublished);
  const result = resultFor(visible, attempts, programme.passMark);

  const items = result.items.map(({ attempt, ...item }) => {
    const canRetake = item.attempts < attemptsAllowed(enrolment, item.paperId);
    const busy = attempts.some((a) => String(a.paper) === item.paperId && a.status === "in_progress");
    // Correct answers stay hidden while the learner can still take this test.
    const showAnswers = !!attempt && attempt.status === "marked" && !canRetake && !busy;
    return {
      ...item,
      attemptNo: attempt?.attemptNo || null,
      canRetake,
      questions: showAnswers
        ? attempt.questionSnapshot.map((q) => ({
            id: q._id,
            text: q.text,
            options: q.options,
            marks: q.marks,
            answer: attempt.answers?.[q._id] ?? null,
            awarded:
              q.type === "mcq"
                ? attempt.answers?.[q._id] === q.correctIndex
                  ? q.marks
                  : 0
                : attempt.manualMarks?.[q._id] ?? null,
            correctIndex: q.correctIndex,
            modelAnswer: q.modelAnswer,
            comment: attempt.comments?.[q._id] || "",
          }))
        : null,
    };
  });

  const complete = counted.length > 0 && visible.length === counted.length;
  return {
    items,
    complete,
    passMark: programme.passMark,
    ...(complete
      ? { marks: result.marks, total: result.total, percent: result.percent, result: result.result }
      : {}),
  };
};
