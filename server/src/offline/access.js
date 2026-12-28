import asyncHandler from "../utils/asyncHandler.js";
import ApiError from "../utils/ApiError.js";
import { OfflineEnrolment, OfflineProgramme } from "./models.js";
import { cleanId } from "./helpers.js";

export const isAdmin = (user) => ["admin", "super_admin"].includes(user.role);

/** Staff routes: admins reach every programme, tutors only assigned ones. */
export const loadProgramme = asyncHandler(async (req, _res, next) => {
  const programme = await OfflineProgramme.findById(cleanId(req.params.id, "programme ID"));
  if (!programme) throw new ApiError(404, "Programme not found");

  if (!isAdmin(req.user) && !programme.tutors.some((t) => t.equals(req.user._id))) {
    throw new ApiError(403, "You are not assigned to this programme");
  }

  req.programme = programme;
  next();
});

/** Archived programmes are read-only (an admin or tutor can still un-archive). */
export const notArchived = (req, _res, next) =>
  next(
    req.programme.status === "archived"
      ? new ApiError(409, "This programme is archived. Change its status to edit it.")
      : undefined,
  );

/** Learner routes: only the learner's own, active enrolment. */
export const loadEnrolment = asyncHandler(async (req, _res, next) => {
  const programmeId = cleanId(req.params.id, "programme ID");
  const enrolment = await OfflineEnrolment.findOne({
    programme: programmeId,
    learner: req.user._id,
    status: "active",
  });
  const programme = enrolment && (await OfflineProgramme.findById(programmeId));

  if (!programme || programme.status === "draft") {
    throw new ApiError(404, "Programme not found");
  }

  req.enrolment = enrolment;
  req.programme = programme;
  next();
});

export const programmeIsActive = (req, _res, next) =>
  next(
    req.programme.status === "active"
      ? undefined
      : new ApiError(409, "This programme is not active"),
  );
