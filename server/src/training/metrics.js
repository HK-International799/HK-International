export const minutes = (slots) =>
  slots.reduce((sum, x) => sum + (x.to - x.from) / 60000, 0);
export const assigned = (slots, x) =>
  x.slots ??
  (x.role === "student" ? slots : slots.filter((t) => t.tutor === x.id));
export const rounded = (n) => +n.toFixed(2);
export function metrics(entries, policy) {
  let eligible = 0,
    present = 0,
    scheduled = 0,
    eligibleHours = 0,
    verified = 0,
    pending = 0,
    unknown = 0,
    known = 0;
  for (const { hours, status, actual } of entries) {
    scheduled += hours;
    if (status === "Excused absence" && policy.excludeExcused) continue;
    eligible++;
    eligibleHours += hours;
    if (status === "Pending") pending++;
    else if (!["Absent", "Excused absence"].includes(status)) present++;
    if (actual == null || status === "Pending") {
      if (hours > 0) unknown++;
    } else {
      verified += actual;
      known++;
    }
  }
  const dayPercent = eligible ? rounded((100 * present) / eligible) : null;
  const hourPercent =
    eligibleHours && !unknown
      ? rounded((100 * verified) / eligibleHours)
      : null;
  return {
    absent: entries.filter((x) => x.status === "Absent").length,
    late: entries.filter((x) => x.status === "Late").length,
    unsigned: entries.filter((x) => !x.signed).length,
    eligible,
    present,
    pending,
    unknown,
    scheduled: rounded(scheduled),
    eligibleHours: rounded(eligibleHours),
    verified: known ? rounded(verified) : null,
    dayPercent,
    hourPercent,
    meets: pending
      ? null
      : policy.basis === "hours"
        ? hourPercent == null
          ? null
          : hourPercent >= policy.minimum
        : dayPercent == null
          ? null
          : dayPercent >= policy.minimum,
  };
}
