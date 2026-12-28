import asyncHandler from "../utils/asyncHandler.js";
import ApiError from "../utils/ApiError.js";
import apiResponse from "../utils/apiResponse.js";
import {
  FEEDBACK_TYPES,
  OfflineFeedbackForm,
  OfflineFeedbackResponse,
} from "./models.js";
import { cleanEnum, cleanText, isDuplicateKey, personOf, round2 } from "./helpers.js";

export const MAX_RATING = 5;
const MAX_QUESTIONS = 40;

const cleanQuestions = (value) => {
  if (!Array.isArray(value) || !value.length || value.length > MAX_QUESTIONS) {
    throw new ApiError(400, `Add between 1 and ${MAX_QUESTIONS} questions`);
  }
  return value.map((question, index) => {
    const label = `Question ${index + 1}`;
    const type = cleanEnum(question?.type, `${label} type`, FEEDBACK_TYPES);
    let options = [];
    if (type === "choice") {
      if (!Array.isArray(question.options) || question.options.length < 2 || question.options.length > 10) {
        throw new ApiError(400, `${label} needs 2 to 10 options`);
      }
      options = question.options.map((o, i) => cleanText(o, `${label} option ${i + 1}`, { max: 200 }));
      if (new Set(options).size !== options.length) {
        throw new ApiError(400, `${label} has two identical options`);
      }
    }
    return {
      type,
      text: cleanText(question.text, `${label} text`, { max: 1000 }),
      options,
      required: question.required !== false,
    };
  });
};

export const summariseFeedback = (form, responses) =>
  form.questions.map((q) => {
    const key = String(q._id);
    const answers = responses
      .map((r) => r.answers?.[key])
      .filter((a) => a !== undefined && a !== null && a !== "");
    const base = { id: key, type: q.type, text: q.text, count: answers.length };
    if (q.type === "rating") {
      return {
        ...base,
        average: answers.length
          ? round2(answers.reduce((sum, a) => sum + a, 0) / answers.length)
          : null,
        counts: Array.from({ length: MAX_RATING }, (_, i) => ({
          label: String(i + 1),
          count: answers.filter((a) => a === i + 1).length,
        })),
      };
    }
    if (q.type === "choice") {
      return {
        ...base,
        counts: q.options.map((label, i) => ({
          label,
          count: answers.filter((a) => a === i).length,
        })),
      };
    }
    return base;
  });

/** Readable text of one answer, for screens and reports. */
export const answerText = (question, answer) => {
  if (answer === undefined || answer === null || answer === "") return "";
  if (question.type === "choice") return question.options[answer] ?? "";
  return String(answer);
};

export const loadFeedback = async (programmeId) => {
  const form = await OfflineFeedbackForm.findOne({ programme: programmeId }).lean();
  const responses = form
    ? await OfflineFeedbackResponse.find({ programme: programmeId })
        .populate("learner", "name email mobile")
        .sort({ createdAt: 1 })
        .lean()
    : [];
  return { form, responses };
};

// ── Staff ──────────────────────────────────────────────────────────────────
export const getFeedback = asyncHandler(async (req, res) => {
  const { form, responses } = await loadFeedback(req.programme._id);
  return apiResponse(res, 200, "Feedback fetched", {
    form,
    summary: form ? summariseFeedback(form, responses) : [],
    responses: responses.map((r) => ({
      _id: r._id,
      learner: personOf(r.learner),
      submittedAt: r.createdAt,
      answers: form.questions.map((q) => ({
        id: String(q._id),
        text: answerText(q, r.answers?.[String(q._id)]),
      })),
    })),
  });
});

export const saveFeedbackForm = asyncHandler(async (req, res) => {
  const questions = cleanQuestions(req.body?.questions);
  if (await OfflineFeedbackResponse.exists({ programme: req.programme._id })) {
    throw new ApiError(409, "Learners have already responded, so the questions cannot be changed");
  }
  const form = await OfflineFeedbackForm.findOneAndUpdate(
    { programme: req.programme._id },
    { $set: { questions }, $setOnInsert: { isOpen: false } },
    { new: true, upsert: true },
  );
  return apiResponse(res, 200, "Feedback form saved", form);
});

export const setFeedbackOpen = asyncHandler(async (req, res) => {
  const isOpen = req.body?.isOpen === true;
  const form = await OfflineFeedbackForm.findOneAndUpdate(
    { programme: req.programme._id },
    { $set: { isOpen } },
    { new: true },
  );
  if (!form) throw new ApiError(409, "Save the feedback form first");
  return apiResponse(res, 200, isOpen ? "Feedback opened" : "Feedback closed", form);
});

// ── Learner ────────────────────────────────────────────────────────────────
export const getMyFeedback = asyncHandler(async (req, res) => {
  const [form, response] = await Promise.all([
    OfflineFeedbackForm.findOne({ programme: req.programme._id }).lean(),
    OfflineFeedbackResponse.findOne({
      programme: req.programme._id,
      learner: req.user._id,
    }).lean(),
  ]);
  const canAnswer = !!form?.isOpen && !response;
  return apiResponse(res, 200, "Feedback fetched", {
    state: response ? "submitted" : form?.isOpen ? "open" : "closed",
    submittedAt: response?.createdAt || null,
    questions: canAnswer
      ? form.questions.map((q) => ({
          id: String(q._id),
          type: q.type,
          text: q.text,
          options: q.options,
          required: q.required,
        }))
      : [],
  });
});

const cleanAnswers = (form, value) => {
  if (!value || typeof value !== "object") throw new ApiError(400, "Invalid answers");
  const answers = {};
  form.questions.forEach((question, index) => {
    const label = `Question ${index + 1}`;
    const key = String(question._id);
    const answer = value[key];
    if (answer === undefined || answer === null || answer === "") {
      if (question.required) throw new ApiError(400, `Please answer question ${index + 1}`);
      return;
    }
    if (question.type === "text") {
      const text = cleanText(answer, label, { max: 3000, required: question.required, multiline: true });
      if (text) answers[key] = text;
      return;
    }
    const [min, max] = question.type === "rating" ? [1, MAX_RATING] : [0, question.options.length - 1];
    if (!Number.isInteger(answer) || answer < min || answer > max) {
      throw new ApiError(400, `${label} has an invalid answer`);
    }
    answers[key] = answer;
  });
  return answers;
};

export const submitMyFeedback = asyncHandler(async (req, res) => {
  const form = await OfflineFeedbackForm.findOne({ programme: req.programme._id });
  if (!form?.isOpen) throw new ApiError(409, "Feedback is not open");
  try {
    await OfflineFeedbackResponse.create({
      form: form._id,
      programme: req.programme._id,
      learner: req.user._id,
      answers: cleanAnswers(form, req.body?.answers),
    });
  } catch (err) {
    if (isDuplicateKey(err)) throw new ApiError(409, "You have already submitted your feedback");
    throw err;
  }
  return apiResponse(res, 201, "Thank you for your feedback");
});
