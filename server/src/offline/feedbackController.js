import asyncHandler from "../utils/asyncHandler.js";
import ApiError from "../utils/ApiError.js";
import apiResponse from "../utils/apiResponse.js";
import mongoose from "mongoose";
import {
  FEEDBACK_TYPES,
  OfflineFeedbackForm,
  OfflineFeedbackResponse,
} from "./models.js";
import { audit, cleanEnum, cleanText, isDuplicateKey, personOf, round2 } from "./helpers.js";

export const MAX_RATING = 5;
const MAX_QUESTIONS = 40;

const versionOf = (form) => form.version || 1;

const snapshotOf = (form) =>
  form.questions.map((q) => ({
    _id: String(q._id),
    type: q.type,
    text: q.text,
    options: [...q.options],
    required: q.required !== false,
  }));

/**
 * Existing questions keep their id. A question whose type changed is a new
 * question, because its old answers no longer fit.
 */
const cleanQuestions = (value, current = []) => {
  if (!Array.isArray(value) || !value.length || value.length > MAX_QUESTIONS) {
    throw new ApiError(400, `Add between 1 and ${MAX_QUESTIONS} questions`);
  }
  const typeOf = new Map(current.map((q) => [q._id, q.type]));
  const usedIds = new Set();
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
    let id = typeof question._id === "string" ? question._id : "";
    if (usedIds.has(id)) throw new ApiError(400, `${label} is in the form twice`);
    if (typeOf.get(id) !== type) id = String(new mongoose.Types.ObjectId());
    usedIds.add(id);
    return {
      _id: id,
      type,
      text: cleanText(question.text, `${label} text`, { max: 1000 }),
      options,
      required: question.required !== false,
    };
  });
};

/** The questions exactly as this learner saw them. */
export const questionsAnswered = (form, response) => response.questionSnapshot || form.questions;

const wording = (q) => JSON.stringify([String(q._id), q.type, q.text]);

/**
 * Every question to report on: the current form first, then earlier wordings and
 * deleted questions that still have responses. Options are merged by their text.
 */
export const reportQuestions = (form, responses) => {
  const groups = new Map();
  const add = (q, current) => {
    const key = wording(q);
    if (!groups.has(key)) {
      groups.set(key, { key, type: q.type, text: q.text, options: [], current });
    }
    const group = groups.get(key);
    for (const option of q.options) if (!group.options.includes(option)) group.options.push(option);
  };
  form.questions.forEach((q) => add(q, true));
  for (const response of responses) questionsAnswered(form, response).forEach((q) => add(q, false));
  return [...groups.values()];
};

/** One learner's answer to a report question: a rating number or readable text. */
export const answerFor = (form, response, group) => {
  const question = questionsAnswered(form, response).find((q) => wording(q) === group.key);
  if (!question) return ""; // this learner was not asked
  const raw = response.answers?.[String(question._id)];
  return question.type === "rating" ? (raw ?? "") : answerText(question, raw);
};

export const summariseFeedback = (form, responses) =>
  reportQuestions(form, responses).map((q) => {
    const answers = responses.map((r) => answerFor(form, r, q)).filter((a) => a !== "");
    const base = { id: q.key, type: q.type, text: q.text, current: q.current, count: answers.length };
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
        counts: q.options.map((label) => ({
          label,
          count: answers.filter((a) => a === label).length,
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
    form: form && { ...form, version: versionOf(form) },
    summary: form ? summariseFeedback(form, responses) : [],
    responses: responses.map((r) => ({
      _id: r._id,
      learner: personOf(r.learner),
      submittedAt: r.createdAt,
      answers: questionsAnswered(form, r).map((q) => ({
        id: String(q._id),
        question: q.text,
        text: answerText(q, r.answers?.[String(q._id)]),
      })),
    })),
  });
});

export const saveFeedbackForm = asyncHandler(async (req, res) => {
  const programme = req.programme._id;
  const current = await OfflineFeedbackForm.findOne({ programme }).lean();
  const changed = () =>
    new ApiError(409, "This form was changed by someone else. Reload the page and make your changes again.");
  if (current && req.body?.version !== versionOf(current)) throw changed();

  const before = current ? snapshotOf(current) : [];
  const questions = cleanQuestions(req.body?.questions, before);
  if (current && JSON.stringify(questions) === JSON.stringify(before)) {
    return apiResponse(res, 200, "Feedback form saved", { ...current, version: versionOf(current) });
  }

  if (!current) {
    try {
      const form = await OfflineFeedbackForm.create({ programme, questions });
      return apiResponse(res, 200, "Feedback form saved", form);
    } catch (err) {
      if (isDuplicateKey(err)) throw changed();
      throw err;
    }
  }

  // Responses from before question copies existed get theirs now, while the form
  // still reads the way those learners saw it.
  await OfflineFeedbackResponse.updateMany(
    { programme, questionSnapshot: null },
    { $set: { questionSnapshot: before, formVersion: versionOf(current) } },
    { timestamps: false },
  );
  const form = await OfflineFeedbackForm.findOneAndUpdate(
    { _id: current._id, version: current.version ?? null },
    { $set: { questions, version: versionOf(current) + 1 } },
    { new: true },
  );
  if (!form) throw changed();
  await audit(req, "feedback_form_changed", {
    target: `Version ${form.version}`,
    before,
    after: questions,
  });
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
    version: canAnswer ? versionOf(form) : null,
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
  // Pages opened before this check existed send no version; version 1 is all they can have.
  if ((req.body?.version ?? 1) !== versionOf(form)) {
    throw new ApiError(409, "The feedback form was updated. Please reload it and check your answers.", {
      formUpdated: true,
    });
  }
  try {
    await OfflineFeedbackResponse.create({
      form: form._id,
      programme: req.programme._id,
      learner: req.user._id,
      answers: cleanAnswers(form, req.body?.answers),
      formVersion: versionOf(form),
      questionSnapshot: snapshotOf(form),
    });
  } catch (err) {
    if (isDuplicateKey(err)) throw new ApiError(409, "You have already submitted your feedback");
    throw err;
  }
  return apiResponse(res, 201, "Thank you for your feedback");
});
