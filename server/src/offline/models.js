import mongoose from "mongoose";

const { Schema } = mongoose;
const id = Schema.Types.ObjectId;
const options = { timestamps: true, minimize: false };

export const PROGRAMME_STATUSES = ["draft", "active", "completed", "archived"];
export const ATTENDANCE_STATUSES = ["present", "absent", "late", "excused"];
export const ATTENDED = ["present", "late"];
export const MATERIAL_TYPES = ["pdf", "video", "link"];
export const PAPER_TYPES = ["mcq", "written"];
export const FEEDBACK_TYPES = ["rating", "choice", "text"];

// ── Programme ──────────────────────────────────────────────────────────────
const programmeSchema = new Schema(
  {
    title: { type: String, required: true, trim: true },
    description: { type: String, default: "" },
    venue: { type: String, default: "" },
    client: { type: String, default: "" },
    // `date` is a plain calendar day in IST ("2026-01-31"), never a timestamp.
    days: [
      {
        date: { type: String, required: true },
        label: { type: String, default: "" },
      },
    ],
    tutors: [{ type: id, ref: "User" }],
    joinCode: { type: String, required: true, unique: true },
    passMark: { type: Number, default: 50, min: 0, max: 100 },
    status: { type: String, enum: PROGRAMME_STATUSES, default: "draft" },
    settings: {
      checkOut: { type: Boolean, default: false },
      feedbackBeforeResult: { type: Boolean, default: false },
    },
    createdBy: { type: id, ref: "User", required: true },
  },
  options,
);
programmeSchema.index({ tutors: 1, status: 1 });
programmeSchema.index({ createdAt: -1 });

// ── Enrolment ──────────────────────────────────────────────────────────────
const enrolmentSchema = new Schema(
  {
    programme: { type: id, ref: "OfflineProgramme", required: true },
    learner: { type: id, ref: "User", required: true },
    // "link" = joined with the plain join link or code page, without a QR scan.
    source: { type: String, enum: ["qr", "admin", "import", "link"], required: true },
    status: { type: String, enum: ["active", "removed"], default: "active" },
    // Extra attempts granted by a tutor or admin. `attemptNo` is the attempt being
    // allowed, so granting the same one twice (double click) changes nothing.
    retakes: [{ paper: id, attemptNo: Number, by: id, at: Date }],
  },
  options,
);
enrolmentSchema.index({ programme: 1, learner: 1 }, { unique: true });
enrolmentSchema.index({ learner: 1, status: 1 });

// ── Attendance ─────────────────────────────────────────────────────────────
const attendanceSchema = new Schema(
  {
    programme: { type: id, ref: "OfflineProgramme", required: true },
    dayId: { type: id, required: true },
    learner: { type: id, ref: "User", required: true },
    status: { type: String, enum: ATTENDANCE_STATUSES, required: true },
    checkInAt: { type: Date, default: null },
    checkOutAt: { type: Date, default: null },
    method: { type: String, enum: ["qr", "code", "manual"], required: true },
  },
  options,
);
attendanceSchema.index({ programme: 1, dayId: 1, learner: 1 }, { unique: true });
attendanceSchema.index({ programme: 1, learner: 1 });

// ── Material ───────────────────────────────────────────────────────────────
const materialSchema = new Schema(
  {
    programme: { type: id, ref: "OfflineProgramme", required: true },
    dayId: { type: id, default: null },
    title: { type: String, required: true },
    type: { type: String, enum: MATERIAL_TYPES, required: true },
    url: { type: String, required: true },
    publicId: { type: String, default: "" }, // set only for uploaded PDFs
    order: { type: Number, default: 0 },
    visible: { type: Boolean, default: true },
  },
  options,
);
materialSchema.index({ programme: 1, order: 1 });

// ── Paper ──────────────────────────────────────────────────────────────────
const paperSchema = new Schema(
  {
    programme: { type: id, ref: "OfflineProgramme", required: true },
    type: { type: String, enum: PAPER_TYPES, required: true },
    title: { type: String, required: true },
    instructions: { type: String, default: "" },
    durationMinutes: { type: Number, required: true, min: 1 },
    isOpen: { type: Boolean, default: false },
    resultsPublished: { type: Boolean, default: false },
    questions: [
      {
        text: { type: String, required: true },
        options: [String],
        correctIndex: { type: Number, default: null },
        marks: { type: Number, required: true },
        modelAnswer: { type: String, default: "" },
      },
    ],
    version: { type: Number, default: 1 },
  },
  options,
);
paperSchema.index({ programme: 1 });

// ── Attempt ────────────────────────────────────────────────────────────────
const attemptSchema = new Schema(
  {
    paper: { type: id, ref: "OfflinePaper", required: true },
    programme: { type: id, ref: "OfflineProgramme", required: true },
    learner: { type: id, ref: "User", required: true },
    attemptNo: { type: Number, required: true },
    paperVersion: { type: Number, default: 1 },
    // Full copy of the questions at the start, so later edits to the paper never
    // change this attempt. Contains the answers: never send it to a learner raw.
    questionSnapshot: { type: Schema.Types.Mixed, required: true },
    // answers / manualMarks / comments are keyed by question id.
    answers: { type: Schema.Types.Mixed, default: {} },
    startedAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true },
    submittedAt: { type: Date, default: null },
    autoMarks: { type: Number, default: null },
    manualMarks: { type: Schema.Types.Mixed, default: {} },
    comments: { type: Schema.Types.Mixed, default: {} },
    status: {
      type: String,
      enum: ["in_progress", "submitted", "marked"],
      default: "in_progress",
    },
    markedBy: { type: id, ref: "User", default: null },
  },
  options,
);
attemptSchema.index({ paper: 1, learner: 1, attemptNo: 1 }, { unique: true });
attemptSchema.index({ programme: 1, status: 1 });

// ── Feedback ───────────────────────────────────────────────────────────────
const feedbackFormSchema = new Schema(
  {
    programme: { type: id, ref: "OfflineProgramme", required: true, unique: true },
    questions: [
      {
        type: { type: String, enum: FEEDBACK_TYPES, required: true },
        text: { type: String, required: true },
        options: [String],
        required: { type: Boolean, default: true },
      },
    ],
    // Goes up with every change to the questions. Forms saved before this field
    // existed count as version 1.
    version: { type: Number, default: 1 },
    isOpen: { type: Boolean, default: false },
  },
  options,
);

const feedbackResponseSchema = new Schema(
  {
    form: { type: id, ref: "OfflineFeedbackForm", required: true },
    programme: { type: id, ref: "OfflineProgramme", required: true },
    learner: { type: id, ref: "User", required: true },
    answers: { type: Schema.Types.Mixed, default: {} }, // keyed by question id
    // Copy of the questions this learner answered, so later edits to the form never
    // change what an answer means. Null = the form has not been edited since.
    formVersion: { type: Number, default: null },
    questionSnapshot: { type: Schema.Types.Mixed, default: null },
  },
  options,
);
feedbackResponseSchema.index({ programme: 1, learner: 1 }, { unique: true });

// ── Audit log ──────────────────────────────────────────────────────────────
const auditSchema = new Schema(
  {
    programme: { type: id, ref: "OfflineProgramme", required: true },
    actor: { type: id, ref: "User", required: true },
    action: { type: String, required: true },
    target: { type: String, default: "" },
    before: { type: Schema.Types.Mixed, default: null },
    after: { type: Schema.Types.Mixed, default: null },
    reason: { type: String, default: "" },
    at: { type: Date, default: Date.now },
  },
  { minimize: false },
);
auditSchema.index({ programme: 1, at: -1 });

export const OfflineProgramme = mongoose.model("OfflineProgramme", programmeSchema);
export const OfflineEnrolment = mongoose.model("OfflineEnrolment", enrolmentSchema);
export const OfflineAttendance = mongoose.model("OfflineAttendance", attendanceSchema);
export const OfflineMaterial = mongoose.model("OfflineMaterial", materialSchema);
export const OfflinePaper = mongoose.model("OfflinePaper", paperSchema);
export const OfflineAttempt = mongoose.model("OfflineAttempt", attemptSchema);
export const OfflineFeedbackForm = mongoose.model("OfflineFeedbackForm", feedbackFormSchema);
export const OfflineFeedbackResponse = mongoose.model(
  "OfflineFeedbackResponse",
  feedbackResponseSchema,
);
export const OfflineAuditLog = mongoose.model("OfflineAuditLog", auditSchema);

export const offlineModels = [
  OfflineProgramme,
  OfflineEnrolment,
  OfflineAttendance,
  OfflineMaterial,
  OfflinePaper,
  OfflineAttempt,
  OfflineFeedbackForm,
  OfflineFeedbackResponse,
  OfflineAuditLog,
];
