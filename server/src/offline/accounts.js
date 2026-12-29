import crypto from "crypto";
import bcrypt from "bcryptjs";
import User from "../models/User.js";
import ApiError from "../utils/ApiError.js";
import emailService from "../services/emailService.js";
import { OfflineEnrolment } from "./models.js";
import { cleanDateOfBirth, cleanEmail, cleanMobile, cleanText, isDuplicateKey } from "./helpers.js";

const EMAIL_MAX_WAIT_MS = 8000;

export const cleanLearnerInput = (body) => ({
  firstName: cleanText(body?.firstName, "First name", { max: 50 }),
  lastName: cleanText(body?.lastName, "Last name", { max: 50 }),
  dateOfBirth: cleanDateOfBirth(body?.dateOfBirth),
  email: cleanEmail(body?.email),
  mobile: cleanMobile(body?.mobile),
});

/** Waits a limited time, so a serverless host does not freeze mid-send. */
const sendPassword = async (email, password) => {
  let timer;
  try {
    return await Promise.race([
      emailService.sendWelcomeEmail(email, password).then(() => true),
      new Promise((resolve) => {
        timer = setTimeout(() => resolve(false), EMAIL_MAX_WAIT_MS);
      }),
    ]);
  } catch (err) {
    console.warn("Offline Training welcome email failed:", err.message);
    return false;
  } finally {
    clearTimeout(timer);
  }
};

/**
 * Creates a student account with an emailed password (same flow as the existing
 * registration). Returns null when the email is already in use: an existing
 * account is never changed.
 */
export const createLearner = async (
  { firstName, lastName, dateOfBirth, email, mobile },
  registeredVia,
) => {
  if (await User.exists({ email })) return null;

  const password = crypto.randomBytes(6).toString("hex");
  const passwordHash = await bcrypt.hash(password, 10);

  let user;
  try {
    user = await User.create({
      name: `${firstName} ${lastName}`,
      firstName,
      lastName,
      dateOfBirth,
      email,
      mobile,
      passwordHash,
      role: "student",
      isFirstLogin: true,
      registeredVia,
    });
  } catch (err) {
    if (isDuplicateKey(err)) return null; // registered at the same moment
    throw err;
  }

  const emailed = await sendPassword(email, password);
  return { user, password, emailed };
};

/** Safe to repeat. Returns { enrolment, created }. */
export const enrol = async (programmeId, learnerId, source) => {
  const key = { programme: programmeId, learner: learnerId };

  let created = false;
  try {
    const result = await OfflineEnrolment.updateOne(
      key,
      { $setOnInsert: { source, status: "active" } },
      { upsert: true },
    );
    created = result.upsertedCount > 0;
  } catch (err) {
    if (!isDuplicateKey(err)) throw err;
  }

  return { enrolment: await OfflineEnrolment.findOne(key), created };
};

/** Staff add or import: creates the account when needed and re-activates. */
export const addLearner = async (programmeId, input, source) => {
  const account = await createLearner(input, "admin");
  const user = account?.user || (await User.findOne({ email: input.email }));

  if (!user) throw new ApiError(409, "Please try again");
  if (user.role !== "student") {
    throw new ApiError(409, `${input.email} belongs to a staff account, not a learner`);
  }

  const { enrolment, created } = await enrol(programmeId, user._id, source);
  const restored = enrolment.status === "removed";
  if (restored) {
    await OfflineEnrolment.updateOne({ _id: enrolment._id }, { $set: { status: "active" } });
  }

  return {
    user,
    outcome: account ? "created" : created || restored ? "enrolled" : "already_enrolled",
    // Shown once to staff, as the existing "Add user" screen does.
    password: account?.password,
    emailed: account?.emailed,
  };
};
