import { atomic, Revision, Access } from "./atomic.js";
import { assigned, minutes } from "./metrics.js";
import { queueNotice } from "./notify.js";
import { inspectFile } from "./storage.js";
import { capture, freeze, teachers, extendToday, Snapshot } from "./history.js";
import { validateHours, verifyContext, bulk } from "./verify.js";
import { seal, readEvidence } from "./evidence.js";
import { Router } from "express";
import rateLimit from "express-rate-limit";
import { DateTime } from "luxon";
import jwt from "jsonwebtoken";
import QRCode from "qrcode";
import auth from "../middleware/authMiddleware.js";
import roles from "../middleware/roleMiddleware.js";
import User from "../models/User.js";
import PartnerInstitute from "../models/PartnerInstitute.js";
import Batch from "../models/Batch.js";
import Course from "../models/Course.js";
import Live from "../models/LiveClass.js";
import Progress from "../models/ChapterProgress.js";
import Assignment from "../models/Assignment.js";
import {
  Plan,
  Daily,
  Join,
  permissions,
  statuses,
  days,
  normalize,
  tutorEdit,
  check,
  valid,
  str,
  url,
  num,
  time,
} from "./domain.js";
import report from "./report.js";

const router = Router();
export default router;
const oid = (x) => typeof x === "string" && /^[a-f\d]{24}$/i.test(x);
const limit = rateLimit({
  windowMs: 60000,
  limit: 60,
  message: { message: "Please wait a minute before submitting again." },
  keyGenerator: (r) => r.user.id,
});
const staff = (r) => ["admin", "super_admin"].includes(r.user.role);
router.use(
  rateLimit({
    windowMs: 60000,
    limit: 4000,
    message: { message: "High classroom traffic. Please retry in one minute." },
  }),
  auth,
  rateLimit({
    windowMs: 60000,
    limit: 120,
    keyGenerator: (r) => r.user.id,
    message: { message: "Please wait a minute before making more requests." },
  }),
  roles(["admin", "super_admin", "student", "tutor"]),
  (r, s, next) => {
    s.set("Cache-Control", "private, no-store");
    next();
  },
);
router.get("/catalog", async (r, s) => {
  check(staff(r));
  const [courses, batches, tutors, live] = await Promise.all([
    Course.find().select("title"),
    Batch.find().select("courseId name startDate endDate students tutorId"),
    User.find(
      {
        role: { $in: ["tutor", "admin", "super_admin"] },
        disabled: { $ne: true },
      },
      "name",
    ),
    Live.find(
      { status: { $ne: "cancelled" }, batchId: { $ne: null } },
      "batchId title tutorId scheduledAt duration meetingLink recordingUrl",
    ),
  ]);
  s.json({ courses, batches, tutors, live, permissions });
});
async function context(r, p) {
  const b = await Batch.findOne(
    { _id: p.batch, courseId: p.course },
    "name students",
  );
  if (!b) return;
  const me = r.user.id,
    admin = staff(r),
    student = r.user.role === "student";
  const enrolled = new Set(b.students.map(String));
  const learners = p.learners.filter((id) => enrolled.has(id));
  const selected = new Set(learners);
  const allow = admin ? permissions : student ? [] : p.rights[me] || [];
  if (
    !admin &&
    (p.state === "Draft" ||
      !(student
        ? selected.has(me)
        : p.tutors.includes(me) && allow.includes("view")))
  )
    return;
  if (
    ["/sign", "/qr", "/join", "/window"].includes(r.path) ||
    r.path.endsWith("/sign")
  )
    return { p, b, me, admin, student, allow, learners, roster: [] };
  const people = await User.find(
    {
      _id: {
        $in: [
          ...p.tutors,
          ...(allow.includes("participants") || admin
            ? learners
            : student
              ? [me]
              : []),
        ],
      },
    },
    "name email role partnerInstitute",
  ).lean();
  const roster = people
    .filter((x) =>
      x.role !== "student"
        ? p.tutors.includes(String(x._id))
        : x.role === "student" && selected.has(String(x._id)),
    )
    .map((x) => ({
      id: String(x._id),
      name: x.name,
      role: x.role === "student" ? "student" : "tutor",
      ...(allow.includes("participants")
        ? { client: p.clients?.[x._id] || p.client, email: x.email }
        : {}),
    }));
  return { p, b, me, admin, student, allow, learners, roster };
}
router.get("/", async (r, s) => {
  const admin = staff(r),
    student = r.user.role === "student";
  const filter = admin
    ? {}
    : {
        [student ? "learners" : "tutors"]: r.user.id,
        state: { $ne: "Draft" },
      };
  if (r.query.batch) {
    valid(oid(r.query.batch));
    filter.batch = r.query.batch;
  }
  const { from, to, q } = r.query;
  if (from || to) {
    valid(
      [from, to].every(
        (v) => !v || (typeof v === "string" && DateTime.fromISO(v).isValid),
      ),
    );
    valid(
      !from || !to || from <= to,
      "The end date must follow the start date.",
    );
    filter.slots = {
      $elemMatch: {
        date: {
          ...(from ? { $gte: from } : {}),
          ...(to ? { $lte: to } : {}),
        },
      },
    };
  }
  if (q) {
    const re = new RegExp(
      str(q, 80).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
      "i",
    );
    const ids = await Batch.distinct("_id", { name: re }),
      courses = await Course.distinct("_id", { title: re });
    filter.$or = [
      { title: re },
      { batch: { $in: ids } },
      { course: { $in: courses } },
      ...(!student ? [{ client: re }] : []),
    ];
  }
  const page = Number(r.query.page || 1),
    size = Number(r.query.size || 10);
  valid(
    Number.isSafeInteger(page) &&
      page >= 1 &&
      page < 100000 &&
      Number.isInteger(size) &&
      size >= 1 &&
      size <= 25,
  );
  if (r.query.index === "1") {
    if (student)
      filter.batch = {
        $in: await Batch.distinct("_id", { students: r.user._id }),
      };
    else if (!admin) filter["rights." + r.user.id] = "view";
    const list = await Plan.find(filter, "title batch course state")
      .sort({ updatedAt: -1, _id: 1 })
      .skip((page - 1) * size)
      .limit(size + 1)
      .populate({ path: "batch", select: "name", model: Batch })
      .populate({ path: "course", select: "title", model: Course })
      .lean();
    return s.json({
      page,
      more: list.length > size,
      choices: list
        .slice(0, size)
        .filter((x) => x.batch)
        .map((x) => ({
          batch: x.batch._id,
          title: x.title,
          courseName: x.course?.title,
          batchName: x.batch.name,
        })),
    });
  }
  const plans = await Plan.find(filter)
    .sort({ updatedAt: -1, _id: 1 })
    .skip((page - 1) * size)
    .limit(size);
  const items = [];
  for (const p of plans) {
    const c = await context(r, p);
    if (!c) continue;
    const { b, me, allow, roster, learners } = c;
    const course = await Course.findById(p.course, "title");
    const full = allow.includes("participants") && allow.includes("attendance");
    const ids = full ? roster.map((x) => x.id) : [me];
    const light = r.query.light === "1";
    const period = light
      ? {
          date: {
            $in: days(p)
              .filter((x) => x.today || x.open)
              .map((x) => x.date),
          },
        }
      : { ...(from || to ? { date: filter["slots.date"] } : {}) };
    const rows = await Daily.find({
      batch: p.batch,
      user: { $in: ids },
      ...period,
    })
      .select("user date signedAt method source verification history.at __v")
      .lean();
    const progress = light
      ? []
      : await Progress.find(
          {
            courseId: p.course,
            studentId: {
              $in: allow.includes("participants") ? learners : [me],
            },
          },
          "studentId completedChapters",
        );
    const tasks = light
      ? []
      : await Assignment.find(
          { courseId: p.course, isPublished: true },
          "title",
        );
    const joins =
      full && !light
        ? await Join.find(
            { batch: p.batch, user: { $in: ids } },
            "user slot at",
          )
        : [];
    const {
      title,
      zone,
      state,
      delivery,
      location,
      link,
      minimum,
      required,
      method,
      slots,
    } = p;
    const info = {
      title,
      zone,
      state,
      delivery,
      location,
      link: student ? (link ? "available" : "") : link,
      minimum,
      required,
      method,
      slots: student ? slots.map(x=>({...x,link:x.link?"available":""})) : slots,
      version: p.__v,
      batch: p.batch,
      batchName: b.name,
      course: p.course,
      courseName: course?.title,
      allow,
      roster,
      days: days(p).map((d) => {
        const eligible = teachers(p, d.date);
        return {
          ...d,
          ...(!student ? { teachers: eligible } : {}),
          eligible: student || eligible.includes(me),
          myMinutes: student
            ? d.minutes
            : minutes(
                p.slots.filter(
                  (x) =>
                    x.date === d.date &&
                    !x.break &&
                    !x.cancel &&
                    x.tutor === me,
                ),
              ),
          ...(!student
            ? {
                tutorMinutes: Object.fromEntries(
                  eligible.map((id) => [
                    id,
                    minutes(
                      p.slots.filter(
                        (x) =>
                          x.date === d.date &&
                          !x.break &&
                          !x.cancel &&
                          x.tutor === id,
                      ),
                    ),
                  ]),
                ),
              }
            : {}),
        };
      }),
      tasks,
      joins,
      progress: progress.map((x) => ({
        id: x.studentId,
        count: x.completedChapters.length,
      })),
      rows: rows.map(
        ({
          user,
          date,
          signedAt,
          verification,
          source,
          method,
          history,
          __v,
        }) => ({
          version: __v ?? 0,
          user,
          date,
          signedAt,
          method,
          source,
          amended: !!history?.length,
          verification: full
            ? verification
            : { status: verification?.status, hours: verification?.hours, source: verification?.source },
          ...(admin ? { history } : {}),
        }),
      ),
    };
    if (!student)
      Object.assign(info, {
        count: learners.length,
        changes: p.changes,
        client: p.client,
        qr: p.qr,
      });
    if (admin) Object.assign(info, { settings: p.toObject() });
    info.basis = p.basis;
    info.excludeExcused = p.excludeExcused;
    if (!student && p.slots.some((x) => x.live)) {
      const linked = await Live.find({
        _id: { $in: p.slots.map((x) => x.live).filter(oid) },
      }).lean();
      info.drift = p.slots
        .filter(
          (x) =>
            x.live &&
            !linked.some(
              (l) =>
                String(l._id) === x.live &&
                String(l.batchId) === String(p.batch) &&
                String(l.tutorId) === x.tutor &&
                +l.scheduledAt === x.from &&
                l.duration * 60000 === x.to - x.from &&
                l.status !== "cancelled" &&
                (l.meetingLink || "") === (x.link || ""),
            ),
        )
        .map((x) => x.date + " " + x.start);
    }
    items.push(info);
  }
  s.json({
    serverTime: DateTime.now().toMillis(),
    items,
    role: r.user.role,
    me: r.user.id,
    name: r.user.name,
  });
});
router.use("/:batch", async (r, s, next) => {
  valid(oid(r.params.batch));
  if (r.method === "POST" && ["/sign", "/bulk", "/correct"].includes(r.path))
    return next();
  const p = await Plan.findOne({ batch: r.params.batch });
  if (p) {
    r.ctx = await context(r, p);
    check(r.ctx);
  } else check(staff(r) && (r.method === "PUT" || r.path === "/members"));
  next();
});
router.get("/:batch/window", async (r, s) => {
  const { p, me, student } = r.ctx;
  const list = days(p);
  const rows = await Daily.find(
    {
      batch: p.batch,
      user: me,
      date: { $in: list.filter((d) => d.today || d.open).map((d) => d.date) },
    },
    "date user signedAt",
  ).lean();
  s.json({
    version: p.__v,
    serverTime: +DateTime.now(),
    rows,
    days: list.map((d) => ({
      ...d,
      eligible: student || teachers(p, d.date).includes(me),
    })),
  });
});
router.get("/:batch/members", async (r,s)=>{
  check(staff(r));
  const b=await Batch.findById(r.params.batch);
  valid(b);
  const q=String(r.query.q||"").trim().slice(0,100);
  const page=Math.max(1,Math.min(100000,Number.parseInt(r.query.page)||1));
  const limit=Math.max(1,Math.min(100,Number.parseInt(r.query.limit)||30));
  const filter={role:"student"};
  if(q){
    const rx=new RegExp(q.replace(/[.*+?^$${}()|[\]\\]/g,"\\$&"),"i");
    const institutes=await PartnerInstitute.find({name:rx},"_id").lean();
    filter.$or=[{name:rx},{email:rx},{mobile:rx},{partnerInstitute:{$in:institutes.map(x=>x._id)}}];
  }
  if(r.query.ids==="1"){
    const count=await User.countDocuments(filter);
    valid(count<=10000,"Narrow the search to at most 10,000 learners");
    return s.json({ids:(await User.find(filter,"_id").lean()).map(x=>String(x._id)),total:count});
  }
  const [total,items]=await Promise.all([User.countDocuments(filter),User.find(filter,"name email mobile partnerInstitute").sort({name:1,_id:1}).skip((page-1)*limit).limit(limit).populate("partnerInstitute","name").lean()]);
  s.json({items:items.map(x=>({...x,client:x.partnerInstitute?.name||""})),total,page,limit});
});
function configure(p, d) {
  valid(["Published", "Cancelled", "Draft"].includes(d.state));
  valid(["simple", "typed", "drawn"].includes(d.method));
  valid(["day", "hours"].includes(d.window));
  p.excludeExcused = d.excludeExcused === true;
  p.basis = d.basis === "hours" ? "hours" : "days";
  const title = str(d.title),
    delivery = str(d.delivery);
  valid(title && delivery, "Enter a title and delivery method");
  const tutors = [...new Set(d.tutors)],
    learners = [...new Set(d.learners)];
  valid(
    tutors.length && [...tutors, ...learners].every(oid),
    "Select valid tutors and learners",
  );
  const rights = Object.fromEntries(
    tutors.map((id) => [
      id,
      permissions.filter((k) => d.rights?.[id]?.includes(k)),
    ]),
  );
  const clients = Object.fromEntries(
    learners.map((id) => [id, str(d.clients?.[id])]),
  );
  const exception = str(d.exception);
  if (exception)
    valid(
      DateTime.fromISO(exception).isValid && DateTime.fromISO(d.until).isValid,
      "Set an exception expiry",
    );
  Object.assign(p, {
    title,
    delivery,
    zone: str(d.zone),
    client: str(d.client),
    link: url(d.link),
    location: str(d.location),
    state: d.state,
    method: d.method,
    window: d.window,
    before: num(d.before, 1440),
    after: num(d.after, 1440),
    exception,
    until: exception ? new Date(d.until) : null,
    qr: num(d.qr, 120),
    minimum: num(d.minimum, 100),
    required: d.required === true,
    alerts: [
      "Published",
      "Upcoming",
      "Changed",
      "Timing",
      "Link",
      "Cancelled",
      "Pending",
      "Low",
    ].filter((x) => d.alerts?.includes(x)),
    extraDays: Object.fromEntries(
      tutors.map((id) => [
        id,
        Array.isArray(d.extraDays?.[id])
          ? [...new Set(d.extraDays[id].map((x) => str(x, 10)))]
          : [],
      ]),
    ),
    tutors,
    learners,
    rights,
    clients,
  });
}
router.put(
  "/:batch",
  limit,
  atomic(async (r, s) => {
    const latest = await Plan.findOne({ batch: r.params.batch });
    check(
      (latest?.__v ?? null) === (r.ctx?.p.__v ?? null),
      "Schedule changed. Refresh before saving.",
      409,
    );
    if (latest) {
      r.ctx = await context(r, latest);
      check(r.ctx);
    }
    const b = await Batch.findById(r.params.batch);
    valid(b, "Unknown batch");
    const enrolled = new Set(b.students.map(String));
    const d = r.body,
      p = r.ctx?.p || new Plan({ batch: b._id, course: b.courseId }),
      old = p.toObject();
    check(
      p.isNew ? d.version == null : d.version === p.__v,
      "Schedule changed. Refresh and retry.",
      409,
    );
    if (staff(r)) {
      configure(p, d);
      valid(
        (await User.countDocuments({
            _id: { $in: p.learners },
            role: "student",
          })) === p.learners.length,
        "Choose valid learners",
      );
      valid(new Set([...enrolled,...p.learners]).size <= b.maxStudents,"Selected learners exceed batch capacity");
      valid(b.status!=="completed" || p.learners.every(id=>enrolled.has(id)), "Cannot add new learners to a completed batch");
      valid(
        (await User.countDocuments({
          _id: { $in: p.tutors },
          role: { $in: ["tutor", "admin", "super_admin"] },
          disabled: { $ne: true },
        })) === p.tutors.length,
        "Invalid tutor",
      );
    } else
      check(
        p.state === "Published" &&
          Object.keys(d).every((k) =>
            ["slots", "version", "preview", "reason"].includes(k),
          ),
      );
    const list = normalize(p, d.slots);
    if (!staff(r)) {
      check(
        r.ctx.allow.some((x) =>
          [
            "dates",
            "times",
            "links",
            "locations",
            "resources",
            "modules",
            "cancel",
            "create",
          ].includes(x),
        ),
      );
      tutorEdit(old.slots, list, r.ctx.allow);
    }
    p.slots = list;
    const scheduled = new Set(days(p).map((d) => d.date));
    for (const dates of Object.values(p.extraDays || {}))
      valid(
        dates.every((date) => scheduled.has(date)),
        "Tutor exceptions must match an active teaching day.",
      );
    if (
      staff(r) &&
      !p.isNew &&
      p.state === "Draft" &&
      old.state === "Published"
    )
      valid(
        false,
        "Cancel a published schedule instead of reverting it to draft",
      );
    const previous = await Daily.distinct("date", { batch: p.batch });
    valid(
      !previous.length || old.zone === p.zone,
      "Keep the original attendance timezone",
    );
    const others = await Plan.find(
      { _id: { $ne: p._id }, state: "Published", tutors: { $in: p.tutors } },
      "slots",
    );
    const live = await Live.find({
      tutorId: { $in: p.tutors },
      status: { $in: ["scheduled", "live"] },
    });
    if (p.state !== "Cancelled")
      for (const a of list.filter((x) => !x.break && !x.cancel)) {
        const conflict =
          others.some((o) =>
            o.slots.some(
              (x) =>
                !x.cancel &&
                !x.break &&
                x.tutor === a.tutor &&
                x.from < a.to &&
                x.to > a.from,
            ),
          ) ||
          live.some(
            (x) =>
              String(x.tutorId) === a.tutor &&
              +x.scheduledAt < a.to &&
              +x.scheduledAt + x.duration * 60000 > a.from &&
              !(
                x.id === a.live &&
                String(x.batchId) === b.id &&
                +x.scheduledAt === a.from &&
                x.duration * 60000 === a.to - a.from
              ),
          );
        valid(
          !conflict,
          "Tutor already booked on " + a.date + " at " + a.start,
        );
      }
    if (d.preview) return s.json(days(p));
    if (!p.isNew) valid(str(d.reason, 800), "Explain the schedule change.");
    const changed = list.filter(
      (x, i) => JSON.stringify(x) !== JSON.stringify(old.slots[i]),
    );
    const events =
      p.state === "Cancelled"
        ? ["Cancelled"]
        : old.state !== "Published"
          ? ["Published"]
          : [
              "Changed",
              ...(changed.some((x) => x.cancel) ? ["Cancelled"] : []),
              ...(old.link !== p.link ||
              changed.some(
                (x) => old.slots.find((y) => x.key === y.key)?.link !== x.link,
              )
                ? ["Link"]
                : []),
              ...(changed.some(
                (x) =>
                  old.slots.find((y) => x.key === y.key)?.from !== x.from ||
                  old.slots.find((y) => x.key === y.key)?.to !== x.to,
              )
                ? ["Timing"]
                : []),
            ];
    p.updatedBy = r.user._id;
    p.changes = [
      {
        at: new Date(),
        label: events.join(" · "),
        dates: [...new Set(changed.map((x) => x.date))].slice(0, 10),
      },
      ...p.changes.slice(0, 9),
    ];
    await Plan.init();
    if (!p.isNew) await freeze(old);
    if(staff(r)){
      const missing=p.learners.filter(id=>!enrolled.has(id));
      if(missing.length){b.students.push(...missing);await b.save();}
    }
    if (p.state === "Published")
      await capture(
        p,
        days(p)
          .filter((d) => d.finished)
          .map((d) => d.date),
      );
    await p.save();
    await extendToday(p);
    await Revision.create({
      batch: p.batch,
      actor: r.user._id,
      at: new Date(),
      action: "schedule",
      reason: str(d.reason, 800) || events.join(" / ") || "Schedule saved",
      before: old,
      after: p.toObject(),
    });
    if (p.state !== "Draft") await queueNotice(p, events);
    s.json({ version: p.__v });
  }),
);
router.post("/:batch/qr", limit, async (r, s) => {
  const { allow, p } = r.ctx;
  check(allow.includes("qr") && p.qr > 0);
  const day = days(p).find((x) => x.today && x.open);
  check(day, "Attendance signing is closed for this date.");
  const token = jwt.sign(
    { batch: String(p.batch), day: day.date, version: p.__v },
    process.env.JWT_SECRET,
    { audience: "training-qr", expiresIn: Math.ceil(p.qr * 60) },
  );
  const target = new URL(
    "/student/training",
    process.env.TRAINING_USER_URL || "http://localhost:5173",
  );
  target.hash = "qr=" + token;
  s.json({ image: await QRCode.toDataURL(target.href, { width: 420 }), token });
});
router.post("/:batch/join", limit, current(async (r,s)=>{
  const {p,me,student}=r.ctx;
  const a=p.slots.find(x=>x.key===r.body.key);
  check(p.state==="Published"&&a&&!a.cancel&&!a.break&&(a.link||p.link));
  const day=days(p).find(x=>x.date===a.date&&x.open);
  if(student){
    check(day,"The join window is closed.",403);
    await Daily.init();
    await capture(p,[a.date]);
    check(await Snapshot.exists({batch:p.batch,date:a.date,"roster.id":me}),"You are not assigned to this training date");
    const existing=await Daily.findOne({batch:p.batch,date:a.date,user:me});
    if(!existing || !existing.verification?.status || existing.verification.status==="Pending"){
      const row=existing||new Daily(person(p,r.user,a.date));
      if(!row.history?.length){
        row.verification={...row.verification,status:"Present",source:"Auto (join)"};
        row.history.push({before:{status:"Pending"},after:row.verification,by:r.user._id,actor:r.user.name,at:new Date(),reason:"LMS join"});
        await row.save();
      }
    }
  }
  await Join.updateOne({batch:p.batch,user:me,slot:a.key},{$setOnInsert:{at:new Date()}},{upsert:true});
  s.json({link:a.link||p.link});
},true));
const person = (p, u, date) => ({
  batch: p.batch,
  course: p.course,
  user: u._id,
  name: u.name,
  role: u.role === "student" ? "student" : "tutor",
  date,
  zone: p.zone,
});
function current(fn, personal = false) {
  return atomic(async (r, s) => {
    const latest = await Plan.findOne({ batch: r.params.batch });
    check(latest);
    r.ctx = await context(r, latest);
    check(r.ctx);
    return fn(r, s);
  }, personal);
}
router.post(
  "/:batch/sign",
  limit,
  current(async (r, s) => {
    const { p, admin } = r.ctx,
      d = r.body;
    check(
      (!admin || teachers(p, d.date).includes(r.user.id)) &&
        Object.keys(d).every((k) =>
          ["date", "evidence", "token", "confirm"].includes(k),
        ),
    );
    const day = days(p).find((x) => x.date === d.date && x.open);
    check(day, "Attendance signing is closed for this date.");
    check(
      r.user.role !== "tutor" || teachers(p, d.date).includes(r.user.id),
      "You are not scheduled to teach on this date.",
    );
    if (d.token !== undefined) {
      let t;
      try {
        t = jwt.verify(d.token, process.env.JWT_SECRET, {
          audience: "training-qr",
        });
      } catch {
        check(false, "QR expired or invalid");
      }
      check(
        p.qr > 0 &&
          t.day === d.date &&
          t.batch === String(p.batch) &&
          t.version === p.__v,
      );
    }
    valid(d.confirm === true, "Confirm your attendance");
    let evidence = "I confirm my attendance";
    if (p.method === "typed") {
      evidence = str(d.evidence);
      valid(
        evidence && evidence.toLowerCase() === r.user.name.trim().toLowerCase(),
        "Type your account name",
      );
    }
    if (p.method === "drawn") {
      valid(
        Array.isArray(d.evidence) &&
          d.evidence.length <= 100 &&
          d.evidence.some((line) => Array.isArray(line) && line.length > 2) &&
          d.evidence.every(
            (line) =>
              Array.isArray(line) &&
              line.length < 4000 &&
              line.every(
                (pt) =>
                  Array.isArray(pt) &&
                  pt.length === 2 &&
                  pt.every(
                    (n, i) =>
                      Number.isFinite(n) && n >= 0 && n <= (i ? 140 : 400),
                  ),
              ),
          ),
        "Draw a signature",
      );
      evidence = JSON.stringify(d.evidence);
      valid(evidence.length < 200000);
    }
    const protectedEvidence = seal(evidence, p.batch, r.user._id, d.date);
    await Daily.init();
    await capture(p, [d.date]);
    const eligible = await Snapshot.exists({
      batch: p.batch,
      date: d.date,
      "roster.id": r.user.id,
    });
    check(
      eligible,
      "This date is outside your archived assignment. Ask the administrator to review the register.",
    );
    const signedAt = DateTime.now().toJSDate();
    const row = await Daily.findOneAndUpdate(
      { batch: p.batch, date: d.date, user: r.user._id, signedAt: null },
      {
        $setOnInsert: person(p, r.user, d.date),
        $set: {
          signedAt,
          method: p.method,
          evidence: protectedEvidence,
          source: d.token ? "QR" : "Dashboard",
        },
      },
      { upsert: true, returnDocument: "after" },
    );
    s.json({ signedAt: row.signedAt });
  }, true),
);
router.post(
  "/:batch/correct",
  limit,
  current(async (r, s) => {
    const { p, allow, roster, admin } = r.ctx,
      d = r.body;
    valid(oid(d.user) && typeof d.date === "string");
    const info = await verifyContext(r.ctx, d.date);
    const target = info.roster.find((x) => x.id === d.user);
    check(target, "Participant was not eligible on this date.");
    const slots = assigned(info.slots, target);
    const day = { first: slots[0]?.from, last: slots.at(-1)?.to };
    const u = { _id: target.id, role: target.role, name: target.name };
    const row =
      (await Daily.findOne({ batch: p.batch, date: d.date, user: d.user })) ||
      new Daily(person(p, u, d.date));
    const before = row.verification || { status: "Pending" },
      after = { ...before };
    const reason = str(d.reason, 800);
    valid(reason, "Give a correction reason");
    if (d.status !== undefined) {
      check(allow.includes("correct"));
      valid(statuses.includes(d.status));
      Object.assign(after, {
        status: d.status,
        source: "Manual",
        comment: str(d.comment, 1000),
        absence: str(d.absence, 500),
      });
    }
    if (d.hours !== undefined) {
      check(allow.includes("timing"));
      const arrival = str(d.arrival),
        departure = str(d.departure);
      const a = arrival && time(d.date, arrival, p.zone),
        b = departure && time(d.date, departure, p.zone);
      valid(!a || !b || a < b, "Check arrival and departure");
      Object.assign(after, {
        arrival,
        departure,
        late: a ? Math.max(0, (a - day.first) / 60000) : null,
        early: b ? Math.max(0, (day.last - b) / 60000) : null,
        hours: d.hours === null ? null : num(d.hours, 24),
      });
    }
    if (d.file) {
      check(allow.includes("evidence"));
      await inspectFile(d.file);
    }
    valid(
      row.history.length < 200 &&
        (!d.file || row.history.filter((h) => h.file).length < 5),
      "Archive this record before adding further amendments or files.",
    );
    valid(d.file || d.hours !== undefined || d.status !== undefined);
    validateHours(after, slots, p.zone);
    await capture(p, [d.date]);
    row.history.push({
      before,
      after,
      reason,
      file: d.file ? seal(d.file, p.batch, u._id, d.date) : undefined,
      by: r.user._id,
      actor: r.user.name,
      at: new Date(),
    });
    row.verification = after;
    await Daily.init();
    await row.save();
    s.json({ ok: true });
  }),
);
router.get("/:batch/evidence/:user/:date", async (r, s) => {
  check(staff(r));
  valid(oid(r.params.user));
  const row = await Daily.findOne({
    batch: r.ctx.p.batch,
    user: r.params.user,
    date: r.params.date,
  }).select("+evidence");
  check(row);
  await Access.create({
    batch: row.batch,
    actor: r.user._id,
    at: new Date(),
    action: "inspect",
    scope: r.params,
  });
  row.evidence = readEvidence(row.evidence, row);
  for (const h of row.history) if (h.file) h.file = readEvidence(h.file, row);
  s.json(row);
});
router.post("/:batch/bulk", limit, current(bulk));
router.get("/:batch/analytics", (r, s) => {
  r.analytics = true;
  Object.defineProperty(r, "query", {
    value: { kind: r.ctx.student ? "Learner" : "Consolidated" },
  });
  return report(r, s);
});
router.get("/:batch/report", report);
router.get("/:batch/history", async (r, s) => {
  check(staff(r));
  const batch = r.ctx.p.batch;
  const snapshots = await Snapshot.find({ batch }, "date label")
    .sort("date")
    .lean();
  if (!r.query.date) return s.json({ snapshots });
  valid(typeof r.query.date === "string");
  const info = await verifyContext(r.ctx, r.query.date);
  const rows = await Daily.find(
    { batch, date: r.query.date },
    "user date signedAt verification method __v",
  ).lean();
  rows.forEach((x) => (x.version = x.__v ?? 0));
  const roster = info.roster.map((x) => ({
    ...x,
    minutes: minutes(assigned(info.slots, x)),
  }));
  s.json({
    roster,
    rows,
    day: {
      date: r.query.date,
      teachers: roster.filter((x) => x.role === "tutor").map((x) => x.id),
    },
  });
});
router.use((e, r, s, next) => {
  if (e.code === 11000 || e.name === "VersionError")
    return s
      .status(409)
      .json({ message: "Already recorded or changed. Please refresh." });
  if (e.message?.includes("TRAINING_EVIDENCE_KEY"))
    return s.status(503).json({
      message:
        "Training evidence storage requires administrator configuration.",
    });
  if (e instanceof TypeError || e.name === "ValidationError")
    return s.status(400).json({ message: "Check your input" });
  next(e);
});
