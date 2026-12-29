import api from "../services/api";

const unwrap = ({ data }) => data.data;
const base = (id) => `/offline/programmes/${id}`;

const downloadFile = async (path, params, filename, failed) => {
  let response;
  try {
    response = await api.get(path, { params, responseType: "blob" });
  } catch (err) {
    // With responseType "blob" the JSON error message also arrives as a blob.
    const text = await err.response?.data?.text?.();
    let message = "";
    try {
      message = JSON.parse(text).message;
    } catch {
      // not JSON: use the general message below
    }
    throw new Error(message || failed);
  }

  const url = window.URL.createObjectURL(response.data);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
};

// ── Programmes ───────────────────────────────────────────────────────────────
export const listProgrammes = async () =>
  unwrap(await api.get("/offline/programmes"));
export const listTutors = async () => unwrap(await api.get("/offline/tutors"));
export const createProgramme = async (payload) =>
  unwrap(await api.post("/offline/programmes", payload));
export const getProgramme = async (id) => unwrap(await api.get(base(id)));
export const updateProgramme = async (id, payload) =>
  unwrap(await api.put(base(id), payload));
export const deleteProgramme = async (id) => unwrap(await api.delete(base(id)));
export const setTutors = async (id, tutors) =>
  unwrap(await api.put(`${base(id)}/tutors`, { tutors }));

// ── Learners ─────────────────────────────────────────────────────────────────
export const listLearners = async (id) =>
  unwrap(await api.get(`${base(id)}/learners`));
export const addLearner = async (id, payload) => {
  const { data } = await api.post(`${base(id)}/learners`, payload);
  return { message: data.message, ...data.data };
};
export const importLearners = async (id, file) => {
  const form = new FormData();
  form.append("file", file);
  return unwrap(await api.post(`${base(id)}/learners/import`, form));
};
export const downloadImportTemplate = async (id) =>
  downloadFile(
    `${base(id)}/learners/import-template`,
    {},
    "learner-import-template.xlsx",
    "Failed to download the template",
  );
export const removeLearner = async (id, learnerId) =>
  unwrap(await api.delete(`${base(id)}/learners/${learnerId}`));

// ── QR and attendance ────────────────────────────────────────────────────────
export const getQr = async (id, mode) =>
  unwrap(await api.get(`${base(id)}/qr`, { params: { mode } }));
export const getCode = async (id, mode) =>
  unwrap(await api.get(`${base(id)}/code`, { params: { mode } }));
export const getLive = async (id, mode) =>
  unwrap(await api.get(`${base(id)}/live`, { params: { mode } }));
export const getAttendance = async (id) =>
  unwrap(await api.get(`${base(id)}/attendance`));
export const editAttendance = async (id, payload) =>
  unwrap(await api.put(`${base(id)}/attendance`, payload));

// ── Materials ────────────────────────────────────────────────────────────────
export const listMaterials = async (id) =>
  unwrap(await api.get(`${base(id)}/materials`));
export const createMaterial = async (id, payload) =>
  unwrap(await api.post(`${base(id)}/materials`, payload));
export const updateMaterial = async (id, materialId, payload) =>
  unwrap(await api.put(`${base(id)}/materials/${materialId}`, payload));
export const deleteMaterial = async (id, materialId) =>
  unwrap(await api.delete(`${base(id)}/materials/${materialId}`));
export const reorderMaterials = async (id, ids) =>
  unwrap(await api.put(`${base(id)}/materials/order`, { ids }));

/** Sends the PDF straight to file storage and returns its publicId. */
export const uploadPdf = async (id, file) => {
  const { uploadUrl, fields, maxMb } = unwrap(
    await api.post(`${base(id)}/materials/upload`, {}),
  );
  if (file.size > maxMb * 1024 * 1024)
    throw new Error(`The PDF must be smaller than ${maxMb} MB`);

  const form = new FormData();
  Object.entries(fields).forEach(([key, value]) => form.append(key, value));
  form.append("file", file);
  // Plain fetch on purpose: the login token in `api` must not go to another site.
  const response = await fetch(uploadUrl, { method: "POST", body: form });
  if (!response.ok) throw new Error("The upload failed. Please try again.");
  return fields.public_id;
};

// ── Tests ────────────────────────────────────────────────────────────────────
export const listPapers = async (id) =>
  unwrap(await api.get(`${base(id)}/papers`));
export const savePaper = async (id, paper) =>
  unwrap(
    paper._id
      ? await api.put(`${base(id)}/papers/${paper._id}`, paper)
      : await api.post(`${base(id)}/papers`, paper),
  );
export const setPaperOpen = async (id, paperId, isOpen) =>
  unwrap(await api.patch(`${base(id)}/papers/${paperId}/open`, { isOpen }));
export const deletePaper = async (id, paperId) =>
  unwrap(await api.delete(`${base(id)}/papers/${paperId}`));
export const publishResults = async (id, payload) =>
  unwrap(await api.post(`${base(id)}/publish`, payload));

// ── Marking and results ──────────────────────────────────────────────────────
export const listAttempts = async (id) =>
  unwrap(await api.get(`${base(id)}/attempts`));
export const getAttempt = async (id, attemptId) =>
  unwrap(await api.get(`${base(id)}/attempts/${attemptId}`));
export const saveMarks = async (id, attemptId, payload) => {
  const { data } = await api.put(
    `${base(id)}/attempts/${attemptId}/marks`,
    payload,
  );
  return data;
};
export const allowRetake = async (id, payload) => {
  const { data } = await api.post(`${base(id)}/attempts/retake`, payload);
  return data;
};
export const getResults = async (id) =>
  unwrap(await api.get(`${base(id)}/results`));

// ── Feedback ─────────────────────────────────────────────────────────────────
export const getFeedback = async (id) =>
  unwrap(await api.get(`${base(id)}/feedback`));
export const saveFeedbackForm = async (id, questions, version) =>
  unwrap(await api.put(`${base(id)}/feedback`, { questions, version }));
export const setFeedbackOpen = async (id, isOpen) =>
  unwrap(await api.patch(`${base(id)}/feedback/open`, { isOpen }));

// ── Reports and audit ────────────────────────────────────────────────────────
export const downloadReport = async (id, report, format, params = {}) =>
  downloadFile(
    `${base(id)}/reports/${report}`,
    { format, ...params },
    `offline-${report}.${format}`,
    "Failed to download the report",
  );
export const listAudit = async (id, page) =>
  unwrap(await api.get(`${base(id)}/audit`, { params: { page } }));
