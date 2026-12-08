// import mongoose from "mongoose";

// /**
//  * PaperAssignment
//  *
//  * Which paper variant (Assignment.files[]._id) a learner has been given for
//  * one assessment / assignment slot (an Assignment document).
//  *
//  * Why a dedicated collection: this LMS has no Enrollment document —
//  * enrollment is User.enrolledCourses + Course.enrolledStudents — so there is
//  * no per-enrollment record to hang the assignment on. One document per
//  * (learner, slot) with a UNIQUE index gives us:
//  *   - idempotency: an upsert with $setOnInsert can never overwrite an
//  *     existing assignment, even under concurrent enrollment requests;
//  *   - cheap "how many learners have file X" counts;
//  *   - survival across unenroll / re-enroll (the record is intentionally
//  *     kept, so a re-enrolled learner gets the SAME paper back).
//  */

// export const PAPER_ASSIGN_METHODS = [
//   "auto",
//   "manual",
//   "rerandomize",
//   "migration",
// ];
// export const PAPER_ASSIGNED_BY_LABELS = ["system-auto", "admin", "migration"];

// const historyEntrySchema = new mongoose.Schema(
//   {
//     previousFileId: { type: mongoose.Schema.Types.ObjectId, default: null },
//     previousFileName: { type: String, default: "" },
//     newFileId: { type: mongoose.Schema.Types.ObjectId, required: true },
//     newFileName: { type: String, default: "" },
//     // null when the system made the change
//     assignedBy: {
//       type: mongoose.Schema.Types.ObjectId,
//       ref: "User",
//       default: null,
//     },
//     assignedByLabel: {
//       type: String,
//       enum: PAPER_ASSIGNED_BY_LABELS,
//       default: "system-auto",
//     },
//     method: { type: String, enum: PAPER_ASSIGN_METHODS, required: true },
//     // free-text context: "enrollment", "lazy", "bulk", "legacy-file", ...
//     source: { type: String, default: "" },
//     // admin explicitly confirmed a change although a submission existed
//     forced: { type: Boolean, default: false },
//     hadSubmission: { type: Boolean, default: false },
//     at: { type: Date, default: Date.now },
//   },
//   { _id: true },
// );

// const paperAssignmentSchema = new mongoose.Schema(
//   {
//     studentId: {
//       type: mongoose.Schema.Types.ObjectId,
//       ref: "User",
//       required: true,
//     },
//     assignmentId: {
//       type: mongoose.Schema.Types.ObjectId,
//       ref: "Assignment",
//       required: true,
//     },
//     courseId: {
//       type: mongoose.Schema.Types.ObjectId,
//       ref: "Course",
//       required: true,
//     },

//     // The assigned variant: Assignment.files[]._id
//     fileId: { type: mongoose.Schema.Types.ObjectId, required: true },
//     fileName: { type: String, default: "" }, // snapshot for history / exports

//     assignedAt: { type: Date, default: Date.now },
//     assignedBy: {
//       type: mongoose.Schema.Types.ObjectId,
//       ref: "User",
//       default: null,
//     },
//     assignedByLabel: {
//       type: String,
//       enum: PAPER_ASSIGNED_BY_LABELS,
//       default: "system-auto",
//     },
//     method: { type: String, enum: PAPER_ASSIGN_METHODS, default: "auto" },

//     // Audit trail — the first entry is the initial assignment.
//     history: { type: [historyEntrySchema], default: [] },
//   },
//   { timestamps: true },
// );

// // One assignment per learner per slot — the core idempotency guarantee.
// paperAssignmentSchema.index(
//   { studentId: 1, assignmentId: 1 },
//   { unique: true },
// );
// // "How many learners have each file of this slot" + slot learner listing.
// paperAssignmentSchema.index({ assignmentId: 1, fileId: 1 });
// // Learner overview per course + course cleanup.
// paperAssignmentSchema.index({ courseId: 1, studentId: 1 });

// export default mongoose.model("PaperAssignment", paperAssignmentSchema);



import mongoose from "mongoose";

/**
 * PaperAssignment
 *
 * Which paper variant (Assignment.files[]._id) a learner has been given for
 * one assessment / assignment slot (an Assignment document).
 *
 * Why a dedicated collection: this LMS has no Enrollment document —
 * enrollment is User.enrolledCourses + Course.enrolledStudents — so there is
 * no per-enrollment record to hang the assignment on. One document per
 * (learner, slot) with a UNIQUE index gives us:
 *   - idempotency: an upsert with $setOnInsert can never overwrite an
 *     existing assignment, even under concurrent enrollment requests;
 *   - cheap "how many learners have file X" counts;
 *   - survival across unenroll / re-enroll (the record is intentionally
 *     kept, so a re-enrolled learner gets the SAME paper back).
 */

export const PAPER_ASSIGN_METHODS = [
  "auto",
  "manual",
  "rerandomize",
  "migration",
];
export const PAPER_ASSIGNED_BY_LABELS = ["system-auto", "admin", "migration"];

const historyEntrySchema = new mongoose.Schema(
  {
    previousFileId: { type: mongoose.Schema.Types.ObjectId, default: null },
    previousFileName: { type: String, default: "" },
    newFileId: { type: mongoose.Schema.Types.ObjectId, required: true },
    newFileName: { type: String, default: "" },
    // null when the system made the change
    assignedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    assignedByLabel: {
      type: String,
      enum: PAPER_ASSIGNED_BY_LABELS,
      default: "system-auto",
    },
    method: { type: String, enum: PAPER_ASSIGN_METHODS, required: true },
    // free-text context: "enrollment", "lazy", "bulk", "legacy-file", ...
    source: { type: String, default: "" },
    // admin explicitly confirmed a change although a submission existed
    forced: { type: Boolean, default: false },
    hadSubmission: { type: Boolean, default: false },
    at: { type: Date, default: Date.now },
  },
  { _id: true },
);

const paperAssignmentSchema = new mongoose.Schema(
  {
    studentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    assignmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Assignment",
      required: true,
    },
    courseId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Course",
      required: true,
    },

    // The assigned variant: Assignment.files[]._id
    fileId: { type: mongoose.Schema.Types.ObjectId, required: true },
    gradingVersionId: { type: mongoose.Schema.Types.ObjectId, default: null },
    fileName: { type: String, default: "" }, // snapshot for history / exports

    assignedAt: { type: Date, default: Date.now },
    assignedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    assignedByLabel: {
      type: String,
      enum: PAPER_ASSIGNED_BY_LABELS,
      default: "system-auto",
    },
    method: { type: String, enum: PAPER_ASSIGN_METHODS, default: "auto" },

    // Audit trail — the first entry is the initial assignment.
    history: { type: [historyEntrySchema], default: [] },
  },
  { timestamps: true },
);

// One assignment per learner per slot — the core idempotency guarantee.
paperAssignmentSchema.index(
  { studentId: 1, assignmentId: 1 },
  { unique: true },
);
// "How many learners have each file of this slot" + slot learner listing.
paperAssignmentSchema.index({ assignmentId: 1, fileId: 1 });
// Learner overview per course + course cleanup.
paperAssignmentSchema.index({ courseId: 1, studentId: 1 });

export default mongoose.model("PaperAssignment", paperAssignmentSchema);
