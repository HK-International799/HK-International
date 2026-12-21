import mongoose from "mongoose";
const { Schema } = mongoose;
const make = (name, fields) =>
  mongoose.model("Iosh" + name, new Schema(fields, { timestamps: true }));
export const Job = make("Job", {
  key: { type: String, unique: true },
  submission: Schema.Types.ObjectId,
  attempt: Number,
  tries: { type: Number, default: 0 },
  next: Date,
  actor: Schema.Types.ObjectId,
  state: String,
  lease: Date,
  token: String,
  error: String,
});
export const Audit = make("Audit", {
  action: String,
  actor: Schema.Types.ObjectId,
  reference: String,
  details: Schema.Types.Mixed,
});
export const Calibration = make("Calibration", {
  actor: Schema.Types.ObjectId,
  sample: Schema.Types.Mixed,
});
export const Original = make("Original", {
  hash: { type: String, unique: true },
  pdf: { type: Buffer, select: false },
});
export const Slot = make("Lease", { _id: String, token: String, until: Date });
export const Reminder = make("Reminder", {
  _id: String,
  actor: Schema.Types.ObjectId,
});
export const Sweep = make("Sweep", {
  _id: String,
  cursor: Schema.Types.ObjectId,
  completedAt: Date,
  until: Date,
  token: String,
});
export const Spend = make("Spend", {
  _id: String,
  usd: { type: Number, default: 0 },
  calls: Number,
});
export const Fixture = make("Fixture", {
  _id: String,
  sample: Schema.Types.Mixed,
});
