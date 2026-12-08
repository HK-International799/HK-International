import mongoose from "mongoose";

// Immutable, private material. Never populate this model on learner routes.
const schema = new mongoose.Schema({
  assignmentId: { type: mongoose.Schema.Types.ObjectId, required: true },
  variantId: { type: mongoose.Schema.Types.ObjectId, required: true },
  parentId: { type: mongoose.Schema.Types.ObjectId, default: null },
  material: { type: mongoose.Schema.Types.Mixed, required: true },
  editedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  reason: { type: String, default: "" },
}, { timestamps: true });
schema.index({ assignmentId: 1, variantId: 1, createdAt: -1 });
export default mongoose.model("VariantGradingVersion", schema);
