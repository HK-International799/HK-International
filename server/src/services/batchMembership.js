import mongoose from "mongoose";
import Batch from "../models/Batch.js";
import Registration from "../models/Registration.js";
import { freeze, extendToday } from "../training/history.js";
import { Plan } from "../training/domain.js";
import { Revision } from "../training/atomic.js";
import { selectableBatch } from "../utils/batchValidation.js";
import ApiError from "../utils/ApiError.js";

// Persist an approval and its batch roster together. Course access and payment
// remain controlled by the existing registration workflow, not this service.
export async function saveRegistrationBatch(reg, actor) {
  const id=reg._id, student=reg.student?._id||reg.student;
  const course=reg.course?._id||reg.course, chosen=reg.batch;
  return mongoose.connection.transaction(async()=>{
    const prior=await Registration.findById(id).lean();
    if(reg.status==="approved" && chosen){
      const b=await selectableBatch(chosen,course);
      const old=b.toObject();
      if(!b.students.some(x=>String(x)===String(student))){
        if(b.students.length>=b.maxStudents) throw new ApiError(400,"Batch is full");
        const plan=await Plan.findOne({batch:b._id});
        await freeze(plan);
        b.students.push(student);
        await b.save();
        await extendToday(plan);
        await Revision.create({batch:b._id,actor,at:new Date(),action:"registration-approved",reason:"Registration approval",before:old,after:b.toObject()});
      }
    }
    await reg.save();
    if(prior?.status==="approved" && prior.batch && (reg.status!=="approved" || String(prior.batch)!==String(chosen))){
      const other=await Registration.exists({_id:{$ne:id},student,batch:prior.batch,status:"approved"});
      if(!other){
        const b=await Batch.findById(prior.batch);
        if(b){
          const plan=await Plan.findOne({batch:b._id});
          // Preserve an explicitly selected training participant and all
          // attendance evidence, even if registration approval changes.
          if(!plan?.learners.includes(String(student))){
            await freeze(plan);
            const old=b.toObject();
            b.students=b.students.filter(x=>String(x)!==String(student));
            await b.save();
            await Revision.create({batch:b._id,actor,at:new Date(),action:"registration-removed",reason:"Registration changed",before:old,after:b.toObject()});
          }
        }
      }
    }
  });
}
