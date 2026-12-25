import { atomic, Revision } from "../training/atomic.js";
import { extendToday } from "../training/history.js";
import Batch from "../models/Batch.js";
import { Plan } from "../training/domain.js";
function write(fn) {
  return atomic(async (req,res)=>{
    const before = await Batch.findById(req.params.id).lean();
    await fn(req,res);
    const after = await Batch.findById(req.params.id).lean();
    if(JSON.stringify(before)!==JSON.stringify(after)){
      await Revision.create({batch:req.params.id,before,after,reason:req.body?.reason||fn.name,action:fn.name,actor:req.user._id,at:new Date()});
      await extendToday(await Plan.findOne({batch:req.params.id}));
    }
  });
}
import express from "express";
import { createBatch, getAllBatches, getBatchById, updateBatch, deleteBatch, addStudentToBatch, removeStudentFromBatch } from "../controllers/batchController.js";
import authMiddleware from "../middleware/authMiddleware.js";
import roleMiddleware from "../middleware/roleMiddleware.js";
const router = express.Router();
router.use(authMiddleware, roleMiddleware(["admin", "super_admin", "tutor"]));
router.post("/", createBatch);
router.get("/", getAllBatches);
router.get("/:id", getBatchById);
router.put("/:id", write(updateBatch));
router.delete("/:id", write(deleteBatch));
router.post("/:id/add-student", write(addStudentToBatch));
router.post("/:id/remove-student", write(removeStudentFromBatch));
export default router;
