// import crypto from "crypto";
// import cloudinary from "../config/cloudinary.js";
// import asyncHandler from "../utils/asyncHandler.js";
// import ApiError from "../utils/ApiError.js";
// import apiResponse from "../utils/apiResponse.js";
// import { deletePdfFromCloudinary } from "../utils/cloudinaryPdf.js";
// import { MATERIAL_TYPES, OfflineMaterial } from "./models.js";
// import { cleanEnum, cleanId, cleanText, cleanUrl } from "./helpers.js";

// export const PDF_MAX_MB = Number(process.env.OFFLINE_PDF_MAX_MB) || 10;

// const folderOf = (programme) => `offline/${programme._id}`;

// const cleanDayId = (value, programme) => {
//   if (value === undefined || value === null || value === "") return null;
//   const day = programme.days.id(cleanId(value, "day ID"));
//   if (!day) throw new ApiError(400, "Training day not found");
//   return day._id;
// };

// export const listMaterials = asyncHandler(async (req, res) => {
//   const materials = await OfflineMaterial.find({ programme: req.programme._id })
//     .select("-publicId")
//     .sort({ order: 1, _id: 1 })
//     .lean();
//   return apiResponse(res, 200, "Materials fetched", { materials, pdfMaxMb: PDF_MAX_MB });
// });

// /**
//  * PDFs go straight from the browser to Cloudinary with this one-time signature,
//  * because the server host rejects large request bodies. The file is checked in
//  * createMaterial before it can be used.
//  */
// export const signUpload = asyncHandler(async (req, res) => {
//   const { cloud_name: cloudName, api_key: apiKey, api_secret: apiSecret } = cloudinary.config();
//   if (!cloudName || !apiKey || !apiSecret) {
//     throw new ApiError(503, "File storage is not configured");
//   }

//   const params = {
//     overwrite: "false",
//     public_id: `${folderOf(req.programme)}/${crypto.randomBytes(16).toString("hex")}.pdf`,
//     timestamp: Math.floor(Date.now() / 1000),
//   };
//   return apiResponse(res, 200, "Upload ready", {
//     uploadUrl: cloudinary.utils.api_url("upload", { resource_type: "raw" }),
//     fields: {
//       ...params,
//       api_key: apiKey,
//       signature: cloudinary.utils.api_sign_request(params, apiSecret),
//     },
//     maxMb: PDF_MAX_MB,
//   });
// });

// /** Confirms that an uploaded file is a real PDF within the size limit. */
// const verifyUpload = async (programme, value) => {
//   const publicId = cleanText(value, "Uploaded file", { max: 200 });
//   const expected = new RegExp(`^${folderOf(programme)}/[a-f0-9]{32}\\.pdf$`);
//   if (!expected.test(publicId)) throw new ApiError(400, "Invalid uploaded file");
//   if (await OfflineMaterial.exists({ publicId })) {
//     throw new ApiError(409, "This file is already in the materials");
//   }

//   let file;
//   try {
//     file = await cloudinary.api.resource(publicId, { resource_type: "raw" });
//   } catch (err) {
//     const code = err?.error?.http_code || err?.http_code;
//     if (code === 404) {
//       throw new ApiError(400, "The uploaded file was not found. Please upload it again.");
//     }
//     console.error("Offline Training upload check failed:", err?.error?.message || err?.message);
//     throw new ApiError(502, "The uploaded file could not be checked. Please try again.");
//   }

//   let problem = "";
//   if (file.bytes > PDF_MAX_MB * 1024 * 1024) {
//     problem = `The PDF must be smaller than ${PDF_MAX_MB} MB`;
//   } else {
//     const response = await fetch(file.secure_url, {
//       headers: { Range: "bytes=0-1023" },
//       signal: AbortSignal.timeout(15000),
//     }).catch(() => null);
//     if (!response?.ok) throw new ApiError(502, "The uploaded file could not be checked. Please try again.");
//     const reader = response.body.getReader();
//     const { value: chunk } = await reader.read();
//     await reader.cancel().catch(() => {});
//     if (!Buffer.from(chunk || []).subarray(0, 1024).includes("%PDF-")) {
//       problem = "Only PDF files are allowed";
//     }
//   }
//   if (problem) {
//     await deletePdfFromCloudinary(publicId);
//     throw new ApiError(400, problem);
//   }
//   return { publicId, url: file.secure_url };
// };

// export const createMaterial = asyncHandler(async (req, res) => {
//   const body = req.body || {};
//   const type = cleanEnum(body.type, "Type", MATERIAL_TYPES);
//   const title = cleanText(body.title, "Title", { max: 200 });
//   const dayId = cleanDayId(body.dayId, req.programme);
//   const file =
//     type === "pdf" && body.publicId
//       ? await verifyUpload(req.programme, body.publicId)
//       : { url: cleanUrl(body.url), publicId: "" };

//   const last = await OfflineMaterial.findOne({ programme: req.programme._id })
//     .sort({ order: -1 })
//     .select("order")
//     .lean();
//   const material = await OfflineMaterial.create({
//     programme: req.programme._id,
//     dayId,
//     title,
//     type,
//     ...file,
//     order: (last?.order ?? -1) + 1,
//     visible: body.visible !== false,
//   });
//   return apiResponse(res, 201, "Material added", material);
// });

// const findMaterial = async (req) => {
//   const material = await OfflineMaterial.findOne({
//     _id: cleanId(req.params.materialId, "material ID"),
//     programme: req.programme._id,
//   });
//   if (!material) throw new ApiError(404, "Material not found");
//   return material;
// };

// export const updateMaterial = asyncHandler(async (req, res) => {
//   const material = await findMaterial(req);
//   const body = req.body || {};
//   if (body.title !== undefined) material.title = cleanText(body.title, "Title", { max: 200 });
//   if (body.dayId !== undefined) material.dayId = cleanDayId(body.dayId, req.programme);
//   if (body.visible !== undefined) material.visible = body.visible === true;
//   if (body.url !== undefined && !material.publicId) material.url = cleanUrl(body.url);
//   await material.save();
//   return apiResponse(res, 200, "Material updated", material);
// });

// export const reorderMaterials = asyncHandler(async (req, res) => {
//   const { ids } = req.body || {};
//   if (!Array.isArray(ids) || ids.length > 500) throw new ApiError(400, "Invalid order");
//   await Promise.all(
//     ids.map((id, order) =>
//       OfflineMaterial.updateOne(
//         { _id: cleanId(id, "material ID"), programme: req.programme._id },
//         { $set: { order } },
//       ),
//     ),
//   );
//   return apiResponse(res, 200, "Order saved");
// });

// export const deleteMaterial = asyncHandler(async (req, res) => {
//   const material = await findMaterial(req);
//   await material.deleteOne();
//   await deletePdfFromCloudinary(material.publicId);
//   return apiResponse(res, 200, "Material deleted");
// });




import crypto from "crypto";
import cloudinary from "../config/cloudinary.js";
import asyncHandler from "../utils/asyncHandler.js";
import ApiError from "../utils/ApiError.js";
import apiResponse from "../utils/apiResponse.js";
import { deletePdfFromCloudinary } from "../utils/cloudinaryPdf.js";
import { MATERIAL_TYPES, OfflineMaterial } from "./models.js";
import { cleanEnum, cleanId, cleanText, cleanUrl } from "./helpers.js";

export const PDF_MAX_MB = Number(process.env.OFFLINE_PDF_MAX_MB) || 10;

const folderOf = (programme) => `offline/${programme._id}`;

const cleanDayId = (value, programme) => {
  if (value === undefined || value === null || value === "") return null;
  const day = programme.days.id(cleanId(value, "day ID"));
  if (!day) throw new ApiError(400, "Training day not found");
  return day._id;
};

export const listMaterials = asyncHandler(async (req, res) => {
  const materials = await OfflineMaterial.find({ programme: req.programme._id })
    .select("-publicId")
    .sort({ order: 1, _id: 1 })
    .lean();
  return apiResponse(res, 200, "Materials fetched", { materials, pdfMaxMb: PDF_MAX_MB });
});

/**
 * PDFs go straight from the browser to Cloudinary with this one-time signature,
 * because the server host rejects large request bodies. The file is checked in
 * createMaterial before it can be used.
 */
export const signUpload = asyncHandler(async (req, res) => {
  const { cloud_name: cloudName, api_key: apiKey, api_secret: apiSecret } = cloudinary.config();
  if (!cloudName || !apiKey || !apiSecret) {
    throw new ApiError(503, "File storage is not configured");
  }

  const params = {
    overwrite: "false",
    public_id: `${folderOf(req.programme)}/${crypto.randomBytes(16).toString("hex")}.pdf`,
    timestamp: Math.floor(Date.now() / 1000),
  };
  return apiResponse(res, 200, "Upload ready", {
    uploadUrl: cloudinary.utils.api_url("upload", { resource_type: "raw" }),
    fields: {
      ...params,
      api_key: apiKey,
      signature: cloudinary.utils.api_sign_request(params, apiSecret),
    },
    maxMb: PDF_MAX_MB,
  });
});

/** Confirms that an uploaded file is a real PDF within the size limit. */
const verifyUpload = async (programme, value) => {
  const publicId = cleanText(value, "Uploaded file", { max: 200 });
  const expected = new RegExp(`^${folderOf(programme)}/[a-f0-9]{32}\\.pdf$`);
  if (!expected.test(publicId)) throw new ApiError(400, "Invalid uploaded file");
  if (await OfflineMaterial.exists({ publicId })) {
    throw new ApiError(409, "This file is already in the materials");
  }

  let file;
  try {
    file = await cloudinary.api.resource(publicId, { resource_type: "raw" });
  } catch (err) {
    const code = err?.error?.http_code || err?.http_code;
    if (code === 404) {
      throw new ApiError(400, "The uploaded file was not found. Please upload it again.");
    }
    console.error("Offline Training upload check failed:", err?.error?.message || err?.message);
    throw new ApiError(502, "The uploaded file could not be checked. Please try again.");
  }

  let problem = "";
  if (file.bytes > PDF_MAX_MB * 1024 * 1024) {
    problem = `The PDF must be smaller than ${PDF_MAX_MB} MB`;
  } else {
    const response = await fetch(file.secure_url, {
      headers: { Range: "bytes=0-1023" },
      signal: AbortSignal.timeout(15000),
    }).catch((err) => {
      console.error("Offline Training upload check: download failed:", err?.cause?.message || err?.message);
      return null;
    });
    if (!response) {
      throw new ApiError(502, "The server could not reach file storage. Please try again.");
    }
    if (!response.ok) {
      const reason = response.headers.get("x-cld-error") || "";
      console.error(`Offline Training upload check: HTTP ${response.status} ${reason} (${publicId})`);
      if (response.status === 401) {
        throw new ApiError(
          502,
          "File storage is blocking PDF delivery. In Cloudinary, open Settings > Security and allow delivery of PDF and ZIP files.",
        );
      }
      throw new ApiError(502, "The uploaded file could not be checked. Please try again.");
    }
    const reader = response.body.getReader();
    const { value: chunk } = await reader.read();
    await reader.cancel().catch(() => {});
    if (!Buffer.from(chunk || []).subarray(0, 1024).includes("%PDF-")) {
      problem = "Only PDF files are allowed";
    }
  }
  if (problem) {
    await deletePdfFromCloudinary(publicId);
    throw new ApiError(400, problem);
  }
  return { publicId, url: file.secure_url };
};

export const createMaterial = asyncHandler(async (req, res) => {
  const body = req.body || {};
  const type = cleanEnum(body.type, "Type", MATERIAL_TYPES);
  const title = cleanText(body.title, "Title", { max: 200 });
  const dayId = cleanDayId(body.dayId, req.programme);
  const file =
    type === "pdf" && body.publicId
      ? await verifyUpload(req.programme, body.publicId)
      : { url: cleanUrl(body.url), publicId: "" };

  const last = await OfflineMaterial.findOne({ programme: req.programme._id })
    .sort({ order: -1 })
    .select("order")
    .lean();
  const material = await OfflineMaterial.create({
    programme: req.programme._id,
    dayId,
    title,
    type,
    ...file,
    order: (last?.order ?? -1) + 1,
    visible: body.visible !== false,
  });
  return apiResponse(res, 201, "Material added", material);
});

const findMaterial = async (req) => {
  const material = await OfflineMaterial.findOne({
    _id: cleanId(req.params.materialId, "material ID"),
    programme: req.programme._id,
  });
  if (!material) throw new ApiError(404, "Material not found");
  return material;
};

export const updateMaterial = asyncHandler(async (req, res) => {
  const material = await findMaterial(req);
  const body = req.body || {};
  if (body.title !== undefined) material.title = cleanText(body.title, "Title", { max: 200 });
  if (body.dayId !== undefined) material.dayId = cleanDayId(body.dayId, req.programme);
  if (body.visible !== undefined) material.visible = body.visible === true;
  if (body.url !== undefined && !material.publicId) material.url = cleanUrl(body.url);
  await material.save();
  return apiResponse(res, 200, "Material updated", material);
});

export const reorderMaterials = asyncHandler(async (req, res) => {
  const { ids } = req.body || {};
  if (!Array.isArray(ids) || ids.length > 500) throw new ApiError(400, "Invalid order");
  await Promise.all(
    ids.map((id, order) =>
      OfflineMaterial.updateOne(
        { _id: cleanId(id, "material ID"), programme: req.programme._id },
        { $set: { order } },
      ),
    ),
  );
  return apiResponse(res, 200, "Order saved");
});

export const deleteMaterial = asyncHandler(async (req, res) => {
  const material = await findMaterial(req);
  await material.deleteOne();
  await deletePdfFromCloudinary(material.publicId);
  return apiResponse(res, 200, "Material deleted");
});