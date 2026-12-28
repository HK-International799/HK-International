import { Link } from "react-router-dom";
import { QrCode } from "lucide-react";
import { Pill, formatDate, formatTime, primaryButton } from "./shared";

const STATUSES = {
  present: { label: "Present", color: "green" },
  late: { label: "Late", color: "orange" },
  absent: { label: "Absent", color: "red" },
  excused: { label: "Excused", color: "indigo" },
};

export default function AttendanceTab({ programme }) {
  const recordOf = new Map(programme.attendance.map((r) => [r.dayId, r]));
  const today = programme.days.find((d) => d.isToday);
  const record = today && recordOf.get(today._id);
  const needsCheckIn = programme.status === "active" && today && !record;
  const needsCheckOut =
    programme.status === "active" &&
    programme.checkOut &&
    ["present", "late"].includes(record?.status) &&
    !record.checkOutAt;

  return (
    <div className="space-y-4">
      {(needsCheckIn || needsCheckOut) && (
        <div className="bg-orange-50 border border-orange-200 rounded-2xl p-5">
          <p className="text-sm text-orange-800 mb-3">
            {needsCheckIn
              ? "Your attendance for today is not recorded yet. Scan the QR code in the classroom with your phone camera, or type the code."
              : "Remember to check out at the end of the day with the check-out QR code or code."}
          </p>
          <Link to={`/o/${programme.joinCode}`} className={primaryButton}>
            <QrCode size={16} /> Type the code
          </Link>
        </div>
      )}
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm divide-y divide-slate-100">
        {programme.days.map((day, index) => {
          const own = recordOf.get(day._id);
          const status = own && STATUSES[own.status];
          return (
            <div key={day._id} className="flex items-center justify-between gap-3 px-4 sm:px-5 py-4">
              <div className="min-w-0">
                <p className="font-semibold text-slate-900 text-sm">
                  Day {index + 1}
                  {day.label && `: ${day.label}`}
                </p>
                <p className="text-xs text-slate-500 mt-0.5">
                  {formatDate(day.date)}
                  {day.isToday && " (today)"}
                </p>
                {own?.checkInAt && (
                  <p className="text-xs text-slate-500 mt-0.5">
                    In {formatTime(own.checkInAt)}
                    {own.checkOutAt && ` · Out ${formatTime(own.checkOutAt)}`}
                  </p>
                )}
              </div>
              {status ? <Pill color={status.color}>{status.label}</Pill> : <Pill>Not marked</Pill>}
            </div>
          );
        })}
      </div>
    </div>
  );
}
