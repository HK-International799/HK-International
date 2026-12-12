


// /**
//  * Assignment Service
//  * All business logic for assignments — keeps controllers thin.
//  */

// import Assignment from "../models/Assignment.js";
// import Question from "../models/Question.js";
// import Submission from "../models/Submission.js";
// import Answer from "../models/Answer.js";
// import Course from "../models/Course.js";
// import User from "../models/User.js";
// import ApiError from "../utils/ApiError.js";
// import {
//   uploadPdfToCloudinary,
//   deletePdfFromCloudinary,
// } from "../utils/cloudinaryPdf.js";
// import {
//   addVariantFromAssignmentForm,
//   validatePdfUpload,
//   applyLearnerPaperView,
//   applyLearnerPaperViewOne,
//   cleanupPaperAssignmentsForSlot,
//   allSlotPublicIds,
//   loadSlotForVariantEdit,
// } from "./paperAssignmentService.js";
// import {
//   parseVariantsField,
//   prepareVariantBatch,
//   executeVariantBatch,
//   finalizeVariantBatch,
// } from "./variantBatchService.js";
// import mongoose from "mongoose";

// // ─── helpers ─────────────────────────────────────────────────────────────────

// // Multer-shaped object for the paper-variant helpers.
// const asUploadedFile = (buffer, originalname, mimetype) => ({
//   buffer,
//   originalname,
//   mimetype: mimetype || (/\.pdf$/i.test(originalname || "") ? "application/pdf" : ""),
//   size: buffer?.length || 0,
// });

// const assertEnrolled = (user, courseId) => {
//   const enrolled = user.enrolledCourses?.some(
//     (id) => id.toString() === courseId.toString()
//   );
//   if (!enrolled) throw new ApiError(403, "You are not enrolled in this course");
// };

// // ─── CREATE ───────────────────────────────────────────────────────────────────

// export const createAssignmentService = async ({
//   title,
//   description,
//   courseId,
//   dueDate,
//   questions = [],
//   totalMarks,
//   isPublished,
//   createdBy,
//   fileBuffer,
//   fileOriginalName,
//   fileMimeType,
//   // ✅ Module 1 — Assessment Creation (all optional, safe defaults on model)
//   assessmentType,
//   moduleId,
//   instructions,
//   passingMarks,
//   maxAttempts,
//   allowResubmission,
//   maxResubmissions,
//   requireAdminApproval,
//   showCorrectAnswers,
//   gradingPrompt,
//   answerKey,
//   useAnswerKeyForGrading,
//   aiGradingEnabled,
//   status,
//   // ✅ One-request variants (create form "Variants" section)
//   variants,
//   variantFiles = [],
//   confirmWarnings,
//   confirmReplace,
//   actor,
// }) => {
//   if (!title || !courseId) {
//     throw new ApiError(400, "title and courseId are required");
//   }

//   const course = await Course.findById(courseId);
//   if (!course) throw new ApiError(404, "Course not found");

//   // Validate ALL variants (files, keys, prompts, totals, activation) before
//   // anything is written, using the slot values this save will create.
//   const variantInput = parseVariantsField(variants);
//   const plannedTotal =
//     totalMarks != null && totalMarks !== ""
//       ? Number(totalMarks)
//       : (Array.isArray(questions) ? questions : []).reduce((sum, q) => sum + (Number(q?.marks) || 0), 0);
//   const isAdminActor = ["admin", "super_admin"].includes(actor?.role);
//   const variantPlan = variantInput?.length
//     ? await prepareVariantBatch(
//         null,
//         {
//           totalMarks: plannedTotal,
//           passingMarks: passingMarks !== undefined ? Number(passingMarks) || 0 : 0,
//           gradingPrompt: isAdminActor ? gradingPrompt || "" : "",
//         },
//         variantInput,
//         variantFiles,
//         actor || { _id: createdBy },
//         { confirmWarnings: confirmWarnings === true || confirmWarnings === "true", confirmReplace: confirmReplace === true || confirmReplace === "true" },
//       )
//     : null;

//   // ✅ Multi-variant papers: an attached file becomes the slot's first PDF
//   // variant. Validate BEFORE creating anything so a bad file never leaves
//   // a half-created assignment behind.
//   const formFile =
//     fileBuffer && fileOriginalName
//       ? asUploadedFile(fileBuffer, fileOriginalName, fileMimeType)
//       : null;
//   if (formFile) validatePdfUpload(formFile);

//   // Insert questions
//   let questionDocs = [];
//   if (Array.isArray(questions) && questions.length > 0) {
//     questionDocs = await Question.insertMany(questions);
//   }

//   // Upload every variant PDF + create grading versions (rolled back below
//   // if the assignment itself cannot be created).
//   const assignmentId = new mongoose.Types.ObjectId();
//   let variantBatch = null;
//   if (variantPlan) {
//     try {
//       variantBatch = await executeVariantBatch(assignmentId, null, variantPlan, actor || { _id: createdBy });
//     } catch (err) {
//       if (questionDocs.length) await Question.deleteMany({ _id: { $in: questionDocs.map((q) => q._id) } });
//       throw err;
//     }
//   }

//   const calculatedTotalMarks =
//     totalMarks != null
//       ? Number(totalMarks)
//       : questionDocs.reduce((sum, q) => sum + (Number(q.marks) || 0), 0);

//   // (file is attached as a paper variant after the document exists — below)
//   const fileData = null;

//   // Resolve isPublished <-> status so both stay consistent regardless
//   // of which one the caller actually sent (legacy callers still only
//   // send isPublished; new admin UI may send status="published" instead)
//   const toBool = (v) => v === true || v === "true";
//   let resolvedStatus = status;
//   let resolvedIsPublished;
//   if (resolvedStatus) {
//     resolvedIsPublished = resolvedStatus === "published";
//   } else {
//     resolvedIsPublished = toBool(isPublished);
//     resolvedStatus = resolvedIsPublished ? "published" : "draft";
//   }

//   let assignment;
//   try {
//   assignment = await Assignment.create({
//     _id: assignmentId,
//     title,
//     description,
//     courseId,
//     dueDate,
//     totalMarks: calculatedTotalMarks,
//     questions: questionDocs.map((q) => q._id),
//     createdBy,
//     file: fileData,
//     isPublished: resolvedIsPublished,
//     status: resolvedStatus,
//     ...(assessmentType && { assessmentType }),
//     ...(moduleId !== undefined && { moduleId: moduleId || null }),
//     ...(instructions !== undefined && { instructions }),
//     ...(passingMarks !== undefined && { passingMarks: Number(passingMarks) || 0 }),
//     ...(maxAttempts !== undefined && { maxAttempts: Number(maxAttempts) || 1 }),
//     ...(allowResubmission !== undefined && { allowResubmission: toBool(allowResubmission) }),
//     ...(maxResubmissions !== undefined && { maxResubmissions: Number(maxResubmissions) || 0 }),
//     ...(requireAdminApproval !== undefined && { requireAdminApproval: toBool(requireAdminApproval) }),
//     ...(showCorrectAnswers !== undefined && { showCorrectAnswers: toBool(showCorrectAnswers) }),
//     ...(gradingPrompt !== undefined && { gradingPrompt }),
//     ...(answerKey !== undefined && { answerKey }),
//     ...(useAnswerKeyForGrading !== undefined && { useAnswerKeyForGrading: toBool(useAnswerKeyForGrading) }),
//     ...(aiGradingEnabled !== undefined && { aiGradingEnabled: toBool(aiGradingEnabled) }),
//     ...(variantBatch && { files: variantBatch.files }),
//   });
//   } catch (err) {
//     // Nothing may stay behind: uploaded PDFs, grading versions, questions.
//     if (variantBatch) await variantBatch.rollback();
//     if (questionDocs.length) await Question.deleteMany({ _id: { $in: questionDocs.map((q) => q._id) } });
//     throw err;
//   }

//   if (variantBatch) await finalizeVariantBatch(assignment._id, assignment.title, variantBatch.summary, actor || { _id: createdBy });

//   if (formFile) {
//     try {
//       await addVariantFromAssignmentForm(assignment._id, formFile, { _id: createdBy });
//     } catch (err) {
//       // Roll back the just-created assignment so the admin can simply retry.
//       if (questionDocs.length) {
//         await Question.deleteMany({ _id: { $in: questionDocs.map((q) => q._id) } });
//       }
//       await Assignment.findByIdAndDelete(assignment._id);
//       throw err;
//     }
//   }

//   return Assignment.findById(assignment._id)
//     .populate("questions")
//     .populate("courseId", "title")
//     .populate("createdBy", "name email");
// };

// // ─── LIST ─────────────────────────────────────────────────────────────────────

// export const getAssignmentsService = async ({
//   user,
//   courseId,
//   page = 1,
//   limit = 50,
//   assessmentType,
// }) => {
//   let filter = {};

//   if (user.role === "student") {
//     const student = await User.findById(user._id).select("enrolledCourses");
//     if (courseId) {
//       assertEnrolled(student, courseId);
//       filter.courseId = courseId;
//     } else {
//       filter.courseId = { $in: student.enrolledCourses };
//     }
//     filter.isPublished = true;
//   } else if (user.role === "tutor") {
//     filter.createdBy = user._id;
//     if (courseId) filter.courseId = courseId;
//   } else {
//     if (courseId) filter.courseId = courseId;
//   }

//   if (assessmentType) filter.assessmentType = assessmentType;

//   const skip = (Number(page) - 1) * Number(limit);
//   const [assignments, total] = await Promise.all([
//     Assignment.find(filter)
//       .select(["admin", "super_admin"].includes(user.role) ? "+answerKey +gradingPrompt" : "-answerKey -gradingPrompt")
//       .populate("questions", user.role === "student" ? "prompt type marks options" : undefined)
//       .populate("courseId", "title")
//       .populate("createdBy", "name")
//       .sort({ createdAt: -1 })
//       .skip(skip)
//       .limit(Number(limit)),
//     Assignment.countDocuments(filter),
//   ]);

//   return {
//     // Learners only ever see their OWN assigned paper variant in `file`
//     // (never the `files` array of all variants).
//     assignments:
//       user.role === "student"
//         ? await applyLearnerPaperView(assignments, user._id)
//         : assignments,
//     total,
//     page: Number(page),
//     limit: Number(limit),
//     totalPages: Math.ceil(total / Number(limit)),
//   };
// };

// // ─── GET BY ID ────────────────────────────────────────────────────────────────

// export const getAssignmentByIdService = async (id, user) => {
//   const assignment = await Assignment.findById(id)
//     .select(["admin", "super_admin"].includes(user.role) ? "+answerKey +gradingPrompt" : "-answerKey -gradingPrompt")
//     .populate("questions", user.role === "student" ? "prompt type marks options" : undefined)
//     .populate("courseId", "title description")
//     .populate("createdBy", "name email");

//   if (!assignment) throw new ApiError(404, "Assignment not found");

//   if (user.role === "student") {
//     if (!assignment.isPublished)
//       throw new ApiError(404, "Assignment not found");
//     const student = await User.findById(user._id).select("enrolledCourses");
//     assertEnrolled(student, assignment.courseId._id);
//     return applyLearnerPaperViewOne(assignment, user._id);
//   } else if (user.role === "tutor") {
//     if (assignment.createdBy._id.toString() !== user._id.toString())
//       throw new ApiError(403, "Access denied");
//   }

//   return assignment;
// };

// // ─── UPDATE ───────────────────────────────────────────────────────────────────

// export const updateAssignmentService = async (
//   id,
//   {
//     title,
//     description,
//     dueDate,
//     questions,
//     totalMarks,
//     isPublished,
//     fileBuffer,
//     fileOriginalName,
//     fileMimeType,
//     // ✅ Module 1 fields
//     assessmentType,
//     moduleId,
//     instructions,
//     passingMarks,
//     maxAttempts,
//     allowResubmission,
//     maxResubmissions,
//     requireAdminApproval,
//     showCorrectAnswers,
//     gradingPrompt,
//     answerKey,
//     useAnswerKeyForGrading,
//     aiGradingEnabled,
//     status,
//     // ✅ One-request variants (edit form "Variants" section)
//     variants,
//     variantFiles = [],
//     confirmWarnings,
//     confirmReplace,
//   },
//   user
// ) => {
//   const variantInput = parseVariantsField(variants);
//   // Converts a legacy single file into files[] (pinning its learners) before
//   // variants are edited, and enforces tutor ownership.
//   if (variantInput) await loadSlotForVariantEdit(id, user);

//   const assignment = await Assignment.findById(id).select("+gradingPrompt");
//   if (!assignment) throw new ApiError(404, "Assignment not found");

//   if (
//     user.role === "tutor" &&
//     assignment.createdBy.toString() !== user._id.toString()
//   ) {
//     throw new ApiError(403, "You can only edit your own assignments");
//   }

//   // Validate + upload ALL variant changes before any field is saved.
//   let variantBatch = null;
//   if (variantInput?.length || (variantFiles || []).length) {
//     const isAdminUser = ["admin", "super_admin"].includes(user.role);
//     const plannedTotal = Array.isArray(questions)
//       ? totalMarks != null && totalMarks !== ""
//         ? Number(totalMarks)
//         : questions.reduce((sum, q) => sum + (Number(q?.marks) || 0), 0)
//       : totalMarks !== undefined
//         ? Number(totalMarks)
//         : assignment.totalMarks;
//     const slotLean = assignment.toObject();
//     const plan = await prepareVariantBatch(
//       slotLean,
//       {
//         totalMarks: plannedTotal,
//         passingMarks: passingMarks !== undefined ? Number(passingMarks) || 0 : assignment.passingMarks,
//         gradingPrompt: isAdminUser && gradingPrompt !== undefined ? gradingPrompt : assignment.gradingPrompt || "",
//       },
//       variantInput || [],
//       variantFiles,
//       user,
//       { confirmWarnings: confirmWarnings === true || confirmWarnings === "true", confirmReplace: confirmReplace === true || confirmReplace === "true" },
//     );
//     variantBatch = await executeVariantBatch(assignment._id, slotLean, plan, user);
//   }

//   if (title !== undefined) assignment.title = title;
//   if (description !== undefined) assignment.description = description;
//   if (dueDate !== undefined) assignment.dueDate = dueDate;

//   const toBool = (v) => v === true || v === "true";

//   // Keep isPublished <-> status in sync no matter which one was sent
//   if (status !== undefined) {
//     assignment.status = status;
//     assignment.isPublished = status === "published";
//   } else if (isPublished !== undefined) {
//     assignment.isPublished = toBool(isPublished);
//     assignment.status = assignment.isPublished
//       ? "published"
//       : assignment.status === "published"
//       ? "draft"
//       : assignment.status;
//   }

//   if (assessmentType !== undefined) assignment.assessmentType = assessmentType;
//   if (moduleId !== undefined) assignment.moduleId = moduleId || null;
//   if (instructions !== undefined) assignment.instructions = instructions;
//   if (passingMarks !== undefined) assignment.passingMarks = Number(passingMarks) || 0;
//   if (maxAttempts !== undefined) assignment.maxAttempts = Number(maxAttempts) || 1;
//   if (allowResubmission !== undefined) assignment.allowResubmission = toBool(allowResubmission);
//   if (maxResubmissions !== undefined) assignment.maxResubmissions = Number(maxResubmissions) || 0;
//   if (requireAdminApproval !== undefined) assignment.requireAdminApproval = toBool(requireAdminApproval);
//   if (showCorrectAnswers !== undefined) assignment.showCorrectAnswers = toBool(showCorrectAnswers);
//   if (["admin", "super_admin"].includes(user.role)) {
//     if (gradingPrompt !== undefined) assignment.gradingPrompt = gradingPrompt;
//     if (answerKey !== undefined) assignment.answerKey = answerKey;
//   }
//   if (useAnswerKeyForGrading !== undefined) assignment.useAnswerKeyForGrading = toBool(useAnswerKeyForGrading);
//   if (aiGradingEnabled !== undefined) assignment.aiGradingEnabled = toBool(aiGradingEnabled);

//   // Replace questions
//   if (Array.isArray(questions)) {
//     if (assignment.questions.length > 0) {
//       await Question.deleteMany({ _id: { $in: assignment.questions } });
//     }
//     const questionDocs =
//       questions.length > 0 ? await Question.insertMany(questions) : [];
//     assignment.questions = questionDocs.map((q) => q._id);
//     assignment.totalMarks =
//       totalMarks != null
//         ? Number(totalMarks)
//         : questionDocs.reduce((sum, q) => sum + (Number(q.marks) || 0), 0);
//   } else if (totalMarks !== undefined) {
//     assignment.totalMarks = Number(totalMarks);
//   }

//   // ✅ Multi-variant papers: validate a new form file up-front (before
//   // any field is saved), then APPEND it as a variant after saving. The old
//   // behaviour deleted and replaced the single file, which would break
//   // learners already assigned to it.
//   const formFile =
//     fileBuffer && fileOriginalName
//       ? asUploadedFile(fileBuffer, fileOriginalName, fileMimeType)
//       : null;
//   if (formFile) validatePdfUpload(formFile);

//   if (variantBatch) {
//     assignment.files = variantBatch.files;
//     // Fail (instead of overwriting) if someone else changed the assignment
//     // since it was loaded — e.g. toggled a variant in another tab.
//     assignment.$where = { updatedAt: assignment.updatedAt };
//   }
//   try {
//     await assignment.save();
//   } catch (err) {
//     if (variantBatch) await variantBatch.rollback();
//     if (err?.name === "DocumentNotFoundError") {
//       throw new ApiError(409, "This assignment was changed by someone else while you were editing. Your changes were not saved; reload and try again.");
//     }
//     throw err;
//   }
//   if (variantBatch) await finalizeVariantBatch(assignment._id, assignment.title, variantBatch.summary, user);

//   if (formFile) {
//     await addVariantFromAssignmentForm(assignment._id, formFile, user);
//   }

//   return Assignment.findById(assignment._id)
//     .populate("questions")
//     .populate("courseId", "title")
//     .populate("createdBy", "name email");
// };

// // ─── DELETE ───────────────────────────────────────────────────────────────────

// export const deleteAssignmentService = async (id, user) => {
//   const assignment = await Assignment.findById(id);
//   if (!assignment) throw new ApiError(404, "Assignment not found");

//   if (
//     user.role === "tutor" &&
//     assignment.createdBy.toString() !== user._id.toString()
//   ) {
//     throw new ApiError(403, "You can only delete your own assignments");
//   }

//   if (assignment.files?.length && await Submission.exists({ assignmentId: id })) throw new ApiError(409, "Archive this slot instead; it has historical variant submissions");
//   if (assignment.questions.length > 0) {
//     await Question.deleteMany({ _id: { $in: assignment.questions } });
//   }

//   const submissions = await Submission.find({
//     assignmentId: assignment._id,
//   }).select("_id");
//   const submissionIds = submissions.map((s) => s._id);
//   if (submissionIds.length > 0) {
//     await Answer.deleteMany({ submissionId: { $in: submissionIds } });
//     await Submission.deleteMany({ assignmentId: assignment._id });
//   }

//   // ✅ Multi-variant papers: remove every variant from storage (legacy
//   // file included, de-duplicated) and every learner ↔ paper assignment, so
//   // nothing is left orphaned.
//   await Promise.all(allSlotPublicIds(assignment).map((pid) => deletePdfFromCloudinary(pid)));
//   await cleanupPaperAssignmentsForSlot(assignment._id);

//   await Assignment.findByIdAndDelete(id);
// };

// // ─── TOGGLE PUBLISH ───────────────────────────────────────────────────────────

// export const togglePublishService = async (id, user) => {
//   const assignment = await Assignment.findById(id);
//   if (!assignment) throw new ApiError(404, "Assignment not found");

//   if (
//     user.role === "tutor" &&
//     assignment.createdBy.toString() !== user._id.toString()
//   ) {
//     throw new ApiError(403, "Access denied");
//   }

//   assignment.isPublished = !assignment.isPublished;
//   assignment.status = assignment.isPublished ? "published" : "draft";
//   await assignment.save();
//   return assignment;
// };











/**
 * Assignment Service
 * All business logic for assignments — keeps controllers thin.
 */

import Assignment from "../models/Assignment.js";
import Question from "../models/Question.js";
import Submission from "../models/Submission.js";
import Answer from "../models/Answer.js";
import Course from "../models/Course.js";
import User from "../models/User.js";
import ApiError from "../utils/ApiError.js";
import {
  uploadPdfToCloudinary,
  deletePdfFromCloudinary,
} from "../utils/cloudinaryPdf.js";
import {
  addVariantFromAssignmentForm,
  validatePdfUpload,
  applyLearnerPaperView,
  applyLearnerPaperViewOne,
  cleanupPaperAssignmentsForSlot,
  allSlotPublicIds,
  loadSlotForVariantEdit,
} from "./paperAssignmentService.js";
import {
  parseVariantsField,
  prepareVariantBatch,
  executeVariantBatch,
  finalizeVariantBatch,
} from "./variantBatchService.js";
import { releaseAwaitingForSlot } from "./variantGradingService.js";
import mongoose from "mongoose";

// ─── helpers ─────────────────────────────────────────────────────────────────

// Multer-shaped object for the paper-variant helpers.
const asUploadedFile = (buffer, originalname, mimetype) => ({
  buffer,
  originalname,
  mimetype: mimetype || (/\.pdf$/i.test(originalname || "") ? "application/pdf" : ""),
  size: buffer?.length || 0,
});

const assertEnrolled = (user, courseId) => {
  const enrolled = user.enrolledCourses?.some(
    (id) => id.toString() === courseId.toString()
  );
  if (!enrolled) throw new ApiError(403, "You are not enrolled in this course");
};

// ─── CREATE ───────────────────────────────────────────────────────────────────

export const createAssignmentService = async ({
  title,
  description,
  courseId,
  dueDate,
  questions = [],
  totalMarks,
  isPublished,
  createdBy,
  fileBuffer,
  fileOriginalName,
  fileMimeType,
  // ✅ Module 1 — Assessment Creation (all optional, safe defaults on model)
  assessmentType,
  moduleId,
  instructions,
  passingMarks,
  maxAttempts,
  allowResubmission,
  maxResubmissions,
  requireAdminApproval,
  showCorrectAnswers,
  gradingPrompt,
  answerKey,
  useAnswerKeyForGrading,
  aiGradingEnabled,
  status,
  // ✅ One-request variants (create form "Variants" section)
  variants,
  variantFiles = [],
  confirmWarnings,
  confirmReplace,
  actor,
}) => {
  if (!title || !courseId) {
    throw new ApiError(400, "title and courseId are required");
  }

  const course = await Course.findById(courseId);
  if (!course) throw new ApiError(404, "Course not found");

  // Validate ALL variants (files, keys, prompts, totals, activation) before
  // anything is written, using the slot values this save will create.
  const variantInput = parseVariantsField(variants);
  const plannedTotal =
    totalMarks != null && totalMarks !== ""
      ? Number(totalMarks)
      : (Array.isArray(questions) ? questions : []).reduce((sum, q) => sum + (Number(q?.marks) || 0), 0);
  const isAdminActor = ["admin", "super_admin"].includes(actor?.role);
  const variantPlan = variantInput?.length
    ? await prepareVariantBatch(
        null,
        {
          totalMarks: plannedTotal,
          passingMarks: passingMarks !== undefined ? Number(passingMarks) || 0 : 0,
          gradingPrompt: isAdminActor ? gradingPrompt || "" : "",
        },
        variantInput,
        variantFiles,
        actor || { _id: createdBy },
        { confirmWarnings: confirmWarnings === true || confirmWarnings === "true", confirmReplace: confirmReplace === true || confirmReplace === "true" },
      )
    : null;

  // ✅ Multi-variant papers: an attached file becomes the slot's first PDF
  // variant. Validate BEFORE creating anything so a bad file never leaves
  // a half-created assignment behind.
  const formFile =
    fileBuffer && fileOriginalName
      ? asUploadedFile(fileBuffer, fileOriginalName, fileMimeType)
      : null;
  if (formFile) validatePdfUpload(formFile);

  // Insert questions
  let questionDocs = [];
  if (Array.isArray(questions) && questions.length > 0) {
    questionDocs = await Question.insertMany(questions);
  }

  // Upload every variant PDF + create grading versions (rolled back below
  // if the assignment itself cannot be created).
  const assignmentId = new mongoose.Types.ObjectId();
  let variantBatch = null;
  if (variantPlan) {
    try {
      variantBatch = await executeVariantBatch(assignmentId, null, variantPlan, actor || { _id: createdBy });
    } catch (err) {
      if (questionDocs.length) await Question.deleteMany({ _id: { $in: questionDocs.map((q) => q._id) } });
      throw err;
    }
  }

  const calculatedTotalMarks =
    totalMarks != null
      ? Number(totalMarks)
      : questionDocs.reduce((sum, q) => sum + (Number(q.marks) || 0), 0);

  // (file is attached as a paper variant after the document exists — below)
  const fileData = null;

  // Resolve isPublished <-> status so both stay consistent regardless
  // of which one the caller actually sent (legacy callers still only
  // send isPublished; new admin UI may send status="published" instead)
  const toBool = (v) => v === true || v === "true";
  let resolvedStatus = status;
  let resolvedIsPublished;
  if (resolvedStatus) {
    resolvedIsPublished = resolvedStatus === "published";
  } else {
    resolvedIsPublished = toBool(isPublished);
    resolvedStatus = resolvedIsPublished ? "published" : "draft";
  }

  let assignment;
  try {
  assignment = await Assignment.create({
    _id: assignmentId,
    title,
    description,
    courseId,
    dueDate,
    totalMarks: calculatedTotalMarks,
    questions: questionDocs.map((q) => q._id),
    createdBy,
    file: fileData,
    isPublished: resolvedIsPublished,
    status: resolvedStatus,
    ...(assessmentType && { assessmentType }),
    ...(moduleId !== undefined && { moduleId: moduleId || null }),
    ...(instructions !== undefined && { instructions }),
    ...(passingMarks !== undefined && { passingMarks: Number(passingMarks) || 0 }),
    ...(maxAttempts !== undefined && { maxAttempts: Number(maxAttempts) || 1 }),
    ...(allowResubmission !== undefined && { allowResubmission: toBool(allowResubmission) }),
    ...(maxResubmissions !== undefined && { maxResubmissions: Number(maxResubmissions) || 0 }),
    ...(requireAdminApproval !== undefined && { requireAdminApproval: toBool(requireAdminApproval) }),
    ...(showCorrectAnswers !== undefined && { showCorrectAnswers: toBool(showCorrectAnswers) }),
    ...(gradingPrompt !== undefined && { gradingPrompt }),
    ...(answerKey !== undefined && { answerKey }),
    ...(useAnswerKeyForGrading !== undefined && { useAnswerKeyForGrading: toBool(useAnswerKeyForGrading) }),
    ...(aiGradingEnabled !== undefined && { aiGradingEnabled: toBool(aiGradingEnabled) }),
    ...(variantBatch && { files: variantBatch.files }),
  });
  } catch (err) {
    // Nothing may stay behind: uploaded PDFs, grading versions, questions.
    if (variantBatch) await variantBatch.rollback();
    if (questionDocs.length) await Question.deleteMany({ _id: { $in: questionDocs.map((q) => q._id) } });
    throw err;
  }

  if (variantBatch) await finalizeVariantBatch(assignment._id, assignment.title, variantBatch.summary, actor || { _id: createdBy });

  if (formFile) {
    try {
      await addVariantFromAssignmentForm(assignment._id, formFile, { _id: createdBy });
    } catch (err) {
      // Roll back the just-created assignment so the admin can simply retry.
      if (questionDocs.length) {
        await Question.deleteMany({ _id: { $in: questionDocs.map((q) => q._id) } });
      }
      await Assignment.findByIdAndDelete(assignment._id);
      throw err;
    }
  }

  return Assignment.findById(assignment._id)
    .populate("questions")
    .populate("courseId", "title")
    .populate("createdBy", "name email");
};

// ─── LIST ─────────────────────────────────────────────────────────────────────

export const getAssignmentsService = async ({
  user,
  courseId,
  page = 1,
  limit = 50,
  assessmentType,
}) => {
  let filter = {};

  if (user.role === "student") {
    const student = await User.findById(user._id).select("enrolledCourses");
    if (courseId) {
      assertEnrolled(student, courseId);
      filter.courseId = courseId;
    } else {
      filter.courseId = { $in: student.enrolledCourses };
    }
    filter.isPublished = true;
  } else if (user.role === "tutor") {
    filter.createdBy = user._id;
    if (courseId) filter.courseId = courseId;
  } else {
    if (courseId) filter.courseId = courseId;
  }

  if (assessmentType) filter.assessmentType = assessmentType;

  const skip = (Number(page) - 1) * Number(limit);
  const [assignments, total] = await Promise.all([
    Assignment.find(filter)
      .select(["admin", "super_admin"].includes(user.role) ? "+answerKey +gradingPrompt" : "-answerKey -gradingPrompt")
      .populate("questions", user.role === "student" ? "prompt type marks options" : undefined)
      .populate("courseId", "title")
      .populate("createdBy", "name")
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(Number(limit)),
    Assignment.countDocuments(filter),
  ]);

  return {
    // Learners only ever see their OWN assigned paper variant in `file`
    // (never the `files` array of all variants).
    assignments:
      user.role === "student"
        ? await applyLearnerPaperView(assignments, user._id)
        : assignments,
    total,
    page: Number(page),
    limit: Number(limit),
    totalPages: Math.ceil(total / Number(limit)),
  };
};

// ─── GET BY ID ────────────────────────────────────────────────────────────────

export const getAssignmentByIdService = async (id, user) => {
  const assignment = await Assignment.findById(id)
    .select(["admin", "super_admin"].includes(user.role) ? "+answerKey +gradingPrompt" : "-answerKey -gradingPrompt")
    .populate("questions", user.role === "student" ? "prompt type marks options" : undefined)
    .populate("courseId", "title description")
    .populate("createdBy", "name email");

  if (!assignment) throw new ApiError(404, "Assignment not found");

  if (user.role === "student") {
    if (!assignment.isPublished)
      throw new ApiError(404, "Assignment not found");
    const student = await User.findById(user._id).select("enrolledCourses");
    assertEnrolled(student, assignment.courseId._id);
    return applyLearnerPaperViewOne(assignment, user._id);
  } else if (user.role === "tutor") {
    if (assignment.createdBy._id.toString() !== user._id.toString())
      throw new ApiError(403, "Access denied");
  }

  return assignment;
};

// ─── UPDATE ───────────────────────────────────────────────────────────────────

export const updateAssignmentService = async (
  id,
  {
    title,
    description,
    dueDate,
    questions,
    totalMarks,
    isPublished,
    fileBuffer,
    fileOriginalName,
    fileMimeType,
    // ✅ Module 1 fields
    assessmentType,
    moduleId,
    instructions,
    passingMarks,
    maxAttempts,
    allowResubmission,
    maxResubmissions,
    requireAdminApproval,
    showCorrectAnswers,
    gradingPrompt,
    answerKey,
    useAnswerKeyForGrading,
    aiGradingEnabled,
    status,
    // ✅ One-request variants (edit form "Variants" section)
    variants,
    variantFiles = [],
    confirmWarnings,
    confirmReplace,
  },
  user
) => {
  const variantInput = parseVariantsField(variants);
  // Converts a legacy single file into files[] (pinning its learners) before
  // variants are edited, and enforces tutor ownership.
  if (variantInput) await loadSlotForVariantEdit(id, user);

  const assignment = await Assignment.findById(id).select("+gradingPrompt +answerKey");
  if (!assignment) throw new ApiError(404, "Assignment not found");
  // Single-file papers may fall back to the assignment-level key / prompt.
  const fallbackBefore = `${assignment.gradingPrompt || ""}\u0000${assignment.answerKey || ""}`;

  if (
    user.role === "tutor" &&
    assignment.createdBy.toString() !== user._id.toString()
  ) {
    throw new ApiError(403, "You can only edit your own assignments");
  }

  // Validate + upload ALL variant changes before any field is saved.
  let variantBatch = null;
  if (variantInput?.length || (variantFiles || []).length) {
    const isAdminUser = ["admin", "super_admin"].includes(user.role);
    const plannedTotal = Array.isArray(questions)
      ? totalMarks != null && totalMarks !== ""
        ? Number(totalMarks)
        : questions.reduce((sum, q) => sum + (Number(q?.marks) || 0), 0)
      : totalMarks !== undefined
        ? Number(totalMarks)
        : assignment.totalMarks;
    const slotLean = assignment.toObject();
    const plan = await prepareVariantBatch(
      slotLean,
      {
        totalMarks: plannedTotal,
        passingMarks: passingMarks !== undefined ? Number(passingMarks) || 0 : assignment.passingMarks,
        gradingPrompt: isAdminUser && gradingPrompt !== undefined ? gradingPrompt : assignment.gradingPrompt || "",
      },
      variantInput || [],
      variantFiles,
      user,
      { confirmWarnings: confirmWarnings === true || confirmWarnings === "true", confirmReplace: confirmReplace === true || confirmReplace === "true" },
    );
    variantBatch = await executeVariantBatch(assignment._id, slotLean, plan, user);
  }

  if (title !== undefined) assignment.title = title;
  if (description !== undefined) assignment.description = description;
  if (dueDate !== undefined) assignment.dueDate = dueDate;

  const toBool = (v) => v === true || v === "true";

  // Keep isPublished <-> status in sync no matter which one was sent
  if (status !== undefined) {
    assignment.status = status;
    assignment.isPublished = status === "published";
  } else if (isPublished !== undefined) {
    assignment.isPublished = toBool(isPublished);
    assignment.status = assignment.isPublished
      ? "published"
      : assignment.status === "published"
      ? "draft"
      : assignment.status;
  }

  if (assessmentType !== undefined) assignment.assessmentType = assessmentType;
  if (moduleId !== undefined) assignment.moduleId = moduleId || null;
  if (instructions !== undefined) assignment.instructions = instructions;
  if (passingMarks !== undefined) assignment.passingMarks = Number(passingMarks) || 0;
  if (maxAttempts !== undefined) assignment.maxAttempts = Number(maxAttempts) || 1;
  if (allowResubmission !== undefined) assignment.allowResubmission = toBool(allowResubmission);
  if (maxResubmissions !== undefined) assignment.maxResubmissions = Number(maxResubmissions) || 0;
  if (requireAdminApproval !== undefined) assignment.requireAdminApproval = toBool(requireAdminApproval);
  if (showCorrectAnswers !== undefined) assignment.showCorrectAnswers = toBool(showCorrectAnswers);
  if (["admin", "super_admin"].includes(user.role)) {
    if (gradingPrompt !== undefined) assignment.gradingPrompt = gradingPrompt;
    if (answerKey !== undefined) assignment.answerKey = answerKey;
  }
  if (useAnswerKeyForGrading !== undefined) assignment.useAnswerKeyForGrading = toBool(useAnswerKeyForGrading);
  if (aiGradingEnabled !== undefined) assignment.aiGradingEnabled = toBool(aiGradingEnabled);

  // Replace questions
  if (Array.isArray(questions)) {
    if (assignment.questions.length > 0) {
      await Question.deleteMany({ _id: { $in: assignment.questions } });
    }
    const questionDocs =
      questions.length > 0 ? await Question.insertMany(questions) : [];
    assignment.questions = questionDocs.map((q) => q._id);
    assignment.totalMarks =
      totalMarks != null
        ? Number(totalMarks)
        : questionDocs.reduce((sum, q) => sum + (Number(q.marks) || 0), 0);
  } else if (totalMarks !== undefined) {
    assignment.totalMarks = Number(totalMarks);
  }

  // ✅ Multi-variant papers: validate a new form file up-front (before
  // any field is saved), then APPEND it as a variant after saving. The old
  // behaviour deleted and replaced the single file, which would break
  // learners already assigned to it.
  const formFile =
    fileBuffer && fileOriginalName
      ? asUploadedFile(fileBuffer, fileOriginalName, fileMimeType)
      : null;
  if (formFile) validatePdfUpload(formFile);

  if (variantBatch) {
    assignment.files = variantBatch.files;
    // Fail (instead of overwriting) if someone else changed the assignment
    // since it was loaded — e.g. toggled a variant in another tab.
    assignment.$where = { updatedAt: assignment.updatedAt };
  }
  try {
    await assignment.save();
  } catch (err) {
    if (variantBatch) await variantBatch.rollback();
    if (err?.name === "DocumentNotFoundError") {
      throw new ApiError(409, "This assignment was changed by someone else while you were editing. Your changes were not saved; reload and try again.");
    }
    throw err;
  }
  if (variantBatch) await finalizeVariantBatch(assignment._id, assignment.title, variantBatch.summary, user);
  // Assignment-level key / prompt changed: waiting submissions on a
  // single-file paper may now be AI-gradable (best effort, never throws).
  if (`${assignment.gradingPrompt || ""}\u0000${assignment.answerKey || ""}` !== fallbackBefore) {
    await releaseAwaitingForSlot(assignment._id);
  }

  if (formFile) {
    await addVariantFromAssignmentForm(assignment._id, formFile, user);
  }

  return Assignment.findById(assignment._id)
    .populate("questions")
    .populate("courseId", "title")
    .populate("createdBy", "name email");
};

// ─── DELETE ───────────────────────────────────────────────────────────────────

export const deleteAssignmentService = async (id, user) => {
  const assignment = await Assignment.findById(id);
  if (!assignment) throw new ApiError(404, "Assignment not found");

  if (
    user.role === "tutor" &&
    assignment.createdBy.toString() !== user._id.toString()
  ) {
    throw new ApiError(403, "You can only delete your own assignments");
  }

  if (assignment.files?.length && await Submission.exists({ assignmentId: id })) throw new ApiError(409, "Archive this slot instead; it has historical variant submissions");
  if (assignment.questions.length > 0) {
    await Question.deleteMany({ _id: { $in: assignment.questions } });
  }

  const submissions = await Submission.find({
    assignmentId: assignment._id,
  }).select("_id");
  const submissionIds = submissions.map((s) => s._id);
  if (submissionIds.length > 0) {
    await Answer.deleteMany({ submissionId: { $in: submissionIds } });
    await Submission.deleteMany({ assignmentId: assignment._id });
  }

  // ✅ Multi-variant papers: remove every variant from storage (legacy
  // file included, de-duplicated) and every learner ↔ paper assignment, so
  // nothing is left orphaned.
  await Promise.all(allSlotPublicIds(assignment).map((pid) => deletePdfFromCloudinary(pid)));
  await cleanupPaperAssignmentsForSlot(assignment._id);

  await Assignment.findByIdAndDelete(id);
};

// ─── TOGGLE PUBLISH ───────────────────────────────────────────────────────────

export const togglePublishService = async (id, user) => {
  const assignment = await Assignment.findById(id);
  if (!assignment) throw new ApiError(404, "Assignment not found");

  if (
    user.role === "tutor" &&
    assignment.createdBy.toString() !== user._id.toString()
  ) {
    throw new ApiError(403, "Access denied");
  }

  assignment.isPublished = !assignment.isPublished;
  assignment.status = assignment.isPublished ? "published" : "draft";
  await assignment.save();
  return assignment;
};
