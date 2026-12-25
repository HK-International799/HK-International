export function Field({
  label,
  type = "text",
  value,
  onChange,
  disabled,
  options,
}) {
  const props = {
    "aria-label": label,
    disabled,
    value: value ?? "",
    onChange: (e) =>
      onChange(
        type === "checkbox"
          ? e.target.checked
          : type === "number"
            ? Number(e.target.value)
            : e.target.value,
      ),
  };
  return (
    <label className={type === "checkbox" ? "tick" : ""}>
      {label}
      {options ? (
        <select {...props}>
          {options.map((x) =>
            Array.isArray(x) ? (
              <option key={x[0]} value={x[0]}>
                {x[1]}
              </option>
            ) : (
              <option key={x}>{x}</option>
            ),
          )}
        </select>
      ) : (
        <input
          {...props}
          type={type}
          checked={type === "checkbox" ? !!value : undefined}
        />
      )}
    </label>
  );
}
export const hours = (m) => +(m / 60).toFixed(2) + " h";
export const dayLabel = (date) =>
  new Date(date + "T12:00Z").toLocaleDateString("en-GB", {
    timeZone: "UTC",
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
export const stamp = (date, zone) =>
  new Date(date).toLocaleString("en-GB", { timeZone: zone });
export const statuses = [
  "Pending",
  "Present",
  "Absent",
  "Late",
  "Left early",
  "Partial attendance",
  "Excused absence",
];
export const row = (p, date, id) =>
  p.rows.find((x) => x.user === id && x.date === date) || {};
