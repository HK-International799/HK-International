import { useRef, useEffect, useState } from "react";
import api from "../services/api";
import Editor, { Slots } from "./Editor";
import Calendar, { calendar } from "./Calendar";
import { Field, dayLabel, hours, row, stamp, statuses } from "./common";
import { Sign, Register, Analytics } from "./Attendance";
import Reports from "./Reports";
import "./training.css";
export default function Training() {
  const [data, set] = useState(),
    [id, select] = useState(),
    [tab, go] = useState("Overview"),
    [mode, view] = useState("List"),
    [edit, editor] = useState(),
    [msg, tell] = useState(""),
    [date, pick] = useState(""),
    [query, search] = useState(""),
    [status, filter] = useState(""),
    [qr, show] = useState(),
    [batchFilter, find] = useState("");
  const [page, setPage] = useState(1),
    [directory, showIndex] = useState({ choices: [] }),
    sequence = useRef(0);
  const token = sessionStorage.getItem("trainingQR") || undefined;
  let scan;
  try {
    scan = JSON.parse(
      atob(token.split(".")[1].replaceAll("-", "+").replaceAll("_", "/")),
    );
  } catch {}
  async function run(fn) {
    try {
      tell("");
      await fn();
    } catch (e) {
      let detail = e.response?.data;
      if (detail instanceof Blob)
        try {
          detail = JSON.parse(await detail.text());
        } catch {}
      tell(
        detail?.message ||
          (e.response?.status === 429
            ? "Too many requests. Please wait before trying again."
            : e.message || "Please retry"),
      );
    }
  }
  async function reload(
    message,
    batch = id || scan?.batch,
    detail = tab !== "Overview",
  ) {
    const key = ++sequence.current;
    const index = (
      await api.get("/training", { params: { index: 1, page, q: batchFilter } })
    ).data;
    const target = batch || index.choices[0]?.batch;
    const response = await api.get("/training", {
      params: { batch: target, light: detail ? 0 : 1, size: 1 },
    });
    if (sequence.current !== key) return;
    showIndex(index);
    set(response.data);
    editor(null);
    show(null);
    tell(message);
  }
  useEffect(() => {
    if (!edit) run(() => reload("", id || scan?.batch, tab !== "Overview"));
  }, [tab, id]);
  useEffect(() => {
    if (!data) return;
    const timer = setTimeout(
      () =>
        run(async () =>
          showIndex(
            (
              await api.get("/training", {
                params: { index: 1, page, q: batchFilter },
              })
            ).data,
          ),
        ),
      280,
    );
    return () => clearTimeout(timer);
  }, [page, batchFilter]);
  useEffect(() => {
    if (!data || edit) return;
    let active = true,
      timer;
    const refresh = async () => {
      clearTimeout(timer);
      if (document.hidden) return;
      try {
        const item = data.items[0];
        if (!item) return;
        const { data: window } = await api.get(
          "/training/" + item.batch + "/window",
        );
        if (!active) return;
        if (
          window.version !== item.version ||
          item.days.some((d, i) => d.today !== window.days[i]?.today)
        )
          return await reload("", item.batch);
        const rows = [...item.rows];
        for (const x of window.rows) {
          const old = rows.find((y) => y.date === x.date && y.user === x.user);
          if (old) Object.assign(old, x);
          else rows.push(x);
        }
        set({
          ...data,
          serverTime: window.serverTime,
          items: [
            {
              ...item,
              rows,
              days: item.days.map((d, i) => ({ ...d, ...window.days[i] })),
            },
          ],
        });
      } catch (err) {
        if (active && [401, 403, 404].includes(err.response?.status)) {
          set({ ...data, items: [] });
          tell("Training access changed. Refresh to view available batches.");
          return;
        }
        if (active) {
          tell("Connection interrupted. Rechecking attendance shortly.");
          timer = setTimeout(refresh, 15000);
        }
      }
    };
    const edges = data.items
      .flatMap((x) => x.days.flatMap((d) => [d.opensAt, d.closesAt + 1]))
      .filter((x) => x > data.serverTime);
    timer = setTimeout(
      refresh,
      Math.min(120000, ...edges.map((x) => x - data.serverTime + 100)),
    );
    document.addEventListener("visibilitychange", refresh);
    return () => {
      active = false;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [data, edit, tab]);
  const notice = msg && (
    <div role="alert" className="notice">
      {msg} <button onClick={() => tell("")}>Dismiss</button>
    </div>
  );
  if (!data) return <div className="tm">{notice || "Loading training…"}</div>;
  const { items, role, me, name } = data,
    admin = ["admin", "super_admin"].includes(role),
    student = role === "student";
  const p =
    items.find((x) => x.batch === (id || scan?.batch)) ||
    items.find((x) => x.days.some((d) => d.today)) ||
    items[0];
  const can = (x) => p?.allow.includes(x),
    full = can("participants") && can("attendance");
  const save = (d) =>
    run(async () => {
      if (d.version != null && !d.reason?.trim()) {
        const reason = prompt("Why are you changing the schedule?");
        if (!reason?.trim())
          throw Error("Enter a reason to save this amendment.");
        d = { ...d, reason };
      }
      await api.put(
        "/training/" + d.batch,
        admin ? d : { version: p.version, slots: d.slots, reason: d.reason },
      );
      choose(d.batch);
      await reload("Schedule saved", d.batch, false);
    });
  const choose = (x) => {
    select(x);
    pick("");
    go("Overview");
    search("");
    filter("");
    show(null);
    view("List");
  };
  const people = p?.roster.filter((x) => x.role === "tutor");
  const open = p?.days.filter((x) => x.open || x.today);
  const visible = directory.choices.filter((x) =>
    [x.title, x.courseName, x.batchName, x.client]
      .join(" ")
      .toLowerCase()
      .includes(batchFilter.toLowerCase()),
  );
  const jump = (x) => {
    pick(x);
    view("List");
  };
  const signed = (d, role) =>
    p.roster.filter(
      (x) =>
        x.role === role &&
        (role !== "tutor" || d.teachers.includes(x.id)) &&
        row(p, d.date, x.id).signedAt,
    ).length;
  function card(d) {
    const list = p.slots.filter((x) => x.date === d.date),
      n = signed(d, "student");
    const mine = row(p, d.date, me);
    return (
      <article key={d.date} className={d.today ? "today" : ""}>
        <div className="line">
          {d.today && <b className="tag">TODAY</b>}
          <h3>{dayLabel(d.date)}</h3>
          <span>
            {hours(d.minutes)} · {p.delivery}
            {!student && d.eligible && " · Your teaching " + hours(d.myMinutes)}
          </span>
        </div>
        {(!admin || d.eligible) && (
          <>
            <Sign
              {...{
                p,
                day: d,
                me,
                name,
                run,
                reload,
                token:
                  scan?.batch === p.batch && scan?.day === d.date
                    ? token
                    : undefined,
              }}
            />
            {tab === "Attendance" && (
              <p>
                Verification · {mine.verification?.status || "Pending"} ·{" "}
                {mine.verification?.hours ?? "–"} h{" "}
                {mine.amended ? " · Amended" : ""}
              </p>
            )}
          </>
        )}
        {list.map((x) => (
          <div className="slot" key={x.key}>
            <b>
              {x.start} – {x.end}
            </b>
            <div>
              <strong>
                {x.module || "Class"}{" "}
                {x.cancel ? " · Cancelled" : x.break ? " · Break" : ""}
              </strong>
              <p>
                {!x.break && people.find((t) => t.id === x.tutor)?.name}{" "}
                {x.location || p.location} {x.notes}
              </p>
            </div>
            {!x.cancel && !x.break && p.state === "Published" && (
              <div className="line">
                {(x.link || p.link) && (
                  <button
                    onClick={() =>
                      run(async () => {
                        const { data } = await api.post(
                          "/training/" + p.batch + "/join",
                          { key: x.key },
                        );
                        window.location.assign(data.link);
                      })
                    }
                  >
                    Join class
                  </button>
                )}
                {tab === "Schedule" && (
                  <button onClick={() => calendar(p, [x])}>.ics</button>
                )}
              </div>
            )}
          </div>
        ))}
        {full && (
          <>
            <progress value={n} max={p.count || 1} />
            <p>
              {n} of {p.count} learners signed · {p.count - n} pending ·{" "}
              {p.count ? Math.round((n * 100) / p.count) : 0}% signed · Tutors{" "}
              {signed(d, "tutor")}/{d.teachers.length}
            </p>
            <LazyRegister {...{ p, day: d, run, reload, query, status }} />
          </>
        )}
        {can("qr") && p.qr > 0 && d.today && d.open && (
          <>
            <button
              onClick={() =>
                run(async () =>
                  show(
                    (await api.post("/training/" + p.batch + "/qr")).data.image,
                  ),
                )
              }
            >
              Show QR · {p.qr} min
            </button>
            {qr && <img width="360" src={qr} alt="Attendance QR" />}
          </>
        )}
      </article>
    );
  }
  return (
    <div className="tm" key={p?.batch}>
      {notice}
      <div className="line top">
        <h1>
          {student
            ? "My training"
            : admin
              ? "Training Management"
              : "Trainer dashboard"}
        </h1>
        {!edit && (
          <>
            <button onClick={() => run(() => reload("Updated"))}>
              Refresh
            </button>
            {admin && (
              <button className="primary" onClick={() => editor({})}>
                + Create training
              </button>
            )}
          </>
        )}
      </div>
      {scan && (
        <div className="line">
          {scan.batch === p?.batch
            ? "QR check-in · " + scan.day
            : "QR batch unavailable or not selected"}
          <button
            onClick={() => {
              sessionStorage.removeItem("trainingQR");
              choose(p?.batch);
            }}
          >
            Clear QR
          </button>
        </div>
      )}
      {edit ? (
        admin ? (
          <Editor {...edit} {...{ run, save, close: () => editor(null) }} />
        ) : (
          <section>
            <h2>Sessions · {p.zone}</h2>
            <Slots
              d={edit}
              set={(v) => editor({ ...edit, ...v })}
              allow={p.allow}
              people={people}
            />
            <div className="line">
              <Field
                label="Reason for change"
                value={edit.reason}
                onChange={(reason) => editor({ ...edit, reason })}
              />
              <button onClick={() => editor(null)}>Discard</button>
              <button className="primary" onClick={() => save(edit)}>
                Save sessions
              </button>
            </div>
          </section>
        )
      ) : !p ? (
        <section>No training schedules to show.</section>
      ) : (
        <>
          <div className="fields">
            {!student &&
              (directory.choices.length > 1 || batchFilter || page > 1) && (
                <Field
                  label="Search course, batch or client"
                  value={batchFilter}
                  onChange={(v) => {
                    find(v);
                    setPage(1);
                  }}
                />
              )}
            <Field
              label="Course & batch"
              value={p.batch}
              options={[
                [p.batch, p.courseName + " · " + p.batchName],
                ...visible
                  .filter((x) => x !== p)
                  .map((x) => [x.batch, x.courseName + " · " + x.batchName]),
              ]}
              onChange={choose}
            />
          </div>
          {directory.more || page > 1 ? (
            <div className="line">
              <button disabled={page === 1} onClick={() => setPage(page - 1)}>
                Previous batches
              </button>
              Page {page}
              <button
                disabled={!directory.more}
                onClick={() => setPage(page + 1)}
              >
                Next batches
              </button>
            </div>
          ) : null}
          {p.drift?.length > 0 && (
            <p role="alert">
              Live class changed. Review imported sessions before publishing ·{" "}
              {p.drift.join(", ")}
            </p>
          )}
          <header>
            <div>
              <small>
                {p.state.toUpperCase()} · {p.delivery}
              </small>
              <h2>{p.title}</h2>
              <div>
                {people.map((x) => x.name).join(", ")} · {p.zone}
              </div>
              <div>
                {p.days[0]?.date} – {p.days.at(-1)?.date}
              </div>
            </div>
            <div>
              <b>
                {p.days.length} days ·{" "}
                {hours(p.days.reduce((n, d) => n + d.minutes, 0))}
              </b>
              <div>
                {p.slots.filter((x) => !x.cancel && !x.break).length} sessions{" "}
                {!student && " · " + p.count + " learners"}
              </div>
            </div>
          </header>
          <nav>
            {[
              "Overview",
              "Schedule",
              can("participants") && "Participants",
              "Attendance",
              "Learning Progress",
              "Assessments",
              "Resources",
              full && can("reports") && "Reports",
            ]
              .filter(Boolean)
              .map((x) => (
                <button
                  className={tab === x ? "current" : ""}
                  key={x}
                  onClick={() => {
                    go(x);
                    pick("");
                  }}
                >
                  {x}
                </button>
              ))}
          </nav>
          {admin && tab === "Attendance" && <Archive {...{ p, run, reload }} />}
          {tab === "Overview" && (
            <>
              <div className="line">
                {admin ? (
                  <>
                    <button onClick={() => editor({ initial: p.settings })}>
                      Edit schedule
                    </button>
                    <button
                      onClick={() =>
                        editor({ initial: p.settings, duplicate: true })
                      }
                    >
                      Duplicate
                    </button>
                    {p.state !== "Cancelled" && (
                      <button
                        onClick={() =>
                          confirm("Cancel training and close signing?") &&
                          save({
                            ...p.settings,
                            state: "Cancelled",
                            version: p.version,
                          })
                        }
                      >
                        Cancel training
                      </button>
                    )}
                  </>
                ) : (
                  p.allow.some((x) =>
                    [
                      "create",
                      "dates",
                      "times",
                      "links",
                      "locations",
                      "modules",
                      "resources",
                      "cancel",
                    ].includes(x),
                  ) && (
                    <button onClick={() => editor(p)}>Manage sessions</button>
                  )
                )}
              </div>
              {open.map(card)}
              <h2>Upcoming</h2>
              {p.days
                .filter((d) => !d.finished && !open.includes(d))
                .slice(0, 2)
                .map(card)}
              {!p.days.some((d) => !d.finished && !open.includes(d)) && (
                <p>No upcoming dates</p>
              )}
              <details>
                <summary>
                  Completed dates · {p.days.filter((d) => d.finished).length}
                </summary>
                {p.days.filter((d) => d.finished).map(card)}
              </details>
              {!student && (
                <>
                  <h3>Recent changes</h3>
                  {p.changes.map((x) => (
                    <p key={x.at}>
                      {stamp(x.at, p.zone)} · {x.label} {x.dates.join(", ")}
                    </p>
                  ))}
                </>
              )}
            </>
          )}
          {["Schedule", "Attendance"].includes(tab) && (
            <>
              <div className="line">
                <Field
                  type="date"
                  label="Training date"
                  value={date}
                  onChange={jump}
                />
                {tab === "Schedule" ? (
                  <>
                    <Field
                      label="View"
                      options={["List", "Week", "Month"]}
                      value={mode}
                      onChange={view}
                    />
                    {p.state === "Published" && (
                      <button onClick={() => calendar(p, p.slots)}>
                        Download calendar
                      </button>
                    )}
                  </>
                ) : full ? (
                  <>
                    <Field
                      label="Name, email or client"
                      value={query}
                      onChange={search}
                    />
                    <Field
                      label="Status"
                      options={["", ...statuses]}
                      value={status}
                      onChange={filter}
                    />
                  </>
                ) : (
                  student && <Reports {...{ p, run, student }} />
                )}
              </div>
              {tab === "Schedule" && mode !== "List" ? (
                <Calendar {...{ p, mode, pick: jump }} />
              ) : (
                p.days.filter((d) => !date || d.date === date).map(card)
              )}
              {tab === "Schedule" &&
                p.slots
                  .filter(
                    (x) => x.cancel && !p.days.some((d) => d.date === x.date),
                  )
                  .map((x) => (
                    <p key={x.key}>
                      {x.date} · {x.module} cancelled
                    </p>
                  ))}
            </>
          )}
          {tab === "Participants" && (
            <section>
              <Field label="Name, email or client" value={query} onChange={search} />
              {p.roster
                .filter((x) =>
                  (x.name + " " + x.client)
                    .toLowerCase()
                    .includes(query.toLowerCase()),
                )
                .map((x) => (
                  <p key={x.id}>
                    {x.name} · {x.role} · {x.client}
                  </p>
                ))}
            </section>
          )}
          {tab === "Learning Progress" && (
            <section>
              {(student || full) && <Analytics p={p} />}
              <h3>Completed chapters</h3>
              {p.progress.map((x) => (
                <p key={x.id}>
                  {p.roster.find((y) => y.id === x.id)?.name} · {x.count}
                </p>
              ))}
              {full && (
                <details>
                  <summary>LMS join clicks · attendance recorded during allowed window; duration not verified</summary>
                  {p.joins.map((x) => (
                    <p key={x._id}>
                      {p.roster.find((y) => y.id === x.user)?.name} ·{" "}
                      {stamp(x.at, p.zone)}
                    </p>
                  ))}
                </details>
              )}
            </section>
          )}
          {tab === "Assessments" && (
            <section>
              <h3>Published assignments</h3>
              {p.tasks.map((x) => (
                <p key={x._id}>{x.title}</p>
              ))}
              {!p.tasks.length && <p>No published assignments</p>}
              {(student || admin) && (
                <a href={admin ? "/admin/assignments" : "/student/assignments"}>
                  Open assignments ↗
                </a>
              )}
              {student && <a href="/student/exams">My exams ↗</a>}
            </section>
          )}
          {tab === "Resources" && (
            <section>
              {p.slots
                .filter((x) => x.resource || x.recording)
                .map((x) => (
                  <p key={x.key}>
                    {x.module} {x.resource && <a href={x.resource}>Material</a>}{" "}
                    {x.recording && <a href={x.recording}>Recording</a>}
                  </p>
                ))}
              {!p.slots.some((x) => x.resource || x.recording) && (
                <p>No session materials yet</p>
              )}
              {(admin || student) && (
                <a
                  href={
                    (admin ? "/admin/courses/" : "/student/course/") + p.course
                  }
                >
                  Course materials ↗
                </a>
              )}
            </section>
          )}
          {tab === "Reports" && <Reports {...{ p, run }} key={p.batch} />}
        </>
      )}
    </div>
  );
}

function LazyRegister(props) {
  const [open, set] = useState(false);
  return (
    <details onToggle={(e) => set(e.currentTarget.open)}>
      <summary>View attendance</summary>
      {open && <Register {...props} />}
    </details>
  );
}

function Archive({ p, run, reload }) {
  const [list, set] = useState([]),
    [record, show] = useState(),
    url = "/training/" + p.batch + "/history";
  const open = (date) =>
    run(async () => {
      show((await api.get(url, { params: { date } })).data);
    });
  return (
    <details
      onToggle={(e) =>
        e.currentTarget.open &&
        run(async () => set((await api.get(url)).data.snapshots))
      }
    >
      <summary>Historical register · archived participants</summary>
      {list.map((d) => (
        <button key={d.date} onClick={() => open(d.date)}>
          {d.date} · {d.label}
        </button>
      ))}
      {record && (
        <article key={record.day.date}>
          <h3>{record.day.date}</h3>
          <Register
            p={{ ...p, ...record }}
            day={record.day}
            query=""
            status=""
            run={run}
            reload={async (msg) => {
              await reload(msg);
              await open(record.day.date);
            }}
          />
        </article>
      )}
    </details>
  );
}
