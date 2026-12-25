import mongoose from "mongoose";
import User from "../models/User.js";
import { check } from "./domain.js";
mongoose.set("transactionAsyncLocalStorage", true);
const { Schema } = mongoose;
export const Revision = mongoose.model(
  "TrainingRevision",
  new Schema({
    batch: { type: Schema.Types.ObjectId, index: true },
    actor: Schema.Types.ObjectId,
    at: Date,
    reason: String,
    action: String,
    before: Object,
    after: Object,
  }),
);
export const Access = mongoose.model(
  "TrainingAccess",
  new Schema({
    actor: Schema.Types.ObjectId,
    batch: { type: Schema.Types.ObjectId, index: true },
    at: Date,
    action: String,
    scope: Object,
  }),
);
const Guard = mongoose.model(
  "TrainingFence",
  new Schema({ _id: String, n: Number }),
);
// MongoDB owns the write lock until commit or abort. No lease may expire
// independently of a protected transaction. Local queue limits write retries.
const stripes = Array.from({ length: 12 }, (_, i) => "write-" + i);
const tails = stripes.map(() => Promise.resolve());
let ready;
async function prepare() {
  for (const id of stripes) {
    try {
      await Guard.updateOne(
        { _id: id },
        { $setOnInsert: { n: 0 } },
        { upsert: true },
      );
    } catch (e) {
      if (e.code !== 11000) throw e;
    }
  }
}
export function atomic(fn, personal = false) {
  return async function commit(req, res) {
    const index = parseInt(req.user.id.slice(-6), 16) % stripes.length;
    const task = (personal ? tails[index] : Promise.all(tails)).then(
      async () => {
        if (!ready)
          ready = prepare().catch((e) => {
            ready = null;
            throw e;
          });
        await ready;
        for (let attempt = 0; ; attempt++) {
          try {
            return await mongoose.connection.transaction(
              async () => {
                const keys = personal ? [stripes[index]] : stripes;
                const resultGuard = await Guard.updateMany(
                  { _id: { $in: keys } },
                  { $inc: { n: 1 } },
                );
                check(
                  resultGuard.matchedCount === keys.length,
                  "Scheduling unavailable",
                  503,
                );
                const user = await User.findById(req.user._id).select(
                  "-passwordHash",
                );
                check(
                  user &&
                    !user.disabled &&
                    user.role === req.user.role &&
                    user.sessionVersion === req.user.sessionVersion,
                  "Access changed. Sign in again.",
                  401,
                );
                let result = { code: 200 };
                const reply = {
                  status(code) {
                    result.code = code;
                    return this;
                  },
                  json(data) {
                    if (result.code >= 500) throw Error("Write failed");
                    result.data = data;
                  },
                };
                await fn(
                  Object.assign(Object.create(req), {
                    user,
                    params: { ...req.params },
                  }),
                  reply,
                );
                return result;
              },
              {
                readConcern: { level: "snapshot" },
                writeConcern: { w: "majority" },
              },
            );
          } catch (e) {
            // First signatures can race to create the same immutable snapshot.
            if (
              !personal ||
              attempt > 0 ||
              !String(e.message).includes("trainingsnapshots")
            )
              throw e;
          }
        }
      },
    );
    const settled = task.then(
      () => {},
      () => {},
    );
    if (personal) tails[index] = settled;
    else tails.fill(settled);
    const result = await task;
    res.status(result.code).json(result.data);
  };
}
