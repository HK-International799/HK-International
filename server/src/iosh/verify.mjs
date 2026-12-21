import "../models/Question.js";
import { getMyPaperFileService } from "../services/paperDownloadService.js";
import {
  acceptAiDraftService,
  submitAssignmentService,
} from "../services/submissionService.js";
import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server-core";
import { PDFDocument } from "pdf-lib";
import express from "express";
import request from "supertest";
import jwt from "jsonwebtoken";
import { scheme, validate, evaluate, combined } from "./scheme.js";
import { simulate } from "./simulation.js";
import { prepare, extract, report, template } from "./documents.js";
import maps from "./fields.json" with { type: "json" };
import { install } from "./install.js";
import { preserve } from "./original.js";
import { interpret } from "./claude.js";
import { Audit, Job } from "./records.js";
import routes from "./routes.js";
import User from "../models/User.js";
import Assignment from "../models/Assignment.js";
import Registration from "../models/Registration.js";
import Paper from "../models/PaperAssignment.js";
import Submission from "../models/Submission.js";
import "../models/Answer.js";
const id = () => new mongoose.Types.ObjectId();
const files = Array.from({ length: 5 }, id),
  course = id(),
  paper = id(),
  risk = id(),
  student = id(),
  admin = id();
Object.assign(process.env, {
  IOSH_COURSE_ID: course,
  IOSH_PAPER_SLOT: paper,
  IOSH_RISK_SLOT: risk,
  IOSH_FILE_IDS: files.join(","),
  JWT_SECRET: "test-only",
  CRON_SECRET: "test",
  ANTHROPIC_API_KEY: "mock",
  IOSH_CONCURRENCY: "1",
  IOSH_PAPER_PASS: "36",
  IOSH_RISK_PASS: "23",
});
let completed;
for (let p = 1; p <= 5; p++)
  test(
    "Paper " +
      p +
      ": originals, fields, full score, annotated copy and calibration",
    async () => {
      const source = await prepare(p, "Test Person", "Test Provider");
      const d = await PDFDocument.load(source),
        form = d.getForm();
      assert.equal(
        form.getTextField(p === 5 ? "Name of assessor" : "Name").getText(),
        "Test Person",
      );
      assert.ok(!form.getTextField(p === 5 ? "Date_1" : "Date").getText());
      const spec = scheme(p);
      const decisions = [];
      spec.forEach(({ id, type, answers, maxScore }, i) => {
        const { names } = maps[p - 1][i];
        if (type === "select")
          answers.forEach((v) =>
            form.getCheckBox(names["abcde".indexOf(v)]).check(),
          );
        else if (type === "match")
          answers.forEach((v, k) =>
            form
              .getCheckBox(names[(k * names.length) / maxScore + Number(v) - 1])
              .check(),
          );
        else
          names.forEach((name, j) =>
            form
              .getTextField(name)
              .setText(
                p === 5
                  ? names.length === 3
                    ? ["2", "3", "6"][j]
                    : "X"
                  : answers[j],
              ),
          );
        decisions.push({
          id,
          points: Array.from({ length: maxScore }, (_, i) => i + 1),
          comment: "Checked",
        });
      });
      const pdf = Buffer.from(await d.save());
      if (p === 1) completed = pdf;
      const values = await extract(p, pdf);
      const qs = evaluate(p, values, decisions, [true, true, true, true]);
      assert.equal(validate(p, qs), p === 5 ? 38 : 60);
      const marked = await report(p, pdf, qs, "Draft");
      assert.equal(marked.marks.length, 2 * spec.length);
      assert.ok(
        (await PDFDocument.load(marked.bytes)).getPageCount() >
          d.getPageCount(),
      );
      if (p === 5) {
        values[1] = [""];
        assert.equal(
          evaluate(p, values, decisions, [true, true, false, true])
            .filter((q, i) => (i >= 1 && i <= 9) || (i >= 19 && i <= 27))
            .reduce((a, q) => a + q.score, 0),
          0,
        );
      }
      for (const mode of ["routine", "below", "boundary", "failure"])
        for (let i = 0; i < 15; i++) {
          const s = simulate(p, mode);
          assert.equal(validate(p, s.questions), s.target);
          if (mode === "routine")
            assert.ok(
              p === 5
                ? s.target >= 25 && s.target <= 34
                : s.target >= 42 && s.target <= 55,
            );
        }
    },
  );
test("Both components must pass", () => {
  assert.equal(combined(35, 38).result, "Fail");
  assert.equal(combined(60, 22).result, "Fail");
  assert.equal(combined(36, 23).result, "Pass");
  assert.equal(combined(null, 30).result, "Pending");
});
test("Isolated Mongo, private endpoints, migration, idempotent queue and mocked Claude draft", async () => {
  const server = await MongoMemoryServer.create();
  const realFetch = global.fetch;
  try {
    await mongoose.connect(server.getUri());
    await User.collection.insertMany([
      {
        _id: student,
        role: "student",
        name: "Test",
        enrolledCourses: [course],
      },
      { _id: admin, role: "admin", name: "Reviewer" },
    ]);
    await Registration.collection.insertOne({
      student,
      course,
      status: "approved",
    });
    for (const [i, slot] of [paper, risk].entries()) {
      await Assignment.collection.insertOne({
        _id: slot,
        courseId: course,
        isPublished: true,
        questions: [],
        files: files
          .map((_id, j) => ({
            _id,
            url: String(j + 1),
            originalName: "Paper",
            isActive: true,
          }))
          .filter((_, j) => (i ? j === 4 : j < 4)),
      });
      await Paper.create({
        assignmentId: slot,
        studentId: student,
        courseId: course,
        isPublished: true,
        questions: [],
        fileId: files[i * 4],
      });
    }
    assert.equal(await install(true, (n) => template(+n)), 5);
    assert.equal(await install(true, (n) => template(+n)), 0);
    const app = express();
    app.use(express.json());
    app.use(routes);
    app.use((e, req, res, next) =>
      res.status(e.statusCode || 500).json({ message: e.message }),
    );
    const api = request(app),
      token = (x) => "Bearer " + jwt.sign({ id: x }, "test-only");
    const get = (path) => api.get(path).set("Authorization", token(admin));
    await api.get("/").expect(401);
    await api.get("/").set("Authorization", token(student)).expect(403);
    const reg = (await get("/").expect(200)).body.rows[0];
    await get("/" + reg.id + "/paper/blank").expect(200);
    const testDoc = await PDFDocument.load(completed);
    testDoc.getForm().getTextField("Q08#word1").setText("Time required");
    completed = Buffer.from(await testDoc.save());
    const hash = await preserve(paper, completed);
    const download = await getMyPaperFileService(paper, {
      _id: student,
      name: "Test",
    });
    assert.ok(download.buffer.length);
    const created = await submitAssignmentService({
      assignmentId: paper,
      studentId: student,
      fileBuffer: completed,
      fileOriginalName: "test.pdf",
      expectedVariantId: files[0],
    });
    assert.equal(created.submissionFile.url, "iosh-private:" + hash);
    await assert.rejects(
      submitAssignmentService({
        assignmentId: paper,
        studentId: student,
        fileBuffer: completed,
        fileOriginalName: "test.pdf",
      }),
    );
    await api
      .get("/source/" + hash)
      .set("Authorization", token(student))
      .expect(200);
    const other = id();
    await User.collection.insertOne({
      _id: other,
      role: "student",
      email: "other@example.invalid",
    });
    await api
      .get("/source/" + hash)
      .set("Authorization", token(other))
      .expect(404);
    await get("/" + reg.id + "/result").expect(200);
    await get("/" + reg.id + "/paper/original").expect(200);
    const post = (action) =>
      api
        .post("/batch")
        .set("Authorization", token(admin))
        .send({ ids: [reg.id], action });
    await post("mark").expect(200);
    await post("mark").expect(200);
    assert.equal(await Job.countDocuments(), 1);
    global.fetch = async () =>
      new Response(
        JSON.stringify({
          id: "msg_test",
          type: "message",
          role: "assistant",
          model: "mock",
          usage: { input_tokens: 500, output_tokens: 100 },
          stop_reason: "end_turn",
          content: [
            {
              type: "text",
              text: JSON.stringify({
                rows: [],
                decisions: scheme(1)
                  .filter((q) => q.type === "list")
                  .map((q) => ({
                    id: q.id,
                    points: Array.from({ length: q.maxScore }, (_, i) => i + 1),
                    comment: "Supported",
                  })),
              }),
            },
          ],
        }),
        { headers: { "Content-Type": "application/json" } },
      );
    await api.get("/worker").expect(401);
    const worker = await api
      .get("/worker")
      .set("Authorization", "Bearer test")
      .expect(200);
    assert.equal(worker.body[0], "done", JSON.stringify(await Job.find()));
    const draft = await Submission.findOne();
    assert.equal(draft.aiDraft.score, 60);
    assert.equal(draft.totalScore, null);
    await get("/" + reg.id + "/paper/marked").expect(200);
    await assert.rejects(
      acceptAiDraftService(draft._id, {}, admin),
      /Confirm IOSH/,
    );
    const published = await acceptAiDraftService(
      draft._id,
      { reviewConfirmed: true },
      admin,
    );
    assert.equal(published.totalScore, 60);
    assert.equal(published.passFail, "pass");
    await get("/" + reg.id + "/paper/marked").expect(200);
    await post("excel").expect(200);
    await assert.rejects(
      interpret(1, await extract(1, completed), "mock", admin, {
        messages: { parse: async () => ({ usage: {}, parsed_output: {} }) },
      }),
    );
    assert.equal(await Audit.countDocuments({ action: "claude" }), 2);
  } finally {
    global.fetch = realFetch;
    await mongoose.disconnect();
    await server.stop();
  }
});
test("practice dates remain blank and editable across all five forms", async () => {
  const { practicePdf } = await import("./practice.js");
  for (let p = 1; p <= 5; p++) {
    const r = simulate(p, "routine"),
      bytes = await practicePdf(r, "Test Candidate");
    assert.notEqual(r.target, simulate(p, "routine").target);
    const doc = await PDFDocument.load(bytes),
      fields = doc.getForm().getFields();
    assert.equal(fields.length, p === 5 ? 2 : 1);
    for (const f of fields) {
      assert.match(f.getName(), /date/i);
      assert.ok(!f.getText());
      assert.ok(!f.isReadOnly());
      f.setText("10/10/2030");
    }
    const saved = await PDFDocument.load(await doc.save());
    assert.ok(saved.getSubject().startsWith("IOSH-CALIBRATION-"));
    for (const f of saved.getForm().getFields())
      assert.equal(f.getText(), "10/10/2030");
  }
});
