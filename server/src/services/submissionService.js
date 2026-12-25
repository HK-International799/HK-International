
// import Submission from "../models/Submission.js";
// import PaperAssignment from "../models/PaperAssignment.js";
// import Answer from "../models/Answer.js";
// import Assignment from "../models/Assignment.js";
// import User from "../models/User.js";
// import ApiError from "../utils/ApiError.js";
// import {
//   sanitizeAnnotations,
//   canStudentSeeAnnotations,
// } from "../utils/annotationValidator.js";
// import {
//   uploadPdfToCloudinary,
//   deletePdfFromCloudinary,
// } from "../utils/cloudinaryPdf.js";
// import {
//   gradeWrittenAnswers,
//   reviewProjectSubmission,
// } from "./geminiService.js";
// import {
//   gradeVariantSubmission,
//   isVariantSubmission,
//   resolveSubmissionVersion,
//   gradingSnapshot,
//   keySnapshot,
//   assertNotGrading,
//   submitTimeGradingFields,
//   paperLabelFor,
//   isSingleFileSlot,
// } from "./variantGradingService.js";
// import { getPaperSnapshotForSubmission } from "./paperAssignmentService.js";

// // ─── helpers ─────────────────────────────────────────────────────────────────

// const assertEnrolled = (user, courseId) => {
//   const enrolled = user.enrolledCourses?.some(
//     (id) => id.toString() === courseId.toString(),
//   );
//   if (!enrolled) throw new ApiError(403, "You are not enrolled in this course");
// };

// // ─── MODULE 4 — MCQ AUTO GRADING helpers ──────────────────────────────────────

// // Question types that can be auto-graded instantly on submit.
// const AUTO_GRADABLE_TYPES = [
//   "mcq",
//   "single_choice",
//   "multiple_choice",
//   "true_false",
// ];

// const isAutoGradable = (question) =>
//   AUTO_GRADABLE_TYPES.includes(question.type) &&
//   (question.correctAnswer || (question.correctAnswers || []).length > 0);

// /**
//  * Auto-grades a single answer against its question definition.
//  * Supports single-answer (mcq/single_choice/true_false) via
//  * `selectedOption` vs `correctAnswer`, and multi-answer
//  * (multiple_choice) via a comma-joined `selectedOption` vs
//  * `correctAnswers`. Returns null if the question type isn't
//  * auto-gradable (manual/AI grading required instead).
//  */
// const autoGradeAnswer = (question, rawAnswer) => {
//   if (!isAutoGradable(question)) return null;

//   const maxMarks = Number(question.marks) || 0;
//   const selected = (rawAnswer?.selectedOption || "").trim();

//   if (
//     question.type === "multiple_choice" &&
//     (question.correctAnswers || []).length > 0
//   ) {
//     const selectedSet = new Set(
//       selected
//         .split(",")
//         .map((s) => s.trim())
//         .filter(Boolean),
//     );
//     const correctSet = new Set(question.correctAnswers.map((s) => s.trim()));
//     const isCorrect =
//       selectedSet.size === correctSet.size &&
//       [...selectedSet].every((s) => correctSet.has(s));
//     return {
//       isCorrect,
//       marksAwarded: isCorrect ? maxMarks : 0,
//     };
//   }

//   const isCorrect =
//     selected.length > 0 &&
//     selected.toLowerCase() ===
//       String(question.correctAnswer || "")
//         .trim()
//         .toLowerCase();

//   return {
//     isCorrect,
//     marksAwarded: isCorrect ? maxMarks : 0,
//   };
// };

// /**
//  * Runs auto-grading across every answer for a submission, given the
//  * assignment's full question list. Returns per-answer grading patches
//  * (to apply via Answer.updateOne) plus aggregate counts, and whether
//  * every question on the assignment was auto-gradable (fully objective).
//  */
// const runAutoGrading = (questions, answers) => {
//   const questionMap = new Map(questions.map((q) => [String(q._id), q]));
//   let correctCount = 0;
//   let wrongCount = 0;
//   let autoScore = 0;
//   let allAutoGradable = questions.length > 0;
//   const patches = [];

//   for (const question of questions) {
//     if (!isAutoGradable(question)) {
//       allAutoGradable = false;
//       continue;
//     }
//     const ans = answers.find(
//       (a) => String(a.questionId) === String(question._id),
//     );
//     const graded = autoGradeAnswer(question, ans || {});
//     if (!graded) continue;

//     autoScore += graded.marksAwarded;
//     if (graded.isCorrect) correctCount += 1;
//     else wrongCount += 1;

//     if (ans) {
//       patches.push({
//         answerId: ans._id,
//         marksAwarded: graded.marksAwarded,
//         isCorrect: graded.isCorrect,
//       });
//     }
//   }

//   return { patches, correctCount, wrongCount, autoScore, allAutoGradable };
// };

// const computePassFail = (score, passingMarks) => {
//   if (score === null || score === undefined) return "pending";
//   if (!passingMarks || passingMarks <= 0) return "pending";
//   return score >= passingMarks ? "pass" : "fail";
// };

// // Paper (variant / single-file) grades: no pass mark set → marks only, no
// // pass/fail is invented ("pending"). A pass mark of 0 is a real pass mark.
// const variantPassFail = (score, passMark) => {
//   if (score === null || score === undefined || !Number.isFinite(Number(score)))
//     return "pending";
//   if (
//     passMark === null ||
//     passMark === undefined ||
//     !Number.isFinite(Number(passMark))
//   )
//     return "pending";
//   return Number(score) >= Number(passMark) ? "pass" : "fail";
// };

// // ─── SUBMIT ───────────────────────────────────────────────────────────────────

// // Variant paper: pin the CURRENT answer-key version + totals of the learner's
// // own variant, or flag the submission "awaiting answer key" (see
// // variantGradingService.submitTimeGradingFields). Spread AFTER
// // `variantGradingVersionId` in Submission.create so it wins.
// export const variantMarkFields = async (paper) =>
//   submitTimeGradingFields(null, paper);
// const applyVariantMarks = (sub) => {
//   if (sub.assignmentId && sub.variantTotalMarks != null) {
//     sub.assignmentId.totalMarks = sub.variantTotalMarks;
//     sub.assignmentId.passingMarks = sub.variantPassingMarks;
//   }
// };

// // Optional free-text note stored in the grading audit trail. Blank → sensible default.
// const normaliseGradingReason = (reason, action) => {
//   const text = typeof reason === "string" ? reason.trim().slice(0, 1000) : "";
//   if (text) return text;
//   return action === "accept_ai_draft"
//     ? "Accepted AI draft"
//     : "Manual grade / edit";
// };

// const prepareVariantGrade = async (sub, reason, actor, reviewConfirmed) => {
//   assertNotGrading(sub);
//   if (!(await isVariantSubmission(sub))) return null;
//   const user = await User.findById(actor).select("role name");
//   if (!["admin", "super_admin"].includes(user?.role))
//     throw new ApiError(403, "Administrator access required");
//   // Optional free-text note stored in the grading audit trail. Blank → sensible default.
//   const normaliseGradingReason = (reason, action) => {
//     const text = typeof reason === "string" ? reason.trim().slice(0, 1000) : "";
//     if (text) return text;
//     return action === "accept_ai_draft"
//       ? "Accepted AI draft"
//       : "Manual grade / edit";
//   };
//   // Reason and review confirmation are OPTIONAL — they never block publishing.
//   const variant = await resolveSubmissionVersion(sub, { purpose: "publish" });
//   return { ...variant, actorName: user.name || null };
// };
// const recordVariantGrade = (
//   sub,
//   variant,
//   score,
//   feedback,
//   reason,
//   actor,
//   action,
//   proposed,
// ) => {
//   if (typeof feedback !== "string" || feedback.length > 20000)
//     throw new ApiError(400, "Invalid feedback");
//   const grades =
//     proposed ||
//     (action === "accept_ai_draft" ? sub.aiDraft.variantQuestions : null);
//   let finalQuestions = [];
//   if (action === "accept_ai_draft" || grades?.length) {
//     if (
//       !Array.isArray(grades) ||
//       grades.length !== variant.scheme.questions.length
//     )
//       throw new ApiError(400, "Provide one grade per scheme question");
//     const ids = new Set();
//     const aiById = new Map(
//       (sub.aiDraft?.variantQuestions || []).map((q) => [q.id, q]),
//     );
//     finalQuestions = grades.map((g) => {
//       const q = variant.scheme.questions.find((x) => x.id === g.id);
//       if (
//         !q ||
//         ids.has(g.id) ||
//         typeof g.score !== "number" ||
//         !Number.isFinite(g.score) ||
//         g.score < 0 ||
//         g.score > q.marks ||
//         typeof g.feedback !== "string" ||
//         g.feedback.length > 2000
//       )
//         throw new ApiError(400, "Invalid question grade");
//       ids.add(g.id);
//       const ai = aiById.get(g.id);
//       return {
//         id: g.id,
//         score: g.score,
//         maxScore: q.marks,
//         feedback: g.feedback,
//         ...(q.number ? { questionNumber: q.number } : {}),
//         ...(ai
//           ? {
//               aiScore: ai.score,
//               learnerAnswer: ai.learnerAnswer || "",
//               unclear: !!ai.unclear,
//             }
//           : {}),
//       };
//     });
//     if (
//       Math.abs(finalQuestions.reduce((sum, q) => sum + q.score, 0) - score) >
//       0.000001
//     )
//       throw new ApiError(400, "Question scores must add up to the final score");
//   }
//   const previousQuestions = JSON.parse(
//     JSON.stringify(sub.variantQuestionGrades || []),
//   );
//   sub.variantQuestionGrades = finalQuestions;
//   const snapshot = gradingSnapshot(
//     variant.variantId,
//     variant.version,
//     variant.config,
//     variant.variantName,
//   );
//   sub.gradingHistory.push({
//     action,
//     actor,
//     actorName: variant.actorName || null,
//     at: new Date(),
//     reason: normaliseGradingReason(reason, action),
//     oldScore: sub.totalScore,
//     oldFeedback: sub.feedback,
//     newScore: score,
//     newFeedback: feedback,
//     oldQuestions: previousQuestions,
//     oldSnapshot: sub.gradingSnapshot,
//     snapshot,
//     finalQuestions,
//     aiDraft: sub.aiDraft,
//   });
//   sub.variantId = variant.variantId;
//   sub.variantGradingVersionId = variant.version?._id || null;
//   sub.variantTotalMarks = variant.scheme.totalMarks;
//   sub.variantPassingMarks = variant.scheme.passingMarks;
//   sub.gradingSnapshot = snapshot;
//   sub.gradingKeySnapshot = keySnapshot(variant);
//   sub.needsHumanReview = false;
//   sub.gradingState = "idle";
//   sub.gradingError = "";
// };
// const persistVariantGrade = async (sub) => {
//   const paths = [
//     "variantId",
//     "variantGradingVersionId",
//     "variantTotalMarks",
//     "variantPassingMarks",
//     "variantQuestionGrades",
//     "gradingHistory",
//     "gradingSnapshot",
//     "gradingKeySnapshot",
//     "needsHumanReview",
//     "gradingState",
//     "gradingError",
//     "totalScore",
//     "feedback",
//     "status",
//     "gradedBy",
//     "gradedAt",
//     "passFail",
//     "approvalStatus",
//     "approvedAt",
//     "approvedBy",
//     "aiDraft",
//     "reviewAnnotations",
//     "annotations",
//   ];
//   const plain = sub.toObject({ depopulate: true });
//   const fields = Object.fromEntries(
//     paths.map((k) => [k, plain[k]]).filter(([, v]) => v !== undefined),
//   );
//   const result = await Submission.updateOne(
//     {
//       _id: sub._id,
//       updatedAt: sub.updatedAt,
//       $or: [
//         { gradingLockUntil: null },
//         { gradingLockUntil: { $lt: new Date() } },
//       ],
//     },
//     { $set: fields },
//     { runValidators: true },
//   );
//   if (!result.matchedCount)
//     throw new ApiError(
//       409,
//       "Submission changed during review; reload before publishing",
//     );
// };
// export const submitAssignmentService = async ({
//   assignmentId,
//   studentId,
//   answers = [],
//   fileBuffer,
//   fileOriginalName,
//   expectedVariantId,
// }) => {
//   const assignment =
//     await Assignment.findById(assignmentId).populate("questions");
//   if (!assignment) throw new ApiError(404, "Assignment not found");
//   if (!assignment.isPublished)
//     throw new ApiError(403, "This assignment is not yet published");

//   const student = await User.findById(studentId).select("enrolledCourses");
//   assertEnrolled(student, assignment.courseId);

//   const isLate =
//     assignment.dueDate && new Date() > new Date(assignment.dueDate);

//   const existing = await Submission.findOne({ assignmentId, studentId });
//   if (existing)
//     throw new ApiError(409, "You have already submitted this assignment");

//   if (answers.length > 0) {
//     const validIds = assignment.questions.map((q) => q._id.toString());
//     for (const ans of answers) {
//       if (!ans.questionId)
//         throw new ApiError(400, "Each answer must include questionId");
//       if (!validIds.includes(ans.questionId.toString()))
//         throw new ApiError(400, `Invalid questionId: ${ans.questionId}`);
//     }
//   }

//   const paperFile = await getPaperSnapshotForSubmission(
//     assignmentId,
//     studentId,
//   );
//   if (
//     expectedVariantId &&
//     String(paperFile?.fileId || "") !== String(expectedVariantId)
//   )
//     throw new ApiError(
//       409,
//       "Assigned paper changed. Refresh and answer the current paper before submitting.",
//     );
//   let submissionFile = null;
//   if (fileBuffer && fileOriginalName) {
//     const result = await uploadPdfToCloudinary(
//       fileBuffer,
//       fileOriginalName,
//       "assignments/submissions",
//     );
//     submissionFile = {
//       url: result.url,
//       public_id: result.public_id,
//       originalName: fileOriginalName,
//     };
//   }

//   const submission = await Submission.create({
//     assignmentId,
//     studentId,
//     status: "submitted",
//     isLate: !!isLate,
//     submissionFile,
//     paperFile,
//     variantId: paperFile?.fileId || null,
//     variantGradingVersionId: paperFile?.gradingVersionId || null,
//     ...(await variantMarkFields(paperFile)),
//     approvalStatus: assignment.requireAdminApproval
//       ? "pending"
//       : "not_required",
//   });

//   if (answers.length > 0) {
//     const answerDocs = await Answer.insertMany(
//       answers.map((ans) => ({
//         questionId: ans.questionId,
//         submissionId: submission._id,
//         textAnswer: ans.textAnswer || "",
//         selectedOption: ans.selectedOption || "",
//       })),
//     );
//     submission.answers = answerDocs.map((a) => a._id);

//     // ✅ MODULE 4 — MCQ AUTO GRADING: evaluate instantly on submit for
//     // any auto-gradable question types found on this assignment.
//     const { patches, correctCount, wrongCount, autoScore, allAutoGradable } =
//       runAutoGrading(assignment.questions, answerDocs);

//     if (!paperFile?.fileId && patches.length > 0) {
//       await Promise.all(
//         patches.map((p) =>
//           Answer.findByIdAndUpdate(p.answerId, {
//             marksAwarded: p.marksAwarded,
//             isCorrect: p.isCorrect,
//           }),
//         ),
//       );
//       submission.correctCount = correctCount;
//       submission.wrongCount = wrongCount;

//       // Fully objective assessment (e.g. mcq_exam, all questions
//       // auto-gradable): finalize score + pass/fail immediately.
//       if (allAutoGradable) {
//         submission.totalScore = autoScore;
//         submission.passFail = computePassFail(
//           autoScore,
//           assignment.passingMarks,
//         );
//         submission.status = assignment.requireAdminApproval
//           ? "submitted"
//           : "graded";
//         if (!assignment.requireAdminApproval) {
//           submission.gradedAt = new Date();
//         }
//       }
//     }

//     await submission.save();
//   }

//   const result = await Submission.findById(submission._id)
//     .select("-aiDraft")
//     .populate(
//       "assignmentId",
//       "title dueDate totalMarks assessmentType passingMarks",
//     )
//     .populate("answers");
//   applyVariantMarks(result);
//   return result;
// };

// // ─── MY SUBMISSION ────────────────────────────────────────────────────────────

// export const getMySubmissionService = async (assignmentId, studentId) => {
//   const submission = await Submission.findOne({ assignmentId, studentId })
//     .select("-aiDraft -gradingHistory -gradingError")
//     .populate({
//       path: "assignmentId",
//       select:
//         "title dueDate totalMarks questions courseId assessmentType passingMarks showCorrectAnswers requireAdminApproval allowResubmission maxResubmissions instructions",
//       populate: [
//         {
//           path: "questions",
//           select: "prompt type marks options",
//         },
//         { path: "courseId", select: "title" },
//       ],
//     })
//     .populate({
//       path: "answers",
//       populate: {
//         path: "questionId",
//         select: "prompt type marks options",
//       },
//     })
//     .populate("gradedBy", "name email")
//     .populate("approvedBy", "name email");

//   // ✅ FIX: A student who has never submitted an assignment is a normal,
//   // expected state — not an error. Returning null (200) instead of
//   // throwing 404 lets the assessment page load correctly and show the
//   // submission form, rather than being forced to swallow/guess at a
//   // 404 as "not submitted yet".
//   if (!submission) return null;

//   // ✅ MODULE 8 — gate correct-answer visibility: only reveal once the
//   // assignment allows it AND the submission has actually been graded
//   // (or fully approved), so students can't see answers mid-attempt.
//   const canShowAnswers =
//     !submission.variantId &&
//     !submission.paperFile?.fileId &&
//     submission.assignmentId?.showCorrectAnswers &&
//     ["graded", "approved"].includes(submission.status);

//   if (canShowAnswers && !(await isVariantSubmission(submission))) {
//     await submission.assignmentId.populate({
//       path: "questions",
//       select: "prompt type marks options correctAnswer correctAnswers",
//     });
//     await Promise.all(
//       submission.answers.map((answer) =>
//         answer.populate({
//           path: "questionId",
//           select: "prompt type marks options correctAnswer correctAnswers",
//         }),
//       ),
//     );
//   }
//   const result = submission.toObject({ virtuals: true });
//   applyVariantMarks(result);

//   // FIX: reviewer annotations stay hidden from the learner until the
//   // submission is graded (and approved, when approval is required).
//   if (!canStudentSeeAnnotations(submission, submission.assignmentId)) {
//     result.annotations = [];
//   }

//   if (!canShowAnswers) {
//     if (result.assignmentId?.questions) {
//       result.assignmentId.questions = result.assignmentId.questions.map(
//         (q) => ({
//           ...q,
//           correctAnswer: undefined,
//           correctAnswers: undefined,
//         }),
//       );
//     }
//     if (result.answers) {
//       result.answers = result.answers.map((a) => ({
//         ...a,
//         questionId: a.questionId
//           ? {
//               ...a.questionId,
//               correctAnswer: undefined,
//               correctAnswers: undefined,
//             }
//           : a.questionId,
//       }));
//     }
//   }

//   return result;
// };

// // ─── LIST SUBMISSIONS (Tutor / Admin) ─────────────────────────────────────────

// export const listSubmissionsService = async ({
//   assignmentId,
//   user,
//   page = 1,
//   limit = 20,
//   status,
//   assessmentType,
//   approvalStatus,
// }) => {
//   const filter = {};

//   if (assignmentId) {
//     if (user.role === "tutor") {
//       const assignment =
//         await Assignment.findById(assignmentId).select("createdBy");
//       if (!assignment) throw new ApiError(404, "Assignment not found");
//       if (assignment.createdBy.toString() !== user._id.toString())
//         throw new ApiError(403, "Access denied");
//     }
//     filter.assignmentId = assignmentId;
//   } else if (user.role === "tutor") {
//     const tutorAssignments = await Assignment.find({
//       createdBy: user._id,
//     }).select("_id");
//     filter.assignmentId = { $in: tutorAssignments.map((a) => a._id) };
//   }

//   if (status) filter.status = status;
//   if (approvalStatus) filter.approvalStatus = approvalStatus;

//   // ✅ MODULE 7 — Assessment Type filter. assessmentType lives on the
//   // parent Assignment, so resolve matching assignment ids first, then
//   // intersect with any existing assignmentId constraint above.
//   if (assessmentType) {
//     const typedAssignments = await Assignment.find({ assessmentType }).select(
//       "_id",
//     );
//     const typedIds = typedAssignments.map((a) => String(a._id));

//     if (filter.assignmentId && filter.assignmentId.$in) {
//       const existingIds = filter.assignmentId.$in.map(String);
//       filter.assignmentId = {
//         $in: existingIds.filter((id) => typedIds.includes(id)),
//       };
//     } else if (filter.assignmentId) {
//       // single explicit assignmentId — keep only if it matches the type
//       filter.assignmentId = typedIds.includes(String(filter.assignmentId))
//         ? filter.assignmentId
//         : null; // forces an empty result set below
//     } else {
//       filter.assignmentId = { $in: typedIds };
//     }
//   }

//   // A null assignmentId (explicit mismatch above) should yield zero
//   // results rather than an unfiltered query.
//   if (filter.assignmentId === null) {
//     return {
//       submissions: [],
//       total: 0,
//       page: Number(page),
//       limit: Number(limit),
//       totalPages: 0,
//     };
//   }

//   const skip = (Number(page) - 1) * Number(limit);

//   const [submissions, total] = await Promise.all([
//     Submission.find(filter)
//       .populate("studentId", "name email avatar")
//       .populate(
//         "assignmentId",
//         "title totalMarks dueDate courseId assessmentType requireAdminApproval",
//       )
//       .populate("adminSubmittedBy", "name")
//       .populate("lastAdminModifiedBy", "name")
//       .sort({ createdAt: -1, _id: -1 })
//       .skip(skip)
//       .limit(Number(limit)),
//     Submission.countDocuments(filter),
//   ]);

//   submissions.forEach(applyVariantMarks);
//   return {
//     submissions: await withPaperLabels(submissions),
//     total,
//     page: Number(page),
//     limit: Number(limit),
//     totalPages: Math.ceil(total / Number(limit)),
//   };
// };

// /**
//  * Staff list/detail extra (additive, read-only): `paperLabel` = the variant
//  * label of the paper the learner answered, or "Original file" on a
//  * single-file assignment; `singleFilePaper` flags that mode.
//  */
// const withPaperLabels = async (submissions) => {
//   const list = submissions.map((s) =>
//     typeof s?.toObject === "function" ? s.toObject() : { ...s },
//   );
//   const slotIds = [
//     ...new Set(
//       list
//         .filter((s) => s.variantId || s.paperFile?.fileId)
//         .map((s) => String(s.assignmentId?._id || s.assignmentId)),
//     ),
//   ];
//   if (!slotIds.length) return list;
//   const slots = await Assignment.find({ _id: { $in: slotIds } })
//     .select("files._id files.label files.originalName files.isDeleted")
//     .lean();
//   const byId = new Map(slots.map((a) => [String(a._id), a]));
//   for (const s of list) {
//     const fileId = s.variantId || s.paperFile?.fileId;
//     const slot = fileId
//       ? byId.get(String(s.assignmentId?._id || s.assignmentId))
//       : null;
//     if (!slot) continue;
//     s.paperLabel = paperLabelFor(
//       slot,
//       fileId,
//       s.paperFile?.originalName || null,
//     );
//     s.singleFilePaper = isSingleFileSlot(slot);
//   }
//   return list;
// };

// // ─── GET SUBMISSION DETAIL ────────────────────────────────────────────────────

// export const getSubmissionByIdService = async (id, user) => {
//   const submission = await Submission.findById(id)
//     .select(
//       ["admin", "super_admin"].includes(user.role)
//         ? "+gradingHistory +gradingError +gradingKeySnapshot"
//         : "-aiDraft -gradingHistory -gradingError -gradingKeySnapshot -adminActivity",
//     )
//     .populate("studentId", "name email avatar")
//     .populate({
//       path: "assignmentId",
//       select:
//         "title dueDate totalMarks questions courseId createdBy file assessmentType passingMarks requireAdminApproval useAnswerKeyForGrading aiGradingEnabled showCorrectAnswers allowResubmission maxResubmissions",
//       populate: {
//         path: "questions",
//         select:
//           user.role === "student"
//             ? "prompt type marks options"
//             : "prompt type marks options correctAnswer correctAnswers rubric aiRules",
//       },
//     })
//     .populate({
//       path: "answers",
//       populate: {
//         path: "questionId",
//         select:
//           user.role === "student"
//             ? "prompt type marks options"
//             : "prompt type marks options correctAnswer correctAnswers rubric aiRules",
//       },
//     })
//     .populate("gradedBy", "name email")
//     .populate("approvedBy", "name email")
//     .populate("adminSubmittedBy", "name")
//     .populate("lastAdminModifiedBy", "name")
//     .populate("adminActivity.performedBy", "name");

//   if (!submission) throw new ApiError(404, "Submission not found");

//   if (user.role === "student") {
//     if (submission.studentId._id.toString() !== user._id.toString())
//       throw new ApiError(403, "Access denied");
//     // Internal admin notes / audit entries are staff-only. (In-memory only —
//     // this document is never saved.)
//     submission.adminActivity = [];
//     // FIX: hide reviewer annotations until graded/approved (Decision 3).
//     // Same in-memory-only pattern as adminActivity above.
//     if (!canStudentSeeAnnotations(submission, submission.assignmentId)) {
//       submission.annotations = [];
//     }
//   } else if (user.role === "tutor") {
//     const assignment = submission.assignmentId;
//     if (
//       assignment.createdBy &&
//       assignment.createdBy.toString() !== user._id.toString()
//     )
//       throw new ApiError(403, "Access denied");
//   }

//   // ✅ Multi-variant papers (in-memory only — never saved):
//   //  - older submissions have no paperFile snapshot → resolve it read-only
//   //    from the learner's current paper assignment;
//   //  - learners must never see another variant through `assignmentId.file`
//   //    (which mirrors the slot's primary file), so it is replaced with
//   //    their own paper.
//   if (
//     user.role !== "student" &&
//     submission.assignmentId?._id &&
//     !submission.paperFile?.fileId &&
//     !(await isVariantSubmission(submission))
//   ) {
//     const snap = await getPaperSnapshotForSubmission(
//       submission.assignmentId._id,
//       submission.studentId?._id || submission.studentId,
//       { allowLazy: false },
//     );
//     if (snap) submission.paperFile = snap;
//   }
//   if (
//     (user.role === "student" || (await isVariantSubmission(submission))) &&
//     submission.assignmentId
//   ) {
//     submission.assignmentId.file = submission.paperFile?.url
//       ? {
//           url: submission.paperFile.url,
//           public_id: null,
//           originalName: submission.paperFile.originalName,
//         }
//       : { url: null, public_id: null, originalName: null };
//   }

//   applyVariantMarks(submission);
//   if (["admin", "super_admin"].includes(user.role))
//     return decorateForAdminReview(submission);
//   return submission;
// };

// /**
//  * Admin review extras (plain object, admin responses only):
//  *  - gradingHistory with actor names and a per-question old → new summary
//  *    (bulky draft copies are dropped from the response, kept in the DB);
//  *  - paperReassignedTo when the learner was moved to another paper after
//  *    submitting (the grade stays labelled with the paper actually answered).
//  */
// const decorateForAdminReview = async (submission) => {
//   const plain = submission.toObject({ virtuals: true });
//   const history = Array.isArray(plain.gradingHistory)
//     ? plain.gradingHistory
//     : [];
//   const missing = [
//     ...new Set(
//       history
//         .filter((h) => !h.actorName && h.actor)
//         .map((h) => String(h.actor)),
//     ),
//   ];
//   const names = missing.length
//     ? new Map(
//         (
//           await User.find({ _id: { $in: missing } })
//             .select("name")
//             .lean()
//         ).map((u) => [String(u._id), u.name]),
//       )
//     : new Map();
//   const scoreMap = (list) =>
//     new Map((Array.isArray(list) ? list : []).map((q) => [q.id, q.score]));
//   plain.gradingHistory = history.map((h) => {
//     // Publishing a reviewed draft: compare against what the AI proposed.
//     // Manual edit: compare against the previously published marks.
//     const before = scoreMap(
//       h.action === "accept_ai_draft"
//         ? h.aiDraft?.variantQuestions
//         : h.oldQuestions,
//     );
//     const after = scoreMap(h.finalQuestions?.length ? h.finalQuestions : null);
//     const changedQuestions = [...after.entries()]
//       .filter(([id, score]) => before.has(id) && before.get(id) !== score)
//       .map(([id, score]) => `${id}: ${before.get(id)} → ${score}`);
//     return {
//       action: h.action,
//       actor: h.actor,
//       actorName: h.actorName || names.get(String(h.actor)) || null,
//       at: h.at,
//       reason: h.reason,
//       oldScore: h.oldScore ?? null,
//       newScore: h.newScore ?? null,
//       oldFeedback: h.oldFeedback,
//       newFeedback: h.newFeedback,
//       changedQuestions,
//       variantName: h.snapshot?.variantName || null,
//       answerKeyVersionId: h.snapshot?.answerKeyVersionId || null,
//     };
//   });
//   const variantId = plain.variantId || plain.paperFile?.fileId;
//   if (variantId && plain.assignmentId && plain.studentId) {
//     const pa = await PaperAssignment.findOne({
//       assignmentId: plain.assignmentId._id || plain.assignmentId,
//       studentId: plain.studentId._id || plain.studentId,
//     })
//       .select("fileId fileName")
//       .lean();
//     if (pa && String(pa.fileId) !== String(variantId))
//       plain.paperReassignedTo = pa.fileName || "another paper";
//     const [labelled] = await withPaperLabels([
//       {
//         assignmentId: plain.assignmentId._id || plain.assignmentId,
//         variantId,
//         paperFile: plain.paperFile,
//       },
//     ]);
//     if (labelled?.paperLabel) plain.paperLabel = labelled.paperLabel;
//     if (labelled?.singleFilePaper !== undefined)
//       plain.singleFilePaper = labelled.singleFilePaper;
//   }
//   return plain;
// };

// // ─── GRADE ────────────────────────────────────────────────────────────────────

// export const gradeSubmissionService = async (
//   id,
//   {
//     totalScore,
//     feedback,
//     reason,
//     variantQuestionGrades,
//     reviewConfirmed,
//     questionGrades = [],
//     reviewAnnotations = [],
//     // FIX: Accept both key names for backward compat
//     annotations: docAnnotations,
//     documentAnnotations,
//   },
//   gradedBy,
// ) => {
//   const submission = await Submission.findById(id)
//     .select("+gradingLockUntil +gradingHistory")
//     .populate("assignmentId", "totalMarks passingMarks requireAdminApproval");
//   if (!submission) throw new ApiError(404, "Submission not found");

//   if (totalScore === undefined || totalScore === null)
//     throw new ApiError(400, "totalScore is required");

//   const variant = await prepareVariantGrade(
//     submission,
//     reason,
//     gradedBy,
//     reviewConfirmed,
//   );
//   const maxMarks = Number(
//     variant?.scheme.totalMarks ?? submission.assignmentId?.totalMarks ?? 0,
//   );
//   if (
//     !Number.isFinite(Number(totalScore)) ||
//     Number(totalScore) < 0 ||
//     (maxMarks > 0 && Number(totalScore) > maxMarks)
//   )
//     throw new ApiError(
//       400,
//       `Score (${totalScore}) cannot exceed total marks (${maxMarks})`,
//     );

//   // FIX: Sanitise document annotations through the shared validator (it
//   // keeps text/marks/wPct, which the old inline whitelist dropped). Done
//   // BEFORE any writes so an over-max mark (400) leaves nothing half-saved.
//   // Resolve which field was provided (frontend may send either name).
//   const incomingDocAnnotations = docAnnotations ?? documentAnnotations;
//   const cleanDocAnnotations = Array.isArray(incomingDocAnnotations)
//     ? sanitizeAnnotations(incomingDocAnnotations, { maxMarks })
//     : null;

//   if (!variant && questionGrades.length > 0) {
//     const updateOps = questionGrades.map(({ answerId, marks, isCorrect }) =>
//       Answer.findOneAndUpdate(
//         { _id: answerId, submissionId: submission._id },
//         {
//           ...(marks !== undefined && { marksAwarded: marks }),
//           ...(isCorrect !== undefined && { isCorrect }),
//         },
//       ),
//     );
//     await Promise.all(updateOps);
//   }

//   if (variant) {
//     recordVariantGrade(
//       submission,
//       variant,
//       Number(totalScore),
//       feedback || "",
//       reason,
//       gradedBy,
//       "manual_grade",
//       variantQuestionGrades,
//     );
//     submission.aiDraft = { generatedAt: null, accepted: false };
//   }
//   submission.totalScore = Number(totalScore);
//   submission.feedback = feedback || "";
//   submission.status = "graded";
//   submission.gradedBy = gradedBy;
//   submission.gradedAt = new Date();
//   submission.passFail = variant
//     ? variantPassFail(Number(totalScore), variant.scheme.passingMarks)
//     : computePassFail(
//         Number(totalScore),
//         submission.assignmentId?.passingMarks,
//       );
//   // Grading does not by itself complete the approval workflow — if the
//   // assignment requires admin approval, the submission still needs an
//   // explicit Approve action (MODULE 6) even though it now has a grade.
//   if (
//     submission.assignmentId?.requireAdminApproval &&
//     (variant || submission.approvalStatus !== "approved")
//   ) {
//     submission.approvalStatus = "pending";
//     if (variant) {
//       submission.approvedAt = null;
//       submission.approvedBy = null;
//     }
//   }

//   if (reviewAnnotations.length > 0)
//     submission.reviewAnnotations = reviewAnnotations;

//   // FIX: Save document annotations when grading (sanitised above). Omitting
//   // the field entirely still leaves existing annotations untouched.
//   if (cleanDocAnnotations) {
//     submission.annotations = cleanDocAnnotations;
//   }

//   if (variant) await persistVariantGrade(submission);
//   else await submission.save();

//   return Submission.findById(submission._id)
//     .populate("studentId", "name email")
//     .populate("assignmentId", "title totalMarks file")
//     .populate("answers")
//     .populate("gradedBy", "name email");
// };

// // ─── SAVE ANNOTATIONS (standalone) ───────────────────────────────────────────
// /**
//  * Saves document-level annotations independently (from the "Save Annotations"
//  * button in the PDF viewer modal).
//  *
//  * Called by: PATCH /api/submissions/:id/annotations
//  */
// export const saveAnnotationsService = async (id, annotations, user) => {
//   // FIX: also populate totalMarks so mark annotations can be bounded.
//   const submission = await Submission.findById(id).populate(
//     "assignmentId",
//     "createdBy totalMarks",
//   );
//   if (!submission) throw new ApiError(404, "Submission not found");

//   if (user.role === "tutor") {
//     const createdBy = submission.assignmentId?.createdBy?.toString();
//     if (createdBy && createdBy !== user._id.toString()) {
//       throw new ApiError(
//         403,
//         "You are not allowed to annotate this submission",
//       );
//     }
//   } else if (user.role === "student") {
//     throw new ApiError(403, "Students cannot save annotations");
//   }

//   // FIX: shared sanitizer replaces the duplicated inline whitelist.
//   const clean = sanitizeAnnotations(annotations, {
//     maxMarks: Number(
//       submission.variantTotalMarks ?? submission.assignmentId?.totalMarks ?? 0,
//     ),
//   });

//   submission.annotations = clean;
//   await submission.save();

//   return { annotations: submission.annotations, count: clean.length };
// };

// // ─── RESUBMIT (Student) ──────────────────────────────────────────────────────
// /**
//  * Replace an existing submission's file (PDF) before the due date.
//  *
//  * Rules:
//  *  - Submission must already exist for this (assignment, student) pair
//  *  - Due date must not have passed
//  *  - Submission must NOT already be graded
//  *  - Old Cloudinary file is deleted; new file is uploaded
//  *  - All grading state is reset
//  *
//  * Called by: PATCH /api/assignments/:assignmentId/resubmit
//  */
// export const resubmitAssignmentService = async ({
//   assignmentId,
//   studentId,
//   fileBuffer,
//   fileOriginalName,
//   fileMimetype,
// }) => {
//   // ============================================================
//   // 1. FILE VALIDATION
//   // ============================================================

//   if (!fileBuffer || !fileOriginalName) {
//     throw new ApiError(400, "A PDF file is required to resubmit.");
//   }

//   const isPdfByMime = fileMimetype === "application/pdf";
//   const isPdfByExt = /\.pdf$/i.test(fileOriginalName);

//   if (!isPdfByMime || !isPdfByExt) {
//     throw new ApiError(400, "Only PDF files are allowed for resubmission.");
//   }

//   // ============================================================
//   // 2. LOAD ASSIGNMENT
//   // ============================================================

//   const assignment = await Assignment.findById(assignmentId);

//   if (!assignment) {
//     throw new ApiError(404, "Assignment not found");
//   }

//   // ============================================================
//   // 3. FIND EXISTING SUBMISSION
//   // ============================================================

//   const submission = await Submission.findOne({
//     assignmentId,
//     studentId,
//   }).select("+gradingLockUntil");

//   if (!submission) {
//     throw new ApiError(
//       404,
//       "No existing submission found. Use the submit endpoint to create one first.",
//     );
//   }

//   // ============================================================
//   // 4. DUE DATE VALIDATION
//   // ============================================================

//   if (assignment.dueDate && new Date() > new Date(assignment.dueDate)) {
//     throw new ApiError(
//       403,
//       "Due date has passed. You cannot update your submission.",
//     );
//   }

//   // ============================================================
//   // 5. RESUBMISSION GATING
//   // ============================================================

//   assertNotGrading(submission);
//   const FINALIZED_STATUSES = ["graded", "ai_reviewed", "approved"];

//   if (FINALIZED_STATUSES.includes(submission.status)) {
//     throw new ApiError(403, "Graded submissions cannot be replaced.");
//   }

//   if (
//     assignment.allowResubmission === false &&
//     submission.resubmissionCount > 0
//   ) {
//     throw new ApiError(403, "Resubmission is not allowed for this assignment.");
//   }

//   const maxResubmissions = Number(assignment.maxResubmissions ?? 3);

//   if (
//     maxResubmissions > 0 &&
//     submission.resubmissionCount >= maxResubmissions
//   ) {
//     throw new ApiError(
//       403,
//       `Maximum number of resubmissions (${maxResubmissions}) reached.`,
//     );
//   }

//   // ============================================================
//   // 6. SAVE OLD FILE REFERENCE
//   // ============================================================

//   const oldPublicId = submission.submissionFile?.public_id || null;

//   // ============================================================
//   // 7. SNAPSHOT PREVIOUS ATTEMPT
//   // ============================================================

//   submission.submissionHistory = submission.submissionHistory || [];

//   submission.submissionHistory.push({
//     submittedAt: submission.updatedAt || submission.createdAt || new Date(),

//     submissionFile: submission.submissionFile,
//     totalScore: submission.totalScore,
//     feedback: submission.feedback,
//     status: submission.status,
//     // FIX: keep the reviewer's annotations for this attempt — they are
//     // reset below and were previously lost for good.
//     annotations: (submission.annotations || []).map((a) =>
//       typeof a?.toObject === "function" ? a.toObject() : a,
//     ),
//   });

//   // ============================================================
//   // 8. UPLOAD NEW PDF FIRST
//   // ============================================================

//   console.log("RESUBMIT: Starting Cloudinary upload", {
//     assignmentId,
//     studentId: String(studentId),
//     fileOriginalName,
//     fileMimetype,
//     bufferExists: !!fileBuffer,
//     bufferSize: fileBuffer?.length || 0,
//   });

//   let uploaded;

//   try {
//     uploaded = await uploadPdfToCloudinary(
//       fileBuffer,
//       fileOriginalName,
//       "assignments/submissions",
//     );

//     console.log("RESUBMIT: Cloudinary upload successful", {
//       public_id: uploaded?.public_id,
//       hasUrl: !!uploaded?.url,
//     });
//   } catch (error) {
//     console.error("RESUBMIT: Cloudinary upload FAILED", {
//       message: error?.message,
//       name: error?.name,
//       http_code: error?.http_code,
//       stack: error?.stack,
//     });

//     throw new ApiError(
//       500,
//       `Failed to upload resubmitted PDF: ${
//         error?.message || "Unknown Cloudinary error"
//       }`,
//     );
//   }

//   // ============================================================
//   // 9. UPDATE SUBMISSION FILE
//   // ============================================================

//   submission.submissionFile = {
//     url: uploaded.url,
//     public_id: uploaded.public_id,
//     originalName: fileOriginalName,
//   };

//   // ============================================================
//   // 10. RECALCULATE LATE STATUS
//   // ============================================================

//   submission.isLate = !!(
//     assignment.dueDate && new Date() > new Date(assignment.dueDate)
//   );

//   // ============================================================
//   // 11. RESET GRADING STATE
//   // ============================================================

//   submission.status = "submitted";
//   submission.aiDraft = {};
//   submission.gradingState = "idle";
//   submission.gradingSnapshot = null;
//   submission.variantQuestionGrades = [];
//   submission.needsHumanReview = false;
//   // Paper submissions: re-check the grading mode (single-file without key /
//   // prompt → "pending manual review"; multi-variant without key → awaiting).
//   if (submission.paperFile?.fileId) {
//     const fields = await variantMarkFields(submission.paperFile);
//     if (fields.gradingState) submission.gradingState = fields.gradingState;
//   }

//   submission.totalScore = null;
//   submission.feedback = "";

//   submission.gradedBy = null;
//   submission.gradedAt = null;

//   submission.annotations = [];
//   submission.reviewAnnotations = [];

//   submission.passFail = "pending";

//   submission.approvalStatus = assignment.requireAdminApproval
//     ? "pending"
//     : "not_required";

//   submission.resubmissionCount = (submission.resubmissionCount || 0) + 1;

//   // ============================================================
//   // 12. SAVE NEW SUBMISSION
//   // ============================================================

//   await submission.save();

//   console.log("RESUBMIT: MongoDB submission updated", {
//     submissionId: String(submission._id),
//     resubmissionCount: submission.resubmissionCount,
//   });

//   // ============================================================
//   // 13. DELETE OLD CLOUDINARY FILE AFTER SUCCESS
//   // ============================================================

//   if (oldPublicId && oldPublicId !== uploaded.public_id) {
//     try {
//       await deletePdfFromCloudinary(oldPublicId);

//       console.log("RESUBMIT: Previous Cloudinary file deleted", {
//         oldPublicId,
//       });
//     } catch (err) {
//       // Don't fail the submission if cleanup fails.
//       console.error(
//         "RESUBMIT: Previous Cloudinary file cleanup failed:",
//         err.message,
//       );
//     }
//   }

//   // ============================================================
//   // 14. RETURN UPDATED SUBMISSION
//   // ============================================================

//   const result = await Submission.findById(submission._id)
//     .select("-aiDraft")
//     .populate("assignmentId", "title dueDate totalMarks passingMarks")
//     .populate("answers");
//   applyVariantMarks(result);
//   return result;
// };

// /* ════════════════════════════════════════════════════════════════
//  * MODULE 5 — AI GRADING ENGINE (additive)
//  * ════════════════════════════════════════════════════════════════ */

// /**
//  * aiGradeTextService
//  * POST /api/submissions/:id/ai-grade-text
//  * AI-grades a written_assessment / general submission's text answers.
//  * Reuses geminiService.gradeWrittenAnswers. Writes the result into
//  * submission.aiDraft ONLY — never into the real grade fields.
//  */
// export const aiGradeTextService = async (submissionId, user, reason) => {
//   const existing = await Submission.findById(submissionId);
//   if (!existing) throw new ApiError(404, "Submission not found");
//   if (await isVariantSubmission(existing))
//     return gradeVariantSubmission(submissionId, user, reason);
//   if (!["admin", "super_admin"].includes(user.role))
//     throw new ApiError(403, "Administrator access required");
//   const submission = await Submission.findById(submissionId)
//     .populate({
//       path: "assignmentId",
//       select:
//         "questions +gradingPrompt +answerKey useAnswerKeyForGrading aiGradingEnabled createdBy totalMarks",
//       populate: {
//         path: "questions",
//         select: "prompt type marks rubric correctAnswer",
//       },
//     })
//     .populate("answers");

//   if (!submission) throw new ApiError(404, "Submission not found");

//   const assignment = submission.assignmentId;
//   if (
//     user.role === "tutor" &&
//     assignment.createdBy?.toString() !== user._id.toString()
//   ) {
//     throw new ApiError(403, "Access denied");
//   }

//   const textQuestions = (assignment.questions || []).filter((q) =>
//     ["text", "short_answer", "long_answer"].includes(q.type),
//   );
//   if (textQuestions.length === 0) {
//     throw new ApiError(
//       400,
//       "This submission has no text answers for AI to grade",
//     );
//   }

//   const answersPayload = (submission.answers || []).map((a) => ({
//     questionId: a.questionId,
//     textAnswer: a.textAnswer,
//   }));

//   const aiResult = await gradeWrittenAnswers(textQuestions, answersPayload, {
//     gradingPrompt: assignment.gradingPrompt,
//     answerKey: assignment.answerKey,
//     useAnswerKeyForGrading: assignment.useAnswerKeyForGrading,
//   });

//   // Map AI question grades to their answer ids for later "accept" application
//   const answerByQuestion = new Map(
//     (submission.answers || []).map((a) => [
//       String(a.questionId?._id || a.questionId),
//       a,
//     ]),
//   );
//   const questionGradesWithAnswerIds = aiResult.questionGrades.map((g) => ({
//     questionId: g.questionId,
//     answerId: answerByQuestion.get(String(g.questionId))?._id || null,
//     marksAwarded: g.marksAwarded,
//     isCorrect: g.isCorrect,
//     feedbackText: g.feedbackText,
//   }));

//   submission.aiDraft = {
//     questionGrades: questionGradesWithAnswerIds,
//     feedbackText: "",
//     overallFeedback: aiResult.overallFeedback,
//     suggestedPass: aiResult.suggestedPass,
//     score: aiResult.score,
//     generatedAt: new Date(),
//     accepted: false,
//   };
//   submission.status = "ai_reviewed";
//   await submission.save();

//   // Also store per-answer AI suggestions for inline display in the review UI
//   await Promise.all(
//     questionGradesWithAnswerIds
//       .filter((g) => g.answerId)
//       .map((g) =>
//         Answer.findByIdAndUpdate(g.answerId, {
//           aiSuggestedMarks: g.marksAwarded,
//           aiSuggestedFeedback: g.feedbackText,
//           aiSuggestedCorrect: g.isCorrect,
//         }),
//       ),
//   );

//   return Submission.findById(submission._id)
//     .populate("studentId", "name email")
//     .populate("assignmentId", "title totalMarks")
//     .populate("answers");
// };

// /**
//  * aiReviewProjectService
//  * POST /api/submissions/:id/ai-review-project
//  * AI-reviews a project_submission's uploaded file. Reuses
//  * geminiService.reviewProjectSubmission. Draft-only, same as above.
//  */
// export const aiReviewProjectService = async (submissionId, user, reason) => {
//   const existing = await Submission.findById(submissionId);
//   if (!existing) throw new ApiError(404, "Submission not found");
//   if (await isVariantSubmission(existing))
//     return gradeVariantSubmission(submissionId, user, reason);
//   if (!["admin", "super_admin"].includes(user.role))
//     throw new ApiError(403, "Administrator access required");
//   const submission = await Submission.findById(submissionId).populate({
//     path: "assignmentId",
//     select:
//       "+gradingPrompt +answerKey useAnswerKeyForGrading totalMarks createdBy",
//   });

//   if (!submission) throw new ApiError(404, "Submission not found");

//   const assignment = submission.assignmentId;
//   if (
//     user.role === "tutor" &&
//     assignment.createdBy?.toString() !== user._id.toString()
//   ) {
//     throw new ApiError(403, "Access denied");
//   }

//   if (!submission.submissionFile?.url) {
//     throw new ApiError(
//       400,
//       "This submission has no uploaded file for AI to review",
//     );
//   }

//   const aiResult = await reviewProjectSubmission(
//     submission.submissionFile.url,
//     {
//       gradingPrompt: assignment.gradingPrompt,
//       answerKey: assignment.answerKey,
//       useAnswerKeyForGrading: assignment.useAnswerKeyForGrading,
//       totalMarks: assignment.totalMarks,
//     },
//   );

//   submission.aiDraft = {
//     questionGrades: [],
//     feedbackText: "",
//     overallFeedback: aiResult.overallFeedback,
//     suggestedPass: aiResult.suggestedPass,
//     score: aiResult.score,
//     generatedAt: new Date(),
//     accepted: false,
//   };
//   submission.status = "ai_reviewed";
//   await submission.save();

//   return Submission.findById(submission._id)
//     .populate("studentId", "name email")
//     .populate("assignmentId", "title totalMarks")
//     .populate("answers");
// };

// /* ════════════════════════════════════════════════════════════════
//  * MODULE 6 — ADMIN SUBMISSION REVIEW: AI draft accept + approval flow
//  * ════════════════════════════════════════════════════════════════ */

// /**
//  * acceptAiDraftService
//  * PATCH /api/submissions/:id/accept-ai-draft
//  * Accepts the current AI draft as the real grade. Supports
//  * "Accept Draft" (use AI numbers as-is) and "Accept & Edit"
//  * (admin supplies edited totalScore/feedback/questionGrades that
//  * override the AI draft before committing).
//  */
// export const acceptAiDraftService = async (
//   id,
//   {
//     totalScore,
//     feedback,
//     questionGrades,
//     reason,
//     variantQuestionGrades,
//     reviewConfirmed,
//   } = {},
//   gradedBy,
// ) => {
//   const submission = await Submission.findById(id)
//     .select("+gradingLockUntil +gradingHistory")
//     .populate("assignmentId", "totalMarks passingMarks requireAdminApproval");
//   if (!submission) throw new ApiError(404, "Submission not found");

//   if (!submission.aiDraft || submission.aiDraft.generatedAt == null) {
//     throw new ApiError(400, "No AI draft exists for this submission yet");
//   }

//   // Use edited values if provided ("Accept & Edit"), else fall back to
//   // the AI draft's own numbers ("Accept Draft").
//   const finalScore =
//     totalScore !== undefined && totalScore !== null
//       ? Number(totalScore)
//       : Number(submission.aiDraft.score ?? 0);

//   const finalFeedback =
//     feedback !== undefined
//       ? feedback
//       : submission.aiDraft.overallFeedback || "";

//   const finalQuestionGrades =
//     Array.isArray(questionGrades) && questionGrades.length > 0
//       ? questionGrades
//       : submission.aiDraft.questionGrades || [];

//   const variant = await prepareVariantGrade(
//     submission,
//     reason,
//     gradedBy,
//     reviewConfirmed,
//   );
//   const maxMarks = Number(
//     variant?.scheme.totalMarks ?? submission.assignmentId?.totalMarks ?? 0,
//   );
//   if (
//     !Number.isFinite(finalScore) ||
//     finalScore < 0 ||
//     (maxMarks > 0 && finalScore > maxMarks)
//   ) {
//     throw new ApiError(
//       400,
//       `Score (${finalScore}) cannot exceed total marks (${maxMarks})`,
//     );
//   }

//   if (
//     variant &&
//     (submission.gradingState === "failed" ||
//       submission.gradingState === "awaiting_grading_setup")
//   )
//     throw new ApiError(
//       409,
//       "Latest AI attempt failed; generate a fresh draft or publish a manual review",
//     );
//   if (
//     variant &&
//     (!submission.aiDraft.snapshot ||
//       String(submission.aiDraft.snapshot.answerKeyVersionId || "") !==
//         String(variant.version?._id || ""))
//   )
//     throw new ApiError(409, "Generate a fresh variant draft first");
//   if (!variant && finalQuestionGrades.length > 0) {
//     await Promise.all(
//       finalQuestionGrades
//         .filter((g) => g.answerId)
//         .map((g) =>
//           Answer.findOneAndUpdate(
//             { _id: g.answerId, submissionId: submission._id },
//             {
//               ...(g.marksAwarded !== undefined && {
//                 marksAwarded: g.marksAwarded,
//               }),
//               ...(g.isCorrect !== undefined && { isCorrect: g.isCorrect }),
//             },
//           ),
//         ),
//     );
//   }

//   if (variant) {
//     recordVariantGrade(
//       submission,
//       variant,
//       finalScore,
//       finalFeedback,
//       reason,
//       gradedBy,
//       "accept_ai_draft",
//       variantQuestionGrades,
//     );
//   }
//   submission.totalScore = finalScore;
//   submission.feedback = finalFeedback;
//   submission.status = "graded";
//   submission.gradedBy = gradedBy;
//   submission.gradedAt = new Date();
//   submission.passFail = variant
//     ? variantPassFail(finalScore, variant.scheme.passingMarks)
//     : computePassFail(finalScore, submission.assignmentId?.passingMarks);
//   submission.aiDraft.accepted = true;
//   if (variant) submission.gradingState = "idle";
//   if (
//     submission.assignmentId?.requireAdminApproval &&
//     (variant || submission.approvalStatus !== "approved")
//   ) {
//     submission.approvalStatus = "pending";
//     if (variant) {
//       submission.approvedAt = null;
//       submission.approvedBy = null;
//     }
//   }

//   if (variant) await persistVariantGrade(submission);
//   else await submission.save();

//   return Submission.findById(submission._id)
//     .populate("studentId", "name email")
//     .populate("assignmentId", "title totalMarks file")
//     .populate("answers")
//     .populate("gradedBy", "name email");
// };

// /**
//  * approveSubmissionService
//  * PATCH /api/submissions/:id/approve
//  * Marks a graded submission as approved for completion. This is the
//  * final step before certificate-eligibility checks elsewhere in the
//  * LMS can consider the assessment complete.
//  */
// export const approveSubmissionService = async (id, approvedBy) => {
//   const submission = await Submission.findById(id);
//   if (!submission) throw new ApiError(404, "Submission not found");

//   if (!["graded", "ai_reviewed"].includes(submission.status)) {
//     throw new ApiError(
//       400,
//       "Only graded submissions can be approved. Grade this submission first.",
//     );
//   }

//   submission.approvalStatus = "approved";
//   submission.approvedBy = approvedBy;
//   submission.approvedAt = new Date();
//   submission.status = "approved";
//   await submission.save();

//   return Submission.findById(submission._id)
//     .populate("studentId", "name email")
//     .populate("assignmentId", "title totalMarks")
//     .populate("approvedBy", "name email");
// };

// /**
//  * requestResubmissionService
//  * PATCH /api/submissions/:id/request-resubmission
//  * Admin sends a submission back to the student for another attempt,
//  * with feedback explaining what needs fixing. Respects the
//  * assignment's allowResubmission / maxResubmissions configuration.
//  */
// export const requestResubmissionService = async (id, feedback, user) => {
//   const submission = await Submission.findById(id)
//     .select("+gradingLockUntil")
//     .populate("assignmentId", "allowResubmission maxResubmissions createdBy");
//   if (!submission) throw new ApiError(404, "Submission not found");

//   assertNotGrading(submission);
//   const assignment = submission.assignmentId;
//   if (
//     user.role === "tutor" &&
//     assignment.createdBy?.toString() !== user._id.toString()
//   ) {
//     throw new ApiError(403, "Access denied");
//   }

//   if (assignment.allowResubmission === false) {
//     throw new ApiError(403, "Resubmission is disabled for this assignment.");
//   }

//   const maxResubmissions = Number(assignment.maxResubmissions ?? 3);
//   if (
//     maxResubmissions > 0 &&
//     submission.resubmissionCount >= maxResubmissions
//   ) {
//     throw new ApiError(
//       403,
//       `Maximum number of resubmissions (${maxResubmissions}) already reached.`,
//     );
//   }

//   submission.status = "resubmission_required";
//   submission.resubmissionFeedback = feedback || "";
//   submission.approvalStatus = "not_required";
//   await submission.save();

//   return Submission.findById(submission._id)
//     .populate("studentId", "name email")
//     .populate("assignmentId", "title totalMarks");
// };

// // Shared with services/adminSubmissionService.js so submissions an admin
// // uploads on a learner's behalf are auto-graded by exactly the same rules.
// export { runAutoGrading, computePassFail };








import Registration from "../models/Registration.js";import {eligibility} from "../iosh/automation.js";
import {preserve} from "../iosh/original.js";
import {managed} from "../iosh/config.js";

import Submission from "../models/Submission.js";
import PaperAssignment from "../models/PaperAssignment.js";
import Answer from "../models/Answer.js";
import Assignment from "../models/Assignment.js";
import User from "../models/User.js";
import ApiError from "../utils/ApiError.js";
import {
  sanitizeAnnotations,
  canStudentSeeAnnotations,
} from "../utils/annotationValidator.js";
import {
  uploadPdfToCloudinary,
  deletePdfFromCloudinary,
} from "../utils/cloudinaryPdf.js";
import {
  gradeWrittenAnswers,
  reviewProjectSubmission,
} from "./geminiService.js";
import {
  gradeVariantSubmission,
  isVariantSubmission,
  resolveSubmissionVersion,
  gradingSnapshot,
  keySnapshot,
  assertNotGrading,
  submitTimeGradingFields,
  paperLabelFor,
  isSingleFileSlot,
} from "./variantGradingService.js";
import { getPaperSnapshotForSubmission } from "./paperAssignmentService.js";

// ─── helpers ─────────────────────────────────────────────────────────────────

const assertEnrolled = (user, courseId) => {
  const enrolled = user.enrolledCourses?.some(
    (id) => id.toString() === courseId.toString(),
  );
  if (!enrolled) throw new ApiError(403, "You are not enrolled in this course");
};

// ─── MODULE 4 — MCQ AUTO GRADING helpers ──────────────────────────────────────

// Question types that can be auto-graded instantly on submit.
const AUTO_GRADABLE_TYPES = [
  "mcq",
  "single_choice",
  "multiple_choice",
  "true_false",
];

const isAutoGradable = (question) =>
  AUTO_GRADABLE_TYPES.includes(question.type) &&
  (question.correctAnswer || (question.correctAnswers || []).length > 0);

/**
 * Auto-grades a single answer against its question definition.
 * Supports single-answer (mcq/single_choice/true_false) via
 * `selectedOption` vs `correctAnswer`, and multi-answer
 * (multiple_choice) via a comma-joined `selectedOption` vs
 * `correctAnswers`. Returns null if the question type isn't
 * auto-gradable (manual/AI grading required instead).
 */
const autoGradeAnswer = (question, rawAnswer) => {
  if (!isAutoGradable(question)) return null;

  const maxMarks = Number(question.marks) || 0;
  const selected = (rawAnswer?.selectedOption || "").trim();

  if (
    question.type === "multiple_choice" &&
    (question.correctAnswers || []).length > 0
  ) {
    const selectedSet = new Set(
      selected
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    );
    const correctSet = new Set(question.correctAnswers.map((s) => s.trim()));
    const isCorrect =
      selectedSet.size === correctSet.size &&
      [...selectedSet].every((s) => correctSet.has(s));
    return {
      isCorrect,
      marksAwarded: isCorrect ? maxMarks : 0,
    };
  }

  const isCorrect =
    selected.length > 0 &&
    selected.toLowerCase() ===
      String(question.correctAnswer || "")
        .trim()
        .toLowerCase();

  return {
    isCorrect,
    marksAwarded: isCorrect ? maxMarks : 0,
  };
};

/**
 * Runs auto-grading across every answer for a submission, given the
 * assignment's full question list. Returns per-answer grading patches
 * (to apply via Answer.updateOne) plus aggregate counts, and whether
 * every question on the assignment was auto-gradable (fully objective).
 */
const runAutoGrading = (questions, answers) => {
  const questionMap = new Map(questions.map((q) => [String(q._id), q]));
  let correctCount = 0;
  let wrongCount = 0;
  let autoScore = 0;
  let allAutoGradable = questions.length > 0;
  const patches = [];

  for (const question of questions) {
    if (!isAutoGradable(question)) {
      allAutoGradable = false;
      continue;
    }
    const ans = answers.find(
      (a) => String(a.questionId) === String(question._id),
    );
    const graded = autoGradeAnswer(question, ans || {});
    if (!graded) continue;

    autoScore += graded.marksAwarded;
    if (graded.isCorrect) correctCount += 1;
    else wrongCount += 1;

    if (ans) {
      patches.push({
        answerId: ans._id,
        marksAwarded: graded.marksAwarded,
        isCorrect: graded.isCorrect,
      });
    }
  }

  return { patches, correctCount, wrongCount, autoScore, allAutoGradable };
};

const computePassFail = (score, passingMarks) => {
  if (score === null || score === undefined) return "pending";
  if (!passingMarks || passingMarks <= 0) return "pending";
  return score >= passingMarks ? "pass" : "fail";
};

// Paper (variant / single-file) grades: no pass mark set → marks only, no
// pass/fail is invented ("pending"). A pass mark of 0 is a real pass mark.
const variantPassFail = (score, passMark) => {
  if (score === null || score === undefined || !Number.isFinite(Number(score)))
    return "pending";
  if (
    passMark === null ||
    passMark === undefined ||
    !Number.isFinite(Number(passMark))
  )
    return "pending";
  return Number(score) >= Number(passMark) ? "pass" : "fail";
};

// ─── SUBMIT ───────────────────────────────────────────────────────────────────

// Variant paper: pin the CURRENT answer-key version + totals of the learner's
// own variant, or flag the submission "awaiting answer key" (see
// variantGradingService.submitTimeGradingFields). Spread AFTER
// `variantGradingVersionId` in Submission.create so it wins.
export const variantMarkFields = async (paper) =>
  submitTimeGradingFields(null, paper);
const applyVariantMarks = (sub) => {
  if (sub.assignmentId && sub.variantTotalMarks != null) {
    sub.assignmentId.totalMarks = sub.variantTotalMarks;
    sub.assignmentId.passingMarks = sub.variantPassingMarks;
  }
};

// Optional free-text note stored in the grading audit trail. Blank → sensible default.
const normaliseGradingReason = (reason, action) => {
  const text = typeof reason === "string" ? reason.trim().slice(0, 1000) : "";
  if (text) return text;
  return action === "accept_ai_draft"
    ? "Accepted AI draft"
    : "Manual grade / edit";
};

const prepareVariantGrade = async (sub, reason, actor, reviewConfirmed) => {
  assertNotGrading(sub);
  if (!(await isVariantSubmission(sub))) return null;
  const user = await User.findById(actor).select("role name");
  if (!["admin", "super_admin"].includes(user?.role))
    throw new ApiError(403, "Administrator access required");
  // Optional free-text note stored in the grading audit trail. Blank → sensible default.
  const normaliseGradingReason = (reason, action) => {
    const text = typeof reason === "string" ? reason.trim().slice(0, 1000) : "";
    if (text) return text;
    return action === "accept_ai_draft"
      ? "Accepted AI draft"
      : "Manual grade / edit";
  };
  // Reason and review confirmation are OPTIONAL — they never block publishing.
  if(managed(sub.assignmentId?._id || sub.assignmentId) && sub.aiDraft?.generatedAt && !sub.aiDraft.accepted && reviewConfirmed!==true) throw new ApiError(400,"Confirm IOSH evidence review before publishing");
  const variant = await resolveSubmissionVersion(sub, { purpose: "publish" });
  return { ...variant, actorName: user.name || null };
};
const recordVariantGrade = (
  sub,
  variant,
  score,
  feedback,
  reason,
  actor,
  action,
  proposed,
) => {
  if (typeof feedback !== "string" || feedback.length > 20000)
    throw new ApiError(400, "Invalid feedback");
  const grades =
    proposed ||
    (action === "accept_ai_draft" ? sub.aiDraft.variantQuestions : null);
  let finalQuestions = [];
  if (action === "accept_ai_draft" || grades?.length) {
    if (
      !Array.isArray(grades) ||
      grades.length !== variant.scheme.questions.length
    )
      throw new ApiError(400, "Provide one grade per scheme question");
    const ids = new Set();
    const aiById = new Map(
      (sub.aiDraft?.variantQuestions || []).map((q) => [q.id, q]),
    );
    finalQuestions = grades.map((g) => {
      const q = variant.scheme.questions.find((x) => x.id === g.id);
      if(variant.version?.material?.iosh && !Number.isInteger(g.score)) throw new ApiError(400,"IOSH items require whole marks");
      if (
        !q ||
        ids.has(g.id) ||
        typeof g.score !== "number" ||
        !Number.isFinite(g.score) ||
        g.score < 0 ||
        g.score > q.marks ||
        typeof g.feedback !== "string" ||
        g.feedback.length > 2000
      )
        throw new ApiError(400, "Invalid question grade");
      ids.add(g.id);
      const ai = aiById.get(g.id);
      return {
        id: g.id,
        score: g.score,
        maxScore: q.marks,
        feedback: g.feedback,
        ...(q.number ? { questionNumber: q.number } : {}),
        ...(ai
          ? {
              aiScore: ai.score,
              ...(ai.score===g.score && ai.parts ? {parts:ai.parts}:{}),
              learnerAnswer: ai.learnerAnswer || "",
              unclear: !!ai.unclear,
            }
          : {}),
      };
    });
    if (
      Math.abs(finalQuestions.reduce((sum, q) => sum + q.score, 0) - score) >
      0.000001
    )
      throw new ApiError(400, "Question scores must add up to the final score");
  }
  const previousQuestions = JSON.parse(
    JSON.stringify(sub.variantQuestionGrades || []),
  );
  sub.variantQuestionGrades = finalQuestions;
  const snapshot = gradingSnapshot(
    variant.variantId,
    variant.version,
    variant.config,
    variant.variantName,
  );
  sub.gradingHistory.push({
    action,
    actor,
    actorName: variant.actorName || null,
    at: new Date(),
    reason: normaliseGradingReason(reason, action),
    oldScore: sub.totalScore,
    oldFeedback: sub.feedback,
    newScore: score,
    newFeedback: feedback,
    oldQuestions: previousQuestions,
    oldSnapshot: sub.gradingSnapshot,
    snapshot,
    finalQuestions,
    aiDraft: sub.aiDraft,
  });
  sub.variantId = variant.variantId;
  sub.variantGradingVersionId = variant.version?._id || null;
  sub.variantTotalMarks = variant.scheme.totalMarks;
  sub.variantPassingMarks = variant.scheme.passingMarks;
  sub.gradingSnapshot = snapshot;
  sub.gradingKeySnapshot = keySnapshot(variant);
  sub.needsHumanReview = false;
  sub.gradingState = "idle";
  sub.gradingError = "";
};
const persistVariantGrade = async (sub) => {
  const paths = [
    "variantId",
    "variantGradingVersionId",
    "variantTotalMarks",
    "variantPassingMarks",
    "variantQuestionGrades",
    "gradingHistory",
    "gradingSnapshot",
    "gradingKeySnapshot",
    "needsHumanReview",
    "gradingState",
    "gradingError",
    "totalScore",
    "feedback",
    "status",
    "gradedBy",
    "gradedAt",
    "passFail",
    "approvalStatus",
    "approvedAt",
    "approvedBy",
    "aiDraft",
    "reviewAnnotations",
    "annotations",
  ];
  const plain = sub.toObject({ depopulate: true });
  const fields = Object.fromEntries(
    paths.map((k) => [k, plain[k]]).filter(([, v]) => v !== undefined),
  );
  const result = await Submission.updateOne(
    {
      _id: sub._id,
      updatedAt: sub.updatedAt,
      $or: [
        { gradingLockUntil: null },
        { gradingLockUntil: { $lt: new Date() } },
      ],
    },
    { $set: fields },
    { runValidators: true },
  );
  if (!result.matchedCount)
    throw new ApiError(
      409,
      "Submission changed during review; reload before publishing",
    );
};
export const submitAssignmentService = async ({
  assignmentId,
  studentId,
  answers = [],
  fileBuffer,
  fileOriginalName,
  expectedVariantId,
}) => {
  const assignment =
    await Assignment.findById(assignmentId).populate("questions");
  if (!assignment) throw new ApiError(404, "Assignment not found");
  if (!assignment.isPublished)
    throw new ApiError(403, "This assignment is not yet published");

  const student = await User.findById(studentId).select("enrolledCourses");
  assertEnrolled(student, assignment.courseId);

  const isLate =
    assignment.dueDate && new Date() > new Date(assignment.dueDate);

  const existing = await Submission.findOne({ assignmentId, studentId });
  if (existing)
    throw new ApiError(409, "You have already submitted this assignment");

  if (answers.length > 0) {
    const validIds = assignment.questions.map((q) => q._id.toString());
    for (const ans of answers) {
      if (!ans.questionId)
        throw new ApiError(400, "Each answer must include questionId");
      if (!validIds.includes(ans.questionId.toString()))
        throw new ApiError(400, `Invalid questionId: ${ans.questionId}`);
    }
  }

  const paperFile = await getPaperSnapshotForSubmission(
    assignmentId,
    studentId,
  );
  if (
    expectedVariantId &&
    String(paperFile?.fileId || "") !== String(expectedVariantId)
  )
    throw new ApiError(
      409,
      "Assigned paper changed. Refresh and answer the current paper before submitting.",
    );
  if(managed(assignmentId) && !await Registration.exists({...eligibility(),student:studentId}))throw new ApiError(403,"No eligible IOSH registration");
  const ioshHash=await preserve(assignmentId,fileBuffer);
  let submissionFile = null;
  if (fileBuffer && fileOriginalName) {
    const result = ioshHash ? {url:"iosh-private:"+ioshHash,public_id:null}: await uploadPdfToCloudinary(
      fileBuffer,
      fileOriginalName,
      "assignments/submissions",
    );
    submissionFile = {
      url: result.url,
      public_id: result.public_id,
      originalName: fileOriginalName,
    };
  }

  const submission = await Submission.create({
    ioshHash,
    assignmentId,
    studentId,
    status: "submitted",
    isLate: !!isLate,
    submissionFile,
    paperFile,
    variantId: paperFile?.fileId || null,
    variantGradingVersionId: paperFile?.gradingVersionId || null,
    ...(await variantMarkFields(paperFile)),
    approvalStatus: assignment.requireAdminApproval
      ? "pending"
      : "not_required",
  });

  if (answers.length > 0) {
    const answerDocs = await Answer.insertMany(
      answers.map((ans) => ({
        questionId: ans.questionId,
        submissionId: submission._id,
        textAnswer: ans.textAnswer || "",
        selectedOption: ans.selectedOption || "",
      })),
    );
    submission.answers = answerDocs.map((a) => a._id);

    // ✅ MODULE 4 — MCQ AUTO GRADING: evaluate instantly on submit for
    // any auto-gradable question types found on this assignment.
    const { patches, correctCount, wrongCount, autoScore, allAutoGradable } =
      runAutoGrading(assignment.questions, answerDocs);

    if (!paperFile?.fileId && patches.length > 0) {
      await Promise.all(
        patches.map((p) =>
          Answer.findByIdAndUpdate(p.answerId, {
            marksAwarded: p.marksAwarded,
            isCorrect: p.isCorrect,
          }),
        ),
      );
      submission.correctCount = correctCount;
      submission.wrongCount = wrongCount;

      // Fully objective assessment (e.g. mcq_exam, all questions
      // auto-gradable): finalize score + pass/fail immediately.
      if (allAutoGradable) {
        submission.totalScore = autoScore;
        submission.passFail = computePassFail(
          autoScore,
          assignment.passingMarks,
        );
        submission.status = assignment.requireAdminApproval
          ? "submitted"
          : "graded";
        if (!assignment.requireAdminApproval) {
          submission.gradedAt = new Date();
        }
      }
    }

    await submission.save();
  }

  const result = await Submission.findById(submission._id)
    .select("-aiDraft")
    .populate(
      "assignmentId",
      "title dueDate totalMarks assessmentType passingMarks",
    )
    .populate("answers");
  applyVariantMarks(result);
  return result;
};

// ─── MY SUBMISSION ────────────────────────────────────────────────────────────

export const getMySubmissionService = async (assignmentId, studentId) => {
  const submission = await Submission.findOne({ assignmentId, studentId })
    .select("-aiDraft -gradingHistory -gradingError")
    .populate({
      path: "assignmentId",
      select:
        "title dueDate totalMarks questions courseId assessmentType passingMarks showCorrectAnswers requireAdminApproval allowResubmission maxResubmissions instructions",
      populate: [
        {
          path: "questions",
          select: "prompt type marks options",
        },
        { path: "courseId", select: "title" },
      ],
    })
    .populate({
      path: "answers",
      populate: {
        path: "questionId",
        select: "prompt type marks options",
      },
    })
    .populate("gradedBy", "name email")
    .populate("approvedBy", "name email");

  // ✅ FIX: A student who has never submitted an assignment is a normal,
  // expected state — not an error. Returning null (200) instead of
  // throwing 404 lets the assessment page load correctly and show the
  // submission form, rather than being forced to swallow/guess at a
  // 404 as "not submitted yet".
  if (!submission) return null;

  // ✅ MODULE 8 — gate correct-answer visibility: only reveal once the
  // assignment allows it AND the submission has actually been graded
  // (or fully approved), so students can't see answers mid-attempt.
  const canShowAnswers =
    !submission.variantId &&
    !submission.paperFile?.fileId &&
    submission.assignmentId?.showCorrectAnswers &&
    ["graded", "approved"].includes(submission.status);

  if (canShowAnswers && !(await isVariantSubmission(submission))) {
    await submission.assignmentId.populate({
      path: "questions",
      select: "prompt type marks options correctAnswer correctAnswers",
    });
    await Promise.all(
      submission.answers.map((answer) =>
        answer.populate({
          path: "questionId",
          select: "prompt type marks options correctAnswer correctAnswers",
        }),
      ),
    );
  }
  const result = submission.toObject({ virtuals: true });
  applyVariantMarks(result);

  // FIX: reviewer annotations stay hidden from the learner until the
  // submission is graded (and approved, when approval is required).
  if (!canStudentSeeAnnotations(submission, submission.assignmentId)) {
    result.annotations = [];
  }

  if (!canShowAnswers) {
    if (result.assignmentId?.questions) {
      result.assignmentId.questions = result.assignmentId.questions.map(
        (q) => ({
          ...q,
          correctAnswer: undefined,
          correctAnswers: undefined,
        }),
      );
    }
    if (result.answers) {
      result.answers = result.answers.map((a) => ({
        ...a,
        questionId: a.questionId
          ? {
              ...a.questionId,
              correctAnswer: undefined,
              correctAnswers: undefined,
            }
          : a.questionId,
      }));
    }
  }

  return result;
};

// ─── LIST SUBMISSIONS (Tutor / Admin) ─────────────────────────────────────────

export const listSubmissionsService = async ({
  assignmentId,
  user,
  page = 1,
  limit = 20,
  status,
  assessmentType,
  approvalStatus,
}) => {
  const filter = {};

  if (assignmentId) {
    if (user.role === "tutor") {
      const assignment =
        await Assignment.findById(assignmentId).select("createdBy");
      if (!assignment) throw new ApiError(404, "Assignment not found");
      if (assignment.createdBy.toString() !== user._id.toString())
        throw new ApiError(403, "Access denied");
    }
    filter.assignmentId = assignmentId;
  } else if (user.role === "tutor") {
    const tutorAssignments = await Assignment.find({
      createdBy: user._id,
    }).select("_id");
    filter.assignmentId = { $in: tutorAssignments.map((a) => a._id) };
  }

  if (status) filter.status = status;
  if (approvalStatus) filter.approvalStatus = approvalStatus;

  // ✅ MODULE 7 — Assessment Type filter. assessmentType lives on the
  // parent Assignment, so resolve matching assignment ids first, then
  // intersect with any existing assignmentId constraint above.
  if (assessmentType) {
    const typedAssignments = await Assignment.find({ assessmentType }).select(
      "_id",
    );
    const typedIds = typedAssignments.map((a) => String(a._id));

    if (filter.assignmentId && filter.assignmentId.$in) {
      const existingIds = filter.assignmentId.$in.map(String);
      filter.assignmentId = {
        $in: existingIds.filter((id) => typedIds.includes(id)),
      };
    } else if (filter.assignmentId) {
      // single explicit assignmentId — keep only if it matches the type
      filter.assignmentId = typedIds.includes(String(filter.assignmentId))
        ? filter.assignmentId
        : null; // forces an empty result set below
    } else {
      filter.assignmentId = { $in: typedIds };
    }
  }

  // A null assignmentId (explicit mismatch above) should yield zero
  // results rather than an unfiltered query.
  if (filter.assignmentId === null) {
    return {
      submissions: [],
      total: 0,
      page: Number(page),
      limit: Number(limit),
      totalPages: 0,
    };
  }

  const skip = (Number(page) - 1) * Number(limit);

  const [submissions, total] = await Promise.all([
    Submission.find(filter)
      .populate("studentId", "name email avatar")
      .populate(
        "assignmentId",
        "title totalMarks dueDate courseId assessmentType requireAdminApproval",
      )
      .populate("adminSubmittedBy", "name")
      .populate("lastAdminModifiedBy", "name")
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(Number(limit)),
    Submission.countDocuments(filter),
  ]);

  submissions.forEach(applyVariantMarks);
  return {
    submissions: await withPaperLabels(submissions),
    total,
    page: Number(page),
    limit: Number(limit),
    totalPages: Math.ceil(total / Number(limit)),
  };
};

/**
 * Staff list/detail extra (additive, read-only): `paperLabel` = the variant
 * label of the paper the learner answered, or "Original file" on a
 * single-file assignment; `singleFilePaper` flags that mode.
 */
const withPaperLabels = async (submissions) => {
  const list = submissions.map((s) =>
    typeof s?.toObject === "function" ? s.toObject() : { ...s },
  );
  const slotIds = [
    ...new Set(
      list
        .filter((s) => s.variantId || s.paperFile?.fileId)
        .map((s) => String(s.assignmentId?._id || s.assignmentId)),
    ),
  ];
  if (!slotIds.length) return list;
  const slots = await Assignment.find({ _id: { $in: slotIds } })
    .select("files._id files.label files.originalName files.isDeleted")
    .lean();
  const byId = new Map(slots.map((a) => [String(a._id), a]));
  for (const s of list) {
    const fileId = s.variantId || s.paperFile?.fileId;
    const slot = fileId
      ? byId.get(String(s.assignmentId?._id || s.assignmentId))
      : null;
    if (!slot) continue;
    s.paperLabel = paperLabelFor(
      slot,
      fileId,
      s.paperFile?.originalName || null,
    );
    s.singleFilePaper = isSingleFileSlot(slot);
  }
  return list;
};

// ─── GET SUBMISSION DETAIL ────────────────────────────────────────────────────

export const getSubmissionByIdService = async (id, user) => {
  const submission = await Submission.findById(id)
    .select(
      ["admin", "super_admin"].includes(user.role)
        ? "+gradingHistory +gradingError +gradingKeySnapshot"
        : "-aiDraft -gradingHistory -gradingError -gradingKeySnapshot -adminActivity",
    )
    .populate("studentId", "name email avatar")
    .populate({
      path: "assignmentId",
      select:
        "title dueDate totalMarks questions courseId createdBy file assessmentType passingMarks requireAdminApproval useAnswerKeyForGrading aiGradingEnabled showCorrectAnswers allowResubmission maxResubmissions",
      populate: {
        path: "questions",
        select:
          user.role === "student"
            ? "prompt type marks options"
            : "prompt type marks options correctAnswer correctAnswers rubric aiRules",
      },
    })
    .populate({
      path: "answers",
      populate: {
        path: "questionId",
        select:
          user.role === "student"
            ? "prompt type marks options"
            : "prompt type marks options correctAnswer correctAnswers rubric aiRules",
      },
    })
    .populate("gradedBy", "name email")
    .populate("approvedBy", "name email")
    .populate("adminSubmittedBy", "name")
    .populate("lastAdminModifiedBy", "name")
    .populate("adminActivity.performedBy", "name");

  if (!submission) throw new ApiError(404, "Submission not found");

  if (user.role === "student") {
    if (submission.studentId._id.toString() !== user._id.toString())
      throw new ApiError(403, "Access denied");
    // Internal admin notes / audit entries are staff-only. (In-memory only —
    // this document is never saved.)
    submission.adminActivity = [];
    // FIX: hide reviewer annotations until graded/approved (Decision 3).
    // Same in-memory-only pattern as adminActivity above.
    if (!canStudentSeeAnnotations(submission, submission.assignmentId)) {
      submission.annotations = [];
    }
  } else if (user.role === "tutor") {
    const assignment = submission.assignmentId;
    if (
      assignment.createdBy &&
      assignment.createdBy.toString() !== user._id.toString()
    )
      throw new ApiError(403, "Access denied");
  }

  // ✅ Multi-variant papers (in-memory only — never saved):
  //  - older submissions have no paperFile snapshot → resolve it read-only
  //    from the learner's current paper assignment;
  //  - learners must never see another variant through `assignmentId.file`
  //    (which mirrors the slot's primary file), so it is replaced with
  //    their own paper.
  if (
    user.role !== "student" &&
    submission.assignmentId?._id &&
    !submission.paperFile?.fileId &&
    !(await isVariantSubmission(submission))
  ) {
    const snap = await getPaperSnapshotForSubmission(
      submission.assignmentId._id,
      submission.studentId?._id || submission.studentId,
      { allowLazy: false },
    );
    if (snap) submission.paperFile = snap;
  }
  if (
    (user.role === "student" || (await isVariantSubmission(submission))) &&
    submission.assignmentId
  ) {
    submission.assignmentId.file = submission.paperFile?.url
      ? {
          url: submission.paperFile.url,
          public_id: null,
          originalName: submission.paperFile.originalName,
        }
      : { url: null, public_id: null, originalName: null };
  }

  applyVariantMarks(submission);
  if (["admin", "super_admin"].includes(user.role))
    return decorateForAdminReview(submission);
  return submission;
};

/**
 * Admin review extras (plain object, admin responses only):
 *  - gradingHistory with actor names and a per-question old → new summary
 *    (bulky draft copies are dropped from the response, kept in the DB);
 *  - paperReassignedTo when the learner was moved to another paper after
 *    submitting (the grade stays labelled with the paper actually answered).
 */
const decorateForAdminReview = async (submission) => {
  const plain = submission.toObject({ virtuals: true });
  const history = Array.isArray(plain.gradingHistory)
    ? plain.gradingHistory
    : [];
  const missing = [
    ...new Set(
      history
        .filter((h) => !h.actorName && h.actor)
        .map((h) => String(h.actor)),
    ),
  ];
  const names = missing.length
    ? new Map(
        (
          await User.find({ _id: { $in: missing } })
            .select("name")
            .lean()
        ).map((u) => [String(u._id), u.name]),
      )
    : new Map();
  const scoreMap = (list) =>
    new Map((Array.isArray(list) ? list : []).map((q) => [q.id, q.score]));
  plain.gradingHistory = history.map((h) => {
    // Publishing a reviewed draft: compare against what the AI proposed.
    // Manual edit: compare against the previously published marks.
    const before = scoreMap(
      h.action === "accept_ai_draft"
        ? h.aiDraft?.variantQuestions
        : h.oldQuestions,
    );
    const after = scoreMap(h.finalQuestions?.length ? h.finalQuestions : null);
    const changedQuestions = [...after.entries()]
      .filter(([id, score]) => before.has(id) && before.get(id) !== score)
      .map(([id, score]) => `${id}: ${before.get(id)} → ${score}`);
    return {
      action: h.action,
      actor: h.actor,
      actorName: h.actorName || names.get(String(h.actor)) || null,
      at: h.at,
      reason: h.reason,
      oldScore: h.oldScore ?? null,
      newScore: h.newScore ?? null,
      oldFeedback: h.oldFeedback,
      newFeedback: h.newFeedback,
      changedQuestions,
      variantName: h.snapshot?.variantName || null,
      answerKeyVersionId: h.snapshot?.answerKeyVersionId || null,
    };
  });
  const variantId = plain.variantId || plain.paperFile?.fileId;
  if (variantId && plain.assignmentId && plain.studentId) {
    const pa = await PaperAssignment.findOne({
      assignmentId: plain.assignmentId._id || plain.assignmentId,
      studentId: plain.studentId._id || plain.studentId,
    })
      .select("fileId fileName")
      .lean();
    if (pa && String(pa.fileId) !== String(variantId))
      plain.paperReassignedTo = pa.fileName || "another paper";
    const [labelled] = await withPaperLabels([
      {
        assignmentId: plain.assignmentId._id || plain.assignmentId,
        variantId,
        paperFile: plain.paperFile,
      },
    ]);
    if (labelled?.paperLabel) plain.paperLabel = labelled.paperLabel;
    if (labelled?.singleFilePaper !== undefined)
      plain.singleFilePaper = labelled.singleFilePaper;
  }
  return plain;
};

// ─── GRADE ────────────────────────────────────────────────────────────────────

export const gradeSubmissionService = async (
  id,
  {
    totalScore,
    feedback,
    reason,
    variantQuestionGrades,
    reviewConfirmed,
    questionGrades = [],
    reviewAnnotations = [],
    // FIX: Accept both key names for backward compat
    annotations: docAnnotations,
    documentAnnotations,
  },
  gradedBy,
) => {
  const submission = await Submission.findById(id)
    .select("+gradingLockUntil +gradingHistory")
    .populate("assignmentId", "totalMarks passingMarks requireAdminApproval");
  if (!submission) throw new ApiError(404, "Submission not found");

  if (totalScore === undefined || totalScore === null)
    throw new ApiError(400, "totalScore is required");

  const variant = await prepareVariantGrade(
    submission,
    reason,
    gradedBy,
    reviewConfirmed,
  );
  const maxMarks = Number(
    variant?.scheme.totalMarks ?? submission.assignmentId?.totalMarks ?? 0,
  );
  if (
    !Number.isFinite(Number(totalScore)) ||
    Number(totalScore) < 0 ||
    (maxMarks > 0 && Number(totalScore) > maxMarks)
  )
    throw new ApiError(
      400,
      `Score (${totalScore}) cannot exceed total marks (${maxMarks})`,
    );

  // FIX: Sanitise document annotations through the shared validator (it
  // keeps text/marks/wPct, which the old inline whitelist dropped). Done
  // BEFORE any writes so an over-max mark (400) leaves nothing half-saved.
  // Resolve which field was provided (frontend may send either name).
  const incomingDocAnnotations = docAnnotations ?? documentAnnotations;
  const cleanDocAnnotations = Array.isArray(incomingDocAnnotations)
    ? sanitizeAnnotations(incomingDocAnnotations, { maxMarks })
    : null;

  if (!variant && questionGrades.length > 0) {
    const updateOps = questionGrades.map(({ answerId, marks, isCorrect }) =>
      Answer.findOneAndUpdate(
        { _id: answerId, submissionId: submission._id },
        {
          ...(marks !== undefined && { marksAwarded: marks }),
          ...(isCorrect !== undefined && { isCorrect }),
        },
      ),
    );
    await Promise.all(updateOps);
  }

  if (variant) {
    recordVariantGrade(
      submission,
      variant,
      Number(totalScore),
      feedback || "",
      reason,
      gradedBy,
      "manual_grade",
      variantQuestionGrades,
    );
    submission.aiDraft = { generatedAt: null, accepted: false };
  }
  submission.totalScore = Number(totalScore);
  submission.feedback = feedback || "";
  submission.status = "graded";
  submission.gradedBy = gradedBy;
  submission.gradedAt = new Date();
  submission.passFail = variant
    ? variantPassFail(Number(totalScore), variant.scheme.passingMarks)
    : computePassFail(
        Number(totalScore),
        submission.assignmentId?.passingMarks,
      );
  // Grading does not by itself complete the approval workflow — if the
  // assignment requires admin approval, the submission still needs an
  // explicit Approve action (MODULE 6) even though it now has a grade.
  if (
    submission.assignmentId?.requireAdminApproval &&
    (variant || submission.approvalStatus !== "approved")
  ) {
    submission.approvalStatus = "pending";
    if (variant) {
      submission.approvedAt = null;
      submission.approvedBy = null;
    }
  }

  if (reviewAnnotations.length > 0)
    submission.reviewAnnotations = reviewAnnotations;

  // FIX: Save document annotations when grading (sanitised above). Omitting
  // the field entirely still leaves existing annotations untouched.
  if (cleanDocAnnotations) {
    submission.annotations = cleanDocAnnotations;
  }

  if (variant) await persistVariantGrade(submission);
  else await submission.save();

  return Submission.findById(submission._id)
    .populate("studentId", "name email")
    .populate("assignmentId", "title totalMarks file")
    .populate("answers")
    .populate("gradedBy", "name email");
};

// ─── SAVE ANNOTATIONS (standalone) ───────────────────────────────────────────
/**
 * Saves document-level annotations independently (from the "Save Annotations"
 * button in the PDF viewer modal).
 *
 * Called by: PATCH /api/submissions/:id/annotations
 */
export const saveAnnotationsService = async (id, annotations, user) => {
  // FIX: also populate totalMarks so mark annotations can be bounded.
  const submission = await Submission.findById(id).populate(
    "assignmentId",
    "createdBy totalMarks",
  );
  if (!submission) throw new ApiError(404, "Submission not found");

  if (user.role === "tutor") {
    const createdBy = submission.assignmentId?.createdBy?.toString();
    if (createdBy && createdBy !== user._id.toString()) {
      throw new ApiError(
        403,
        "You are not allowed to annotate this submission",
      );
    }
  } else if (user.role === "student") {
    throw new ApiError(403, "Students cannot save annotations");
  }

  // FIX: shared sanitizer replaces the duplicated inline whitelist.
  const clean = sanitizeAnnotations(annotations, {
    maxMarks: Number(
      submission.variantTotalMarks ?? submission.assignmentId?.totalMarks ?? 0,
    ),
  });

  submission.annotations = clean;
  await submission.save();

  return { annotations: submission.annotations, count: clean.length };
};

// ─── RESUBMIT (Student) ──────────────────────────────────────────────────────
/**
 * Replace an existing submission's file (PDF) before the due date.
 *
 * Rules:
 *  - Submission must already exist for this (assignment, student) pair
 *  - Due date must not have passed
 *  - Submission must NOT already be graded
 *  - Old Cloudinary file is deleted; new file is uploaded
 *  - All grading state is reset
 *
 * Called by: PATCH /api/assignments/:assignmentId/resubmit
 */
export const resubmitAssignmentService = async ({
  assignmentId,
  studentId,
  fileBuffer,
  fileOriginalName,
  fileMimetype,
}) => {
  // ============================================================
  // 1. FILE VALIDATION
  // ============================================================

  if (!fileBuffer || !fileOriginalName) {
    throw new ApiError(400, "A PDF file is required to resubmit.");
  }

  const isPdfByMime = fileMimetype === "application/pdf";
  const isPdfByExt = /\.pdf$/i.test(fileOriginalName);

  if (!isPdfByMime || !isPdfByExt) {
    throw new ApiError(400, "Only PDF files are allowed for resubmission.");
  }

  // ============================================================
  // 2. LOAD ASSIGNMENT
  // ============================================================

  const assignment = await Assignment.findById(assignmentId);

  if (!assignment) {
    throw new ApiError(404, "Assignment not found");
  }

  // ============================================================
  // 3. FIND EXISTING SUBMISSION
  // ============================================================

  const submission = await Submission.findOne({
    assignmentId,
    studentId,
  }).select("+gradingLockUntil");

  if (!submission) {
    throw new ApiError(
      404,
      "No existing submission found. Use the submit endpoint to create one first.",
    );
  }

  // ============================================================
  // 4. DUE DATE VALIDATION
  // ============================================================

  if (assignment.dueDate && new Date() > new Date(assignment.dueDate)) {
    throw new ApiError(
      403,
      "Due date has passed. You cannot update your submission.",
    );
  }

  // ============================================================
  // 5. RESUBMISSION GATING
  // ============================================================

  assertNotGrading(submission);
  const FINALIZED_STATUSES = ["graded", "ai_reviewed", "approved"];

  if (FINALIZED_STATUSES.includes(submission.status)) {
    throw new ApiError(403, "Graded submissions cannot be replaced.");
  }

  if (
    assignment.allowResubmission === false &&
    submission.resubmissionCount > 0
  ) {
    throw new ApiError(403, "Resubmission is not allowed for this assignment.");
  }

  const maxResubmissions = Number(assignment.maxResubmissions ?? 3);

  if (
    maxResubmissions > 0 &&
    submission.resubmissionCount >= maxResubmissions
  ) {
    throw new ApiError(
      403,
      `Maximum number of resubmissions (${maxResubmissions}) reached.`,
    );
  }

  // ============================================================
  // 6. SAVE OLD FILE REFERENCE
  // ============================================================

  if(managed(assignmentId) && !await Registration.exists({...eligibility(),student:studentId}))throw new ApiError(403,"No eligible IOSH registration");
  const oldPublicId = submission.submissionFile?.public_id || null;

  // ============================================================
  // 7. SNAPSHOT PREVIOUS ATTEMPT
  // ============================================================

  submission.submissionHistory = submission.submissionHistory || [];

  submission.submissionHistory.push({
    submittedAt: submission.updatedAt || submission.createdAt || new Date(),

    submissionFile: submission.submissionFile,
    totalScore: submission.totalScore,
    feedback: submission.feedback,
    status: submission.status,
    // FIX: keep the reviewer's annotations for this attempt — they are
    // reset below and were previously lost for good.
    annotations: (submission.annotations || []).map((a) =>
      typeof a?.toObject === "function" ? a.toObject() : a,
    ),
  });

  // ============================================================
  // 8. UPLOAD NEW PDF FIRST
  // ============================================================

  console.log("RESUBMIT: Starting Cloudinary upload", {
    assignmentId,
    studentId: String(studentId),
    fileOriginalName,
    fileMimetype,
    bufferExists: !!fileBuffer,
    bufferSize: fileBuffer?.length || 0,
  });

  let uploaded;

  try {
    if(managed(assignmentId)) submission.ioshHash=await preserve(assignmentId,fileBuffer);
    uploaded = managed(assignmentId) ? {url:"iosh-private:"+submission.ioshHash,public_id:null}: await uploadPdfToCloudinary(
      fileBuffer,
      fileOriginalName,
      "assignments/submissions",
    );

    console.log("RESUBMIT: Cloudinary upload successful", {
      public_id: uploaded?.public_id,
      hasUrl: !!uploaded?.url,
    });
  } catch (error) {
    console.error("RESUBMIT: Cloudinary upload FAILED", {
      message: error?.message,
      name: error?.name,
      http_code: error?.http_code,
      stack: error?.stack,
    });

    throw new ApiError(
      500,
      `Failed to upload resubmitted PDF: ${
        error?.message || "Unknown Cloudinary error"
      }`,
    );
  }

  // ============================================================
  // 9. UPDATE SUBMISSION FILE
  // ============================================================

  submission.submissionFile = {
    url: uploaded.url,
    public_id: uploaded.public_id,
    originalName: fileOriginalName,
  };

  // ============================================================
  // 10. RECALCULATE LATE STATUS
  // ============================================================

  submission.isLate = !!(
    assignment.dueDate && new Date() > new Date(assignment.dueDate)
  );

  // ============================================================
  // 11. RESET GRADING STATE
  // ============================================================

  submission.status = "submitted";
  submission.aiDraft = {};
  submission.gradingState = "idle";
  submission.gradingSnapshot = null;
  submission.variantQuestionGrades = [];
  submission.needsHumanReview = false;
  // Paper submissions: re-check the grading mode (single-file without key /
  // prompt → "pending manual review"; multi-variant without key → awaiting).
  if (submission.paperFile?.fileId) {
    const fields = await variantMarkFields(submission.paperFile);
    if (fields.gradingState) submission.gradingState = fields.gradingState;
  }

  submission.totalScore = null;
  submission.feedback = "";

  submission.gradedBy = null;
  submission.gradedAt = null;

  submission.annotations = [];
  submission.reviewAnnotations = [];

  submission.passFail = "pending";

  submission.approvalStatus = assignment.requireAdminApproval
    ? "pending"
    : "not_required";

  submission.resubmissionCount = (submission.resubmissionCount || 0) + 1;

  // ============================================================
  // 12. SAVE NEW SUBMISSION
  // ============================================================

  await submission.save();

  console.log("RESUBMIT: MongoDB submission updated", {
    submissionId: String(submission._id),
    resubmissionCount: submission.resubmissionCount,
  });

  // ============================================================
  // 13. DELETE OLD CLOUDINARY FILE AFTER SUCCESS
  // ============================================================

  if (!managed(assignmentId) && oldPublicId && oldPublicId !== uploaded.public_id) {
    try {
      await deletePdfFromCloudinary(oldPublicId);

      console.log("RESUBMIT: Previous Cloudinary file deleted", {
        oldPublicId,
      });
    } catch (err) {
      // Don't fail the submission if cleanup fails.
      console.error(
        "RESUBMIT: Previous Cloudinary file cleanup failed:",
        err.message,
      );
    }
  }

  // ============================================================
  // 14. RETURN UPDATED SUBMISSION
  // ============================================================

  const result = await Submission.findById(submission._id)
    .select("-aiDraft")
    .populate("assignmentId", "title dueDate totalMarks passingMarks")
    .populate("answers");
  applyVariantMarks(result);
  return result;
};

/* ════════════════════════════════════════════════════════════════
 * MODULE 5 — AI GRADING ENGINE (additive)
 * ════════════════════════════════════════════════════════════════ */

/**
 * aiGradeTextService
 * POST /api/submissions/:id/ai-grade-text
 * AI-grades a written_assessment / general submission's text answers.
 * Reuses geminiService.gradeWrittenAnswers. Writes the result into
 * submission.aiDraft ONLY — never into the real grade fields.
 */
export const aiGradeTextService = async (submissionId, user, reason) => {
  const existing = await Submission.findById(submissionId);
  if (!existing) throw new ApiError(404, "Submission not found");
  if (await isVariantSubmission(existing))
    return gradeVariantSubmission(submissionId, user, reason);
  if (!["admin", "super_admin"].includes(user.role))
    throw new ApiError(403, "Administrator access required");
  const submission = await Submission.findById(submissionId)
    .populate({
      path: "assignmentId",
      select:
        "questions +gradingPrompt +answerKey useAnswerKeyForGrading aiGradingEnabled createdBy totalMarks",
      populate: {
        path: "questions",
        select: "prompt type marks rubric correctAnswer",
      },
    })
    .populate("answers");

  if (!submission) throw new ApiError(404, "Submission not found");

  const assignment = submission.assignmentId;
  if (
    user.role === "tutor" &&
    assignment.createdBy?.toString() !== user._id.toString()
  ) {
    throw new ApiError(403, "Access denied");
  }

  const textQuestions = (assignment.questions || []).filter((q) =>
    ["text", "short_answer", "long_answer"].includes(q.type),
  );
  if (textQuestions.length === 0) {
    throw new ApiError(
      400,
      "This submission has no text answers for AI to grade",
    );
  }

  const answersPayload = (submission.answers || []).map((a) => ({
    questionId: a.questionId,
    textAnswer: a.textAnswer,
  }));

  const aiResult = await gradeWrittenAnswers(textQuestions, answersPayload, {
    gradingPrompt: assignment.gradingPrompt,
    answerKey: assignment.answerKey,
    useAnswerKeyForGrading: assignment.useAnswerKeyForGrading,
  });

  // Map AI question grades to their answer ids for later "accept" application
  const answerByQuestion = new Map(
    (submission.answers || []).map((a) => [
      String(a.questionId?._id || a.questionId),
      a,
    ]),
  );
  const questionGradesWithAnswerIds = aiResult.questionGrades.map((g) => ({
    questionId: g.questionId,
    answerId: answerByQuestion.get(String(g.questionId))?._id || null,
    marksAwarded: g.marksAwarded,
    isCorrect: g.isCorrect,
    feedbackText: g.feedbackText,
  }));

  submission.aiDraft = {
    questionGrades: questionGradesWithAnswerIds,
    feedbackText: "",
    overallFeedback: aiResult.overallFeedback,
    suggestedPass: aiResult.suggestedPass,
    score: aiResult.score,
    generatedAt: new Date(),
    accepted: false,
  };
  submission.status = "ai_reviewed";
  await submission.save();

  // Also store per-answer AI suggestions for inline display in the review UI
  await Promise.all(
    questionGradesWithAnswerIds
      .filter((g) => g.answerId)
      .map((g) =>
        Answer.findByIdAndUpdate(g.answerId, {
          aiSuggestedMarks: g.marksAwarded,
          aiSuggestedFeedback: g.feedbackText,
          aiSuggestedCorrect: g.isCorrect,
        }),
      ),
  );

  return Submission.findById(submission._id)
    .populate("studentId", "name email")
    .populate("assignmentId", "title totalMarks")
    .populate("answers");
};

/**
 * aiReviewProjectService
 * POST /api/submissions/:id/ai-review-project
 * AI-reviews a project_submission's uploaded file. Reuses
 * geminiService.reviewProjectSubmission. Draft-only, same as above.
 */
export const aiReviewProjectService = async (submissionId, user, reason) => {
  const existing = await Submission.findById(submissionId);
  if (!existing) throw new ApiError(404, "Submission not found");
  if (await isVariantSubmission(existing))
    return gradeVariantSubmission(submissionId, user, reason);
  if (!["admin", "super_admin"].includes(user.role))
    throw new ApiError(403, "Administrator access required");
  const submission = await Submission.findById(submissionId).populate({
    path: "assignmentId",
    select:
      "+gradingPrompt +answerKey useAnswerKeyForGrading totalMarks createdBy",
  });

  if (!submission) throw new ApiError(404, "Submission not found");

  const assignment = submission.assignmentId;
  if (
    user.role === "tutor" &&
    assignment.createdBy?.toString() !== user._id.toString()
  ) {
    throw new ApiError(403, "Access denied");
  }

  if (!submission.submissionFile?.url) {
    throw new ApiError(
      400,
      "This submission has no uploaded file for AI to review",
    );
  }

  const aiResult = await reviewProjectSubmission(
    submission.submissionFile.url,
    {
      gradingPrompt: assignment.gradingPrompt,
      answerKey: assignment.answerKey,
      useAnswerKeyForGrading: assignment.useAnswerKeyForGrading,
      totalMarks: assignment.totalMarks,
    },
  );

  submission.aiDraft = {
    questionGrades: [],
    feedbackText: "",
    overallFeedback: aiResult.overallFeedback,
    suggestedPass: aiResult.suggestedPass,
    score: aiResult.score,
    generatedAt: new Date(),
    accepted: false,
  };
  submission.status = "ai_reviewed";
  await submission.save();

  return Submission.findById(submission._id)
    .populate("studentId", "name email")
    .populate("assignmentId", "title totalMarks")
    .populate("answers");
};

/* ════════════════════════════════════════════════════════════════
 * MODULE 6 — ADMIN SUBMISSION REVIEW: AI draft accept + approval flow
 * ════════════════════════════════════════════════════════════════ */

/**
 * acceptAiDraftService
 * PATCH /api/submissions/:id/accept-ai-draft
 * Accepts the current AI draft as the real grade. Supports
 * "Accept Draft" (use AI numbers as-is) and "Accept & Edit"
 * (admin supplies edited totalScore/feedback/questionGrades that
 * override the AI draft before committing).
 */
export const acceptAiDraftService = async (
  id,
  {
    totalScore,
    feedback,
    questionGrades,
    reason,
    variantQuestionGrades,
    reviewConfirmed,
  } = {},
  gradedBy,
) => {
  const submission = await Submission.findById(id)
    .select("+gradingLockUntil +gradingHistory")
    .populate("assignmentId", "totalMarks passingMarks requireAdminApproval");
  if (!submission) throw new ApiError(404, "Submission not found");

  if (!submission.aiDraft || submission.aiDraft.generatedAt == null) {
    throw new ApiError(400, "No AI draft exists for this submission yet");
  }

  // Use edited values if provided ("Accept & Edit"), else fall back to
  // the AI draft's own numbers ("Accept Draft").
  const finalScore =
    totalScore !== undefined && totalScore !== null
      ? Number(totalScore)
      : Number(submission.aiDraft.score ?? 0);

  const finalFeedback =
    feedback !== undefined
      ? feedback
      : submission.aiDraft.overallFeedback || "";

  const finalQuestionGrades =
    Array.isArray(questionGrades) && questionGrades.length > 0
      ? questionGrades
      : submission.aiDraft.questionGrades || [];

  const variant = await prepareVariantGrade(
    submission,
    reason,
    gradedBy,
    reviewConfirmed,
  );
  const maxMarks = Number(
    variant?.scheme.totalMarks ?? submission.assignmentId?.totalMarks ?? 0,
  );
  if (
    !Number.isFinite(finalScore) ||
    finalScore < 0 ||
    (maxMarks > 0 && finalScore > maxMarks)
  ) {
    throw new ApiError(
      400,
      `Score (${finalScore}) cannot exceed total marks (${maxMarks})`,
    );
  }

  if (
    variant &&
    (submission.gradingState === "failed" ||
      submission.gradingState === "awaiting_grading_setup")
  )
    throw new ApiError(
      409,
      "Latest AI attempt failed; generate a fresh draft or publish a manual review",
    );
  if (
    variant &&
    (!submission.aiDraft.snapshot ||
      String(submission.aiDraft.snapshot.answerKeyVersionId || "") !==
        String(variant.version?._id || ""))
  )
    throw new ApiError(409, "Generate a fresh variant draft first");
  if (!variant && finalQuestionGrades.length > 0) {
    await Promise.all(
      finalQuestionGrades
        .filter((g) => g.answerId)
        .map((g) =>
          Answer.findOneAndUpdate(
            { _id: g.answerId, submissionId: submission._id },
            {
              ...(g.marksAwarded !== undefined && {
                marksAwarded: g.marksAwarded,
              }),
              ...(g.isCorrect !== undefined && { isCorrect: g.isCorrect }),
            },
          ),
        ),
    );
  }

  if (variant) {
    recordVariantGrade(
      submission,
      variant,
      finalScore,
      finalFeedback,
      reason,
      gradedBy,
      "accept_ai_draft",
      variantQuestionGrades,
    );
  }
  submission.totalScore = finalScore;
  submission.feedback = finalFeedback;
  submission.status = "graded";
  submission.gradedBy = gradedBy;
  submission.gradedAt = new Date();
  submission.passFail = variant
    ? variantPassFail(finalScore, variant.scheme.passingMarks)
    : computePassFail(finalScore, submission.assignmentId?.passingMarks);
  submission.aiDraft.accepted = true;
  if (variant) submission.gradingState = "idle";
  if (
    submission.assignmentId?.requireAdminApproval &&
    (variant || submission.approvalStatus !== "approved")
  ) {
    submission.approvalStatus = "pending";
    if (variant) {
      submission.approvedAt = null;
      submission.approvedBy = null;
    }
  }

  if (variant) await persistVariantGrade(submission);
  else await submission.save();

  return Submission.findById(submission._id)
    .populate("studentId", "name email")
    .populate("assignmentId", "title totalMarks file")
    .populate("answers")
    .populate("gradedBy", "name email");
};

/**
 * approveSubmissionService
 * PATCH /api/submissions/:id/approve
 * Marks a graded submission as approved for completion. This is the
 * final step before certificate-eligibility checks elsewhere in the
 * LMS can consider the assessment complete.
 */
export const approveSubmissionService = async (id, approvedBy) => {
  const submission = await Submission.findById(id);
  if (!submission) throw new ApiError(404, "Submission not found");

  if (!["graded", "ai_reviewed"].includes(submission.status)) {
    throw new ApiError(
      400,
      "Only graded submissions can be approved. Grade this submission first.",
    );
  }

  submission.approvalStatus = "approved";
  submission.approvedBy = approvedBy;
  submission.approvedAt = new Date();
  submission.status = "approved";
  await submission.save();

  return Submission.findById(submission._id)
    .populate("studentId", "name email")
    .populate("assignmentId", "title totalMarks")
    .populate("approvedBy", "name email");
};

/**
 * requestResubmissionService
 * PATCH /api/submissions/:id/request-resubmission
 * Admin sends a submission back to the student for another attempt,
 * with feedback explaining what needs fixing. Respects the
 * assignment's allowResubmission / maxResubmissions configuration.
 */
export const requestResubmissionService = async (id, feedback, user) => {
  const submission = await Submission.findById(id)
    .select("+gradingLockUntil")
    .populate("assignmentId", "allowResubmission maxResubmissions createdBy");
  if (!submission) throw new ApiError(404, "Submission not found");

  assertNotGrading(submission);
  const assignment = submission.assignmentId;
  if (
    user.role === "tutor" &&
    assignment.createdBy?.toString() !== user._id.toString()
  ) {
    throw new ApiError(403, "Access denied");
  }

  if (assignment.allowResubmission === false) {
    throw new ApiError(403, "Resubmission is disabled for this assignment.");
  }

  const maxResubmissions = Number(assignment.maxResubmissions ?? 3);
  if (
    maxResubmissions > 0 &&
    submission.resubmissionCount >= maxResubmissions
  ) {
    throw new ApiError(
      403,
      `Maximum number of resubmissions (${maxResubmissions}) already reached.`,
    );
  }

  submission.status = "resubmission_required";
  submission.resubmissionFeedback = feedback || "";
  submission.approvalStatus = "not_required";
  await submission.save();

  return Submission.findById(submission._id)
    .populate("studentId", "name email")
    .populate("assignmentId", "title totalMarks");
};

// Shared with services/adminSubmissionService.js so submissions an admin
// uploads on a learner's behalf are auto-graded by exactly the same rules.
export { runAutoGrading, computePassFail };
