import { useCallback } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft, QrCode } from "lucide-react";
import AdminLayout from "../components/layout/AdminLayout";
import { Badge, PageHeader } from "../components/ui";
import { getProgramme } from "./offlineService";
import OverviewTab from "./OverviewTab";
import LearnersTab from "./LearnersTab";
import AttendanceTab from "./AttendanceTab";
import MaterialsTab from "./MaterialsTab";
import TestsTab from "./TestsTab";
import MarkingTab from "./MarkingTab";
import FeedbackTab from "./FeedbackTab";
import ReportsTab from "./ReportsTab";
import { LoadError, Loading, STATUS_VARIANT, titleCase, useLoad } from "./shared";

const TABS = {
  overview: { label: "Overview", component: OverviewTab },
  learners: { label: "Learners", component: LearnersTab },
  attendance: { label: "Attendance", component: AttendanceTab },
  materials: { label: "Materials", component: MaterialsTab },
  tests: { label: "Tests", component: TestsTab },
  marking: { label: "Marking", component: MarkingTab },
  feedback: { label: "Feedback", component: FeedbackTab },
  reports: { label: "Reports", component: ReportsTab },
};

export default function OfflineProgramme() {
  const { id } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = TABS[searchParams.get("tab")] ? searchParams.get("tab") : "overview";
  const Tab = TABS[tab].component;

  const load = useCallback(() => getProgramme(id), [id]);
  const { data: programme, error, reload } = useLoad(load);

  return (
    <AdminLayout>
      <Link
        to="/admin/offline"
        className="inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-indigo-600 mb-3"
      >
        <ArrowLeft size={15} /> All programmes
      </Link>

      {error ? (
        <LoadError message={error} onRetry={reload} />
      ) : !programme ? (
        <Loading />
      ) : (
        <>
          <PageHeader
            title={programme.title}
            subtitle={[programme.client, programme.venue].filter(Boolean).join(" · ")}
            actions={
              <div className="flex items-center gap-3">
                <Badge variant={STATUS_VARIANT[programme.status]}>{titleCase(programme.status)}</Badge>
                {programme.status === "active" && programme.todayId && (
                  <Link
                    to={`/admin/offline/${id}/qr`}
                    className="inline-flex items-center gap-2 px-4 py-2 text-sm rounded-xl font-medium bg-orange-500 text-white hover:bg-orange-600 transition-all"
                  >
                    <QrCode size={16} /> Show attendance QR
                  </Link>
                )}
              </div>
            }
          />

          <div className="flex gap-1 overflow-x-auto scrollbar-hide border-b border-gray-200 mb-5" role="tablist">
            {Object.entries(TABS).map(([key, { label }]) => (
              <button
                key={key}
                role="tab"
                aria-selected={tab === key}
                onClick={() => setSearchParams(key === "overview" ? {} : { tab: key })}
                className={`px-4 py-2.5 text-sm font-medium whitespace-nowrap border-b-2 -mb-px transition ${
                  tab === key
                    ? "border-indigo-600 text-indigo-600"
                    : "border-transparent text-gray-500 hover:text-gray-800"
                }`}
              >
                {label}
                {key === "marking" && programme.counts.toMark > 0 && (
                  <span className="ml-1.5 px-1.5 py-0.5 rounded-full bg-orange-500 text-white text-[10px]">
                    {programme.counts.toMark}
                  </span>
                )}
              </button>
            ))}
          </div>

          {programme.status === "archived" && tab !== "overview" && (
            <p className="mb-4 px-4 py-3 rounded-xl bg-orange-50 border border-orange-200 text-sm text-orange-700">
              This programme is archived and read-only. Change its status in Overview to edit it.
            </p>
          )}
          <Tab programme={programme} onChanged={reload} />
        </>
      )}
    </AdminLayout>
  );
}
