import crypto from "crypto";
import ExcelJS from "exceljs";
import QRCode from "qrcode";
import User from "../models/User.js";
import asyncHandler from "../utils/asyncHandler.js";
import ApiError from "../utils/ApiError.js";
import apiResponse from "../utils/apiResponse.js";
import {
  ATTENDED,
  OfflineAttempt,
  OfflineAttendance,
  OfflineAuditLog,
  OfflineEnrolment,
  OfflineFeedbackForm,
  OfflineFeedbackResponse,
  OfflineMaterial,
  OfflinePaper,
  OfflineProgramme,
  PROGRAMME_STATUSES,
} from "./models.js";
import {
  audit,
  cleanEnum,
  cleanId,
  cleanNumber,
  cleanText,
  formatDay,
  isCalendarDate,
  isDuplicateKey,
  personOf,
  programmeToday,
} from "./helpers.js";
import { isAdmin } from "./access.js";
import { addLearner, cleanLearnerInput } from "./accounts.js";
import { QR_SECONDS, createQrToken, currentCode } from "./tokens.js";

const MAX_DAYS = 60;
const MAX_IMPORT_ROWS = 200;
const IMPORT_CONCURRENCY = 5;

// No 0/O, 1/I/L: the code is also read aloud and typed.
const JOIN_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const createJoinCode = () =>
  Array.from({ length: 8 }, () => JOIN_ALPHABET[crypto.randomInt(JOIN_ALPHABET.length)]).join("");

const studentSite = () =>
  process.env.TRAINING_USER_URL ||
  process.env.FRONTEND_URL ||
  process.env.CLIENT_URL_STUDENT ||
  "http://localhost:5173";

const joinUrl = (programme) => new URL(`/o/${programme.joinCode}`, studentSite());

// ── Input ──────────────────────────────────────────────────────────────────
const cleanDays = (value, current = []) => {
  if (!Array.isArray(value) || value.length === 0) {
    throw new ApiError(400, "Add at least one training day");
  }
  if (value.length > MAX_DAYS) throw new ApiError(400, `At most ${MAX_DAYS} days are allowed`);

  const days = value.map((day) => {
    if (!isCalendarDate(day?.date)) throw new ApiError(400, "Each day needs a valid date");
    const existing = day._id && current.find((d) => String(d._id) === String(day._id));
    return {
      ...(existing ? { _id: existing._id } : {}),
      date: day.date,
      label: cleanText(day.label, "Day label", { max: 100, required: false }),
    };
  });
  if (new Set(days.map((d) => d.date)).size !== days.length) {
    throw new ApiError(400, "Each date can be used only once");
  }
  if (new Set(days.map((d) => String(d._id || Math.random()))).size !== days.length) {
    throw new ApiError(400, "Duplicate training day");
  }
  return days.sort((a, b) => a.date.localeCompare(b.date));
};

const cleanTutors = async (value) => {
  if (!Array.isArray(value)) throw new ApiError(400, "Tutors must be a list");
  const ids = [...new Set(value.map((v) => cleanId(v, "tutor ID")))];
  const found = await User.countDocuments({ _id: { $in: ids }, role: "tutor" });
  if (found !== ids.length) throw new ApiError(400, "One or more tutors were not found");
  return ids;
};

const cleanProgramme = (body, current) => {
  const has = (field) => !current || body[field] !== undefined;
  const fields = {};
  if (has("title")) fields.title = cleanText(body.title, "Title", { max: 200 });
  if (has("description")) {
    fields.description = cleanText(body.description, "Description", {
      max: 5000,
      required: false,
      multiline: true,
    });
  }
  if (has("venue")) fields.venue = cleanText(body.venue, "Venue", { max: 300, required: false });
  if (has("client")) fields.client = cleanText(body.client, "Client", { max: 200, required: false });
  if (has("days")) fields.days = cleanDays(body.days, current?.days);
  if (body.passMark !== undefined) {
    fields.passMark = cleanNumber(body.passMark, "Pass mark", { min: 0, max: 100 });
  }
  if (body.settings !== undefined) {
    fields.settings = {
      checkOut: body.settings?.checkOut === true,
      feedbackBeforeResult: body.settings?.feedbackBeforeResult === true,
    };
  }
  return fields;
};

const staffView = (programme) => {
  const today = programmeToday(programme);
  return {
    ...programme.toObject(),
    joinUrl: joinUrl(programme).href,
    todayId: today?._id || null,
  };
};

// ── Programme CRUD ─────────────────────────────────────────────────────────
export const listProgrammes = asyncHandler(async (req, res) => {
  const filter = isAdmin(req.user) ? {} : { tutors: req.user._id };
  if (req.query.status) {
    filter.status = cleanEnum(req.query.status, "Status", PROGRAMME_STATUSES);
  }

  const programmes = await OfflineProgramme.find(filter)
    .populate("tutors", "name")
    .sort({ createdAt: -1 })
    .lean();
  const counts = await OfflineEnrolment.aggregate([
    { $match: { programme: { $in: programmes.map((p) => p._id) }, status: "active" } },
    { $group: { _id: "$programme", count: { $sum: 1 } } },
  ]);
  const countOf = new Map(counts.map((c) => [String(c._id), c.count]));

  return apiResponse(
    res,
    200,
    "Programmes fetched",
    programmes.map((p) => ({ ...p, learnerCount: countOf.get(String(p._id)) || 0 })),
  );
});

export const createProgramme = asyncHandler(async (req, res) => {
  const fields = cleanProgramme(req.body || {});
  fields.tutors = await cleanTutors(req.body.tutors || []);

  for (let attempt = 0; ; attempt += 1) {
    try {
      const programme = await OfflineProgramme.create({
        ...fields,
        joinCode: createJoinCode(),
        createdBy: req.user._id,
      });
      return apiResponse(res, 201, "Programme created", staffView(programme));
    } catch (err) {
      if (!isDuplicateKey(err) || attempt >= 4) throw err; // join code clash: try another
    }
  }
});

export const getProgramme = asyncHandler(async (req, res) => {
  await req.programme.populate("tutors", "name email");
  const programme = req.programme._id;
  const [learners, materials, papers, toMark, responses] = await Promise.all([
    OfflineEnrolment.countDocuments({ programme, status: "active" }),
    OfflineMaterial.countDocuments({ programme }),
    OfflinePaper.countDocuments({ programme }),
    OfflineAttempt.countDocuments({ programme, status: "submitted" }),
    OfflineFeedbackResponse.countDocuments({ programme }),
  ]);
  return apiResponse(res, 200, "Programme fetched", {
    ...staffView(req.programme),
    counts: { learners, materials, papers, toMark, responses },
  });
});

export const updateProgramme = asyncHandler(async (req, res) => {
  const { programme } = req;
  const body = req.body || {};
  const fields = cleanProgramme(body, programme);

  if (body.status !== undefined) {
    fields.status = cleanEnum(body.status, "Status", PROGRAMME_STATUSES);
  }
  const editsOther = Object.keys(fields).some((key) => key !== "status");
  if (programme.status === "archived" && editsOther && (fields.status || "archived") === "archived") {
    throw new ApiError(409, "This programme is archived. Change its status to edit it.");
  }

  if (fields.days) {
    // A day that already has records keeps its date and cannot be removed.
    const used = [
      ...(await OfflineAttendance.distinct("dayId", { programme: programme._id })),
      ...(await OfflineMaterial.distinct("dayId", { programme: programme._id })),
    ].map(String);
    for (const day of programme.days) {
      const next = fields.days.find((d) => String(d._id) === String(day._id));
      if (used.includes(String(day._id)) && (!next || next.date !== day.date)) {
        throw new ApiError(
          409,
          `${formatDay(day)} already has attendance or materials, so its date cannot be changed or removed`,
        );
      }
    }
  }

  const before = programme.status;
  programme.set(fields);
  await programme.save();
  if (fields.status && fields.status !== before) {
    await audit(req, "programme_status", {
      target: programme.title,
      before: { status: before },
      after: { status: fields.status },
    });
  }
  return apiResponse(res, 200, "Programme updated", staffView(programme));
});

export const setTutors = asyncHandler(async (req, res) => {
  const { programme } = req;
  const before = programme.tutors.map(String);
  programme.tutors = await cleanTutors(req.body?.tutors);
  await programme.save();
  await audit(req, "tutors_changed", {
    target: programme.title,
    before: { tutors: before },
    after: { tutors: programme.tutors.map(String) },
  });
  await programme.populate("tutors", "name email");
  return apiResponse(res, 200, "Tutors updated", staffView(programme));
});

/** Only an unused programme can be deleted; anything with learners is archived. */
export const deleteProgramme = asyncHandler(async (req, res) => {
  const programme = req.programme._id;
  if (await OfflineEnrolment.exists({ programme })) {
    throw new ApiError(409, "This programme has learners. Archive it instead of deleting it.");
  }
  if (await OfflineMaterial.exists({ programme, publicId: { $ne: "" } })) {
    throw new ApiError(409, "Delete the uploaded PDFs first");
  }
  await Promise.all([
    OfflineMaterial.deleteMany({ programme }),
    OfflinePaper.deleteMany({ programme }),
    OfflineFeedbackForm.deleteMany({ programme }),
    OfflineAuditLog.deleteMany({ programme }),
  ]);
  await OfflineProgramme.deleteOne({ _id: programme });
  return apiResponse(res, 200, "Programme deleted");
});

export const listTutors = asyncHandler(async (_req, res) => {
  const tutors = await User.find({ role: "tutor" }).select("name email").sort({ name: 1 }).lean();
  return apiResponse(
    res,
    200,
    "Tutors fetched",
    tutors.map(({ _id, name, email }) => ({ _id, name, email })),
  );
});

// ── Learners ───────────────────────────────────────────────────────────────
export const listLearners = asyncHandler(async (req, res) => {
  const enrolments = await OfflineEnrolment.find({ programme: req.programme._id })
    .populate("learner", "name email mobile")
    .sort({ createdAt: 1 })
    .lean();
  const attended = await OfflineAttendance.aggregate([
    { $match: { programme: req.programme._id, status: { $in: ATTENDED } } },
    { $group: { _id: "$learner", count: { $sum: 1 } } },
  ]);
  const daysOf = new Map(attended.map((a) => [String(a._id), a.count]));

  return apiResponse(
    res,
    200,
    "Learners fetched",
    enrolments.map((e) => ({
      ...personOf(e.learner),
      source: e.source,
      status: e.status,
      joinedAt: e.createdAt,
      daysAttended: daysOf.get(String(e.learner?._id)) || 0,
    })),
  );
});

export const addLearnerToProgramme = asyncHandler(async (req, res) => {
  const { user, outcome, password, emailed } = await addLearner(
    req.programme._id,
    cleanLearnerInput(req.body),
    "admin",
  );
  const messages = {
    created: "Account created and learner added",
    enrolled: "Existing learner added",
    already_enrolled: "This learner is already in the programme",
  };
  return apiResponse(res, outcome === "already_enrolled" ? 200 : 201, messages[outcome], {
    learner: personOf(user),
    outcome,
    ...(password ? { credentials: { email: user.email, password }, emailed } : {}),
  });
});

const cellText = (cell) => {
  const { value } = cell;
  if (value === null || value === undefined) return "";
  if (typeof value === "object" && "result" in value) return String(value.result ?? "").trim();
  return String(cell.text ?? "").trim();
};

/** Excel dates and typed dates (day first) → "YYYY-MM-DD". Anything else is left to validation. */
const cellDate = (cell) => {
  const value = cell.value?.result ?? cell.value;
  // ExcelJS gives calendar dates as UTC midnight.
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString().slice(0, 10);
  const text = cellText(cell);
  const dayFirst = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(text);
  return dayFirst
    ? `${dayFirst[3]}-${dayFirst[2].padStart(2, "0")}-${dayFirst[1].padStart(2, "0")}`
    : text;
};

const IMPORT_HEADINGS = ["First name", "Last name", "Date of birth", "Email", "Mobile"];

/** Empty import file. The example is on the second sheet, which is never imported. */
export const downloadImportTemplate = asyncHandler(async (_req, res) => {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Learners", { views: [{ state: "frozen", ySplit: 1 }] });
  sheet.columns = IMPORT_HEADINGS.map((header) => ({ header, width: header === "Email" ? 32 : 20 }));
  sheet.getRow(1).font = { bold: true };
  sheet.getColumn(3).numFmt = "dd/mm/yyyy";
  sheet.getColumn(5).numFmt = "@"; // keeps leading zeros and "+"

  const help = workbook.addWorksheet("Instructions");
  help.getColumn(1).width = 90;
  help.addRows([
    ["Fill in the Learners sheet, one learner per row. Keep the headings in the first row."],
    ["Every column is required."],
    ["Date of birth: DD/MM/YYYY, for example 31/01/1990."],
    ["Mobile: 7 to 15 digits, with the country code if possible, for example +919876543210."],
    [`Import at most ${MAX_IMPORT_ROWS} learners at a time.`],
    ["If an email already has a learner account, that account is added and nothing in it changes."],
  ]);

  res.set({
    "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "Content-Disposition": 'attachment; filename="learner-import-template.xlsx"',
  });
  return res.send(Buffer.from(await workbook.xlsx.writeBuffer()));
});

const readImportRows = async (file) => {
  if (!file) throw new ApiError(400, "Choose an Excel file");
  const isXlsx = /\.xlsx$/i.test(file.originalname || "") && file.buffer.subarray(0, 2).toString() === "PK";
  if (!isXlsx || file.size > 2 * 1024 * 1024) {
    throw new ApiError(400, "Choose an .xlsx file smaller than 2 MB");
  }

  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(file.buffer);
  } catch {
    throw new ApiError(400, "This Excel file could not be read");
  }
  const sheet = workbook.worksheets[0];
  if (!sheet) throw new ApiError(400, "The Excel file is empty");

  const columns = {};
  sheet.getRow(1).eachCell((cell, number) => {
    const heading = cellText(cell).toLowerCase();
    if (!columns.email && /e-?mail/.test(heading)) columns.email = number;
    else if (!columns.mobile && /mobile|phone/.test(heading)) columns.mobile = number;
    else if (!columns.dateOfBirth && /birth|^d\.?\s*o\.?\s*b/.test(heading)) columns.dateOfBirth = number;
    else if (!columns.firstName && /first|given/.test(heading)) columns.firstName = number;
    else if (!columns.lastName && /last|surname|family/.test(heading)) columns.lastName = number;
  });
  if (["firstName", "lastName", "dateOfBirth", "email", "mobile"].some((key) => !columns[key])) {
    throw new ApiError(
      400,
      "The first row must have the headings First name, Last name, Date of birth, Email and Mobile. Download the template for a ready-made file.",
    );
  }

  const rows = [];
  sheet.eachRow((row, number) => {
    if (number === 1) return;
    const input = Object.fromEntries(
      Object.entries(columns).map(([key, column]) => [
        key,
        (key === "dateOfBirth" ? cellDate : cellText)(row.getCell(column)),
      ]),
    );
    if (Object.values(input).some(Boolean)) rows.push({ number, input });
  });
  if (!rows.length) throw new ApiError(400, "The Excel file has no learners");
  if (rows.length > MAX_IMPORT_ROWS) {
    throw new ApiError(400, `Import at most ${MAX_IMPORT_ROWS} learners at a time`);
  }
  return rows;
};

export const importLearners = asyncHandler(async (req, res) => {
  const rows = await readImportRows(req.file);
  const summary = { created: 0, enrolled: 0, already_enrolled: 0 };
  const errors = [];
  const notEmailed = [];
  const seen = new Set();

  const importRow = async ({ number, input }) => {
    try {
      const learner = cleanLearnerInput(input);
      if (seen.has(learner.email)) throw new ApiError(400, "Email repeated in this file");
      seen.add(learner.email);
      const result = await addLearner(req.programme._id, learner, "import");
      summary[result.outcome] += 1;
      if (result.password && !result.emailed) {
        notEmailed.push({ email: learner.email, password: result.password });
      }
    } catch (err) {
      if (!err.isOperational) console.error("Offline Training import row failed:", err.message);
      errors.push({
        row: number,
        email: input.email,
        message: err.isOperational ? err.message : "Could not be added",
      });
    }
  };

  const queue = [...rows];
  await Promise.all(
    Array.from({ length: IMPORT_CONCURRENCY }, async () => {
      while (queue.length) await importRow(queue.shift());
    }),
  );
  errors.sort((a, b) => a.row - b.row);

  await audit(req, "learners_imported", {
    target: `${rows.length} rows`,
    after: { ...summary, errors: errors.length },
  });
  return apiResponse(res, 200, "Import finished", { ...summary, errors, notEmailed });
});

/** Records are kept; the learner only loses access. */
export const removeLearner = asyncHandler(async (req, res) => {
  const learner = cleanId(req.params.learnerId, "learner ID");
  const enrolment = await OfflineEnrolment.findOneAndUpdate(
    { programme: req.programme._id, learner, status: "active" },
    { $set: { status: "removed" } },
  ).populate("learner", "name email");
  if (!enrolment) throw new ApiError(404, "Learner not found in this programme");

  await audit(req, "learner_removed", {
    target: enrolment.learner?.email || learner,
    before: { status: "active" },
    after: { status: "removed" },
  });
  return apiResponse(res, 200, "Learner removed");
});

// ── QR and typed code ──────────────────────────────────────────────────────
const openDay = (req) => {
  const { programme } = req;
  if (programme.status !== "active") {
    throw new ApiError(409, "Make the programme active to take attendance");
  }
  const day = programmeToday(programme);
  if (!day) throw new ApiError(409, "Today is not a training day for this programme");

  const mode = req.query.mode === "out" ? "out" : "in";
  if (mode === "out" && !programme.settings.checkOut) {
    throw new ApiError(409, "Check-out is switched off for this programme");
  }
  return { day, mode };
};

export const getQr = asyncHandler(async (req, res) => {
  const { day, mode } = openDay(req);
  const target = joinUrl(req.programme);
  target.hash = `t=${createQrToken(day, mode)}`;

  return apiResponse(res, 200, "QR code ready", {
    image: await QRCode.toDataURL(target.href, {
      width: 720,
      margin: 2,
      errorCorrectionLevel: "L",
    }),
    url: target.href,
    seconds: QR_SECONDS,
    mode,
    day: { id: day._id, label: formatDay(day) },
    ...(await liveCount(req.programme._id, day._id, mode)),
  });
});

export const getCode = asyncHandler(async (req, res) => {
  const { day, mode } = openDay(req);
  const { code, expiresAt } = currentCode(req.programme, day, mode);
  return apiResponse(res, 200, "Code ready", {
    code,
    seconds: Math.max(1, Math.ceil((expiresAt - Date.now()) / 1000)),
    mode,
  });
});

const liveCount = async (programme, dayId, mode) => {
  const [marked, enrolled] = await Promise.all([
    OfflineAttendance.countDocuments({
      programme,
      dayId,
      status: { $in: ATTENDED },
      ...(mode === "out" ? { checkOutAt: { $ne: null } } : {}),
    }),
    OfflineEnrolment.countDocuments({ programme, status: "active" }),
  ]);
  return { marked, enrolled };
};

/** Polled by the projector page. */
export const getLive = asyncHandler(async (req, res) => {
  const { day, mode } = openDay(req);
  return apiResponse(res, 200, "Live count", await liveCount(req.programme._id, day._id, mode));
});

// ── Audit log ──────────────────────────────────────────────────────────────
export const listAudit = asyncHandler(async (req, res) => {
  const page = cleanNumber(req.query.page ?? 1, "Page", { min: 1, max: 100000, integer: true });
  const pageSize = 25;
  const filter = { programme: req.programme._id };
  const [total, items] = await Promise.all([
    OfflineAuditLog.countDocuments(filter),
    OfflineAuditLog.find(filter)
      .populate("actor", "name")
      .sort({ at: -1, _id: -1 })
      .skip((page - 1) * pageSize)
      .limit(pageSize)
      .lean(),
  ]);
  return apiResponse(res, 200, "Audit log fetched", {
    items,
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  });
});
