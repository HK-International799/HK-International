import { useCallback } from "react";
import { Link } from "react-router-dom";
import { CalendarDays, MapPin, Presentation } from "lucide-react";
import { listProgrammes } from "./offlineService";
import { Empty, LoadError, Loading, Page, Pill, formatDate, useLoad } from "./shared";

export default function MyProgrammes() {
  const load = useCallback(() => listProgrammes(), []);
  const { data: programmes, error, reload } = useLoad(load);

  return (
    <Page>
      <h1 className="text-2xl font-extrabold text-slate-900 mb-1">Offline Training</h1>
      <p className="text-slate-500 text-sm mb-6">Your classroom and on-site programmes</p>

      {error ? (
        <LoadError message={error} onRetry={reload} />
      ) : !programmes ? (
        <Loading />
      ) : !programmes.length ? (
        <Empty
          icon={Presentation}
          title="No programmes yet"
          text="Scan the QR code in your classroom to join a programme."
        />
      ) : (
        <div className="grid sm:grid-cols-2 gap-4">
          {programmes.map((p) => {
            const isToday = p.status === "active" && p.days.some((d) => d.isToday);
            return (
              <Link
                key={p._id}
                to={`/student/offline/${p._id}`}
                className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 hover:border-indigo-200 hover:shadow-md transition"
              >
                <div className="mb-3">
                  {isToday ? (
                    <Pill color="green">Today</Pill>
                  ) : p.status === "active" ? (
                    <Pill color="indigo">Active</Pill>
                  ) : (
                    <Pill>Completed</Pill>
                  )}
                </div>
                <h2 className="font-bold text-slate-900 mb-2 break-words">{p.title}</h2>
                <p className="text-sm text-slate-500 flex items-center gap-2">
                  <CalendarDays size={14} className="shrink-0" />
                  {formatDate(p.days[0].date)}
                  {p.days.length > 1 && ` to ${formatDate(p.days.at(-1).date)}`}
                </p>
                {p.venue && (
                  <p className="text-sm text-slate-500 flex items-center gap-2 mt-1">
                    <MapPin size={14} className="shrink-0" /> {p.venue}
                  </p>
                )}
              </Link>
            );
          })}
        </div>
      )}
    </Page>
  );
}
