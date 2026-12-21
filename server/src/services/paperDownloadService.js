// import cloudinary from "../config/cloudinary.js";
// import Assignment from "../models/Assignment.js";
// import ApiError from "../utils/ApiError.js";
// import { getMyPaperService } from "./paperAssignmentService.js";

// /**
//  * Learner paper download, served THROUGH the API.
//  *
//  * Why: the browser used to fetch the Cloudinary URL directly and save whatever
//  * came back. When Cloudinary answers with an error (401 / 404, empty body and
//  * an `x-cld-error` header) the learner ended up with a 0 KB "PDF". Here the
//  * server authorises the learner (published, enrolled, THEIR assigned variant
//  * only), fetches the bytes itself, verifies they really are a PDF and only
//  * then sends them. Several Cloudinary delivery routes are tried in order.
//  */

// const FETCH_TIMEOUT_MS = 20000;
// const MAX_BYTES = 25 * 1024 * 1024;

// // Pulls "assignments/papers/abc.pdf" out of a Cloudinary raw delivery URL.
// const publicIdFromUrl = (url) => {
//   try {
//     const m = new URL(url).pathname.match(/\/(?:raw|image)\/upload\/(?:v\d+\/)?(.+)$/);
//     return m ? decodeURIComponent(m[1]) : null;
//   } catch {
//     return null;
//   }
// };

// const isCloudinaryHttps = (url) => {
//   try {
//     const u = new URL(url);
//     return u.protocol === "https:" && u.hostname === "res.cloudinary.com";
//   } catch {
//     return false;
//   }
// };

// // Returns a Buffer only when the response is OK, non-empty and a real PDF.
// const fetchPdf = async (label, url, attempts) => {
//   try {
//     const res = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
//     if (!res.ok) {
//       attempts.push(`${label}: HTTP ${res.status} ${res.headers.get("x-cld-error") || ""}`.trim());
//       return null;
//     }
//     const declared = Number(res.headers.get("content-length"));
//     if (declared > MAX_BYTES) {
//       attempts.push(`${label}: file too large`);
//       return null;
//     }
//     const buffer = Buffer.from(await res.arrayBuffer());
//     if (!buffer.length) {
//       attempts.push(`${label}: empty body`);
//       return null;
//     }
//     if (buffer.length > MAX_BYTES) {
//       attempts.push(`${label}: file too large`);
//       return null;
//     }
//     if (buffer.subarray(0, 5).toString() !== "%PDF-") {
//       attempts.push(`${label}: not a PDF`);
//       return null;
//     }
//     return buffer;
//   } catch (err) {
//     attempts.push(`${label}: ${err?.message || "request failed"}`);
//     return null;
//   }
// };

// /**
//  * @returns {Promise<{ buffer: Buffer, filename: string }>}
//  */
// export const getMyPaperFileService = async (assignmentId, user) => {
//   // Same authorisation + "which variant is mine" logic as GET /my/:assignmentId.
//   const info = await getMyPaperService(assignmentId, user);
//   if (info.status !== "assigned" || !info.file?.url) {
//     throw new ApiError(404, "Your paper is not available yet");
//   }

//   const { fileId, url, filename } = info.file;

//   // public_id is stored on the variant; fall back to parsing the URL.
//   let publicId = null;
//   const slot = await Assignment.findById(assignmentId).select("files._id files.public_id").lean();
//   const stored = (slot?.files || []).find((f) => String(f._id) === String(fileId));
//   publicId = stored?.public_id || publicIdFromUrl(url);

//   const attempts = [];
//   let buffer = null;

//   // 1) The stored delivery URL.
//   if (isCloudinaryHttps(url)) {
//     buffer = await fetchPdf("stored-url", url, attempts);
//   } else {
//     attempts.push("stored-url: unsupported storage host");
//   }

//   // 2) Signed delivery URL.
//   if (!buffer && publicId) {
//     try {
//       const signed = cloudinary.url(publicId, {
//         resource_type: "raw",
//         type: "upload",
//         sign_url: true,
//         secure: true,
//       });
//       buffer = await fetchPdf("signed-url", signed, attempts);
//     } catch (err) {
//       attempts.push(`signed-url: ${err?.message}`);
//     }
//   }

//   // 3) Authenticated Admin-API download (works even if public delivery is restricted).
//   if (!buffer && publicId) {
//     try {
//       const apiUrl = cloudinary.utils.private_download_url(publicId, undefined, {
//         resource_type: "raw",
//         type: "upload",
//         expires_at: Math.floor(Date.now() / 1000) + 300,
//       });
//       buffer = await fetchPdf("api-download", apiUrl, attempts);
//     } catch (err) {
//       attempts.push(`api-download: ${err?.message}`);
//     }
//   }

//   if (!buffer) {
//     console.error(
//       `[papers] download failed assignment=${assignmentId} file=${fileId} publicId=${publicId} -> ${attempts.join(" | ")}`,
//     );
//     throw new ApiError(502, "Your paper could not be retrieved from storage. Please contact your tutor.");
//   }

//   return { buffer, filename: filename || "paper.pdf" };
// };

// export default { getMyPaperFileService };





import {identify,managed,settings} from "../iosh/config.js";
import {prepare} from "../iosh/documents.js";
import Registration from "../models/Registration.js";
import cloudinary from "../config/cloudinary.js";
import Assignment from "../models/Assignment.js";
import ApiError from "../utils/ApiError.js";
import { getMyPaperService } from "./paperAssignmentService.js";

/**
 * Learner paper download, served THROUGH the API.
 *
 * Why: the browser used to fetch the Cloudinary URL directly and save whatever
 * came back. When Cloudinary answers with an error (401 / 404, empty body and
 * an `x-cld-error` header) the learner ended up with a 0 KB "PDF". Here the
 * server authorises the learner (published, enrolled, THEIR assigned variant
 * only), fetches the bytes itself, verifies they really are a PDF and only
 * then sends them. Several Cloudinary delivery routes are tried in order.
 */

const FETCH_TIMEOUT_MS = 20000;
const MAX_BYTES = 25 * 1024 * 1024;

// Pulls "assignments/papers/abc.pdf" out of a Cloudinary raw delivery URL.
const publicIdFromUrl = (url) => {
  try {
    const m = new URL(url).pathname.match(/\/(?:raw|image)\/upload\/(?:v\d+\/)?(.+)$/);
    return m ? decodeURIComponent(m[1]) : null;
  } catch {
    return null;
  }
};

const isCloudinaryHttps = (url) => {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && u.hostname === "res.cloudinary.com";
  } catch {
    return false;
  }
};

// Returns a Buffer only when the response is OK, non-empty and a real PDF.
const fetchPdf = async (label, url, attempts) => {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    if (!res.ok) {
      attempts.push(`${label}: HTTP ${res.status} ${res.headers.get("x-cld-error") || ""}`.trim());
      return null;
    }
    const declared = Number(res.headers.get("content-length"));
    if (declared > MAX_BYTES) {
      attempts.push(`${label}: file too large`);
      return null;
    }
    const buffer = Buffer.from(await res.arrayBuffer());
    if (!buffer.length) {
      attempts.push(`${label}: empty body`);
      return null;
    }
    if (buffer.length > MAX_BYTES) {
      attempts.push(`${label}: file too large`);
      return null;
    }
    if (buffer.subarray(0, 5).toString() !== "%PDF-") {
      attempts.push(`${label}: not a PDF`);
      return null;
    }
    return buffer;
  } catch (err) {
    attempts.push(`${label}: ${err?.message || "request failed"}`);
    return null;
  }
};

/**
 * @returns {Promise<{ buffer: Buffer, filename: string }>}
 */
export const getMyPaperFileService = async (assignmentId, user) => {
  // Same authorisation + "which variant is mine" logic as GET /my/:assignmentId.
  const info = await getMyPaperService(assignmentId, user);
  if (info.status !== "assigned" || !info.file?.url) {
    throw new ApiError(404, "Your paper is not available yet");
  }

  const { fileId, url, filename } = info.file;
  if(managed(assignmentId)){
    const p=identify(assignmentId,fileId);
    if(!await Registration.exists({student:user._id,course:settings().course,status:{$in:["approved","completed"]}}))throw new ApiError(403,"No eligible IOSH registration");
    return {buffer:await prepare(p,user.name),filename};
  }

  // public_id is stored on the variant; fall back to parsing the URL.
  let publicId = null;
  const slot = await Assignment.findById(assignmentId).select("files._id files.public_id").lean();
  const stored = (slot?.files || []).find((f) => String(f._id) === String(fileId));
  publicId = stored?.public_id || publicIdFromUrl(url);

  const attempts = [];
  let buffer = null;

  // 1) The stored delivery URL.
  if (isCloudinaryHttps(url)) {
    buffer = await fetchPdf("stored-url", url, attempts);
  } else {
    attempts.push("stored-url: unsupported storage host");
  }

  // 2) Signed delivery URL.
  if (!buffer && publicId) {
    try {
      const signed = cloudinary.url(publicId, {
        resource_type: "raw",
        type: "upload",
        sign_url: true,
        secure: true,
      });
      buffer = await fetchPdf("signed-url", signed, attempts);
    } catch (err) {
      attempts.push(`signed-url: ${err?.message}`);
    }
  }

  // 3) Authenticated Admin-API download (works even if public delivery is restricted).
  if (!buffer && publicId) {
    try {
      const apiUrl = cloudinary.utils.private_download_url(publicId, undefined, {
        resource_type: "raw",
        type: "upload",
        expires_at: Math.floor(Date.now() / 1000) + 300,
      });
      buffer = await fetchPdf("api-download", apiUrl, attempts);
    } catch (err) {
      attempts.push(`api-download: ${err?.message}`);
    }
  }

  if (!buffer) {
    console.error(
      `[papers] download failed assignment=${assignmentId} file=${fileId} publicId=${publicId} -> ${attempts.join(" | ")}`,
    );
    throw new ApiError(502, "Your paper could not be retrieved from storage. Please contact your tutor.");
  }

  return { buffer, filename: filename || "paper.pdf" };
};

export default { getMyPaperFileService };