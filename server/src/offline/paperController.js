import asyncHandler from "../utils/asyncHandler.js";
import ApiError from "../utils/ApiError.js";
import apiResponse from "../utils/apiResponse.js";
import { OfflineAttempt, OfflinePaper, PAPER_TYPES } from "./models.js";
import { audit, cleanEnum, cleanId, cleanNumber, cleanText } from "./helpers.js";
import { settleProgramme, totalMarks } from "./attemptService.js";

const MAX_QUESTIONS = 100;

const cleanQuestion = (question, index, type, current) => {
  const label = `Question ${index + 1}`;
  const existing =
    question?._id && current.find((q) => String(q._id) === String(question._id));
  const fields = {
    ...(existing ? { _id: existing._id } : {}),
    text: cleanText(question?.text, `${label} text`, { max: 3000, multiline: true }),
    marks: cleanNumber(question?.marks, `${label} marks`, { min: 0.25, max: 100 }),
  };

  if (type === "written") {
    return {
      ...fields,
      options: [],
      correctIndex: null,
      modelAnswer: cleanText(question.modelAnswer, `${label} model answer`, {
        max: 5000,
        required: false,
        multiline: true,
      }),
    };
  }

  if (!Array.isArray(question.options) || question.options.length < 2 || question.options.length > 6) {
    throw new ApiError(400, `${label} needs 2 to 6 options`);
  }
  const options = question.options.map((option, i) =>
    cleanText(option, `${label} option ${i + 1}`, { max: 500 }),
  );
  if (new Set(options).size !== options.length) {
    throw new ApiError(400, `${label} has two identical options`);
  }
  return {
    ...fields,
    options,
    correctIndex: cleanNumber(question.correctIndex, `${label} correct answer`, {
      min: 0,
      max: options.length - 1,
      integer: true,
    }),
    modelAnswer: "",
  };
};

const cleanPaper = (body, type, current = []) => {
  if (!Array.isArray(body.questions) || body.questions.length > MAX_QUESTIONS) {
    throw new ApiError(400, `A paper can have at most ${MAX_QUESTIONS} questions`);
  }
  const questions = body.questions.map((q, i) => cleanQuestion(q, i, type, current));
  const ids = questions.filter((q) => q._id).map((q) => String(q._id));
  if (new Set(ids).size !== ids.length) throw new ApiError(400, "A question is repeated");

  return {
    title: cleanText(body.title, "Title", { max: 200 }),
    instructions: cleanText(body.instructions, "Instructions", {
      max: 5000,
      required: false,
      multiline: true,
    }),
    durationMinutes: cleanNumber(body.durationMinutes, "Duration", {
      min: 1,
      max: 300,
      integer: true,
    }),
    questions,
  };
};

const findPaper = async (req) => {
  const paper = await OfflinePaper.findOne({
    _id: cleanId(req.params.paperId, "paper ID"),
    programme: req.programme._id,
  });
  if (!paper) throw new ApiError(404, "Paper not found");
  return paper;
};

export const listPapers = asyncHandler(async (req, res) => {
  await settleProgramme(req.programme._id);
  const [papers, attempts] = await Promise.all([
    OfflinePaper.find({ programme: req.programme._id }).sort({ createdAt: 1 }).lean(),
    OfflineAttempt.find({ programme: req.programme._id }).select("paper status").lean(),
  ]);
  return apiResponse(
    res,
    200,
    "Papers fetched",
    papers.map((paper) => {
      const own = attempts.filter((a) => String(a.paper) === String(paper._id));
      return {
        ...paper,
        totalMarks: totalMarks(paper.questions),
        attempts: {
          total: own.length,
          inProgress: own.filter((a) => a.status === "in_progress").length,
          toMark: own.filter((a) => a.status === "submitted").length,
        },
      };
    }),
  );
});

export const createPaper = asyncHandler(async (req, res) => {
  const type = cleanEnum(req.body?.type, "Type", PAPER_TYPES);
  const paper = await OfflinePaper.create({
    ...cleanPaper(req.body, type),
    type,
    programme: req.programme._id,
  });
  return apiResponse(res, 201, "Paper created", paper);
});

/** Earlier attempts keep their own copy of the questions, so they do not change. */
export const updatePaper = asyncHandler(async (req, res) => {
  const paper = await findPaper(req);
  const fields = cleanPaper(req.body || {}, paper.type, paper.questions);
  if (paper.isOpen && !fields.questions.length) {
    throw new ApiError(409, "Close the test before removing every question");
  }
  paper.set(fields);
  paper.version += 1;
  await paper.save();
  return apiResponse(res, 200, "Paper updated", paper);
});

export const setPaperOpen = asyncHandler(async (req, res) => {
  const paper = await findPaper(req);
  const isOpen = req.body?.isOpen === true;
  if (isOpen && !paper.questions.length) throw new ApiError(409, "Add questions before opening the test");
  if (isOpen && req.programme.status !== "active") {
    throw new ApiError(409, "Make the programme active before opening a test");
  }
  paper.isOpen = isOpen;
  await paper.save();
  await audit(req, isOpen ? "test_opened" : "test_closed", { target: paper.title });
  return apiResponse(res, 200, isOpen ? "Test opened" : "Test closed", paper);
});

export const deletePaper = asyncHandler(async (req, res) => {
  const paper = await findPaper(req);
  if (await OfflineAttempt.exists({ paper: paper._id })) {
    throw new ApiError(409, "Learners have taken this test, so it cannot be deleted. Close it instead.");
  }
  await paper.deleteOne();
  return apiResponse(res, 200, "Paper deleted");
});

// ── Publish results ────────────────────────────────────────────────────────
export const publishResults = asyncHandler(async (req, res) => {
  const { paperIds, publish, confirmUnmarked } = req.body || {};
  if (typeof publish !== "boolean") throw new ApiError(400, "Choose publish or unpublish");
  if (!Array.isArray(paperIds) || !paperIds.length) throw new ApiError(400, "Choose a paper");
  const ids = [...new Set(paperIds.map((id) => cleanId(id, "paper ID")))];
  const papers = await OfflinePaper.find({ _id: { $in: ids }, programme: req.programme._id });
  if (papers.length !== ids.length) throw new ApiError(404, "Paper not found");

  if (publish) {
    // Correct answers become visible, so stop new starts first.
    await OfflinePaper.updateMany({ _id: { $in: ids } }, { $set: { isOpen: false } });
    await settleProgramme(req.programme._id);

    if (await OfflineAttempt.exists({ paper: { $in: ids }, status: "in_progress" })) {
      throw new ApiError(
        409,
        "Some learners are still taking this test. It is now closed to new starts; publish again when they finish.",
      );
    }
    const unmarked = await OfflineAttempt.countDocuments({
      paper: { $in: ids },
      status: "submitted",
    });
    if (unmarked && confirmUnmarked !== true) {
      throw new ApiError(409, `${unmarked} attempt(s) are not marked yet`, { unmarked });
    }
  }

  await OfflinePaper.updateMany({ _id: { $in: ids } }, { $set: { resultsPublished: publish } });
  await audit(req, publish ? "results_published" : "results_unpublished", {
    target: papers.map((p) => p.title).join(", "),
  });
  return apiResponse(res, 200, publish ? "Results published" : "Results hidden");
});
