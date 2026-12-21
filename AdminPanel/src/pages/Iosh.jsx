import { archive } from "../services/ioshArchive";
import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import AdminLayout from "../components/layout/AdminLayout";
import api from "../services/api";
import Viewer from "../components/documentViewer/DocumentAnnotatorModal";
const input = "rounded-lg border border-slate-200 px-3 py-2 bg-white";
const button = input + " hover:border-indigo-500 disabled:opacity-50";
const link = "text-indigo-700 font-medium hover:underline";
function save(blob, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
export default function Iosh() {
  const [data, set] = useState({ rows: [], thresholds: [36, 23] }),
    [selected, choose] = useState([]),
    [batch, filter] = useState("*"),
    [search, find] = useState(""),
    [status, selectStatus] = useState("Registered"),
    [pending, only] = useState(false),
    [msg, say] = useState(""),
    [busy, wait] = useState(false),
    [lab, toggle] = useState(false),
    [p, paper] = useState(0),
    [mode, scenario] = useState("routine"),
    [candidate, setCandidate] = useState(""),
    [examples, show] = useState([]),
    [url, open] = useState("");
  const load = async () => set((await api.get("/iosh")).data);
  async function run(fn) {
    wait(true);
    say("");
    try {
      await fn();
    } catch (e) {
      say(
        e.response?.data?.message ||
          "Unable to complete request. Check configuration and review status.",
      );
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    run(load);
    const id = setInterval(() => load().catch(() => {}), 30000);
    return () => clearInterval(id);
  }, []);
  const stages = {
    Registered: () => true,
    Pending: (x) => x.pending,
    Queued: (x) =>
      x.status === "submitted" && ["idle", "queued"].includes(x.marking),
    Processing: (x) => ["working", "running"].includes(x.marking),
    Marked: (x) => x.score != null || x.draft != null,
    Review: (x) =>
      x.marking === "review" ||
      x.status === "ai_reviewed" ||
      x.marking === "pending_manual_review" ||
      (x.status === "graded" && x.score == null),
    Approved: (x) => x.score != null,
    Failed: (x) => x.marking === "failed",
  };
  const filename = (r, k, f) =>
    [
      r.name.replace(/[^a-zA-Z0-9_-]+/g, "-"),
      r.id,
      k ? "Project" : "Paper" + r.items[k].p,
      "attempt" + ((r.items[k].attempt ?? 0) + 1),
      r.items[k].version || "unversioned",
      f,
    ].join("-") + ".pdf";
  const result = async (r) =>
    (await api.get("/iosh/" + r.id + "/result", { responseType: "blob" })).data;
  const rows = data.rows.filter(
    (r) =>
      r.items.some(stages[status]) &&
      (batch === "*" || r.batchId === batch) &&
      (!pending || r.items.some((x) => x.pending)) &&
      (r.name + " " + r.number).toLowerCase().includes(search.toLowerCase()),
  );
  const ids = rows.filter((r) => selected.includes(r.id)).map((r) => r.id);
  async function action(action) {
    if (
      action === "remind" &&
      !confirm(
        "Send in-app reminders for outstanding assigned work to selected learners?",
      )
    )
      return;
    const excel = action === "excel";
    const res = await api.post(
      "/iosh/batch",
      { ids, action },
      excel ? { responseType: "blob" } : {},
    );
    if (excel) return save(res.data, "IOSH.xlsx");
    say(
      res.data.count +
        (action === "mark" ? " submissions queued" : " reminders sent"),
    );
    await load();
  }
  const pdf = async (id, k, f) =>
    (
      await api.get("/iosh/" + id + "/" + (k ? "risk" : "paper") + "/" + f, {
        responseType: "blob",
      })
    ).data;
  async function bundle(f) {
    const { n, errors } = await archive(
      rows.filter((r) => ids.includes(r.id)),
      f,
      pdf,
      result,
      filename,
      save,
    );
    say(
      n +
        " PDFs prepared. " +
        (errors.length ? "Failed: " + errors.join(", ") : ""),
    );
  }
  return (
    <AdminLayout>
      <main className="space-y-5 text-sm text-slate-700 p-4">
        <header className="flex flex-wrap justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-indigo-600">
              Managing Safely
            </p>
            <h1 className="text-2xl font-bold text-slate-900">
              IOSH Assessment Management
            </h1>
          </div>
          <button
            className={button}
            onClick={() => {
              if (!lab)
                run(async () => show((await api.get("/iosh/fixtures")).data));
              toggle(!lab);
            }}
          >
            {lab ? "Return to learners" : "Internal simulations"}
          </button>
        </header>
        <div className="rounded-xl bg-amber-50 p-4 text-amber-900">
          Both components must pass. LMS thresholds {data.thresholds[0]}/60 and{" "}
          {data.thresholds[1]}/38. Supplied papers specify 36/60. Project
          guidance gives no pass mark. Confirm before release.{" "}
          {data.configured === false && "Claude key missing."}
        </div>
        <div className="text-xs">
          Monthly Claude usage and reserves $
          {Number(data.spend || 0).toFixed(3)} of ${data.cap} ·{" "}
          {data.backfill ? "Initial scan complete" : "Initial scan pending"}
        </div>
        <div role="status">{busy ? "Working…" : msg}</div>
        {lab ? (
          <section className="space-y-4">
            <h2 className="font-bold">
              Internal calibration · synthetic answers only
            </h2>
            <select
              className={input}
              value={p}
              onChange={(e) => paper(+e.target.value)}
            >
              <option value={0}>Random paper (1–4) + project</option>
              {[1, 2, 3, 4].map((i) => (
                <option key={i} value={i}>
                  Paper {i} + project
                </option>
              ))}
            </select>{" "}
            <select
              className={input}
              value={mode}
              onChange={(e) => scenario(e.target.value)}
            >
              {["routine", "boundary", "below", "failure"].map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>{" "}
            <button
              className={button}
              disabled={busy}
              onClick={() =>
                run(async () =>
                  show((await api.post("/iosh/simulate", { p, mode })).data),
                )
              }
            >
              Generate practice set
            </button>
            <label className="block py-3">
              Typed practice name{" "}
              <input
                className={input}
                value={candidate}
                maxLength={48}
                onChange={(e) => setCandidate(e.target.value)}
                placeholder="Candidate name"
              />{" "}
              Dates remain editable. Generate a fresh set for each person.
            </label>
            {examples.map((s) => (
              <article key={s.id} className="bg-white rounded-xl p-5">
                <h3 className="font-semibold text-indigo-700">
                  {s.origin} · {s.p === 5 ? "Project" : "Paper " + s.p} ·{" "}
                  {s.target}/{s.p === 5 ? 38 : 60}
                </h3>
                <small>
                  {s.mode} · {s.id}
                </small>
                {s.values && (
                  <button
                    className={button}
                    disabled={
                      busy || !candidate.trim() || /[^ -~]/.test(candidate)
                    }
                    onClick={() =>
                      run(async () =>
                        save(
                          (
                            await api.post(
                              "/iosh/practice",
                              { id: s.id, name: candidate.trim() },
                              { responseType: "blob" },
                            )
                          ).data,
                          "Practice-" + s.id + ".pdf",
                        ),
                      )
                    }
                  >
                    Download practice PDF
                  </button>
                )}
                {s.questions.map((q) => (
                  <div
                    key={q.id}
                    className="grid grid-cols-[3rem_1fr_4rem] border-b py-2"
                  >
                    <b>{q.id}</b>
                    <div>
                      {q.learnerAnswer}
                      <p className="text-slate-500 text-xs">{q.feedback}</p>
                    </div>
                    {q.score}/{q.maxScore}
                  </div>
                ))}
              </article>
            ))}
          </section>
        ) : (
          <>
            <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-8 gap-2">
              {Object.entries(stages).map(([label, match]) => (
                <button
                  key={label}
                  onClick={() => selectStatus(label)}
                  className={
                    status === label
                      ? "rounded-xl p-3 bg-indigo-700 text-white"
                      : button
                  }
                >
                  <b className="block text-xl">
                    {data.rows.filter((r) => r.items.some(match)).length}
                  </b>
                  {label}
                </button>
              ))}
            </div>
            <div className="flex gap-3 flex-wrap">
              <input
                className={input}
                placeholder="Name or registration"
                value={search}
                onChange={(e) => find(e.target.value)}
              />
              <select
                className={input}
                value={batch}
                onChange={(e) => filter(e.target.value)}
              >
                <option value="*">All batches</option>
                {[...new Map(data.rows.map((r) => [r.batchId, r.batch]))].map(
                  ([id, name]) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ),
                )}
              </select>
              <label className="self-center">
                <input
                  type="checkbox"
                  checked={pending}
                  onChange={(e) => only(e.target.checked)}
                />{" "}
                Outstanding only
              </label>
              <button className={button} onClick={() => run(load)}>
                Refresh
              </button>
              <Link className={link + " self-center"} to="/admin/assignments">
                Manage variants
              </Link>
            </div>
            <div className="flex flex-wrap gap-2 items-center">
              <b>
                {ids.length} of {rows.length} selected
              </b>
              {Object.entries({
                remind: "Remind",
                mark: "Retry marking",
                original: "Originals ZIP",
                results: "Results ZIP",
                blank: "Forms ZIP",
                marked: "Marked ZIP",
                excel: "Excel results",
              }).map(([a, label]) => (
                <button
                  className={button}
                  key={a}
                  disabled={busy || !ids.length || ids.length > 1000}
                  onClick={() =>
                    run(() =>
                      ["blank", "marked", "results", "original"].includes(a)
                        ? bundle(a)
                        : action(a),
                    )
                  }
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="overflow-x-auto bg-white rounded-xl border border-slate-200">
              <table className="w-full text-left">
                <thead className="bg-slate-50">
                  <tr>
                    <th className="p-4">
                      <input
                        type="checkbox"
                        aria-label="Select visible learners"
                        checked={!!ids.length && ids.length === rows.length}
                        onChange={(e) =>
                          choose(e.target.checked ? rows.map((r) => r.id) : [])
                        }
                      />
                    </th>
                    {[
                      "Learner • Registration / LMS ID",
                      "Batch",
                      "Paper /60",
                      "Project /38",
                      "Final /98",
                    ].map((s) => (
                      <th className="p-3" key={s}>
                        {s}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr className="border-t border-slate-100" key={r.id}>
                      <td className="p-4">
                        <input
                          aria-label={r.name}
                          type="checkbox"
                          checked={ids.includes(r.id)}
                          onChange={(e) =>
                            choose(
                              e.target.checked
                                ? [...selected, r.id]
                                : selected.filter((x) => x !== r.id),
                            )
                          }
                        />
                      </td>
                      <td className="p-3 font-medium">
                        {r.name}
                        <p className="text-xs text-slate-500">{r.number}</p>
                      </td>
                      <td className="p-3">{r.batch}</td>
                      {r.items.map((x, k) => (
                        <td key={k} className="p-3">
                          <b>
                            {x.label} ·{" "}
                            {x.score ??
                              (x.draft != null ? "Draft " + x.draft : "—")}
                          </b>
                          <p className="text-xs my-1">
                            {x.status} · {x.marking}
                          </p>
                          <p className="text-red-700">{x.error}</p>
                          <div className="flex gap-3 text-xs">
                            {x.id && (
                              <button
                                className={link}
                                onClick={() =>
                                  run(async () =>
                                    save(
                                      await pdf(r.id, k, "original"),
                                      filename(r, k, "original"),
                                    ),
                                  )
                                }
                              >
                                Original
                              </button>
                            )}
                            {x.assigned && (
                              <button
                                className={link}
                                onClick={() =>
                                  run(async () =>
                                    save(
                                      await pdf(r.id, k, "blank"),
                                      filename(r, k, "blank"),
                                    ),
                                  )
                                }
                              >
                                Form
                              </button>
                            )}
                            {x.id && (
                              <Link
                                className={link}
                                to={"/admin/submissions/" + x.id + "/review"}
                              >
                                Review
                              </Link>
                            )}
                            {(x.score != null || x.draft != null) && (
                              <>
                                <button
                                  className={link}
                                  onClick={() =>
                                    run(async () =>
                                      open(
                                        URL.createObjectURL(
                                          await pdf(r.id, k, "marked"),
                                        ),
                                      ),
                                    )
                                  }
                                >
                                  View
                                </button>
                                <button
                                  className={link}
                                  onClick={() =>
                                    run(async () =>
                                      save(
                                        await pdf(r.id, k, "marked"),
                                        filename(r, k, "marked"),
                                      ),
                                    )
                                  }
                                >
                                  Marked PDF
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      ))}
                      <td className="p-3 font-semibold">
                        {r.score} {r.result}
                        <button
                          className={link + " block text-xs"}
                          onClick={() =>
                            run(async () =>
                              save(await result(r), r.id + "-result.pdf"),
                            )
                          }
                        >
                          Result sheet
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!rows.length && (
                <p className="p-6">No matching eligible registrations.</p>
              )}
            </div>
          </>
        )}
        {url && (
          <Viewer
            open
            readOnly
            fileUrl={url}
            fileName="IOSH-marked.pdf"
            fileType="pdf"
            onClose={() => {
              URL.revokeObjectURL(url);
              open("");
            }}
          />
        )}
      </main>
    </AdminLayout>
  );
}
