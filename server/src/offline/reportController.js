import asyncHandler from "../utils/asyncHandler.js";
import ApiError from "../utils/ApiError.js";
import apiResponse from "../utils/apiResponse.js";
import { cleanEnum, cleanId, todayIST } from "./helpers.js";
import { programmeResults } from "./resultService.js";
import {
  allTables,
  attendanceTables,
  feedbackTables,
  learnerTables,
  questionTables,
  resultTables,
} from "./reportData.js";
import { buildPdf, buildWorkbook } from "./reportFiles.js";

const REPORTS = {
  attendance: { formats: ["xlsx", "pdf"], heading: "Attendance report", tables: attendanceTables },
  results: { formats: ["xlsx", "pdf"], heading: "Results report", tables: resultTables },
  questions: { formats: ["xlsx"], heading: "Question analysis", tables: questionTables },
  learner: { formats: ["pdf"], heading: "Learner report" },
  feedback: { formats: ["xlsx", "pdf"], heading: "Feedback report", tables: feedbackTables },
  all: { formats: ["xlsx"], heading: "Full programme workbook", tables: allTables },
};

const CONTENT_TYPES = {
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pdf: "application/pdf",
};

/** GET /programmes/:id/reports/:report?format=xlsx|pdf[&learnerId=] */
export const downloadReport = asyncHandler(async (req, res) => {
  const { programme } = req;
  const name = cleanEnum(req.params.report, "Report", Object.keys(REPORTS));
  const report = REPORTS[name];
  const format = cleanEnum(req.query.format ?? report.formats[0], "Format", report.formats);

  let { heading } = report;
  let tables;
  if (name === "learner") {
    const data = await learnerTables(programme, cleanId(req.query.learnerId, "learner ID"));
    if (!data) throw new ApiError(404, "Learner not found in this programme");
    heading = `${heading}: ${data.learner.name} (${data.learner.email})`;
    tables = data.tables;
  } else if (name === "feedback") {
    tables = await feedbackTables(programme, format === "pdf");
  } else {
    tables = await report.tables(programme);
  }
  if (!tables.length) throw new ApiError(404, "There is nothing to report yet");

  const file =
    format === "pdf"
      ? await buildPdf(programme, heading, tables)
      : await buildWorkbook(programme, tables);
  res.set({
    "Content-Type": CONTENT_TYPES[format],
    "Content-Disposition": `attachment; filename="offline-${name}-${todayIST()}.${format}"`,
  });
  return res.send(file);
});

/** Results table on screen. */
export const getResults = asyncHandler(async (req, res) => {
  const { papers, rows } = await programmeResults(req.programme);
  return apiResponse(res, 200, "Results fetched", {
    passMark: req.programme.passMark,
    papers: papers.map((p) => ({
      _id: p._id,
      title: p.title,
      type: p.type,
      resultsPublished: p.resultsPublished,
    })),
    rows: rows.map(({ items, ...row }) => ({
      ...row,
      items: items.map(({ attempt, ...item }) => ({
        ...item,
        attemptId: attempt?._id || null,
        attemptNo: attempt?.attemptNo || null,
      })),
    })),
  });
});
