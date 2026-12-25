import "dotenv/config";
import mongoose from "mongoose";
import Batch from "../models/Batch.js";
import Registration from "../models/Registration.js";
import User from "../models/User.js";
import { Plan } from "../training/domain.js";
import { freeze,extendToday } from "../training/history.js";
import { Revision } from "../training/atomic.js";
const apply=process.argv.includes("--apply");
if(!process.env.MONGO_URI) throw Error("Set MONGO_URI to the intended database");
if(apply && process.env.CONFIRM_BATCH_BACKFILL!=="yes") throw Error("Set CONFIRM_BATCH_BACKFILL=yes after reviewing dry run and backup");
await mongoose.connect(process.env.MONGO_URI,{autoIndex:false,autoCreate:false});
try{
  let added=0,skipped=0,already=0;
  for await(const b of Batch.find().cursor()){
    const approved=await Registration.distinct("student",{batch:b._id,course:b.courseId,status:"approved"});
    const existing=new Set(b.students.map(String));
    const missing=approved.filter(id=>!existing.has(String(id)));
    if(!missing.length){already++;continue;}
    const valid=await User.countDocuments({_id:{$in:missing},role:"student"});
    if(valid!==missing.length||existing.size+missing.length>b.maxStudents){
      console.log(JSON.stringify({batch:String(b._id),missing:missing.length,reason:"capacity or missing learner"}));skipped++;continue;
    }
    console.log(JSON.stringify({batch:String(b._id),toAdd:missing.length,mode:apply?"apply":"dry-run"}));
    if(apply) await mongoose.connection.transaction(async()=>{
      const fresh=await Batch.findById(b._id);
      const current=new Set(fresh.students.map(String));
      const ids=await Registration.distinct("student",{batch:fresh._id,course:fresh.courseId,status:"approved"});
      const add=ids.filter(id=>!current.has(String(id)));
      if(current.size+add.length>fresh.maxStudents) throw Error("Capacity changed during backfill");
      const plan=await Plan.findOne({batch:fresh._id});
      await freeze(plan);
      const before=fresh.toObject();
      fresh.students.push(...add);await fresh.save();await extendToday(plan);
      await Revision.create({batch:fresh._id,at:new Date(),action:"batch-backfill",reason:"Approved historical registrations",before,after:fresh.toObject()});
    });
    added+=missing.length;
  }
  console.log(JSON.stringify({mode:apply?"apply":"dry-run",added,skipped,already}));
}finally{await mongoose.disconnect();}
