const lists = {
  cost: [2, "time", "effort", "money or cost", "inconvenience"],
  control: [
    3,
    "eliminate hazard",
    "reduce hazard",
    "prevent contact",
    "safe system of work",
    "wear PPE",
  ],
  groups: [
    2,
    "mechanical",
    "physical",
    "chemical",
    "biological",
    "environmental",
    "organisational",
  ],
  injury: [
    3,
    "crushing",
    "shearing",
    "cutting and severing",
    "entanglement",
    "drawing in or trapping",
    "impact",
    "stabbing and puncture",
    "friction and abrasion",
    "high pressure fluid injection",
  ],
  manual: [2, "task", "individual", "load", "environment"],
};
const keys = [
  "financial b c anything bc c ad cost residual control c industry/expert ac 2143 leadership ac groups ab ac incident/event accident immediate/underlying/root cd ad 436521 bc 123 proactive auditing/evidence/policy internal/external",
  "acd b b b likelihood/consequence 31524 d c control determined industry ac 1432 ac a d c event a leadership immediate/underlying/root c 436521 ac b acd ad 1212 auditing/objective/policy internal",
  "legal b ad b bc c a cost residual c c industry/expert acd 3214 leadership ac bc injury c c accident immediate/underlying/root cd 436521 ac 123 b 1212 auditing/objective/policy internal/external",
  "acd responsibility/accountability ab b likelihood/consequence 31524 ad cost c c determined expert ac 2143 ac ad injury manual incident/event a immediate/underlying/root ad c bc c acd b reactive auditing/evidence/policy internal/external",
];
export const columns = [
  "hazard",
  "who",
  "harm",
  "existing controls",
  "rating L C R",
  "additional controls",
  "residual L C R",
  "owner",
  "deadline",
];
export const risk = [
  "name, date, time, area and task",
  ...Array.from(
    { length: 36 },
    (_, i) => "Row " + (1 + Math.floor(i / 9)) + " " + columns[i % 9],
  ),
  "review date",
];
export function scheme(p) {
  return (p === 5 ? risk : keys[p - 1].split(" ")).map((k, i) => {
    const type =
      p === 5
        ? "risk"
        : lists[k]
          ? "list"
          : /^[a-e]+$/.test(k)
            ? "select"
            : /^\d+$/.test(k)
              ? k.length === 4 && k !== "1212"
                ? "diagram"
                : k.length > 4
                  ? "order"
                  : "match"
              : "blank";
    const answers =
      type === "list"
        ? lists[k].slice(1)
        : ["risk", "blank"].includes(type)
          ? k.split("/")
          : Array.from(k);
    return {
      id: "Q" + (i + 1),
      type,
      answers,
      maxScore: lists[k]?.[0] || answers.length,
    };
  });
}
export function limit(name, def, max, min = 1) {
  const n = Number(process.env[name] ?? def);
  if (!Number.isInteger(n) || n < min || n > max)
    throw Error("Invalid " + name);
  return n;
}
export const pass = (p) =>
  p === 5 ? limit("IOSH_RISK_PASS", 23, 38) : limit("IOSH_PAPER_PASS", 36, 60);
export const total = (p) => (p === 5 ? 38 : 60);
export const combined = (a, b, x = pass(1), y = pass(5)) =>
  [a, b].every(Number.isInteger) && a >= 0 && b >= 0 && a <= 60 && b <= 38
    ? { score: a + b, result: a >= x && b >= y ? "Pass" : "Fail" }
    : { score: null, result: "Pending" };
const clean = (v) => v.trim().toLowerCase().replace(/\s+/g, " ");
const present = (a) =>
  a.length > 0 &&
  a.every(
    (v) => v.trim() && !/^(?:unknown|blank|none|n\/a|[-.?]+)$/i.test(v.trim()),
  );
export function evaluate(p, values, decisions = [], logical = []) {
  const spec = scheme(p);
  if (values.length !== spec.length) throw Error("Missing questions");
  return spec.map(({ id, type, maxScore, answers }, i) => {
    const a = values[i].map(clean);
    const d = decisions.find((d) => d.id === id);
    let feedback = "",
      parts = [];
    if (type === "risk") {
      const row = Math.floor((i - 1) / 9);
      const blocked =
        i > 0 &&
        i < 37 &&
        (!logical[row] ||
          !values.slice(1 + 9 * row, 10 + 9 * row).every(present));
      const numeric = [4, 6].includes((i - 1) % 9);
      const [l, c, r] = a.map(Number);
      const valid =
        !numeric ||
        (a.length === 3 &&
          [l, c].every((n) => Number.isInteger(n) && n >= 1 && n <= 5) &&
          l * c === r);
      parts = [Number(!blocked && present(a) && valid && d?.points?.[0] === 1)];
      feedback =
        answers[0] +
        ": " +
        (!present(a)
          ? "Missing evidence"
          : blocked
            ? "Incomplete or inconsistent row"
            : !valid
              ? "Check likelihood, consequence and product"
              : d?.comment || "Review required");
    } else if (type === "select") {
      const selected = new Set(a.filter(Boolean));
      const excess = selected.size > maxScore;
      parts = answers.map((v) => Number(!excess && selected.has(v)));
      feedback = excess
        ? "Too many selections. Review manually."
        : parts.filter(Boolean).length + " correct selection(s)";
    } else {
      const seen = new Set();
      parts = Array.from({ length: maxScore }, (_, j) => {
        let v = a[j],
          point = d?.points[j];
        if (type !== "list") return Number(v === answers[j]);
        if (
          !v ||
          !point ||
          point > answers.length ||
          seen.has(point) ||
          seen.has(v)
        )
          return 0;
        seen.add(point);
        seen.add(v);
        return 1;
      });
      feedback =
        (d?.comment || "") +
        " " +
        parts.map((s, j) => "Part " + (j + 1) + " " + s + "/1").join(", ");
    }
    const score = parts.reduce((s, x) => s + x, 0);
    return {
      id,
      questionNumber: i + 1,
      maxScore,
      parts,
      score,
      learnerAnswer: values[i].join(" | ").slice(0, 800),
      feedback: feedback.trim(),
      unclear: !present(a),
      confidence: present(a) ? 1 : 0,
    };
  });
}
export function validate(p, questions) {
  const spec = scheme(p);
  if (
    questions.length !== spec.length ||
    questions.some(
      (q, i) =>
        q.id !== spec[i].id ||
        q.maxScore !== spec[i].maxScore ||
        !Number.isInteger(q.score) ||
        q.score < 0 ||
        q.score > q.maxScore,
    ) ||
    spec.reduce((s, q) => s + q.maxScore, 0) !== total(p)
  )
    throw Error("Invalid marks");
  return questions.reduce((s, q) => s + q.score, 0);
}
