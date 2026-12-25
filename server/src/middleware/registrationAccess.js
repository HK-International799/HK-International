import jwt from "jsonwebtoken";
import Registration from "../models/Registration.js";
import User from "../models/User.js";
import ApiError from "../utils/ApiError.js";
export function issueRegistrationToken(id){
  return jwt.sign({registration:String(id)},process.env.JWT_SECRET,{audience:"registration-upload",expiresIn:"2h"});
}
export default async function registrationAccess(req,res,next){
  try{
    const id=req.params.id;
    const token=req.get("X-Registration-Token");
    if(token){
      const claim=jwt.verify(token,process.env.JWT_SECRET,{audience:"registration-upload"});
      if(claim.registration===id) return next();
    }
    const bearer=req.get("Authorization")?.match(/^Bearer (.+)$/)?.[1];
    if(bearer){
      const claim=jwt.verify(bearer,process.env.JWT_SECRET);
      if(!claim.aud && claim.id){
        const u=await User.findById(claim.id).select("role");
        if(u && (["admin","super_admin"].includes(u.role)||await Registration.exists({_id:id,student:u._id}))) return next();
      }
    }
  } catch {}
  next(new ApiError(403,"Registration access denied"));
}
