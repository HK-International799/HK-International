


// import multer from "multer";

// // ── Memory storage ─────────────────────────────
// const storage = multer.memoryStorage();

// // ── File filter ─────────────────────────────
// const fileFilter = (req, file, cb) => {
//   const allowedTypes = [
//     "application/pdf",
//     "application/msword",
//     "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
//     "application/vnd.ms-powerpoint",
//     "application/vnd.openxmlformats-officedocument.presentationml.presentation",
//     "text/csv",
//   ];

//   if (allowedTypes.includes(file.mimetype)) {
//     cb(null, true);
//   } else {
//     cb(new Error("Only PDF, DOC, DOCX, PPT, PPTX, CSV files are allowed"), false);
//   }
// };

// // ── Large file upload (Cloudinary) ─────────────────────────────
// const upload = multer({
//   storage,
//   fileFilter,
//   limits: {
//     fileSize: 100 * 1024 * 1024, // 100MB
//   },
// });

// // ── Small CSV upload ─────────────────────────────
// const uploadMemory = multer({
//   storage,
//   limits: {
//     fileSize: 5 * 1024 * 1024,
//   },
// });

// // ── Registration KYC documents (images + PDF) ─────────────────────────────
// // Additive: separate multer instance, does not touch the existing
// // `upload` / `uploadMemory` exports or their filters/limits.
// const registrationDocFileFilter = (req, file, cb) => {
//   const allowedTypes = [
//     "image/jpeg",
//     "image/jpg",
//     "image/png",
//     "image/webp",
//     "application/pdf",
//   ];

//   if (allowedTypes.includes(file.mimetype)) {
//     cb(null, true);
//   } else {
//     cb(new Error("Only JPG, PNG, WEBP, and PDF files are allowed"), false);
//   }
// };

// const uploadRegistrationDocs = multer({
//   storage,
//   fileFilter: registrationDocFileFilter,
//   limits: {
//     fileSize: 5 * 1024 * 1024, // 5MB, per spec
//   },
// });

// // ── Admin-managed assessment submissions (PDF only) ──────────────────────
// // Additive: separate instance so the existing `upload` filter/limit used by
// // learner submissions is untouched. Learners submit assessment files as PDF
// // (student UI + resubmit service), so the admin path accepts exactly the
// // same format. The service additionally verifies the PDF signature bytes.
// const ADMIN_SUBMISSION_MAX_MB = Number(process.env.ADMIN_SUBMISSION_MAX_MB) || 10;

// const adminSubmissionFileFilter = (req, file, cb) => {
//   const isPdfMime = file.mimetype === "application/pdf";
//   const isPdfExt = /\.pdf$/i.test(file.originalname || "");
//   if (isPdfMime && isPdfExt) {
//     cb(null, true);
//   } else {
//     cb(new Error("Only PDF files are accepted for assessment submissions"), false);
//   }
// };

// const uploadAdminSubmission = multer({
//   storage,
//   fileFilter: adminSubmissionFileFilter,
//   limits: {
//     fileSize: ADMIN_SUBMISSION_MAX_MB * 1024 * 1024,
//     files: 1,
//   },
// });

// export default upload;
// export {
//   uploadMemory,
//   uploadRegistrationDocs,
//   uploadAdminSubmission,
//   ADMIN_SUBMISSION_MAX_MB,
// };








import multer from "multer";
import {
  PAPER_MAX_FILE_MB,
  PAPER_MAX_FILES_PER_SLOT,
} from "../config/paperAssignmentConfig.js";

// ── Memory storage ─────────────────────────────
const storage = multer.memoryStorage();

// ── File filter ─────────────────────────────
const fileFilter = (req, file, cb) => {
  const allowedTypes = [
    "application/pdf",
    "application/msword",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/vnd.ms-powerpoint",
    "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    "text/csv",
  ];

  if (allowedTypes.includes(file.mimetype)) {
    cb(null, true);
  } else {
    cb(new Error("Only PDF, DOC, DOCX, PPT, PPTX, CSV files are allowed"), false);
  }
};

// ── Large file upload (Cloudinary) ─────────────────────────────
const upload = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: 100 * 1024 * 1024, // 100MB
  },
});

// ── Small CSV upload ─────────────────────────────
const uploadMemory = multer({
  storage,
  limits: {
    fileSize: 5 * 1024 * 1024,
  },
});

// ── Registration KYC documents (images + PDF) ─────────────────────────────
// Additive: separate multer instance, does not touch the existing
// `upload` / `uploadMemory` exports or their filters/limits.
const registrationDocFileFilter = (req, file, cb) => {
  const allowedTypes = [
    "image/jpeg",
    "image/jpg",
    "image/png",
    "image/webp",
    "application/pdf",
  ];

  if (allowedTypes.includes(file.mimetype)) {
    cb(null, true);
  } else {
    cb(new Error("Only JPG, PNG, WEBP, and PDF files are allowed"), false);
  }
};

const uploadRegistrationDocs = multer({
  storage,
  fileFilter: registrationDocFileFilter,
  limits: {
    fileSize: 5 * 1024 * 1024, // 5MB, per spec
  },
});

// ── Admin-managed assessment submissions (PDF only) ──────────────────────
// Additive: separate instance so the existing `upload` filter/limit used by
// learner submissions is untouched. Learners submit assessment files as PDF
// (student UI + resubmit service), so the admin path accepts exactly the
// same format. The service additionally verifies the PDF signature bytes.
const ADMIN_SUBMISSION_MAX_MB = Number(process.env.ADMIN_SUBMISSION_MAX_MB) || 10;

const adminSubmissionFileFilter = (req, file, cb) => {
  const isPdfMime = file.mimetype === "application/pdf";
  const isPdfExt = /\.pdf$/i.test(file.originalname || "");
  if (isPdfMime && isPdfExt) {
    cb(null, true);
  } else {
    cb(new Error("Only PDF files are accepted for assessment submissions"), false);
  }
};

const uploadAdminSubmission = multer({
  storage,
  fileFilter: adminSubmissionFileFilter,
  limits: {
    fileSize: ADMIN_SUBMISSION_MAX_MB * 1024 * 1024,
    files: 1,
  },
});

// ── Assessment / assignment paper variants (PDF only, multiple) ──────────
// Additive: separate instance. Field name "files" (multi). Both the MIME
// type and the extension must say PDF; paperAssignmentService additionally
// checks the %PDF- signature bytes before anything is stored.
const paperFileFilter = (req, file, cb) => {
  const isPdfMime = file.mimetype === "application/pdf";
  const isPdfExt = /\.pdf$/i.test(file.originalname || "");
  if (isPdfMime && isPdfExt) {
    cb(null, true);
  } else {
    cb(
      new Error(`Only PDF files are allowed ("${file.originalname || "file"}" is not a PDF)`),
      false,
    );
  }
};

const uploadPaperFiles = multer({
  storage,
  fileFilter: paperFileFilter,
  limits: {
    fileSize: PAPER_MAX_FILE_MB * 1024 * 1024,
    files: PAPER_MAX_FILES_PER_SLOT,
  },
});

export default upload;
export {
  uploadMemory,
  uploadRegistrationDocs,
  uploadAdminSubmission,
  ADMIN_SUBMISSION_MAX_MB,
  uploadPaperFiles,
};