import { useState, useEffect } from "react";
import api from "../services/api";
import { Field, dayLabel, hours } from "./common";
const uid = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
const defaults = ["view", "participants", "attendance", "qr"];
const toggle = (a, x) => (a.includes(x) ? a.filter((v) => v !== x) : [...a, x]);
const fresh = {
  course: "",
  batch: "",
  title: "",
  zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  delivery: "Online live",
  tutors: [],
  learners: [],
  slots: [],
  rights: {},
  clients: {},
  window: "hours",
  method: "simple",
  minimum: 80,
  required: false,
  before: 0,
  after: 0,
  qr: 0,
  alerts: [],
};
const base = [
  { module: "Morning", start: "09:00", end: "12:30" },
  { module: "Afternoon", start: "13:30", end: "17:00" },
];
function local(ms, zone) {
  const d = new Date(ms);
  return {
    date: d.toLocaleDateString("sv-SE", { timeZone: zone }),
    time: d.toLocaleTimeString("en-GB", {
      timeZone: zone,
      hour: "2-digit",
      minute: "2-digit",
    }),
  };
}
export function Slots({ d, set, allow, people }) {
  const patch = (i, v) =>
    set({ slots: d.slots.map((s, k) => (k === i ? { ...s, ...v } : s)) });
  return (
    <>
      {d.slots.map((s, i) => {
        const f = (k, label, type, perm, options) => (
          <Field
            label={label}
            type={type}
            options={options}
            value={s[k]}
            disabled={allow && !s.new && !allow.includes(perm)}
            onChange={(v) => patch(i, { [k]: v })}
          />
        );
        return (
          <article key={s.key}>
            <div className="fields">
              {f("date", "Date", "date", "dates")}
              {f("start", "Start", "time", "times")}
              {f("end", "End", "time", "times")}
              {f("module", "Module", "text", "modules")}
              {f(
                "tutor",
                "Tutor",
                "text",
                "assign",
                people.map((t) => [t.id, t.name]),
              )}
            </div>
            <details>
              <summary>Location, links & notes</summary>
              <div className="fields">
                {f("location", "Room", "text", "locations")}
                {f("link", "Meeting URL", "url", "links")}
                {f("notes", "Session notes", "text", "modules")}
                {f("resource", "Material URL", "url", "resources")}
                {f("recording", "Recording URL", "url", "resources")}
              </div>
            </details>
            <div className="line">
              {f("break", "Break", "checkbox", "assign")}
              {f("cancel", "Cancelled", "checkbox", "cancel")}
              {(!allow || s.new) && (
                <button
                  onClick={() => set({ slots: d.slots.filter((x) => x !== s) })}
                >
                  Remove
                </button>
              )}
            </div>
          </article>
        );
      })}
      {(!allow || allow.includes("create")) && (
        <button
          onClick={() =>
            set({
              slots: [
                ...d.slots,
                {
                  ...base[0],
                  date: d.slots.at(-1)?.date || d.start,
                  tutor: people[0]?.id,
                  key: uid(),
                  new: true,
                },
              ],
            })
          }
        >
          + Add session
        </button>
      )}
    </>
  );
}
export default function Editor({ initial, duplicate, close, save, run }) {
  const [c, catalog] = useState(),
    [d, update] = useState(
      initial
        ? {
            ...initial,
            start: initial.slots[0]?.date,
            end: initial.slots.at(-1)?.date,
            version: initial.__v,
            ...(duplicate
              ? {
                  batch: "",
                  version: null,
                  rights: {},
                  extraDays: {},
                  exception: "",
                  until: "",
                  changes: [],
                  state: "Draft",
                  learners: [],
                  clients: {},
                  slots: initial.slots.map((x) => ({ ...x, live: "" })),
                }
              : {}),
          }
        : fresh,
    );
  const [step, go] = useState(0),
    [week, days] = useState([0, 1, 2, 3, 4, 5, 6]),
    [template, slots] = useState(base),
    [q, search] = useState(""),
    [members, membersSet] = useState([]),
    [memberPage, setMemberPage] = useState(1),
    [memberTotal, setMemberTotal] = useState(0),
    [known, setKnown] = useState({}),
    [picker, setPicker] = useState(false),
    [newLearner,setNewLearner]=useState(null),
    [credentials,setCredentials]=useState(null),
    [summary, review] = useState([]);
  const set = (v) => update((old) => ({ ...old, ...v }));
  const load = () =>
    run(async () => catalog((await api.get("/training/catalog")).data));
  useEffect(() => {
    load();
  }, []);
  useEffect(()=>{
    if(!d.batch)return;
    let alive=true;
    const timer=setTimeout(()=>run(async()=>{
      const {data}=await api.get("/training/"+d.batch+"/members",{params:{q,page:memberPage,limit:30}});
      if(alive){membersSet(data.items);setMemberTotal(data.total);setKnown(old=>({...old,...Object.fromEntries(data.items.map(x=>[x._id,x.name]))}));}
    }),250);
    return ()=>{alive=false;clearTimeout(timer);};
  },[d.batch,q,memberPage]);
  if (!c) return <p>Loading courses…</p>;
  const field = (k, label, type, options, disabled) => (
    <Field
      {...{ label, type, options, disabled }}
      value={d[k]}
      onChange={(x) => set({ [k]: x })}
    />
  );
  const batch = c.batches.find(
      (x) => x._id === d.batch && x.courseId === d.course,
    ),
    filtered = members;
  const tutors = c.tutors
    .filter((x) => d.tutors.includes(x._id))
    .map((x) => ({ id: x._id, name: x.name }));
  function select(id) {
    const b = c.batches.find((x) => x._id === id);
    if (!b) return;
    const t = b.tutorId;
    set({
      batch: id,
      title: d.title || b.name,
      start: b.startDate.slice(0, 10),
      end: b.endDate.slice(0, 10),
      learners: b.students,
      tutors: t && !d.tutors.length ? [t] : d.tutors,
      rights: t && !d.tutors.length ? { [t]: defaults } : d.rights,
    });
  }
  function apply() {
    const list = [];
    for (let t = Date.parse(d.start); t <= Date.parse(d.end); t += 86400000) {
      const a = new Date(t);
      if (week.includes(a.getUTCDay()))
        for (const v of template)
          list.push({
            ...v,
            date: a.toISOString().slice(0, 10),
            key: uid(),
            tutor: d.tutors[0],
          });
      if (list.length > 1000) throw Error("Select fewer dates");
    }
    if (!list.length) throw Error("Choose a valid date range and weekdays");
    if (
      !d.slots.length ||
      confirm("Replace current sessions with this pattern?")
    )
      set({ slots: list, extraDays: {} });
  }
  const presets = {
    "View only": ["view"],
    "Standard tutor": defaults,
    Scheduling: [
      "view",
      "create",
      "dates",
      "times",
      "links",
      "locations",
      "cancel",
      "modules",
    ],
    "Attendance management": [
      ...defaults,
      "correct",
      "timing",
      "evidence",
      "reports",
      "export",
    ],
    "Full assigned batch": c.permissions,
  };
  const steps = ["Training", "Schedule", "Participants", "Review"];
  const locked = !!initial && !duplicate;
  return (
    <section>
      <div className="line">
        <h2>{locked ? "Edit training" : "Create training"}</h2>
        <button onClick={close}>Close</button>
      </div>
      <div className="line">
        {steps.map((x, i) => (
          <b className={step === i ? "tag" : ""} key={x}>
            {i + 1} · {x}
          </b>
        ))}
      </div>
      {step === 0 && (
        <>
          <div className="fields">
            <Field
              label="Course"
              value={d.course}
              disabled={locked}
              options={[
                ["", "Select course"],
                ...c.courses.map((x) => [x._id, x.title]),
              ]}
              onChange={(course) => set({ course, batch: "", learners: [] })}
            />
            <Field
              label="Batch"
              value={d.batch}
              disabled={locked}
              options={[
                ["", "Select batch"],
                ...c.batches
                  .filter((x) => x.courseId === d.course)
                  .map((x) => [x._id, x.name]),
              ]}
              onChange={select}
            />
            {!locked && (
              <a href="/admin/batches" target="_blank">
                Create or enrol in a batch ↗
              </a>
            )}
            {!locked && <button onClick={load}>Refresh choices</button>}
            {field("title", "Training title")}
            <label>
              Delivery
              <input
                list="delivery-options"
                value={d.delivery}
                onChange={(e) => set({ delivery: e.target.value })}
              />
              <datalist id="delivery-options">
                {[
                  "Online live",
                  "Physical classroom",
                  "Hybrid",
                  "Practical",
                  "Other",
                ].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </datalist>
            </label>
            {field(
              "zone",
              "Time zone",
              "text",
              ["UTC", ...Intl.supportedValuesOf("timeZone")]
                .filter((x, i, a) => a.indexOf(x) === i)
                .concat(d.zone)
                .filter((x, i, a) => a.indexOf(x) === i),
            )}
            {field("location", "Location")}
            {field("link", "Meeting link", "url")}
            {field("client", "Client organisation")}
          </div>
          <p>
            Delivery examples · Online live, classroom, hybrid, practical or
            your own method
          </p>
          <h3>Assigned tutors</h3>
          <div className="line">
            {c.tutors.map((x) => (
              <Field
                key={x._id}
                type="checkbox"
                label={x.name}
                value={d.tutors.includes(x._id)}
                onChange={() =>
                  set({
                    tutors: toggle(d.tutors, x._id),
                    rights: { ...d.rights, [x._id]: defaults },
                  })
                }
              />
            ))}
          </div>
          <details>
            <summary>Signing rules, attendance target & reminders</summary>
            <div className="fields">
              {field("method", "Confirmation", null, [
                "simple",
                "typed",
                "drawn",
              ])}
              {field("window", "Signing opens", null, [
                ["hours", "First to last class"],
                ["day", "Entire training day"],
              ])}
              {field("before", "Minutes before", "number")}
              {field("after", "Minutes after", "number")}
              {field("exception", "Reopen date", "date")}
              <Field
                type="datetime-local"
                label="Expiry (your device time)"
                value={
                  d.until
                    ? new Date(
                        +new Date(d.until) -
                          new Date(d.until).getTimezoneOffset() * 60000,
                      )
                        .toISOString()
                        .slice(0, 16)
                    : ""
                }
                onChange={(v) =>
                  set({ until: v ? new Date(v).toISOString() : null })
                }
              />
              {field("qr", "QR minutes · 0 disables", "number")}
              {field("minimum", "Minimum % of days", "number")}
              {field("basis", "Attendance target basis", "select", [
                "days",
                "hours",
              ])}
              {field(
                "excludeExcused",
                "Exclude excused absences from targets",
                "checkbox",
              )}
              {field("required", "Require for training completion", "checkbox")}
            </div>
            <h3>Notify participants</h3>
            <div className="line">
              {[
                "Published",
                "Upcoming",
                "Changed",
                "Timing",
                "Link",
                "Cancelled",
                "Pending",
                "Low",
              ].map((x) => (
                <Field
                  key={x}
                  label={x}
                  type="checkbox"
                  value={d.alerts.includes(x)}
                  onChange={() => set({ alerts: toggle(d.alerts, x) })}
                />
              ))}
            </div>
          </details>
        </>
      )}
      {step === 1 && (
        <>
          <h3>Repeat sessions · {d.zone}</h3>
          <div className="line">
            {field("start", "From", "date")}
            {field("end", "Through", "date")}
            <button onClick={() => days([0, 6])}>Weekends</button>
            <button onClick={() => days([0, 1, 2, 3, 4, 5, 6])}>
              Every day
            </button>
          </div>
          <div className="line">
            {"Sun Mon Tue Wed Thu Fri Sat".split(" ").map((x, i) => (
              <Field
                key={x}
                label={x}
                type="checkbox"
                value={week.includes(i)}
                onChange={() => days(toggle(week, i))}
              />
            ))}
          </div>
          {template.map((x, i) => (
            <div className="line" key={i}>
              {["module", "start", "end", "break"].map((k, j) => (
                <Field
                  key={k}
                  label={k}
                  type={["text", "time", "time", "checkbox"][j]}
                  value={x[k]}
                  onChange={(v) =>
                    slots(template.map((t) => (t === x ? { ...t, [k]: v } : t)))
                  }
                />
              ))}
              <button onClick={() => slots(template.filter((t) => t !== x))}>
                Remove
              </button>
            </div>
          ))}
          <div className="line">
            <button onClick={() => slots([...template, base[0]])}>
              + Time slot
            </button>
            <button className="primary" onClick={() => run(apply)}>
              Apply same schedule to all selected days
            </button>
          </div>
          {c.live
            .filter((x) => x.batchId === d.batch)
            .map((x) => (
              <button
                key={x._id}
                onClick={() =>
                  run(() => {
                    const a = local(x.scheduledAt, d.zone);
                    set({
                      slots: [
                        ...d.slots,
                        {
                          key: uid(),
                          live: x._id,
                          date: a.date,
                          start: a.time,
                          end: local(
                            Date.parse(x.scheduledAt) + 60000 * x.duration,
                            d.zone,
                          ).time,
                          tutor: x.tutorId,
                          module: x.title,
                          link: x.meetingLink,
                          recording: x.recordingUrl,
                        },
                      ],
                    });
                  })
                }
              >
                Import live class · {x.title}
              </button>
            ))}
          <h3>{d.slots.length} slots</h3>
          <Slots {...{ d, set, people: tutors }} />
        </>
      )}
      {step === 2 && (
        <>
          <h3>
            {d.learners.length} learners · {batch.name}
          </h3>
          <button type="button" onClick={()=>{setNewLearner({name:"",email:"",mobile:""});setCredentials(null);}}>Create learner</button>
          {newLearner && <div className="fields">
            {["name","email","mobile"].map(k=><Field key={k} label={k} value={newLearner[k]} onChange={v=>setNewLearner(old=>({...old,[k]:v}))}/>)}
            <button onClick={()=>run(async()=>{
              const {data}=await api.post("/admin/users",{...newLearner,role:"student"});
              const result=data.data;
              setCredentials(result.credentials);setNewLearner(null);
              setKnown(v=>({...v,[result.user.id]:result.user.name}));
              set({learners:[...new Set([...d.learners,result.user.id])]});
            })}>Create and select</button>
            <button onClick={()=>setNewLearner(null)}>Cancel</button>
          </div>}
          {credentials && <div role="status">Learner created. Temporary password: <strong>{credentials.password}</strong> <button onClick={()=>navigator.clipboard.writeText(credentials.password)}>Copy</button> <button onClick={()=>setCredentials(null)}>Dismiss</button></div>}
          <button type="button" onClick={()=>setPicker(v=>!v)} aria-expanded={picker}>Choose learners ({d.learners.length})</button>
          <div className="line">{d.learners.map(id=><button type="button" key={id} onClick={()=>set({learners:d.learners.filter(x=>x!==id)})}>{known[id]||id.slice(-8)} ×</button>)}</div>
          {picker && <div className="fields">
            <Field label="Search name, email, mobile or client" value={q} onChange={v=>{search(v);setMemberPage(1);}}/>
            <button onClick={()=>run(async()=>{
              const {data}=await api.get("/training/"+d.batch+"/members",{params:{q,ids:1}});
              set({learners:[...new Set([...d.learners,...data.ids])]});
            })}>Select all filtered ({memberTotal})</button>
            <button onClick={()=>set({learners:[]})}>Clear</button>
            {filtered.map(x=><div className="line" key={x._id}>
              <Field type="checkbox" label={[x.name,x.email,x.mobile,x.client].filter(Boolean).join(" · ")} value={d.learners.includes(x._id)} onChange={()=>set({learners:toggle(d.learners,x._id),clients:{...d.clients,[x._id]:d.clients[x._id]||x.client||""}})}/>
              <Field label="Client override" value={d.clients[x._id]||x.client||""} onChange={v=>set({clients:{...d.clients,[x._id]:v}})}/>
            </div>)}
            <button disabled={memberPage===1} onClick={()=>setMemberPage(n=>n-1)}>Previous</button>
            <span>Page {memberPage} of {Math.max(1,Math.ceil(memberTotal/30))}</span>
            <button disabled={memberPage*30>=memberTotal} onClick={()=>setMemberPage(n=>n+1)}>Next</button>
          </div>}
          {tutors.map(({ name, id }) => {
            const change = (a) => set({ rights: { ...d.rights, [id]: a } }),
              a = d.rights[id] || [];
            return (
              <article key={id}>
                <Field
                  label={name + " · Batch permissions"}
                  options={["Custom", ...Object.keys(presets)]}
                  value={
                    Object.keys(presets).find(
                      (k) =>
                        presets[k].length === a.length &&
                        a.every((x) => presets[k].includes(x)),
                    ) || "Custom"
                  }
                  onChange={(k) => change(presets[k] || a)}
                />
                <div className="fields">
                  <details>
                    <summary>Extra signing dates for {name}</summary>
                    <p>
                      Teaching dates are included automatically. Add only
                      approved exceptions. Extra dates without teaching slots
                      carry zero teaching hours.
                    </p>
                    {[
                      ...new Set(
                        d.slots
                          .filter((x) => !x.cancel && !x.break)
                          .map((x) => x.date),
                      ),
                    ]
                      .filter(
                        (date) =>
                          !d.slots.some(
                            (x) =>
                              !x.cancel &&
                              !x.break &&
                              x.date === date &&
                              x.tutor === id,
                          ),
                      )
                      .map((date) => (
                        <Field
                          key={date}
                          label={dayLabel(date)}
                          type="checkbox"
                          value={d.extraDays?.[id]?.includes(date)}
                          onChange={() =>
                            set({
                              extraDays: {
                                ...d.extraDays,
                                [id]: toggle(d.extraDays?.[id] || [], date),
                              },
                            })
                          }
                        />
                      ))}
                  </details>
                  {c.permissions.map((x) => (
                    <Field
                      key={x}
                      label={x}
                      type="checkbox"
                      value={a.includes(x)}
                      onChange={() => change(toggle(a, x))}
                    />
                  ))}
                </div>
              </article>
            );
          })}
        </>
      )}
      {step === 3 && (
        <>
          <h2>
            {d.title} · {batch.name}
          </h2>
          <p>
            {d.delivery} · {d.zone} · {d.learners.length} learners · {d.method}{" "}
            confirmation
          </p>
          <h3>
            {summary.length} days ·{" "}
            {d.slots.filter((x) => !x.cancel && !x.break).length} sessions ·{" "}
            {hours(summary.reduce((n, x) => n + x.minutes, 0))} scheduled
          </h3>
          {summary.map((x) => (
            <article key={x.date}>
              <b>
                {dayLabel(x.date)} · {hours(x.minutes)} · {x.breaks} min between
                sessions
              </b>
              {d.slots
                .filter((a) => a.date === x.date)
                .sort((a, b) => a.start.localeCompare(b.start))
                .map((a) => (
                  <p key={a.key}>
                    {a.start}–{a.end} · {a.module} ·{" "}
                    {tutors.find((t) => t.id === a.tutor)?.name}{" "}
                    {a.break ? " · Break" : ""} {a.cancel ? " · Cancelled" : ""}{" "}
                    {a.location || d.location} {a.link || d.link} {a.notes}
                  </p>
                ))}
            </article>
          ))}
        </>
      )}
      <div className="line">
        {step > 0 && <button onClick={() => go(step - 1)}>Back</button>}
        {step < 3 ? (
          <button
            className="primary"
            onClick={() =>
              run(async () => {
                if (!batch || !d.title || !d.tutors.length)
                  throw Error("Choose a batch, title and tutor");
                if (step === 2)
                  review(
                    (
                      await api.put("/training/" + d.batch, {
                        ...d,
                        state: "Published",
                        preview: true,
                      })
                    ).data,
                  );
                go(step + 1);
              })
            }
          >
            Continue
          </button>
        ) : (
          (locked && initial.state === "Published"
            ? ["Published"]
            : ["Draft", "Published"]
          ).map((state) => (
            <button
              key={state}
              className={state === "Published" ? "primary" : ""}
              onClick={() => save({ ...d, state })}
            >
              {state === "Draft" ? "Save as draft" : "Publish schedule"}
            </button>
          ))
        )}
      </div>
    </section>
  );
}
