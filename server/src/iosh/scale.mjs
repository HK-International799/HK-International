import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server-core";
import Registration from "../models/Registration.js";
import User from "../models/User.js";
import Submission from "../models/Submission.js";
import Assignment from "../models/Assignment.js";
import Paper from "../models/PaperAssignment.js";
import Notification from "../models/Notification.js";
import { sweep } from "./automation.js";
import { Job, Fixture, Sweep, Spend } from "./records.js";
import { reserve } from "./budget.js";
import { readAnswers } from "./vision.js";
import { PDFDocument } from "pdf-lib";
import { template, report, prepare, extract } from "./documents.js";
import maps from "./fields.json" with { type: "json" };
import { scheme, evaluate, validate } from "./scheme.js";
import { tick } from "./queue.js";
import { preserve } from "./original.js";
import "../models/Answer.js";
import { install } from "./install.js";
import { roster } from "./routes.js";
const id = () => new mongoose.Types.ObjectId();
const admin = id(),
  course = id(),
  paper = id(),
  risk = id(),
  files = Array.from({ length: 5 }, id);
Object.assign(process.env, {
  IOSH_COURSE_ID: course,
  IOSH_PAPER_SLOT: paper,
  IOSH_RISK_SLOT: risk,
  IOSH_FILE_IDS: files.join(","),
  IOSH_PAGE_SIZE: "100",
  IOSH_AUTO_ADMIN_ID: admin,
  IOSH_CONCURRENCY: "1",
  IOSH_REMINDER_DAYS: "0",
  IOSH_MONTHLY_USD: "25",
  IOSH_VISION: "true",
});
test("Automatic processing on isolated Mongo", async (t) => {
  const server = await MongoMemoryServer.create();
  try {
    await mongoose.connect(server.getUri());
    await Promise.all(
      [Job, Paper, Submission, Registration].map((m) => m.init()),
    );
    await User.collection.insertOne({
      _id: admin,
      role: "admin",
      name: "Synthetic assessor",
    });
    for (const [k, _id] of [paper, risk].entries())
      await Assignment.collection.insertOne({
        _id,
        courseId: course,
        isPublished: true,
        status: "published",
        files: files
          .map((_id, i) => ({
            _id,
            url: String(i + 1),
            originalName: "Paper " + (i + 1),
            isActive: true,
            isDeleted: false,
          }))
          .filter((_, i) => (k ? i === 4 : i < 4)),
      });
    await install(true, (n) => template(+n));
    let users = [];
    for (const size of [10, 50, 100, 500, 1000])
      await t.test(
        "Backfill and repeat at " + size + " registrations",
        async () => {
          const add = Array.from({ length: size - users.length }, () => ({
            _id: id(),
            email: id() + "@example.invalid",
            name: "Synthetic",
            enrolledCourses: [course],
            role: "student",
          }));
          users.push(...add);
          await User.collection.insertMany(add);
          await Registration.collection.insertMany(
            add.map((u) => ({ course, student: u._id, status: "approved" })),
          );
          let previous;
          for (let j = 0; j < 2; j++) {
            while ((await sweep()) === 100) {}
            assert.equal(await Paper.countDocuments(), size * 2);
            const pairs = (
              await Paper.find({ assignmentId: paper })
                .sort({ studentId: 1 })
                .lean()
            ).map((r) => [String(r.studentId), String(r.fileId)]);
            assert.equal(new Set(pairs.map((r) => r[0])).size, size);
            if (previous) assert.deepEqual(pairs, previous);
            previous = pairs;
            const totals = files
              .slice(0, 4)
              .map((f) => pairs.filter((r) => r[1] === String(f)).length);
            assert.equal(
              totals.reduce((a, b) => a + b, 0),
              size,
            );
            assert.ok(Math.max(...totals) - Math.min(...totals) <= 1);
            if (!j) console.log("Paper distribution", size, totals);
            assert.equal((await roster()).length, size);
          }
          assert.equal(await Fixture.countDocuments(), 1);
          assert.ok((await Sweep.findOne()).completedAt);
        },
      );
    await t.test(
      "Resumes after approval, retains old papers and grades, no duplicate jobs",
      async () => {
        const u = id();
        await User.collection.insertOne({
          _id: u,
          email: "new@example.invalid",
          name: "New",
          enrolledCourses: [course],
        });
        await Registration.collection.insertOne({
          student: u,
          course,
          status: "pending",
        });
        const first = await Paper.findOne({
          assignmentId: paper,
          studentId: users[0]._id,
        });
        await Submission.collection.insertOne({
          studentId: users[0]._id,
          assignmentId: paper,
          status: "approved",
          totalScore: 47,
        });
        await Submission.collection.insertMany(
          users.map((x) => ({
            studentId: x._id,
            assignmentId: risk,
            status: "submitted",
            resubmissionCount: 0,
            submissionFile: { url: "synthetic" },
          })),
        );
        await sweep();
        assert.equal(await Paper.countDocuments({ studentId: u }), 0);
        await Registration.updateOne(
          { student: u },
          { $set: { status: "approved" } },
        );
        while ((await sweep()) === 100) {}
        while ((await sweep()) === 100) {}
        assert.equal(await Paper.countDocuments({ studentId: u }), 2);
        assert.equal(await Job.countDocuments(), 1000);
        assert.equal(
          String((await Paper.findById(first._id)).fileId),
          String(first.fileId),
        );
        assert.equal(
          (await Submission.findOne({ status: "approved" })).totalScore,
          47,
        );
      },
    );
    await t.test(
      "Pending reminders stop on submission and deduplicate",
      async () => {
        process.env.IOSH_REMINDER_DAYS = "7";
        await Paper.updateMany(
          { studentId: { $in: users.slice(0, 2).map((u) => u._id) } },
          { $set: { assignedAt: new Date(0) } },
        );
        await sweep();
        while ((await sweep()) === 100) {}
        while ((await sweep()) === 100) {}
        assert.equal(await Notification.countDocuments(), 1);
        assert.equal(
          (await Notification.findOne()).body.includes("risk project"),
          false,
        );
        process.env.IOSH_REMINDER_DAYS = "0";
      },
    );
    await t.test("Failed jobs retry and expired claims recover", async () => {
      await Job.updateMany({}, { $set: { state: "done" } });
      const job = await Job.findOne();
      await Job.updateOne(
        { _id: job._id },
        { $set: { state: "working", lease: new Date(0) } },
      );
      await Submission.updateOne(
        { _id: job.submission },
        { $set: { variantId: files[4], ioshHash: "absent" } },
      );
      const result = await tick();
      assert.equal(result[0], "failed");
      await Job.updateOne(
        { _id: job._id },
        { $set: { state: "queued", tries: 0 } },
      );
      const hash = await preserve(risk, await prepare(5, "Synthetic"));
      await Submission.updateOne(
        { _id: job.submission },
        { $set: { ioshHash: hash } },
      );
      delete process.env.ANTHROPIC_API_KEY;
      assert.equal((await tick())[0], "queued");
      const retried = await Job.findById(job._id);
      assert.equal(retried.tries, 1);
      assert.ok(retried.next > new Date());
      assert.equal((await tick())[0], "idle");
    });
    await t.test(
      "Flattened input, uncertain handwriting and variant mismatch with mocked vision",
      async () => {
        const doc = await PDFDocument.load(await template(1));
        doc.getForm().flatten();
        const pdf = Buffer.from(await doc.save());
        const raster = await PDFDocument.create();
        const img = await raster.embedPng(
          Buffer.from(
            "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=",
            "base64",
          ),
        );
        for (let i = 0; i < 10; i++) {
          const page = raster.addPage([595, 842]);
          page.drawImage(img, { x: 0, y: 0, width: 595, height: 842 });
          page.drawSvgPath("M0 0 L3 6 L10 -8", {
            x: 450,
            y: 400,
            borderWidth: 1,
          });
        }
        const scan = Buffer.from(await raster.save());
        const list = scheme(1).map((q, i) => ({
          id: q.id,
          page: maps[0][i].page,
          values: q.answers.slice(0, q.maxScore),
          uncertain: false,
        }));
        const mock = (variant) => ({
          messages: {
            parse: async () => ({
              usage: { input_tokens: 20, output_tokens: 40 },
              stop_reason: "end_turn",
              parsed_output: { questions: list, variant },
            }),
          },
        });
        assert.ok((await readAnswers(1, pdf, "demo", admin, mock(1))).vision);
        await assert.rejects(readAnswers(1, pdf, "demo", admin, mock(2)), {
          code: "MANUAL_REVIEW",
        });
        list[0].uncertain = true;
        await assert.rejects(readAnswers(1, scan, "demo", admin, mock(1)), {
          code: "MANUAL_REVIEW",
        });
        await assert.rejects(readAnswers(1, pdf, "demo", admin, mock(1)), {
          code: "MANUAL_REVIEW",
        });
      },
    );
    await t.test(
      "Blank fields cannot earn marks and page margins preserve originals",
      async () => {
        for (let p = 1; p <= 5; p++) {
          const pdf = await template(p);
          const values = await extract(p, pdf);
          const qs = evaluate(p, values, [], []);
          assert.equal(validate(p, qs), 0);
          const marked = await report(p, pdf, qs, "PROVISIONAL");
          const doc = await PDFDocument.load(marked.bytes);
          const source = await PDFDocument.load(pdf);
          for (const [i, page] of source.getPages().entries()) {
            const current = doc.getPage(i);
            assert.equal(current.getHeight(), page.getHeight());
            assert.equal(current.getWidth(), page.getWidth() + 154);
          }
        }
      },
    );
    await t.test("Atomic budget ceiling under contention", async () => {
      process.env.IOSH_MONTHLY_USD = "1";
      const results = await Promise.allSettled([reserve(0.6), reserve(0.6)]);
      assert.equal(results.filter((x) => x.status === "fulfilled").length, 1);
      assert.ok((await Spend.findOne()).usd < 1);
    });
  } finally {
    await mongoose.disconnect();
    await server.stop();
  }
});
test("Incorrect, duplicate and excess answers cannot inflate objective marks", () => {
  const a = scheme(1).map((q) => q.answers.slice(0, q.maxScore));
  a[1] = ["a"];
  a[4] = ["b", "b"];
  a[6] = ["a", "b", "d"];
  a[24][0] = "0";
  const result = evaluate(1, a, [], []);
  assert.deepEqual(
    [result[1].score, result[4].score, result[6].score, result[24].score],
    [0, 1, 0, 5],
  );
});
