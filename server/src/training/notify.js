import { Snapshot } from "./history.js";
import { metrics, minutes } from "./metrics.js";
import mongoose from "mongoose";
const Job = mongoose.model(
  "TrainingDelivery",
  new mongoose.Schema({
    _id: String,
    batch: mongoose.Schema.Types.ObjectId,
    version: Number,
    events: [String],
    mailTo: String,
    notification: String,
    tries: { type: Number, default: 0 },
    due: { type: Date, index: true },
    done: Boolean,
  }),
);
export { Job };
export async function queueNotice(p, events) {
  const selected = events.filter((e) => p.alerts.includes(e));
  if (selected.length)
    await Job.create({
      _id: p.id + "/" + p.__v,
      batch: p.batch,
      events: selected,
      version: p.__v,
      due: new Date(),
    });
}
export async function drain() {
  for (let i = 0; i < 100; i++) {
    const job = await Job.findOneAndUpdate(
      { done: { $ne: true }, tries: { $lt: 5 }, due: { $lte: new Date() } },
      { $inc: { tries: 1 }, $set: { due: new Date(Date.now() + 600000) } },
      { returnDocument: "after" },
    );
    if (!job) return;
    try {
      const p = await Plan.findOne({ batch: job.batch });
      if (p && p.__v === job.version) {
        if (job.mailTo) {
          if (process.env.TRAINING_EMAIL !== "enabled")
            throw Error("Mail suspended");
          const note = await Notification.findOne({
            _id: job.notification,
            userId: job.mailTo,
          });
          const recipient = await User.findOne(
            { _id: job.mailTo, disabled: { $ne: true } },
            "email",
          );
          if (
            note &&
            recipient &&
            ((p.tutors.includes(job.mailTo) &&
              p.rights[job.mailTo]?.includes("view")) ||
              (p.learners.includes(job.mailTo) &&
                (await Batch.exists({ _id: p.batch, students: job.mailTo }))))
          )
            await sendMail({
              to: recipient.email,
              subject: note.title,
              text: note.body + "\n" + new URL("/student/training", process.env.TRAINING_USER_URL || process.env.CLIENT_URL_STUDENT || "https://hkinternational.uk").href,
            });
        } else await notify(p, job.events, job.version);
      }
      job.done = true;
    } catch {
      job.due = new Date(Date.now() + 60000 * 2 ** job.tries);
    }
    await job.save();
  }
}
import { teachers } from "./history.js";
import { createHash } from "node:crypto";
import { DateTime } from "luxon";
import { Plan, Daily, days } from "./domain.js";
import Batch from "../models/Batch.js";
import Notification from "../models/Notification.js";
import User from "../models/User.js";
import { sendMail } from "../services/emailService.js";
export async function notify(p, events, key, only) {
  const selected = events.filter((x) => p.alerts.includes(x));
  if (!selected.length) return;
  const b = await Batch.findById(p.batch, "students name");
  if (!b) return;
  const enrolled = new Set(b.students.map(String));
  const ids = [
    ...p.learners.filter((x) => enrolled.has(x)),
    ...p.tutors.filter((x) => p.rights[x]?.includes("view")),
  ];
  for (const userId of ids) {
    if (only && !(only instanceof Set ? only.has(userId) : only === userId))
      continue;
    const _id = createHash("sha256")
      .update([p.id, userId, selected, key].join("/"))
      .digest("hex")
      .slice(0, 24);
    const label = {
      Published: "Schedule published",
      Upcoming: "Training starts within 24 hours",
      Changed: "Schedule updated",
      Timing: "Class time changed",
      Link: "Meeting link changed",
      Cancelled: "Class cancelled",
      Pending: "Please sign your attendance",
      Low: "Check your attendance progress",
    };
    const title = selected.map((k) => label[k]).join(" · ");
    const body = [
      p.title,
      b.name,
      typeof key === "string" ? key : "",
      p.zone,
      selected.includes("Pending")
        ? "Open Training to confirm today's attendance."
        : "Open Training for details.",
    ]
      .filter(Boolean)
      .join(" · ");
    const result = await Notification.updateOne(
      { _id },
      {
        $setOnInsert: {
          userId,
          title,
          body,
          type: "info",
          referenceId: p._id,
          link: "/student/training",
          createdAt: new Date(),
        },
      },
      { upsert: true, timestamps: false },
    );
    if (process.env.TRAINING_EMAIL === "enabled") {
      await Job.updateOne(
        { _id: "mail/" + _id },
        {
          $setOnInsert: {
            due: new Date(),
            tries: 0,
            batch: p.batch,
            version: p.__v,
            mailTo: userId,
            notification: _id,
          },
        },
        { upsert: true },
      );
    }
  }
}
export async function reminders() {
  await drain();
  for await (const p of Plan.find({
    state: "Published",
    alerts: { $in: ["Pending", "Upcoming", "Low"] },
  }).cursor()) {
    const list = days(p),
      finished = list.filter((x) => x.finished);
    for (const d of list) {
      if (
        d.first > +DateTime.now() &&
        d.first - DateTime.now().toMillis() <= 86400000
      )
        await notify(
          p,
          ["Upcoming"],
          d.date,
          new Set([...p.learners, ...teachers(p, d.date)]),
        );
      if (d.today && d.open) {
        const signed = (
          await Daily.distinct("user", {
            batch: p.batch,
            date: d.date,
            signedAt: { $ne: null },
          })
        ).map(String);
        const done = new Set(signed);
        await notify(
          p,
          ["Pending"],
          d.date,
          new Set(
            [...p.learners, ...teachers(p, d.date)].filter((x) => !done.has(x)),
          ),
        );
      }
    }
    if (finished.length && p.alerts.includes("Low")) {
      const dates = finished.map((x) => x.date);
      const daily = await Daily.find(
        { batch: p.batch, date: { $in: dates } },
        "user date verification",
      ).lean();
      const archive = await Snapshot.find(
        { batch: p.batch, date: { $in: dates } },
        "date roster slots",
      ).lean();
      const byDate = new Map(
        archive.map((x) => [
          x.date,
          { slots: x.slots, people: new Map(x.roster.map((t) => [t.id, t])) },
        ]),
      );
      const index = new Map(
        daily.map((x) => [x.date + x.user, x.verification]),
      );
      const low = new Set();
      for (const user of p.learners) {
        const entries = [];
        for (const day of finished) {
          const snap = byDate.get(day.date),
            person = snap?.people.get(user);
          if (snap && !person) continue;
          const v = index.get(day.date + user);
          const status = v?.status || "Pending";
          entries.push({
            hours: snap
              ? minutes(person.slots || snap.slots) / 60
              : day.minutes / 60,
            status,
            actual: ["Absent", "Excused absence"].includes(status)
              ? 0
              : v?.hours,
          });
        }
        if (metrics(entries, p).meets === false) low.add(user);
      }
      if (low.size)
        await notify(
          p,
          ["Low"],
          DateTime.now().setZone(p.zone).toISODate(),
          low,
        );
    }
  }
}
