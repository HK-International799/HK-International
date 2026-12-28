import crypto from "crypto";
import jwt from "jsonwebtoken";
import ApiError from "../utils/ApiError.js";

// Each token type has its own audience, so a QR token can never be used as a
// ticket, and neither can be used as a login token (they carry no user id).
const QR_AUDIENCE = "offline-qr";
const TICKET_AUDIENCE = "offline-ticket";

export const QR_SECONDS = 60;
export const TICKET_SECONDS = 15 * 60;
const CODE_SECONDS = 60;

const sign = (payload, audience, expiresIn, options = {}) =>
  jwt.sign(payload, process.env.JWT_SECRET, { audience, expiresIn, ...options });

const verify = (token, audience, expiredMessage) => {
  if (typeof token !== "string" || token.length > 2000) {
    throw new ApiError(400, "Invalid QR code");
  }
  try {
    return jwt.verify(token, process.env.JWT_SECRET, { audience, algorithms: ["HS256"] });
  } catch (err) {
    if (err.name === "TokenExpiredError") throw new ApiError(410, expiredMessage);
    throw new ApiError(400, "Invalid QR code");
  }
};

/**
 * mode: "in" (check-in) or "out" (check-out). Kept as short as possible, because
 * a smaller QR code scans better from the back of a room. The day id belongs to
 * exactly one programme, so it also identifies the programme.
 */
export const createQrToken = (day, mode) =>
  sign({ d: String(day._id), m: mode }, QR_AUDIENCE, QR_SECONDS, { noTimestamp: true });

export const readQrToken = (token) =>
  verify(token, QR_AUDIENCE, "This QR code has expired. Scan the one on the screen now.");

export const createTicket = (programme, { d, m }) =>
  sign({ p: String(programme._id), d, m, at: Date.now() }, TICKET_AUDIENCE, TICKET_SECONDS);

export const readTicket = (ticket) =>
  verify(ticket, TICKET_AUDIENCE, "Your scan has expired. Please scan the QR code again.");

// ── Typed code ─────────────────────────────────────────────────────────────
// Derived from the time and JWT_SECRET, so nothing is stored in memory and every
// server instance agrees. A code works for its own minute and the next one.
const codeFor = (programme, day, mode, step) => {
  const digest = crypto
    .createHmac("sha256", process.env.JWT_SECRET)
    .update(`offline-code|${programme._id}|${day._id}|${mode}|${step}`)
    .digest();
  return String(digest.readUInt32BE(0) % 1000000).padStart(6, "0");
};

const currentStep = () => Math.floor(Date.now() / 1000 / CODE_SECONDS);

export const currentCode = (programme, day, mode) => {
  const step = currentStep();
  return {
    code: codeFor(programme, day, mode, step),
    expiresAt: new Date((step + 1) * CODE_SECONDS * 1000),
  };
};

/** Returns "in", "out" or null. */
export const matchCode = (programme, day, code) => {
  if (typeof code !== "string" || !/^\d{6}$/.test(code)) return null;
  const step = currentStep();
  for (const mode of ["in", "out"]) {
    for (const s of [step, step - 1]) {
      const expected = Buffer.from(codeFor(programme, day, mode, s));
      if (crypto.timingSafeEqual(expected, Buffer.from(code))) return mode;
    }
  }
  return null;
};
