import { useCallback, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Plus, Presentation, Search } from "lucide-react";
import AdminLayout from "../components/layout/AdminLayout";
import { Badge, Button, DataTable, EmptyState, Modal, PageHeader } from "../components/ui";
import { useAdminAuth } from "../contexts/AdminAuthContext";
import { createProgramme, listProgrammes } from "./offlineService";
import ProgrammeForm from "./ProgrammeForm";
import TutorPicker from "./TutorPicker";
import { LoadError, Loading, Notice, STATUS_VARIANT, formatDate, titleCase, useLoad, useNotice } from "./shared";

const STATUSES = ["all", "draft", "active", "completed", "archived"];

export default function OfflineProgrammes() {
  const navigate = useNavigate();
  const { user } = useAdminAuth();
  const isAdmin = ["admin", "super_admin"].includes(user?.role);

  const load = useCallback(() => listProgrammes(), []);
  const { data: programmes, error, reload } = useLoad(load);
  const { notice, busy, run } = useNotice();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [showCreate, setShowCreate] = useState(false);
  const [tutors, setTutors] = useState([]);

  const query = search.trim().toLowerCase();
  const filtered = (programmes || []).filter(
    (p) =>
      (status === "all" || p.status === status) &&
      [p.title, p.client, p.venue].some((text) => (text || "").toLowerCase().includes(query)),
  );

  const columns = [
    {
      key: "title",
      label: "Programme",
      render: (p) => (
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-orange-50 flex items-center justify-center shrink-0">
            <Presentation size={18} className="text-orange-500" />
          </div>
          <div>
            <p className="font-medium text-gray-800">{p.title}</p>
            <p className="text-xs text-gray-400">{[p.client, p.venue].filter(Boolean).join(" · ") || "—"}</p>
          </div>
        </div>
      ),
    },
    {
      key: "days",
      label: "Dates",
      render: (p) => (
        <span className="text-xs text-gray-500 whitespace-nowrap">
          {formatDate(p.days[0].date)}
          {p.days.length > 1 && ` → ${formatDate(p.days.at(-1).date)}`}
          <span className="block text-gray-400">
            {p.days.length} day{p.days.length > 1 ? "s" : ""}
          </span>
        </span>
      ),
    },
    { key: "tutors", label: "Tutors", render: (p) => p.tutors.map((t) => t.name).join(", ") || "—" },
    { key: "learnerCount", label: "Learners" },
    {
      key: "status",
      label: "Status",
      render: (p) => <Badge variant={STATUS_VARIANT[p.status]}>{titleCase(p.status)}</Badge>,
    },
  ];

  return (
    <AdminLayout>
      <PageHeader
        title="Offline Training"
        subtitle="Classroom and on-site programmes"
        actions={
          isAdmin && (
            <Button
              onClick={() => {
                setTutors([]);
                setShowCreate(true);
              }}
            >
              <Plus size={16} /> New programme
            </Button>
          )
        }
      />

      <div className="flex flex-col sm:flex-row gap-3 mb-4">
        <div className="relative flex-1 max-w-md">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search title, client or venue"
            aria-label="Search programmes"
            className="w-full pl-9 pr-4 py-2.5 bg-white border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-200"
          />
        </div>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          aria-label="Filter by status"
          className="px-3.5 py-2.5 bg-white border border-gray-200 rounded-xl text-sm focus:ring-2 focus:ring-indigo-200"
        >
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {s === "all" ? "All statuses" : titleCase(s)}
            </option>
          ))}
        </select>
      </div>

      {error ? (
        <LoadError message={error} onRetry={reload} />
      ) : !programmes ? (
        <Loading />
      ) : programmes.length ? (
        <DataTable
          columns={columns}
          data={filtered}
          emptyMessage="No programmes match your search"
          onRowClick={(p) => navigate(`/admin/offline/${p._id}`)}
        />
      ) : (
        <EmptyState
          icon={Presentation}
          title="No programmes yet"
          subtitle={
            isAdmin
              ? "Create a programme to add learners and take attendance by QR code."
              : "Programmes appear here when an admin assigns you."
          }
        />
      )}

      <Modal open={showCreate} onClose={() => setShowCreate(false)} title="New programme" size="lg">
        <Notice notice={notice} />
        <ProgrammeForm
          saving={busy}
          submitLabel="Create programme"
          onSubmit={(form) =>
            run(async () => {
              const programme = await createProgramme({ ...form, tutors });
              navigate(`/admin/offline/${programme._id}`);
            })
          }
        >
          <TutorPicker value={tutors} onChange={setTutors} />
        </ProgrammeForm>
      </Modal>
    </AdminLayout>
  );
}
