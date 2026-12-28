import "dotenv/config";
import mongoose from "mongoose";
import { offlineModels } from "../offline/models.js";

// Creates the indexes of the Offline Training collections. Safe to run again.
// The unique indexes are what stop duplicate enrolments, attendance and attempts.
if (!process.env.MONGO_URI) throw new Error("Set MONGO_URI");

await mongoose.connect(process.env.MONGO_URI, { autoIndex: false });
try {
  for (const model of offlineModels) {
    await model.createIndexes();
    const indexes = await model.listIndexes();
    console.log(`${model.collection.name}: ${indexes.map((i) => i.name).join(", ")}`);
  }
} finally {
  await mongoose.disconnect();
}
