import { batchFields, batchError } from "../utils/batchValidation.js";
import { freeze } from "../training/history.js";
import { Plan } from "../training/domain.js";
import Batch from "../models/Batch.js";
import User from "../models/User.js";

export const createBatch = async (req, res) => {
  try {
    const fields = await batchFields(req.body);
    const batch = await Batch.create({ ...fields, createdBy: req.user._id });
    res.status(201).json(batch);
  } catch (err) {
    return batchError(res, err, "Error creating batch");
  }
};

export const getAllBatches = async (req, res) => {
  try {
    const batches = await Batch.find()
      .populate("courseId", "title")
      .populate("tutorId", "name email")
      .populate("students", "name email")
      .sort({ createdAt: -1 });
    res.json(batches);
  } catch (err) {
    res.status(500).json({ message: "Error fetching batches", error: err.message });
  }
};

export const getBatchById = async (req, res) => {
  try {
    const batch = await Batch.findById(req.params.id)
      .populate("courseId", "title")
      .populate("tutorId", "name email")
      .populate("students", "name email avatar");
    if (!batch) return res.status(404).json({ message: "Batch not found" });
    res.json(batch);
  } catch (err) {
    res.status(500).json({ message: "Error fetching batch", error: err.message });
  }
};

export const updateBatch = async (req, res) => {
  try {
    const batch = await Batch.findById(req.params.id);
    if (!batch) return res.status(404).json({ message: "Batch not found" });
    const fields = await batchFields(req.body, batch);
    const plan = await Plan.findOne({batch:batch._id});
    if(plan && String(fields.courseId)!==String(plan.course)) return res.status(409).json({message:"This batch has a training plan. Its course cannot be changed."});
    await freeze(plan);
    batch.set(fields);
    await batch.save();
    res.json(batch);
  } catch (err) {
    return batchError(res, err, "Error updating batch");
  }
};

export const deleteBatch = async (req, res) => {
  try {
    if(await Plan.exists({batch:req.params.id})) return res.status(409).json({message:"This batch has a training plan. Its history must be retained."});
    await Batch.findByIdAndDelete(req.params.id);
    res.json({ message: "Batch deleted" });
  } catch (err) {
    res.status(500).json({ message: "Error deleting batch", error: err.message });
  }
};

export const addStudentToBatch = async (req, res) => {
  try {
    const { studentId } = req.body;
    const batch = await Batch.findById(req.params.id);
    if (!batch) return res.status(404).json({ message: "Batch not found" });
    if (batch.students.includes(studentId)) return res.status(400).json({ message: "Student already in batch" });
    if (batch.students.length >= batch.maxStudents) return res.status(400).json({ message: "Batch is full" });
    await freeze(await Plan.findOne({batch:batch._id}));
    batch.students.push(studentId);
    await batch.save();
    res.json(batch);
  } catch (err) {
    res.status(500).json({ message: "Error adding student", error: err.message });
  }
};

export const removeStudentFromBatch = async (req, res) => {
  try {
    const { studentId } = req.body;
    const batch = await Batch.findById(req.params.id);
    if (!batch) return res.status(404).json({ message: "Batch not found" });
    await freeze(await Plan.findOne({batch:batch._id}));
    batch.students = batch.students.filter((s) => s.toString() !== studentId);
    await batch.save();
    res.json(batch);
  } catch (err) {
    res.status(500).json({ message: "Error removing student", error: err.message });
  }
};
