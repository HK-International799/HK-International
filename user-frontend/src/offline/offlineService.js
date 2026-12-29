import api from "../services/api";

const unwrap = ({ data }) => data.data;
const base = (id) => `/offline/me/programmes/${id}`;

export const errorText = (err, fallback = "Something went wrong. Please try again.") =>
  err?.response?.data?.message || (err?.response ? fallback : "No connection. Please check your internet.");

// ── Joining ──────────────────────────────────────────────────────────────────
/** With a QR token: programme info + ticket. Without: programme info only. */
export const scan = async (joinCode, token) =>
  unwrap(await api.post("/offline/scan", token ? { joinCode, token } : { joinCode }));

export const joinAsNewLearner = async (payload) => {
  const { data } = await api.post("/offline/join", payload);
  return { message: data.message, ...data.data };
};

export const claim = async (payload) => {
  const { data } = await api.post("/offline/claim", payload);
  myProgrammesCache = null; // the menu item may have to appear now
  return { message: data.message, ...data.data };
};

// ── Programmes ───────────────────────────────────────────────────────────────
export const listProgrammes = async () => unwrap(await api.get("/offline/me/programmes"));

// The sidebar is mounted again on every page, so its answer is kept per login.
let myProgrammesCache = null;
export const hasProgrammes = () => {
  const token = localStorage.getItem("authToken");
  if (myProgrammesCache?.token !== token) {
    const entry = { token };
    entry.result = listProgrammes()
      .then((programmes) => programmes.length > 0)
      .catch(() => {
        if (myProgrammesCache === entry) myProgrammesCache = null;
        return false;
      });
    myProgrammesCache = entry;
  }
  return myProgrammesCache.result;
};

export const getProgramme = async (id) => unwrap(await api.get(base(id)));
export const listMaterials = async (id) => unwrap(await api.get(`${base(id)}/materials`));

// ── Tests ────────────────────────────────────────────────────────────────────
export const listPapers = async (id) => unwrap(await api.get(`${base(id)}/papers`));
export const startAttempt = async (id, paperId) =>
  unwrap(await api.post(`${base(id)}/papers/${paperId}/start`, {}));
export const saveAnswer = async (id, attemptId, questionId, answer) =>
  unwrap(await api.patch(`${base(id)}/attempts/${attemptId}/answer`, { questionId, answer }));
export const submitAttempt = async (id, attemptId) =>
  unwrap(await api.post(`${base(id)}/attempts/${attemptId}/submit`, {}));

// ── Feedback and result ──────────────────────────────────────────────────────
export const getFeedback = async (id) => unwrap(await api.get(`${base(id)}/feedback`));
export const submitFeedback = async (id, answers, version) =>
  unwrap(await api.post(`${base(id)}/feedback`, { answers, version }));
export const getResult = async (id) => unwrap(await api.get(`${base(id)}/result`));
