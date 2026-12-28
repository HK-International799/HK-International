import jwt from "jsonwebtoken";
import User from "../models/User.js";
import asyncHandler from "../utils/asyncHandler.js";
import ApiError from "../utils/ApiError.js";
import apiResponse from "../utils/apiResponse.js";
import { OfflineProgramme } from "./models.js";
import { formatDay, programmeToday } from "./helpers.js";
import { createLearner, cleanLearnerInput, enrol } from "./accounts.js";
import { markAttendance } from "./attendanceService.js";
import { TICKET_SECONDS, createTicket, matchCode, readQrToken, readTicket } from "./tokens.js";

const findByJoinCode = async (joinCode) => {
  const code = typeof joinCode === "string" ? joinCode.trim().toUpperCase() : "";
  const programme = /^[A-Z0-9]{8}$/.test(code)
    ? await OfflineProgramme.findOne({ joinCode: code })
    : null;

  if (!programme || programme.status === "draft") {
    throw new ApiError(404, "This training link is not valid");
  }
  return programme;
};

const requireActive = (programme) => {
  if (programme.status !== "active") {
    throw new ApiError(409, "This programme is not open for joining");
  }
};

const basicInfo = (programme) => {
  const today = programmeToday(programme);
  return {
    id: programme._id,
    joinCode: programme.joinCode,
    title: programme.title,
    venue: programme.venue,
    client: programme.client,
    status: programme.status,
    days: programme.days.length,
    today: today ? formatDay(today) : "",
  };
};

// ── Scan (public) ──────────────────────────────────────────────────────────
// { joinCode, token } → programme info + 15-minute ticket
// { joinCode }        → programme info only (plain join link)
export const scan = asyncHandler(async (req, res) => {
  const { joinCode, token } = req.body || {};
  const programme = await findByJoinCode(joinCode);

  if (token === undefined || token === null) {
    return apiResponse(res, 200, "Programme found", { programme: basicInfo(programme) });
  }

  requireActive(programme);
  const claim = readQrToken(token);
  if (!programme.days.id(claim.d)) {
    throw new ApiError(400, "Invalid QR code");
  }

  return apiResponse(res, 200, "QR code accepted", {
    programme: basicInfo(programme),
    ticket: createTicket(programme, claim),
    ticketExpiresAt: new Date(Date.now() + TICKET_SECONDS * 1000),
    mode: claim.m,
  });
});

// ── Join (public) ──────────────────────────────────────────────────────────
// Creates a learner account only. Enrolment happens in /claim, once logged in.
export const join = asyncHandler(async (req, res) => {
  const programme = await findByJoinCode(req.body?.joinCode);
  requireActive(programme);

  const input = cleanLearnerInput(req.body);
  const account = await createLearner(input, "self");
  if (!account) {
    throw new ApiError(409, "This email already has an account. Please log in to continue.", {
      loginRequired: true,
    });
  }

  const { user, emailed } = account;
  const token = jwt.sign(
    { id: user._id, role: user.role, email: user.email },
    process.env.JWT_SECRET,
    { expiresIn: "7d" },
  );
  await User.updateOne({ _id: user._id }, { $set: { lastLoginAt: new Date() } });

  return apiResponse(
    res,
    201,
    emailed
      ? "Account created. Your password has been emailed to you."
      : "Account created. If no email arrives, use Forgot Password to set your password.",
    { token, emailed },
  );
});

// ── Claim (logged-in learner) ──────────────────────────────────────────────
// { ticket }          → enrol + attendance
// { joinCode, code }  → enrol + attendance with the typed code
// { joinCode }        → enrol only (study access, never attendance)
export const claim = asyncHandler(async (req, res) => {
  const { ticket, joinCode, code } = req.body || {};
  let programme;
  let mark = null;

  if (ticket !== undefined) {
    const data = readTicket(ticket);
    programme = await OfflineProgramme.findById(data.p);
    if (!programme) throw new ApiError(404, "Programme not found");
    mark = { dayId: data.d, mode: data.m, method: "qr", at: new Date(data.at) };
  } else {
    programme = await findByJoinCode(joinCode);
    if (code !== undefined) {
      const today = programmeToday(programme);
      if (!today) throw new ApiError(409, "There is no training day today");
      const mode = matchCode(programme, today, typeof code === "string" ? code.trim() : code);
      if (!mode) {
        throw new ApiError(400, "That code is wrong or has changed. Enter the code on the screen now.");
      }
      mark = { dayId: today._id, mode, method: "code", at: new Date() };
    }
  }
  requireActive(programme);

  const { enrolment, created } = await enrol(
    programme._id,
    req.user._id,
    mark ? "qr" : "link",
  );
  if (enrolment.status === "removed") {
    throw new ApiError(403, "You were removed from this programme. Please speak to your tutor.");
  }

  if (!mark) {
    return apiResponse(res, 200, created ? "You have joined the programme" : "You have already joined", {
      programme: basicInfo(programme),
      attendance: null,
    });
  }

  const result = await markAttendance({ programme, learnerId: req.user._id, ...mark });
  return apiResponse(res, 200, result.message, {
    programme: basicInfo(programme),
    attendance: {
      isNew: result.isNew,
      mode: mark.mode,
      status: result.record.status,
      checkInAt: result.record.checkInAt,
      checkOutAt: result.record.checkOutAt,
    },
  });
});
