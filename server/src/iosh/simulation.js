import { randomInt, randomUUID } from "node:crypto";
import { scheme, evaluate, validate, pass, total, limit } from "./scheme.js";
import { scenario } from "./scenarios.js";
const omissions = [
  [
    "General workplace hazard",
    "Identify the specific object or activity that creates the hazard.",
  ],
  [
    "People in the area",
    "Identify the exposed job roles, including visitors where relevant.",
  ],
  [
    "A person could get hurt.",
    "Describe the injury and how exposure could cause it.",
  ],
  [
    "Staff have been asked to be careful during this task.",
    "Describe an existing physical or procedural control that can be checked.",
  ],
  ["", "Recalculate the product of likelihood and consequence."],
  [
    "Increase awareness and take extra care when working near the hazard.",
    "Choose a measurable control that reduces exposure at source.",
  ],
  ["", "Check the residual rating against the two revised factors."],
  [
    "The team on duty will arrange the action.",
    "Assign one responsible job role to verify completion.",
  ],
  [
    "As soon as the workload allows.",
    "Set a deadline linked to the next use or shift.",
  ],
];
let last = {};
export function simulate(p, mode) {
  const risk = p === 5,
    prefix = risk ? "IOSH_SIM_RISK_" : "IOSH_SIM_PAPER_";
  let target =
    mode === "boundary"
      ? pass(p)
      : mode === "below"
        ? pass(p) - 1
        : mode === "failure"
          ? Math.floor(pass(p) / 2)
          : randomInt(
              limit(prefix + "MIN", risk ? 25 : 42, total(p), pass(p)),
              limit(prefix + "MAX", risk ? 34 : 55, total(p)) + 1,
            );

  const project = risk ? scenario() : null;
  if (mode === "routine") {
    const min = limit(prefix + "MIN", risk ? 25 : 42, total(p), pass(p)),
      max = limit(prefix + "MAX", risk ? 34 : 55, total(p));
    if (target === last[p] && max > min)
      target = target === max ? min : target + 1;
    last[p] = target;
  }
  const spec = scheme(p),
    errors = new Set(risk ? [0, 37] : []);
  if (risk && target > 36)
    throw Error(
      "Blank assessment and review dates limit practice projects to 36 marks",
    );
  const pool = risk
    ? [9, 8, 18, 17, 27, 26, 36, 35, 5, 14, 23, 32, 7, 16, 25, 34]
    : [];
  while (errors.size < total(p) - target) {
    const allowed = pool.filter((i) => !errors.has(i));
    errors.add(
      allowed.length ? allowed[randomInt(allowed.length)] : randomInt(total(p)),
    );
  }
  let cursor = 0;
  const decisions = [];
  const values = spec.map(({ id, answers, type, maxScore }, i) => {
    const points = [];
    const v = answers.slice(0, maxScore).map((s, j) => {
      const miss = errors.has(cursor++);
      points.push(miss ? 0 : j + 1);
      if (!miss) return s;
      if (type === "select")
        return (
          [..."abcd"].filter((x) => !answers.includes(x))[
            points.filter((n) => !n).length - 1
          ] || ""
        );
      if (type === "match") return s === "1" ? "2" : "1";
      if (type === "order" || type === "diagram")
        return String((Number(s) % maxScore) + 1);
      return (
        {
          financial: "moral",
          legal: "financial",
          anything: "people",
          residual: "manageable",
          industry: "public",
          expert: "scientific",
          leadership: "planning",
          incident: "accident",
          event: "condition",
          accident: "occurrence",
          immediate: "obvious",
          underlying: "effective",
          root: "obvious",
          proactive: "reactive",
          reactive: "proactive",
          auditing: "investigating",
          evidence: "measures",
          policy: "measures",
          internal: "external",
          external: "internal",
          objective: "subjective",
          likelihood: "consequence",
          consequence: "likelihood",
          determined: "ignored",
          accountability: "responsibility",
          responsibility: "accountability",
        }[s] || "Report the event"
      );
    });
    if (type === "list")
      decisions.push({
        id,
        points,
        comment: points.includes(0)
          ? "Review the missed criteria"
          : "Supported",
      });
    if (!risk) return v;
    const col = (i - 1) % 9;
    const miss = !points[0];
    decisions.push({
      id,
      points,
      comment: miss
        ? omissions[col]?.[1] || "Date left blank"
        : "Supported by the details in this scenario.",
    });
    if (!miss || i === 0 || i === 37) return project[i];
    if (col === 4 || col === 6) {
      const [l, c, r] = project[i];
      return [l, c, String(Number(r) + 1)];
    }
    return [omissions[col][0]];
  });
  const questions = evaluate(p, values, decisions, [true, true, true, true]);
  if (validate(p, questions) !== target) throw Error("Fixture mismatch");
  return {
    id: randomUUID(),
    origin: "INTERNAL SYNTHETIC • NEVER SUBMIT",
    mode,
    p,
    values,
    target,
    questions,
  };
}
