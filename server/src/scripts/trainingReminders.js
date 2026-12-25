import "dotenv/config";
import mongoose from "mongoose";
import { reminders } from "../training/notify.js";
await mongoose.connect(process.env.MONGO_URI);
try {
  await reminders();
} finally {
  await mongoose.disconnect();
}
