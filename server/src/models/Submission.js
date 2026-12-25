

// import mongoose from "mongoose";

// // FIX: Document annotation sub-schema extracted so the live `annotations`
// // array and each `submissionHistory` entry share ONE definition.
// // Additive only: the 5 legacy types and `note` are unchanged, so existing
// // documents load and save exactly as before (new fields default to ""/null).
// export const ANNOTATION_TYPE_ENUM = [
//   "correct",
//   "wrong",
//   "partial",
//   "note",
//   "star",
//   "text", // free-text reviewer feedback
//   "mark", // numeric mark written on the page
// ];

// const annotationSchema = new mongoose.Schema(
//   {
//     id: { type: String, required: true },          // uid generated on frontend
//     page: { type: Number, required: true },        // 1-based page number
//     xPct: { type: Number, required: true },        // 0-100 % from left
//     yPct: { type: Number, required: true },        // 0-100 % from top
//     type: {
//       type: String,
//       enum: ANNOTATION_TYPE_ENUM,
//       required: true,
//     },
//     note: { type: String, default: "" },           // legacy label/comment
//     text: { type: String, default: "", maxlength: 2000 }, // type:"text"
//     marks: { type: Number, default: null, min: 0 },       // type:"mark"
//     wPct: { type: Number, default: null },         // text box width, % of page width
//   },
//   // NOTE: default `_id` kept on purpose — the previous inline definition
//   // produced one per annotation, so existing stored rows keep their shape.
// );

// const submissionSchema = new mongoose.Schema(
//   {
//     assignmentId: {
//       type: mongoose.Schema.Types.ObjectId,
//       ref: "Assignment",
//       required: true,
//     },

//     studentId: {
//       type: mongoose.Schema.Types.ObjectId,
//       ref: "User",
//       required: true,
//     },

//     answers: [{ type: mongoose.Schema.Types.ObjectId, ref: "Answer" }],

//     // File submitted by student (Cloudinary)
//     submissionFile: {
//       url: { type: String, default: null },
//       public_id: { type: String, default: null },
//       originalName: { type: String, default: null },
//     },

//     // ✅ MULTI-VARIANT PAPERS — snapshot of the paper variant this
//     // submission answers (Assignment.files[]._id + name/url at submit time).
//     // Kept even if the learner is later reassigned, so a reviewer always
//     // marks against the paper the learner actually answered. Null on
//     // submissions to slots with no paper file.
//     paperFile: {
//       fileId: { type: mongoose.Schema.Types.ObjectId, default: null },
//       originalName: { type: String, default: null },
//       url: { type: String, default: null },
//     },

//     variantId: { type: mongoose.Schema.Types.ObjectId, default: null },
//     variantGradingVersionId: { type: mongoose.Schema.Types.ObjectId, default: null },
//     variantQuestionGrades: { type: [mongoose.Schema.Types.Mixed], default: [] },
//     variantTotalMarks: { type: Number, default: null },
//     variantPassingMarks: { type: Number, default: null },
//     gradingSnapshot: { type: mongoose.Schema.Types.Mixed, default: null },
//     // Admin-only copy of the exact short answer key + totals used for the
//     // latest AI draft / published grade (explains old grades after the key
//     // is edited). select:false → never returned unless explicitly requested.
//     gradingKeySnapshot: { type: mongoose.Schema.Types.Mixed, default: null, select: false },
//     gradingHistory: { type: [mongoose.Schema.Types.Mixed], default: [], select: false },
//     // "pending_manual_review" (additive): single-file assignment with neither
//     // an answer key nor an AI checking prompt — AI grading is skipped and an
//     // admin grades it by hand. Learners still just see status "submitted".
//     gradingState: { type: String, enum: ["idle", "running", "draft_ready", "awaiting_grading_setup", "failed", "pending_manual_review"], default: "idle" },
//     gradingError: { type: String, default: "", select: false },
//     gradingLockUntil: { type: Date, default: null, select: false },
//     gradingLockToken: { type: String, default: null, select: false },
//     needsHumanReview: { type: Boolean, default: false },
//     totalScore: { type: Number, default: null },

//     gradedBy: {
//       type: mongoose.Schema.Types.ObjectId,
//       ref: "User",
//       default: null,
//     },

//     gradedAt: { type: Date, default: null },

//     feedback: { type: String, default: "" },

//     // Per-question review annotations (legacy — kept for backward compat)
//     reviewAnnotations: [
//       {
//         questionId: { type: mongoose.Schema.Types.ObjectId, ref: "Question" },
//         icon: {
//           type: String,
//           enum: ["correct", "wrong", "partial"],
//           default: "partial",
//         },
//         note: { type: String, default: "" },
//       },
//     ],

//     // ✅ NEW: Document-level annotations placed by admin on the PDF/DOCX viewer
//     // Each entry stores the exact page + % position so they render at the
//     // correct spot regardless of zoom level or viewport size.
//     // FIX: now uses the shared annotationSchema (adds "text" / "mark").
//     annotations: [annotationSchema],

//     status: {
//       type: String,
//       // ✅ Original 3 values kept first and unchanged as the default
//       // remains "submitted" — every existing query/filter on these
//       // three values keeps working exactly as before. New values are
//       // appended for the richer Assessment workflow.
//       enum: [
//         "not_submitted",
//         "submitted",
//         "graded",
//         "ai_reviewed",
//         "approved",
//         "resubmission_required",
//       ],
//       default: "submitted",
//     },

//     isLate: { type: Boolean, default: false },

//     // ─────────────────────────────────────────────────────────────
//     // ✅ ASSESSMENT & ASSIGNMENT MODULE — additive fields only.
//     // ─────────────────────────────────────────────────────────────

//     // Auto-grading outcome (MCQ / objective questions evaluated on submit)
//     correctCount: { type: Number, default: null },
//     wrongCount: { type: Number, default: null },
//     passFail: {
//       type: String,
//       enum: ["pending", "pass", "fail"],
//       default: "pending",
//     },

//     // Admin completion-approval workflow (independent of `status` so a
//     // grade can exist while approval is still pending)
//     approvalStatus: {
//       type: String,
//       enum: ["not_required", "pending", "approved"],
//       default: "not_required",
//     },
//     approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
//     approvedAt: { type: Date, default: null },

//     // Resubmission tracking
//     resubmissionCount: { type: Number, default: 0 },
//     resubmissionFeedback: { type: String, default: "" },
//     submissionHistory: [
//       {
//         submittedAt: { type: Date, default: Date.now },
//         submissionFile: {
//           url: String,
//           public_id: String,
//           originalName: String,
//         },
//         totalScore: { type: Number, default: null },
//         feedback: { type: String, default: "" },
//         status: { type: String, default: "" },
//         // FIX: snapshot of the reviewer's document annotations for this
//         // attempt (previously discarded on resubmission).
//         annotations: { type: [annotationSchema], default: [] },
//       },
//     ],

//     // AI grading draft — generated by geminiService, never auto-applied.
//     // Admin must explicitly "Accept Draft" / "Accept & Edit".
//     aiDraft: {
//       variantQuestions: { type: [mongoose.Schema.Types.Mixed], default: [] },
//       snapshot: { type: mongoose.Schema.Types.Mixed, default: null },
//       confidence: { type: Number, default: null },
//       needsHumanReview: { type: Boolean, default: false },
//       reviewReasons: { type: [String], default: [] },
//       questionGrades: [
//         {
//           questionId: { type: mongoose.Schema.Types.ObjectId, ref: "Question" },
//           answerId: { type: mongoose.Schema.Types.ObjectId, ref: "Answer" },
//           marksAwarded: { type: Number, default: null },
//           isCorrect: { type: Boolean, default: null },
//           feedbackText: { type: String, default: "" },
//         },
//       ],
//       feedbackText: { type: String, default: "" },
//       overallFeedback: { type: String, default: "" },
//       suggestedPass: { type: Boolean, default: null },
//       score: { type: Number, default: null },
//       generatedAt: { type: Date, default: null },
//       accepted: { type: Boolean, default: false },
//     },

//     // ── Admin management of submissions (additive) ─────────────────────────
//     // Lets the UI clearly flag submissions that an administrator uploaded
//     // on the learner's behalf or later edited / replaced. Defaults keep
//     // every existing learner submission exactly as it was.
//     submittedByAdmin: { type: Boolean, default: false },
//     adminSubmittedBy: {
//       type: mongoose.Schema.Types.ObjectId,
//       ref: "User",
//       default: null,
//     },
//     adminSubmittedAt: { type: Date, default: null },
//     lastAdminModifiedBy: {
//       type: mongoose.Schema.Types.ObjectId,
//       ref: "User",
//       default: null,
//     },
//     lastAdminModifiedAt: { type: Date, default: null },
//     // Per-submission audit trail of administrative actions (the global
//     // AuditLog collection also records every action, including deletes).
//     adminActivity: [
//       {
//         action: {
//           type: String,
//           enum: ["uploaded", "edited", "file_replaced"],
//           required: true,
//         },
//         performedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
//         performedAt: { type: Date, default: Date.now },
//         note: { type: String, default: "" },
//         gradingReset: { type: Boolean, default: false },
//         changes: { type: mongoose.Schema.Types.Mixed, default: null },
//       },
//     ],
//   },
//   { timestamps: true }
// );

// // Prevent duplicate submissions
// submissionSchema.index({ assignmentId: 1, studentId: 1 }, { unique: true });
// // "Is any submission still pointing at this paper variant?" (safe file delete)
// submissionSchema.index({ "paperFile.fileId": 1 }, { sparse: true });

// submissionSchema.index({ assignmentId: 1, variantId: 1 });
// // "Awaiting answer key" release + per-variant grading-state lists.
// submissionSchema.index({ assignmentId: 1, variantId: 1, gradingState: 1 });

// export default mongoose.model("Submission", submissionSchema);





import mongoose from "mongoose";

// FIX: Document annotation sub-schema extracted so the live `annotations`
// array and each `submissionHistory` entry share ONE definition.
// Additive only: the 5 legacy types and `note` are unchanged, so existing
// documents load and save exactly as before (new fields default to ""/null).
export const ANNOTATION_TYPE_ENUM = [
  "correct",
  "wrong",
  "partial",
  "note",
  "star",
  "text", // free-text reviewer feedback
  "mark", // numeric mark written on the page
];

const annotationSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },          // uid generated on frontend
    page: { type: Number, required: true },        // 1-based page number
    xPct: { type: Number, required: true },        // 0-100 % from left
    yPct: { type: Number, required: true },        // 0-100 % from top
    type: {
      type: String,
      enum: ANNOTATION_TYPE_ENUM,
      required: true,
    },
    note: { type: String, default: "" },           // legacy label/comment
    text: { type: String, default: "", maxlength: 2000 }, // type:"text"
    marks: { type: Number, default: null, min: 0 },       // type:"mark"
    wPct: { type: Number, default: null },         // text box width, % of page width
  },
  // NOTE: default `_id` kept on purpose — the previous inline definition
  // produced one per annotation, so existing stored rows keep their shape.
);

const submissionSchema = new mongoose.Schema(
  {
    ioshHash: { type: String, select: false },
    assignmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Assignment",
      required: true,
    },

    studentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    answers: [{ type: mongoose.Schema.Types.ObjectId, ref: "Answer" }],

    // File submitted by student (Cloudinary)
    submissionFile: {
      url: { type: String, default: null },
      public_id: { type: String, default: null },
      originalName: { type: String, default: null },
    },

    // ✅ MULTI-VARIANT PAPERS — snapshot of the paper variant this
    // submission answers (Assignment.files[]._id + name/url at submit time).
    // Kept even if the learner is later reassigned, so a reviewer always
    // marks against the paper the learner actually answered. Null on
    // submissions to slots with no paper file.
    paperFile: {
      fileId: { type: mongoose.Schema.Types.ObjectId, default: null },
      originalName: { type: String, default: null },
      url: { type: String, default: null },
    },

    variantId: { type: mongoose.Schema.Types.ObjectId, default: null },
    variantGradingVersionId: { type: mongoose.Schema.Types.ObjectId, default: null },
    variantQuestionGrades: { type: [mongoose.Schema.Types.Mixed], default: [] },
    variantTotalMarks: { type: Number, default: null },
    variantPassingMarks: { type: Number, default: null },
    gradingSnapshot: { type: mongoose.Schema.Types.Mixed, default: null },
    // Admin-only copy of the exact short answer key + totals used for the
    // latest AI draft / published grade (explains old grades after the key
    // is edited). select:false → never returned unless explicitly requested.
    gradingKeySnapshot: { type: mongoose.Schema.Types.Mixed, default: null, select: false },
    gradingHistory: { type: [mongoose.Schema.Types.Mixed], default: [], select: false },
    // "pending_manual_review" (additive): single-file assignment with neither
    // an answer key nor an AI checking prompt — AI grading is skipped and an
    // admin grades it by hand. Learners still just see status "submitted".
    gradingState: { type: String, enum: ["idle", "running", "draft_ready", "awaiting_grading_setup", "failed", "pending_manual_review"], default: "idle" },
    gradingError: { type: String, default: "", select: false },
    gradingLockUntil: { type: Date, default: null, select: false },
    gradingLockToken: { type: String, default: null, select: false },
    needsHumanReview: { type: Boolean, default: false },
    totalScore: { type: Number, default: null },

    gradedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    gradedAt: { type: Date, default: null },

    feedback: { type: String, default: "" },

    // Per-question review annotations (legacy — kept for backward compat)
    reviewAnnotations: [
      {
        questionId: { type: mongoose.Schema.Types.ObjectId, ref: "Question" },
        icon: {
          type: String,
          enum: ["correct", "wrong", "partial"],
          default: "partial",
        },
        note: { type: String, default: "" },
      },
    ],

    // ✅ NEW: Document-level annotations placed by admin on the PDF/DOCX viewer
    // Each entry stores the exact page + % position so they render at the
    // correct spot regardless of zoom level or viewport size.
    // FIX: now uses the shared annotationSchema (adds "text" / "mark").
    annotations: [annotationSchema],

    status: {
      type: String,
      // ✅ Original 3 values kept first and unchanged as the default
      // remains "submitted" — every existing query/filter on these
      // three values keeps working exactly as before. New values are
      // appended for the richer Assessment workflow.
      enum: [
        "not_submitted",
        "submitted",
        "graded",
        "ai_reviewed",
        "approved",
        "resubmission_required",
      ],
      default: "submitted",
    },

    isLate: { type: Boolean, default: false },

    // ─────────────────────────────────────────────────────────────
    // ✅ ASSESSMENT & ASSIGNMENT MODULE — additive fields only.
    // ─────────────────────────────────────────────────────────────

    // Auto-grading outcome (MCQ / objective questions evaluated on submit)
    correctCount: { type: Number, default: null },
    wrongCount: { type: Number, default: null },
    passFail: {
      type: String,
      enum: ["pending", "pass", "fail"],
      default: "pending",
    },

    // Admin completion-approval workflow (independent of `status` so a
    // grade can exist while approval is still pending)
    approvalStatus: {
      type: String,
      enum: ["not_required", "pending", "approved"],
      default: "not_required",
    },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    approvedAt: { type: Date, default: null },

    // Resubmission tracking
    resubmissionCount: { type: Number, default: 0 },
    resubmissionFeedback: { type: String, default: "" },
    submissionHistory: [
      {
        submittedAt: { type: Date, default: Date.now },
        submissionFile: {
          url: String,
          public_id: String,
          originalName: String,
        },
        totalScore: { type: Number, default: null },
        feedback: { type: String, default: "" },
        status: { type: String, default: "" },
        // FIX: snapshot of the reviewer's document annotations for this
        // attempt (previously discarded on resubmission).
        annotations: { type: [annotationSchema], default: [] },
      },
    ],

    // AI grading draft — generated by geminiService, never auto-applied.
    // Admin must explicitly "Accept Draft" / "Accept & Edit".
    aiDraft: {
      variantQuestions: { type: [mongoose.Schema.Types.Mixed], default: [] },
      snapshot: { type: mongoose.Schema.Types.Mixed, default: null },
      confidence: { type: Number, default: null },
      needsHumanReview: { type: Boolean, default: false },
      reviewReasons: { type: [String], default: [] },
      questionGrades: [
        {
          questionId: { type: mongoose.Schema.Types.ObjectId, ref: "Question" },
          answerId: { type: mongoose.Schema.Types.ObjectId, ref: "Answer" },
          marksAwarded: { type: Number, default: null },
          isCorrect: { type: Boolean, default: null },
          feedbackText: { type: String, default: "" },
        },
      ],
      feedbackText: { type: String, default: "" },
      overallFeedback: { type: String, default: "" },
      suggestedPass: { type: Boolean, default: null },
      score: { type: Number, default: null },
      generatedAt: { type: Date, default: null },
      accepted: { type: Boolean, default: false },
    },

    // ── Admin management of submissions (additive) ─────────────────────────
    // Lets the UI clearly flag submissions that an administrator uploaded
    // on the learner's behalf or later edited / replaced. Defaults keep
    // every existing learner submission exactly as it was.
    submittedByAdmin: { type: Boolean, default: false },
    adminSubmittedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    adminSubmittedAt: { type: Date, default: null },
    lastAdminModifiedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    lastAdminModifiedAt: { type: Date, default: null },
    // Per-submission audit trail of administrative actions (the global
    // AuditLog collection also records every action, including deletes).
    adminActivity: [
      {
        action: {
          type: String,
          enum: ["uploaded", "edited", "file_replaced"],
          required: true,
        },
        performedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
        performedAt: { type: Date, default: Date.now },
        note: { type: String, default: "" },
        gradingReset: { type: Boolean, default: false },
        changes: { type: mongoose.Schema.Types.Mixed, default: null },
      },
    ],
  },
  { timestamps: true }
);

// Prevent duplicate submissions
submissionSchema.index({ assignmentId: 1, studentId: 1 }, { unique: true });
// "Is any submission still pointing at this paper variant?" (safe file delete)
submissionSchema.index({ "paperFile.fileId": 1 }, { sparse: true });

submissionSchema.index({ assignmentId: 1, variantId: 1 });
// "Awaiting answer key" release + per-variant grading-state lists.
submissionSchema.index({ assignmentId: 1, variantId: 1, gradingState: 1 });

export default mongoose.model("Submission", submissionSchema);