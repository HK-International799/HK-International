import { useEffect, useState, useRef } from "react";
import { Field, hours, dayLabel, stamp, row, statuses } from "./common";
import api from "../services/api";
export function Sign({ p, day, me, name, run, reload, token }) {
  const [show, open] = useState(false),
    [typed, type] = useState(""),
    [lines, draw] = useState([]),
    [busy, setBusy] = useState(false);
  const active = useRef(null);
  const signed = row(p, day.date, me).signedAt;
  function point(e) {
    const r = e.currentTarget.getBoundingClientRect();
    return [
      Math.round(
        Math.max(0, Math.min(400, ((e.clientX - r.left) * 400) / r.width)),
      ),
      Math.round(
        Math.max(0, Math.min(140, ((e.clientY - r.top) * 140) / r.height)),
      ),
    ];
  }
  const sign = () =>
    run(async () => {
      setBusy(true);
      try {
        await api.post("/training/" + p.batch + "/sign", {
          date: day.date,
          confirm: true,
          evidence: p.method === "drawn" ? lines : typed,
          token,
        });
        sessionStorage.removeItem("trainingQR");
        await reload("Today's attendance has been signed successfully.");
      } catch (error) {
        if (!error.response || error.response.status === 409) {
          const { data } = await api.get("/training/" + p.batch + "/window");
          if (data.rows.some((x) => x.date === day.date && x.signedAt)) {
            sessionStorage.removeItem("trainingQR");
            await reload("Attendance is already recorded.");
            return;
          }
        }
        throw error;
      } finally {
        setBusy(false);
      }
    });
  if (signed)
    return <button disabled>✓ Signed · {stamp(signed, p.zone)}</button>;
  if (p.state === "Cancelled")
    return <p>This training was cancelled. Signing is closed.</p>;
  if (!day.eligible) return <p>You are not scheduled to teach on this date.</p>;
  if (!day.open)
    return (
      <p>
        Signing closed · {stamp(day.opensAt, p.zone)} –{" "}
        {stamp(day.closesAt, p.zone)}
      </p>
    );
  return show ? (
    <article>
      <h3>
        {name} · {day.date}
      </h3>
      <p>I confirm my attendance for this training day.</p>
      {p.method === "typed" && (
        <Field label="Type your full name" value={typed} onChange={type} />
      )}
      {p.method === "drawn" && (
        <>
          <p>Draw your signature below</p>
          <svg
            viewBox="0 0 400 140"
            aria-label="Signature pad"
            style={{
              touchAction: "none",
              background: "white",
              border: "1px solid #8294ac",
              width: "100%",
              maxWidth: 480,
            }}
            onPointerDown={(e) => {
              active.current = e.pointerId;
              e.currentTarget.setPointerCapture(e.pointerId);
              draw([...lines, [point(e)]]);
            }}
            onPointerMove={(e) => {
              if (active.current === e.pointerId) {
                const pt = point(e);
                draw((a) => [...a.slice(0, -1), [...a.at(-1), pt]]);
              }
            }}
            onPointerUp={() => (active.current = null)}
            onPointerCancel={() => (active.current = null)}
          >
            {lines.map((l, i) => (
              <polyline
                key={i}
                points={l.join(" ")}
                fill="none"
                stroke="#183454"
                strokeWidth="2"
              />
            ))}
          </svg>
        </>
      )}
      <div className="line">
        <button
          onClick={() => {
            draw([]);
            type("");
          }}
        >
          Clear
        </button>
        <button className="primary" disabled={busy} onClick={sign}>
          Confirm attendance
        </button>
      </div>
    </article>
  ) : (
    <button className="primary" onClick={() => open(true)}>
      {day.today ? "Sign today's attendance" : "Sign for " + day.date}
    </button>
  );
}
function Correct({ p, date, user, r, run, reload }) {
  const [v, set] = useState({ ...r.verification }),
    [file, attach] = useState(),
    [evidence, show] = useState();
  const can = (k) => p.allow.includes(k);
  const f = (k, label, type, options) => (
    <Field
      {...{ label, type, options }}
      value={v[k]}
      onChange={(x) => set({ ...v, [k]: x })}
    />
  );
  const path = "/training/" + p.batch;
  const submit = () =>
    run(async () => {
      const d = { date, user, reason: v.reason };
      if (can("correct"))
        Object.assign(d, {
          status: v.status || "Pending",
          comment: v.comment,
          absence: v.absence,
        });
      if (can("timing"))
        Object.assign(d, {
          hours: v.hours === "" || v.hours == null ? null : Number(v.hours),
          arrival: v.arrival,
          departure: v.departure,
        });
      if (file)
        d.file = await new Promise((ok, no) => {
          const reader = new FileReader();
          reader.onload = () => ok(reader.result);
          reader.onerror = no;
          reader.readAsDataURL(file);
        });
      await api.post(path + "/correct", d);
      await reload("Correction saved");
    });
  return (
    <details>
      <summary>Review & amend</summary>
      <div className="fields">
        {can("correct") && (
          <>
            {f("status", "Verified status", null, statuses)}
            {f("comment", "Tutor comment")}
            {f("absence", "Absence reason")}
          </>
        )}
        {can("timing") && (
          <>
            {f("arrival", "Arrival", "time")}
            {f("departure", "Departure", "time")}
            {f("hours", "Verified hours")}
          </>
        )}
        {can("evidence") && (
          <label>
            Evidence · up to 1 MB
            <input
              type="file"
              accept=".pdf,.jpg,.jpeg,.png"
              onChange={(e) => attach(e.target.files[0])}
            />
          </label>
        )}
        {f("reason", "Reason for amendment")}
      </div>
      <button onClick={submit}>Save amendment</button>
      {p.settings && r.user && (
        <button
          onClick={() =>
            run(async () =>
              show(
                (await api.get(path + "/evidence/" + user + "/" + date)).data,
              ),
            )
          }
        >
          Original evidence & history
        </button>
      )}
      {evidence && (
        <>
          <p>
            {evidence.method === "drawn" ? (
              <svg viewBox="0 0 400 140">
                {JSON.parse(evidence.evidence).map((line, i) => (
                  <polyline
                    key={i}
                    points={line.join(" ")}
                    stroke="black"
                    fill="none"
                  />
                ))}
              </svg>
            ) : (
              evidence.evidence
            )}
          </p>
          {evidence.history.map((h, i) => (
            <article key={i}>
              {h.actor} · {stamp(h.at, p.zone)} · {h.reason}
              <p>
                {JSON.stringify(h.before)} → {JSON.stringify(h.after)}
              </p>
              {h.file && (
                <a download="attachment" href={h.file}>
                  Download evidence
                </a>
              )}
            </article>
          ))}
        </>
      )}
    </details>
  );
}
export function Register({ p, day, run, reload, query, status }) {
  const date = day.date;
  const [selected, choose] = useState([]),
    [reason, explain] = useState(""),
    [busy, lock] = useState(false),
    [client, setClient] = useState(""),
    [errors, setErrors] = useState({});
  const operation = useRef({});
  const allowed = p.allow.includes("correct");
  const visible = p.roster
    .filter(
      (x) =>
        x.role === "student" &&
        (x.name + " " + (x.email||"") + " " + x.client).toLowerCase().includes(query.toLowerCase()) && (!client || x.client===client) &&
        (!status ||
          (row(p, date, x.id).verification?.status || "Pending") === status),
    )
    .map((x) => x.id);
  const users = visible.filter((id) => selected.includes(id));
  function mark(status) {
    if (
      !confirm(
        "Mark " +
          users.length +
          " selected learners as " +
          status +
          "? Their self-signatures will be preserved.",
      )
    )
      return;
    run(async () => {
      lock(true);
      try {
        const key = JSON.stringify([date, users, status, reason]);
        if (operation.current.key !== key)
          operation.current = { key, id: crypto.randomUUID() };
        const { data } = await api.post("/training/" + p.batch + "/bulk", {
          operation: operation.current.id,
          versions: Object.fromEntries(
            users.map((id) => [id, row(p, date, id).version ?? -1]),
          ),
          users,
          date,
          status,
          reason,
        });
        operation.current = {};
        choose(data.failed || []);
        setErrors(Object.fromEntries([...(data.conflicts||[]).map(id=>[id,"Record changed; reload and retry"]),...(data.validation||[]).map(v=>[v.user,v.message])]));
        if (!data.failed.length) explain("");
        await reload(
          data.successful.length +
            " learners marked " +
            status +
            ". Signatures preserved." +
            (data.failed.length
              ? " " +
                data.failed.length +
                " need review and remain selected. " +
                (data.validation[0]?.message ||
                  "Check changes before retrying.")
              : ""),
        );
      } finally {
        lock(false);
      }
    });
  }
  return ["student", "tutor"].map((role) => (
    <div key={role}>
      <h3>{role === "student" ? "Learners" : "Tutors"}</h3>
      {role === "student" && allowed && (
        <div className="bulk">
          <Field label="Client" value={client} options={[["","All clients"],...Array.from(new Set(p.roster.map(x=>x.client).filter(Boolean))).map(x=>[x,x])]} onChange={setClient}/>
          <div className="line">
            <button onClick={() => choose(visible)}>Select All</button>
            <button onClick={() => choose([])}>Clear selection</button>
            <b>
              {users.length} of {visible.length} selected
            </b>
          </div>
          <Field
            label="Reason for verification"
            value={reason}
            onChange={explain}
          />
          <div className="line">
            {["Present", "Absent", "Late"].map((x) => (
              <button
                key={x}
                disabled={busy || !users.length || !reason.trim()}
                onClick={() => mark(x)}
              >
                {x === "Present" ? "Mark Selected as Present" : "Mark " + x}
              </button>
            ))}
          </div>
          <p>Use Review & amend for individual exceptions and actual times.</p>
        </div>
      )}
      <div className="scroll">
        <table>
          <thead>
            <tr>
              {[
                "Name",
                "Status",
                "Signature",
                "Late / early",
                "Verified",
                "Comments",
                "Actions",
              ].map((x) => (
                <th key={x}>{x}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {p.roster
              .filter(
                (x) =>
                  x.role === role &&
                  (role !== "tutor" || day.teachers.includes(x.id)) &&
                  (!client || role!=="student" || x.client===client) &&
                  (x.name + " " + (x.email||"") + " " + x.client)
                    .toLowerCase()
                    .includes(query.toLowerCase()),
              )
              .map((x) => {
                const r = row(p, date, x.id),
                  v = r.verification || {},
                  state = v.status || "Pending";
                if (status && state !== status) return null;
                return (
                  <tr key={x.id}>
                    <td>
                      {role === "student" && allowed ? (
                        <label className="tick">
                          <input
                            type="checkbox"
                            checked={users.includes(x.id)}
                            onChange={(e) =>
                              choose(
                                e.target.checked
                                  ? [...selected, x.id]
                                  : selected.filter((id) => id !== x.id),
                              )
                            }
                          />
                          {x.name}
                        </label>
                      ) : (
                        x.name
                      )}
                    </td>
                    <td>
                      {state} {v.source ? " · "+v.source : ""}
                      {errors[x.id] && <p role="alert">{errors[x.id]}</p>}
                      {r.amended ? " · Amended" : ""}
                    </td>
                    <td>
                      {r.signedAt ? stamp(r.signedAt, p.zone) : "Pending"}
                    </td>
                    <td>
                      {v.late ?? "–"} / {v.early ?? "–"} min
                    </td>
                    <td>
                      {v.hours == null ? "Unknown" : v.hours + " h"} /{" "}
                      {hours(
                        x.minutes ?? day.tutorMinutes?.[x.id] ?? day.minutes,
                      )}{" "}
                      planned
                    </td>
                    <td>
                      {v.comment} {v.absence}
                    </td>
                    <td>
                      {["correct", "timing", "evidence"].some((k) =>
                        p.allow.includes(k),
                      ) && (
                        <Correct
                          key={r.history?.length}
                          {...{ p, date, r, user: x.id, run, reload }}
                        />
                      )}
                    </td>
                  </tr>
                );
              })}
          </tbody>
        </table>
      </div>
    </div>
  ));
}
export function Analytics({ p }) {
  const [items, set] = useState(),
    [error, fail] = useState(false);
  useEffect(() => {
    let active = true;
    api
      .get("/training/" + p.batch + "/analytics")
      .then((r) => active && set(r.data))
      .catch(() => active && fail(true));
    return () => {
      active = false;
    };
  }, [p.batch, p.rows]);
  return (
    <article>
      <h3>
        Attendance · {p.minimum}% target by {p.basis || "days"}
      </h3>
      <p>
        Elapsed eligible dates only. A signature is a declaration. Hours require
        verification.
      </p>
      {error
        ? "Unable to refresh attendance."
        : !items
          ? "Loading attendance…"
          : items.map((x) => (
              <p key={x.id}>
                <b>{x.name}</b> · {x.dayPercent ?? "–"}% of days ·{" "}
                {x.hourPercent == null
                  ? "Hours percentage unknown"
                  : x.hourPercent + "% of hours"}{" "}
                · {x.verified ?? "Unknown"} verified / {x.scheduled} scheduled h
                · {x.present} attended · {x.absent} absent · {x.late} late ·{" "}
                {x.unsigned} unsigned · {x.pending} pending{" "}
                {p.required &&
                  (x.meets == null
                    ? "· Completion pending"
                    : x.meets
                      ? "· Requirement met"
                      : "· Below target")}
              </p>
            ))}
    </article>
  );
}
