import mongoose from "mongoose";
import Course from "../models/Course.js";
import User from "../models/User.js";
import ApiError from "./ApiError.js";

const fields = ["name","description","courseId","tutorId","startDate","endDate","maxStudents","status","students"];
const fail = message => { throw new ApiError(400, message); };
const objectId = value => typeof value === "string" && /^[a-f0-9]{24}$/i.test(value);
export function calendarDate(value, label) {
  const text = value instanceof Date ? value.toISOString().slice(0,10) : value;
  if (typeof text !== "string" || !/^\d{4}-\d{2}-\d{2}(?:T00:00:00\.000Z)?$/.test(text)) fail(label + " must be YYYY-MM-DD");
  const day = text.slice(0,10), date = new Date(day+"T00:00:00.000Z");
  if (!Number.isFinite(date.valueOf()) || date.toISOString().slice(0,10) !== day) fail(label+" is invalid");
  return date;
}
export async function batchFields(input, previous = {}) {
  if (!input || typeof input !== "object" || Array.isArray(input)) fail("Invalid batch data");
  if (Object.keys(input).some(k=>!fields.includes(k)&&k!=="reason")) fail("Use valid batch fields");
  const data = Object.fromEntries(fields.filter(k=>Object.hasOwn(input,k)).map(k=>[k,input[k]]));
  const state = {...(previous.toObject?.() ?? previous), ...data};
  if (typeof state.name !== "string" || !state.name.trim()) fail("Batch name is required");
  const course = String(state.courseId ?? "");
  if (!objectId(course) || !await Course.exists({_id:course})) fail("Select a valid course");
  if (state.tutorId === "" || state.tutorId == null) data.tutorId = null;
  else if (!objectId(String(state.tutorId)) || !await User.exists({_id:state.tutorId,role:"tutor"})) fail("Select a valid tutor");
  const start = calendarDate(state.startDate,"Start date"), end = calendarDate(state.endDate,"End date");
  if (end < start) fail("End date must be on or after start date");
  const max = Number(state.maxStudents ?? 50);
  if (!Number.isSafeInteger(max) || max < 1) fail("Maximum students must be a positive whole number");
  if (!["upcoming","active","completed"].includes(state.status ?? "upcoming")) fail("Invalid batch status");
  if (!Array.isArray(state.students ?? [])) fail("Students must be a list");
  const ids = [...new Set((state.students ?? []).map(String))];
  if (!ids.every(objectId) || (ids.length && await User.countDocuments({_id:{$in:ids},role:"student"}) !== ids.length)) fail("Select valid learners");
  if(ids.length>max) fail("Maximum students cannot be below the number already assigned");
  if(Object.hasOwn(data,"students")) data.students=ids;
  return {...data,name:state.name.trim(),startDate:start,endDate:end,maxStudents:max,courseId:course};
}
export function batchError(res, err, fallback) {
  if (err instanceof ApiError || err instanceof mongoose.Error.ValidationError || err instanceof mongoose.Error.CastError)
    return res.status(err.statusCode || 400).json({message:err.message});
  return res.status(500).json({message:fallback});
}

export async function selectableBatch(batchId, courseId) {
  if (!batchId) return null;
  if (!objectId(String(batchId)) || !courseId) fail("Select a valid batch for this course");
  const batch = await (await import("../models/Batch.js")).default.findOne({
    _id:batchId, courseId, status:{$in:["upcoming","active"]}
  });
  if (!batch) fail("Select an upcoming or active batch for this course");
  return batch;
}
