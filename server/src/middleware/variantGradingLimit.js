import rateLimit from "express-rate-limit";
export default rateLimit({ windowMs: 60 * 1000, limit: 6, standardHeaders: true, legacyHeaders: false, message: { success: false, message: "AI request limit reached; retry in a minute" } });
