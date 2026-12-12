



// import mongoose from "mongoose";

// // ── Paper variant (one uploaded PDF inside an assessment/assignment slot) ──
// // A slot (= one Assignment document) can hold several interchangeable PDF
// // variants. Each enrolled learner is given exactly ONE of them (see the
// // PaperAssignment model). The subdocument `_id` is the stable "fileId" that
// // assignments, submissions and the audit trail point at, so variants are
// // never removed from this array while anyone still references them — they
// // are deactivated / soft-deleted instead.
// const paperFileSchema = new mongoose.Schema(
//   {
//     url: { type: String, required: true },
//     public_id: { type: String, default: null }, // Cloudinary public_id
//     originalName: { type: String, default: "paper.pdf" }, // sanitised display name
//     mimeType: { type: String, default: "application/pdf" },
//     size: { type: Number, default: 0 }, // bytes (0 = unknown, e.g. legacy)

//     // Inactive or deleted variants are excluded from future random picks;
//     // learners who already have them keep access.
//     isActive: { type: Boolean, default: false },
//     gradingStatus: { type: String, enum: ["draft", "ready", "archived"], default: "draft" },
//     gradingVersionId: { type: mongoose.Schema.Types.ObjectId, default: null },
//     isDeleted: { type: Boolean, default: false },
//     deletedAt: { type: Date, default: null },
//     deletedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },

//     // true for the item created from the old single `file` field
//     isLegacy: { type: Boolean, default: false },

//     uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
//     uploadedAt: { type: Date, default: Date.now },
//   },
//   { _id: true },
// );

// const assignmentSchema = new mongoose.Schema(
//   {
//     title: {
//       type: String,
//       required: true,
//       trim: true,
//     },

//     description: {
//       type: String,
//       default: "",
//     },

//     courseId: {
//       type: mongoose.Schema.Types.ObjectId,
//       ref: "Course",
//       required: true,
//     },

//     lessonId: {
//       type: mongoose.Schema.Types.ObjectId,
//       ref: "Lesson",
//       default: null,
//     },

//     dueDate: {
//       type: Date,
//     },

//     questions: [{ type: mongoose.Schema.Types.ObjectId, ref: "Question" }],

//     totalMarks: {
//       type: Number,
//       default: 0,
//     },

//     // ✅ Cloudinary file (replaces local storage)
//     file: {
//       url: { type: String, default: null },
//       public_id: { type: String, default: null },   // Cloudinary public_id for deletion
//       originalName: { type: String, default: null },
//     },

//     isPublished: {
//       type: Boolean,
//       default: false,
//     },

//     createdBy: {
//       type: mongoose.Schema.Types.ObjectId,
//       ref: "User",
//     },

//     // ─────────────────────────────────────────────────────────────
//     // ✅ ASSESSMENT & ASSIGNMENT MODULE — additive fields only.
//     // None of the fields below change the meaning or default
//     // behaviour of any existing field above. `isPublished` remains
//     // the single source of truth for every existing list/filter
//     // query across admin + student. `status` is a richer, optional
//     // companion field kept in sync by the service layer.
//     // ─────────────────────────────────────────────────────────────

//     assessmentType: {
//       type: String,
//       enum: ["general", "mcq_exam", "written_assessment", "project_submission"],
//       default: "general",
//     },

//     // Generic "module" link — maps to a Chapter in this LMS. Optional,
//     // never required, so existing assignments (no module) are unaffected.
//     moduleId: {
//       type: mongoose.Schema.Types.ObjectId,
//       ref: "Chapter",
//       default: null,
//     },

//     instructions: {
//       type: String,
//       default: "",
//     },

//     passingMarks: {
//       type: Number,
//       default: 0,
//       min: 0,
//     },

//     maxAttempts: {
//       type: Number,
//       default: 1,
//       min: 1,
//     },

//     allowResubmission: {
//       type: Boolean,
//       default: true, // preserves existing resubmit endpoint's current open behaviour
//     },

//     maxResubmissions: {
//       type: Number,
//       default: 3,
//       min: 0,
//     },

//     requireAdminApproval: {
//       type: Boolean,
//       default: false,
//     },

//     showCorrectAnswers: {
//       type: Boolean,
//       default: false,
//     },

//     // AI grading configuration (written_assessment / project_submission)
//     gradingPrompt: {
//       select: false,
//       type: String,
//       default: "",
//     },

//     answerKey: {
//       select: false,
//       type: String,
//       default: "",
//     },

//     useAnswerKeyForGrading: {
//       type: Boolean,
//       default: false,
//     },

//     aiGradingEnabled: {
//       type: Boolean,
//       default: false,
//     },

//     // Richer lifecycle status, additive companion to isPublished.
//     // draft -> published -> archived. Kept in sync with isPublished
//     // by assignmentService (published <=> isPublished true).
//     status: {
//       type: String,
//       enum: ["draft", "published", "archived"],
//       default: "draft",
//     },

//     // ─────────────────────────────────────────────────────────────
//     // ✅ MULTI-VARIANT PAPERS — additive.
//     // `files` holds every uploaded PDF variant for this slot. The legacy
//     // single `file` field above is KEPT and mirrors the first active,
//     // non-deleted variant (kept in sync by paperAssignmentService) so
//     // every existing admin consumer of `file.url` keeps working.
//     // Learner-facing responses replace `file` with the learner's own
//     // assigned variant and never include `files`.
//     // ─────────────────────────────────────────────────────────────
//     files: { type: [paperFileSchema], default: [] },
//   },
//   {
//     timestamps: true,
//     toJSON: { virtuals: true },
//     toObject: { virtuals: true },
//   }
// );

// // ✅ Virtual: isOverdue
// assignmentSchema.virtual("isOverdue").get(function () {
//   if (!this.dueDate) return false;
//   return new Date() > new Date(this.dueDate);
// });

// assignmentSchema.index({ assessmentType: 1 });
// assignmentSchema.index({ status: 1 });
// // Enrollment-time lookup: "all slots of this course".
// assignmentSchema.index({ courseId: 1, status: 1 });
// // Resolving a fileId back to its slot (migration / integrity checks).
// assignmentSchema.index({ "files._id": 1 });

// assignmentSchema.index({ "files.gradingVersionId": 1 });

// export default mongoose.model("Assignment", assignmentSchema);







import mongoose from "mongoose";

// ── Paper variant (one uploaded PDF inside an assessment/assignment slot) ──
// A slot (= one Assignment document) can hold several interchangeable PDF
// variants. Each enrolled learner is given exactly ONE of them (see the
// PaperAssignment model). The subdocument `_id` is the stable "fileId" that
// assignments, submissions and the audit trail point at, so variants are
// never removed from this array while anyone still references them — they
// are deactivated / soft-deleted instead.
const paperFileSchema = new mongoose.Schema(
  {
    url: { type: String, required: true },
    public_id: { type: String, default: null }, // Cloudinary public_id
    originalName: { type: String, default: "paper.pdf" }, // sanitised display name
    mimeType: { type: String, default: "application/pdf" },
    size: { type: Number, default: 0 }, // bytes (0 = unknown, e.g. legacy)

    // Inactive or deleted variants are excluded from future random picks;
    // learners who already have them keep access.
    isActive: { type: Boolean, default: false },
    gradingStatus: { type: String, enum: ["draft", "ready", "archived"], default: "draft" },
    gradingVersionId: { type: mongoose.Schema.Types.ObjectId, default: null },
    isDeleted: { type: Boolean, default: false },
    deletedAt: { type: Date, default: null },
    deletedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },

    // true for the item created from the old single `file` field
    isLegacy: { type: Boolean, default: false },

    // ── Per-variant setup (non-secret display data) ──
    // The answer key and AI checking prompt themselves live in
    // VariantGradingVersion (never read by learner routes); these are only
    // counts / totals for badges and the learner's marks display.
    label: { type: String, default: "", trim: true, maxlength: 120 },
    answerKeyCount: { type: Number, default: 0 },
    totalMarks: { type: Number, default: null }, // null = inherit slot totalMarks
    passMark: { type: Number, default: null }, // null = inherit slot passingMarks
    // PDFs replaced on this variant are kept (submissions may link to them).
    replacedFiles: {
      type: [
        {
          _id: false,
          url: String,
          public_id: String,
          originalName: String,
          size: Number,
          replacedAt: { type: Date, default: Date.now },
          replacedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
        },
      ],
      default: [],
    },

    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    uploadedAt: { type: Date, default: Date.now },
  },
  { _id: true },
);

const assignmentSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
      trim: true,
    },

    description: {
      type: String,
      default: "",
    },

    courseId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Course",
      required: true,
    },

    lessonId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Lesson",
      default: null,
    },

    dueDate: {
      type: Date,
    },

    questions: [{ type: mongoose.Schema.Types.ObjectId, ref: "Question" }],

    totalMarks: {
      type: Number,
      default: 0,
    },

    // ✅ Cloudinary file (replaces local storage)
    file: {
      url: { type: String, default: null },
      public_id: { type: String, default: null },   // Cloudinary public_id for deletion
      originalName: { type: String, default: null },
    },

    isPublished: {
      type: Boolean,
      default: false,
    },

    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },

    // ─────────────────────────────────────────────────────────────
    // ✅ ASSESSMENT & ASSIGNMENT MODULE — additive fields only.
    // None of the fields below change the meaning or default
    // behaviour of any existing field above. `isPublished` remains
    // the single source of truth for every existing list/filter
    // query across admin + student. `status` is a richer, optional
    // companion field kept in sync by the service layer.
    // ─────────────────────────────────────────────────────────────

    assessmentType: {
      type: String,
      enum: ["general", "mcq_exam", "written_assessment", "project_submission"],
      default: "general",
    },

    // Generic "module" link — maps to a Chapter in this LMS. Optional,
    // never required, so existing assignments (no module) are unaffected.
    moduleId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Chapter",
      default: null,
    },

    instructions: {
      type: String,
      default: "",
    },

    passingMarks: {
      type: Number,
      default: 0,
      min: 0,
    },

    maxAttempts: {
      type: Number,
      default: 1,
      min: 1,
    },

    allowResubmission: {
      type: Boolean,
      default: true, // preserves existing resubmit endpoint's current open behaviour
    },

    maxResubmissions: {
      type: Number,
      default: 3,
      min: 0,
    },

    requireAdminApproval: {
      type: Boolean,
      default: false,
    },

    showCorrectAnswers: {
      type: Boolean,
      default: false,
    },

    // AI grading configuration (written_assessment / project_submission)
    gradingPrompt: {
      select: false,
      type: String,
      default: "",
    },

    answerKey: {
      select: false,
      type: String,
      default: "",
    },

    useAnswerKeyForGrading: {
      type: Boolean,
      default: false,
    },

    aiGradingEnabled: {
      type: Boolean,
      default: false,
    },

    // Richer lifecycle status, additive companion to isPublished.
    // draft -> published -> archived. Kept in sync with isPublished
    // by assignmentService (published <=> isPublished true).
    status: {
      type: String,
      enum: ["draft", "published", "archived"],
      default: "draft",
    },

    // ─────────────────────────────────────────────────────────────
    // ✅ MULTI-VARIANT PAPERS — additive.
    // `files` holds every uploaded PDF variant for this slot. The legacy
    // single `file` field above is KEPT and mirrors the first active,
    // non-deleted variant (kept in sync by paperAssignmentService) so
    // every existing admin consumer of `file.url` keeps working.
    // Learner-facing responses replace `file` with the learner's own
    // assigned variant and never include `files`.
    // ─────────────────────────────────────────────────────────────
    files: { type: [paperFileSchema], default: [] },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

// ✅ Virtual: isOverdue
assignmentSchema.virtual("isOverdue").get(function () {
  if (!this.dueDate) return false;
  return new Date() > new Date(this.dueDate);
});

assignmentSchema.index({ assessmentType: 1 });
assignmentSchema.index({ status: 1 });
// Enrollment-time lookup: "all slots of this course".
assignmentSchema.index({ courseId: 1, status: 1 });
// Resolving a fileId back to its slot (migration / integrity checks).
assignmentSchema.index({ "files._id": 1 });

assignmentSchema.index({ "files.gradingVersionId": 1 });

export default mongoose.model("Assignment", assignmentSchema);
