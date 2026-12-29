import { ATTENDED, OfflineAttendance, OfflineAuditLog, OfflineEnrolment } from "./models.js";
import { formatDay, formatIST, personOf, round2 } from "./helpers.js";
import { questionMarks } from "./attemptService.js";
import { programmeResults, resultLabel } from "./resultService.js";
import {
  answerFor,
  answerText,
  loadFeedback,
  questionsAnswered,
  reportQuestions,
  summariseFeedback,
} from "./feedbackController.js";

// Every report is a list of tables: { sheet, title, columns: [{ label, width }], rows }.
// `width` is relative; the Excel and PDF writers scale it.
const column = (label, width = 12) => ({ label, width });
const titleCase = (text) => (text ? text[0].toUpperCase() + text.slice(1).replaceAll("_", " ") : "");
const time = (date) => formatIST(date, "hh:mm a");
const METHODS = { qr: "QR", code: "Code", manual: "Manual" };
const TYPES = { mcq: "MCQ", written: "Written" };

// ── Attendance ─────────────────────────────────────────────────────────────
const loadAttendance = async (programme) => {
  const [enrolments, records] = await Promise.all([
    OfflineEnrolment.find({ programme: programme._id, status: "active" })
      .populate("learner", "name email mobile")
      .lean(),
    OfflineAttendance.find({ programme: programme._id }).lean(),
  ]);
  const learners = enrolments
    .filter((e) => e.learner)
    .map((e) => ({ ...personOf(e.learner), joinedAt: e.createdAt, source: e.source }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const byKey = new Map(records.map((r) => [`${r.dayId}|${r.learner}`, r]));
  return { learners, find: (day, learner) => byKey.get(`${day._id}|${learner.id}`) };
};

export const attendanceTables = async (programme) => {
  const { learners, find } = await loadAttendance(programme);
  const { checkOut } = programme.settings;

  const summary = {
    sheet: "Attendance summary",
    title: "Attendance summary",
    columns: [
      column("Name", 24),
      column("Email", 28),
      column("Mobile", 16),
      column("Days attended", 12),
      column("Total days", 10),
      column("Attendance %", 12),
    ],
    rows: learners.map((l) => {
      const attended = programme.days.filter((d) => ATTENDED.includes(find(d, l)?.status)).length;
      return [
        l.name,
        l.email,
        l.mobile,
        attended,
        programme.days.length,
        round2((attended / programme.days.length) * 100),
      ];
    }),
  };

  const days = programme.days.map((day, index) => ({
    sheet: `Day ${index + 1} ${day.date}`,
    title: `Day ${index + 1}: ${formatDay(day)}`,
    columns: [
      column("Name", 24),
      column("Email", 28),
      column("Status", 12),
      column("Check-in", 12),
      ...(checkOut ? [column("Check-out", 12)] : []),
      column("Marked by", 12),
    ],
    rows: learners.map((l) => {
      const record = find(day, l);
      return [
        l.name,
        l.email,
        record ? titleCase(record.status) : "Not marked",
        time(record?.checkInAt),
        ...(checkOut ? [time(record?.checkOutAt)] : []),
        record ? METHODS[record.method] : "",
      ];
    }),
  }));
  return [summary, ...days];
};

// ── Results ────────────────────────────────────────────────────────────────
const STATES = {
  not_attempted: "Not attempted",
  in_progress: "In progress",
  submitted: "Awaiting marking",
};
const itemText = (item) => (item.state === "marked" ? item.marks : STATES[item.state]);

export const resultTables = async (programme, data) => {
  const { papers, rows } = data || (await programmeResults(programme));
  return [
    {
      sheet: "Results",
      title: `Results (pass mark ${programme.passMark}%)`,
      columns: [
        column("Name", 24),
        column("Email", 28),
        ...papers.map((p) => column(`${p.title} (${TYPES[p.type]})`, 16)),
        column("Marks", 9),
        column("Total", 9),
        column("%", 8),
        column("Result", 16),
      ],
      rows: rows.map((r) => [
        r.learner.name,
        r.learner.email,
        ...r.items.map(itemText),
        r.marks,
        r.total,
        r.percent,
        resultLabel(r.result),
      ]),
    },
  ];
};

// ── Question analysis ──────────────────────────────────────────────────────
export const questionTables = async (programme, data) => {
  const { papers, attempts } = data || (await programmeResults(programme));
  const finished = attempts.filter((a) => a.status !== "in_progress");

  return ["mcq", "written"].flatMap((type) => {
    const rows = [];
    let maxOptions = 0;
    for (const paper of papers.filter((p) => p.type === type)) {
      // An edited question is analysed separately from its earlier wording.
      const groups = new Map();
      for (const attempt of finished.filter((a) => String(a.paper) === String(paper._id))) {
        attempt.questionSnapshot.forEach((q, index) => {
          const key = JSON.stringify([q._id, q.text, q.options, q.correctIndex, q.marks]);
          if (!groups.has(key)) groups.set(key, { q, index, attempts: [] });
          groups.get(key).attempts.push(attempt);
        });
      }
      for (const { q, index, attempts: own } of [...groups.values()].sort((a, b) => a.index - b.index)) {
        const answers = own.map((a) => a.answers?.[q._id]);
        const answered = answers.filter((a) => a !== undefined && a !== null && a !== "").length;
        if (type === "mcq") {
          maxOptions = Math.max(maxOptions, q.options.length);
          const correct = answers.filter((a) => a === q.correctIndex).length;
          rows.push([
            paper.title,
            index + 1,
            q.text,
            own.length,
            answered,
            correct,
            round2((correct / own.length) * 100),
            q.options[q.correctIndex],
            ...q.options.map((o, i) => `${o}: ${answers.filter((a) => a === i).length}`),
          ]);
        } else {
          const marks = own.map((a) => questionMarks(a, q)).filter((m) => m !== null);
          rows.push([
            paper.title,
            index + 1,
            q.text,
            own.length,
            answered,
            marks.length,
            q.marks,
            marks.length ? round2(marks.reduce((s, m) => s + m, 0) / marks.length) : "",
            marks.length ? Math.min(...marks) : "",
            marks.length ? Math.max(...marks) : "",
          ]);
        }
      }
    }
    if (!papers.some((p) => p.type === type)) return [];
    return [
      type === "mcq"
        ? {
            sheet: "MCQ questions",
            title: "MCQ question analysis (all submitted attempts)",
            columns: [
              column("Test", 20),
              column("No.", 6),
              column("Question", 44),
              column("Attempts", 10),
              column("Answered", 10),
              column("Correct", 10),
              column("Correct %", 10),
              column("Correct answer", 24),
              ...Array.from({ length: maxOptions }, (_, i) => column(`Option ${i + 1} chosen`, 22)),
            ],
            rows,
          }
        : {
            sheet: "Written questions",
            title: "Written question analysis (all submitted attempts)",
            columns: [
              column("Test", 20),
              column("No.", 6),
              column("Question", 44),
              column("Attempts", 10),
              column("Answered", 10),
              column("Marked", 10),
              column("Max marks", 10),
              column("Average", 10),
              column("Lowest", 10),
              column("Highest", 10),
            ],
            rows,
          },
    ];
  });
};

// ── Feedback ───────────────────────────────────────────────────────────────
export const feedbackTables = async (programme, forPdf = false) => {
  const { form, responses } = await loadFeedback(programme._id);
  const questions = form ? reportQuestions(form, responses) : [];
  // Deleted or reworded questions keep their answers under the old wording.
  const heading = (q) => (q.current ? q.text : `${q.text} (earlier version)`);
  const summary = form ? summariseFeedback(form, responses) : [];

  const overview = {
    sheet: "Feedback summary",
    title: `Feedback summary (${responses.length} responses)`,
    columns: [
      column("No.", 6),
      column("Question", 46),
      column("Type", 10),
      column("Answers", 9),
      column("Average", 9),
      column("Breakdown", 40),
    ],
    rows: summary.map((q, i) => [
      i + 1,
      heading(q),
      titleCase(q.type),
      q.count,
      q.average ?? "",
      (q.counts || []).map((c) => `${c.label}: ${c.count}`).join(", "),
    ]),
  };

  const answerOf = (r, q) => answerFor(form, r, q);
  // One column per question works in Excel; on paper each question is a table.
  if (!forPdf) {
    return [
      overview,
      {
        sheet: "Feedback responses",
        title: "Feedback responses",
        columns: [
          column("Name", 24),
          column("Email", 28),
          column("Submitted", 20),
          ...questions.map((q) => column(heading(q), q.type === "text" ? 40 : 22)),
        ],
        rows: responses.map((r) => {
          const person = personOf(r.learner);
          return [person.name, person.email, formatIST(r.createdAt), ...questions.map((q) => answerOf(r, q))];
        }),
      },
    ];
  }
  return [
    overview,
    ...questions.map((q, i) => ({
      title: `${i + 1}. ${heading(q)}`,
      columns: [column("Name", 24), column("Answer", 70)],
      rows: responses
        .map((r) => [personOf(r.learner).name, answerOf(r, q)])
        .filter(([, answer]) => answer !== ""),
    })),
  ];
};

// ── One learner ────────────────────────────────────────────────────────────
export const learnerTables = async (programme, learnerId) => {
  const [{ rows }, { find }, { form, responses }] = await Promise.all([
    programmeResults(programme),
    loadAttendance(programme),
    loadFeedback(programme._id),
  ]);
  const row = rows.find((r) => r.learner.id === learnerId);
  if (!row) return null;
  const { learner } = row;
  const { checkOut } = programme.settings;

  const attendance = {
    title: "Attendance",
    columns: [
      column("Day", 34),
      column("Status", 14),
      column("Check-in", 12),
      ...(checkOut ? [column("Check-out", 12)] : []),
      column("Marked by", 12),
    ],
    rows: programme.days.map((day) => {
      const record = find(day, learner);
      return [
        formatDay(day),
        record ? titleCase(record.status) : "Not marked",
        time(record?.checkInAt),
        ...(checkOut ? [time(record?.checkOutAt)] : []),
        record ? METHODS[record.method] : "",
      ];
    }),
  };

  const result = {
    title: `Result: ${resultLabel(row.result)} (${row.marks} of ${row.total} marks, ${row.percent}%, pass mark ${programme.passMark}%)`,
    columns: [
      column("Test", 34),
      column("Type", 12),
      column("Attempts", 10),
      column("Marks", 18),
      column("Total", 10),
      column("%", 10),
    ],
    rows: row.items.map((i) => [
      i.title,
      TYPES[i.type],
      i.attempts,
      itemText(i),
      i.total,
      i.percent ?? "",
    ]),
  };

  const answers = row.items
    .filter((i) => i.attempt && i.state !== "in_progress")
    .map((i) => ({
      title: `${i.title}: answers (attempt ${i.attempt.attemptNo}, submitted ${formatIST(i.attempt.submittedAt)})`,
      columns: [
        column("No.", 6),
        column("Question", 38),
        column("Learner's answer", 38),
        ...(i.type === "mcq" ? [column("Correct answer", 24)] : [column("Comment", 24)]),
        column("Marks", 12),
      ],
      rows: i.attempt.questionSnapshot.map((q, n) => {
        const answer = i.attempt.answers?.[q._id];
        const isMcq = q.type === "mcq";
        const marks = questionMarks(i.attempt, q);
        return [
          n + 1,
          q.text,
          (isMcq ? q.options[answer] : answer) || "Not answered",
          isMcq ? q.options[q.correctIndex] : i.attempt.comments?.[q._id] || "",
          `${marks ?? "-"} / ${q.marks}`,
        ];
      }),
    }));

  const response = responses.find((r) => String(r.learner?._id) === learnerId);
  const feedback = response
    ? [
        {
          title: "Feedback",
          columns: [column("Question", 46), column("Answer", 50)],
          rows: questionsAnswered(form, response).map((q) => [
            q.text,
            answerText(q, response.answers?.[String(q._id)]) || "Not answered",
          ]),
        },
      ]
    : [];

  return { learner, tables: [attendance, result, ...answers, ...feedback] };
};

// ── Full workbook ──────────────────────────────────────────────────────────
const flat = (value) =>
  value === null || value === undefined ? "" : typeof value === "object" ? JSON.stringify(value) : String(value);

export const allTables = async (programme) => {
  await programme.populate("tutors", "name");
  const [data, { learners }, audits] = await Promise.all([
    programmeResults(programme),
    loadAttendance(programme),
    OfflineAuditLog.find({ programme: programme._id }).populate("actor", "name").sort({ at: -1 }).lean(),
  ]);
  const count = (result) => data.rows.filter((r) => r.result === result).length;

  return [
    {
      sheet: "Summary",
      title: "Programme summary",
      columns: [column("Item", 26), column("Value", 60)],
      rows: [
        ["Title", programme.title],
        ["Client", programme.client],
        ["Venue", programme.venue],
        ["Days", programme.days.map(formatDay).join("; ")],
        ["Tutors", programme.tutors.map((t) => t.name).join(", ")],
        ["Status", titleCase(programme.status)],
        ["Pass mark %", programme.passMark],
        ["Learners", learners.length],
        ["Passed", count("pass")],
        ["Failed", count("fail")],
        ["Awaiting marking", count("awaiting")],
        ["Incomplete", count("incomplete")],
      ],
    },
    {
      sheet: "Learners",
      title: "Learners",
      columns: [
        column("Name", 24),
        column("Email", 28),
        column("Mobile", 16),
        column("Joined", 20),
        column("Source", 10),
      ],
      rows: learners.map((l) => [l.name, l.email, l.mobile, formatIST(l.joinedAt), titleCase(l.source)]),
    },
    ...(await attendanceTables(programme)),
    ...(await resultTables(programme, data)),
    ...(await questionTables(programme, data)),
    ...(await feedbackTables(programme)),
    {
      sheet: "Audit log",
      title: "Audit log",
      columns: [
        column("When", 20),
        column("Who", 20),
        column("Action", 20),
        column("Target", 40),
        column("Before", 40),
        column("After", 40),
        column("Reason", 40),
      ],
      rows: audits.map((a) => [
        formatIST(a.at),
        a.actor?.name || "",
        titleCase(a.action),
        a.target,
        flat(a.before),
        flat(a.after),
        a.reason,
      ]),
    },
  ];
};
