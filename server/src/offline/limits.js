import rateLimit from "express-rate-limit";

// A whole class shares one public IP, so limits before login are generous per IP
// and limits after login are per user. These only slow down abuse: nothing in
// this module relies on them (or on any other in-memory state) to be correct.
const build = (windowMs, limit, message, keyGenerator) =>
  rateLimit({
    windowMs,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    ...(keyGenerator ? { keyGenerator } : {}),
    message: { success: false, message },
  });

const MINUTE = 60 * 1000;
const byUser = (req) => String(req.user._id);

export const floodLimiter = build(
  MINUTE,
  4000,
  "High classroom traffic. Please try again in one minute.",
);
export const scanLimiter = build(
  15 * MINUTE,
  1500,
  "Too many scans from this network. Please try again in a few minutes.",
);
export const joinLimiter = build(
  15 * MINUTE,
  300,
  "Too many registrations from this network. Please try again in a few minutes.",
);
export const userLimiter = build(
  MINUTE,
  240,
  "Please wait a minute before making more requests.",
  byUser,
);
export const claimLimiter = build(
  MINUTE,
  15,
  "Too many tries. Please wait a minute and try again.",
  byUser,
);
