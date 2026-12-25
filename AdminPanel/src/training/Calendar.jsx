import { useState } from "react";
import { dayLabel } from "./common";
export function calendar(p, slots) {
  const utc = (n) =>
    new Date(n).toISOString().replace(/[-:]/g, "").replace(".000", "");
  const escape = (s) => s.replace(/[\\,;]/g, "\\$&");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//LMS//Training//EN",
    ...slots
      .filter((x) => !x.cancel && !x.break)
      .flatMap((x) => [
        "BEGIN:VEVENT",
        "UID:" + p.batch + "-" + x.key + "@training",
        "DTSTAMP:" + utc(Date.now()),
        "DTSTART:" + utc(x.from),
        "DTEND:" + utc(x.to),
        "SUMMARY:" + escape(p.title + " · " + x.module),
        "LOCATION:" + escape(x.location || p.location || window.location.origin + "/student/training"),
        "END:VEVENT",
      ]),
    "END:VCALENDAR",
  ];
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([lines.join("\r\n") + "\r\n"], { type: "text/calendar" }),
  );
  a.download = "training.ics";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
export default function Calendar({ p, mode, pick }) {
  const [at, set] = useState(
    p.days.find((d) => d.today)?.date || p.days[0]?.date || p.slots[0].date,
  );
  const d = new Date(at + "T12:00Z"),
    week = mode === "Week";
  if (!week) d.setUTCDate(1);
  const month = d.toLocaleString("en-GB", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  const move = (n) => {
    if (week) d.setUTCDate(d.getUTCDate() + 7 * n);
    else d.setUTCMonth(d.getUTCMonth() + n);
    set(d.toISOString().slice(0, 10));
  };
  const first = +d - 86400000 * ((d.getUTCDay() + 6) % 7);
  return (
    <>
      <div className="line">
        <button onClick={() => move(-1)}>Previous</button>
        <b>{month}</b>
        <button onClick={() => move(1)}>Next</button>
      </div>
      <div className="scroll">
        <div className="cal">
          {Array.from({ length: week ? 7 : 42 }, (_, i) => {
            const date = new Date(first + 86400000 * i)
                .toISOString()
                .slice(0, 10),
              list = p.slots.filter((x) => x.date === date && !x.cancel);
            return (
              <button
                key={date}
                disabled={!list.length}
                onClick={() => pick(date)}
              >
                <b>{dayLabel(date).slice(0, -5)}</b>
                {list.map((x) => (
                  <p key={x.key}>
                    {x.start} {x.module}
                  </p>
                ))}
              </button>
            );
          })}
        </div>
      </div>
    </>
  );
}
