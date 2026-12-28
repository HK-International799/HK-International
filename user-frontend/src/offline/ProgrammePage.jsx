import { useCallback } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft, MapPin } from "lucide-react";
import { getProgramme } from "./offlineService";
import AttendanceTab from "./AttendanceTab";
import MaterialsTab from "./MaterialsTab";
import TestsTab from "./TestsTab";
import FeedbackTab from "./FeedbackTab";
import ResultTab from "./ResultTab";
import { LoadError, Loading, Page, useLoad } from "./shared";

const TABS = {
  attendance: { label: "Attendance", component: AttendanceTab },
  materials: { label: "Materials", component: MaterialsTab },
  tests: { label: "Tests", component: TestsTab },
  feedback: { label: "Feedback", component: FeedbackTab },
  result: { label: "Result", component: ResultTab },
};

export default function ProgrammePage() {
  const { id } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = TABS[searchParams.get("tab")] ? searchParams.get("tab") : "attendance";
  const Tab = TABS[tab].component;
  const load = useCallback(() => getProgramme(id), [id]);
  const { data: programme, error, reload } = useLoad(load);

  return (
    <Page>
      <Link
        to="/student/offline"
        className="inline-flex items-center gap-1.5 text-slate-500 hover:text-indigo-600 text-sm font-medium mb-4"
      >
        <ArrowLeft size={15} /> All programmes
      </Link>

      {error ? (
        <LoadError message={error} onRetry={reload} />
      ) : !programme ? (
        <Loading />
      ) : (
        <>
          <h1 className="text-2xl font-extrabold text-slate-900 break-words">{programme.title}</h1>
          {programme.venue && (
            <p className="text-sm text-slate-500 flex items-center gap-1.5 mt-1">
              <MapPin size={14} className="shrink-0" /> {programme.venue}
            </p>
          )}
          {programme.description && (
            <p className="text-sm text-slate-600 mt-3 whitespace-pre-line break-words">{programme.description}</p>
          )}

          <div className="flex gap-1 overflow-x-auto scrollbar-hide border-b border-slate-200 mt-5 mb-5" role="tablist">
            {Object.entries(TABS).map(([key, { label }]) => (
              <button
                key={key}
                role="tab"
                aria-selected={tab === key}
                onClick={() => setSearchParams({ tab: key }, { replace: true })}
                className={`px-3 sm:px-4 py-2.5 text-sm font-semibold whitespace-nowrap border-b-2 -mb-px transition ${
                  tab === key
                    ? "border-orange-500 text-orange-600"
                    : "border-transparent text-slate-500 hover:text-slate-800"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <Tab programme={programme} onOpenTab={(key) => setSearchParams({ tab: key }, { replace: true })} />
        </>
      )}
    </Page>
  );
}
