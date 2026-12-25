import "dotenv/config";
import mongoose from "mongoose";
import { Access, Revision } from "../training/atomic.js";
import { Job } from "../training/notify.js";
import { Snapshot } from "../training/history.js";
import { Plan, Daily, Join } from "../training/domain.js";
const apply=process.argv.includes("--apply");
if(!process.env.MONGO_URI)throw Error("Set MONGO_URI");
if(apply&&process.env.CONFIRM_TRAINING_INDEXES!=="yes")throw Error("Review dry run first and set CONFIRM_TRAINING_INDEXES=yes");
await mongoose.connect(process.env.MONGO_URI,{autoIndex:false,autoCreate:false});
try{
  for(const model of [Plan,Daily,Join,Snapshot,Access,Revision,Job]){
    const current=await model.listIndexes().catch(e=>{if(e.code===26)return [];throw e;});
    console.log(JSON.stringify({collection:model.collection.name,current,planned:model.schema.indexes()}));
    if(apply)await model.createIndexes();
  }
}finally{await mongoose.disconnect();}
