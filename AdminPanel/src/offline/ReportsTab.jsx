import { useCallback, useState } from "react";
import { Download, FileSpreadsheet, FileText } from "lucide-react";
import { Badge, Button, DataTable } from "../components/ui";
import Pagination from "../components/ui/Pagination";
import { downloadReport, getResults, listAudit } from "./offlineService";
import { Card, LoadError, Loading, Notice, formatDateTime, titleCase, useLoad, useNotice } from "./shared";

const REPORTS = [
  { key: "attendance", title: "Attendance", text: "Every learner, day by day", formats: ["xlsx", "pdf"] },
  { key: "results", title: "Results", text: "Marks for each test and pass or fail", formats: ["xlsx", "pdf"] },
  { key: "questions", title: "Question analysis", text: "How learners answered each question", formats: ["xlsx"] },
  { key: "feedback", title: "Feedback", text: "Summary and every named response", formats: ["xlsx", "pdf"] },
  { key: "all", title: "Full workbook", text: "Everything above and the audit log", formats: ["xlsx"] },
];

const RESULTS = {
  pass: { label: "Pass", variant: "success" },
  fail: { label: "Fail", variant: "danger" },
  awaiting: { label: "Awaiting marking", variant: "warning" },
  incomplete: { label: "Incomplete", variant: "default" },
  none: { label: "No tests", variant: "default" },
};
const STATES = { not_attempted: "Not attempted", in_progress: "In progress", submitted: "To mark" };

const describe = (value) =>
  value === null || value === undefined
    ? "—"
    : Object.entries(value)
        .map(([key, v]) => `${titleCase(key)}: ${v && typeof v === "object" ? JSON.stringify(v) : (v ?? "—")}`)
        .join(", ");

function ResultsTable({ programmeId, onDownload, busy }) {
  const load = useCallback(() => getResults(programmeId), [programmeId]);
  const { data, error, reload } = useLoad(load);
  if (error) return <LoadError message={error} onRetry={reload} />;
  if (!data) return <Loading />;

  const columns = [
    {
      key: "learner",
      label: "Learner",
      render: (r) => (
        <div>
          <p className="font-medium text-gray-800">{r.learner.name}</p>
          <p className="text-xs text-gray-400">{r.learner.email}</p>
        </div>
      ),
    },
    ...data.papers.map((p, i) => ({
      key: p._id,
      label: p.title,
      render: (r) => {
        const item = r.items[i];
        return item.state === "marked" ? `${item.marks} / ${item.total}` : STATES[item.state];
      },
    })),
    { key: "percent", label: "Total", render: (r) => `${r.marks} / ${r.total} (${r.percent}%)` },
    {
      key: "result",
      label: "Result",
      render: (r) => <Badge variant={RESULTS[r.result].variant}>{RESULTS[r.result].label}</Badge>,
    },
    {
      key: "report",
      label: "",
      render: (r) => (
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => onDownload("learner", "pdf", { learnerId: r.learner.id })}>
          <Download size={14} /> Report
        </Button>
      ),
    },
  ];
  return (
    <DataTable
      columns={columns}
      data={data.rows.map((r) => ({ ...r, _id: r.learner.id }))}
      emptyMessage="No learners yet"
    />
  );
}

function AuditLog({ programmeId }) {
  const [page, setPage] = useState(1);
  const load = useCallback(() => listAudit(programmeId, page), [programmeId, page]);
  const { data, error, reload } = useLoad(load);
  if (error) return <LoadError message={error} onRetry={reload} />;
  if (!data) return <Loading />;

  const columns = [
    { key: "at", label: "When", render: (a) => <span className="whitespace-nowrap">{formatDateTime(a.at)}</span> },
    { key: "actor", label: "Who", render: (a) => a.actor?.name || "—" },
    {
      key: "action",
      label: "What",
      render: (a) => (
        <div className="max-w-xs">
          <p className="font-medium text-gray-800">{titleCase(a.action)}</p>
          <p className="text-xs text-gray-400 break-words">{a.target}</p>
        </div>
      ),
    },
    {
      key: "change",
      label: "Before → after",
      render: (a) => (
        <span className="block max-w-sm text-xs text-gray-500 break-all">
          {a.before === null && a.after === null ? "—" : `${describe(a.before)} → ${describe(a.after)}`}
        </span>
      ),
    },
    { key: "reason", label: "Reason", render: (a) => <span className="block max-w-xs break-words">{a.reason || "—"}</span> },
  ];
  return (
    <div className="space-y-3">
      <DataTable columns={columns} data={data.items} emptyMessage="No changes recorded yet" />
      {data.total > data.pageSize && (
        <Pagination
          page={data.page}
          pageSize={data.pageSize}
          total={data.total}
          totalPages={data.totalPages}
          onPageChange={setPage}
          itemLabel="changes"
        />
      )}
    </div>
  );
}

export default function ReportsTab({ programme }) {
  const { notice, busy, run } = useNotice();
  const download = (report, format, params) => run(() => downloadReport(programme._id, report, format, params));

  return (
    <div className="space-y-6">
      <Notice notice={notice} />
      <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
        {REPORTS.map((report) => (
          <Card key={report.key}>
            <h3 className="font-semibold text-gray-800">{report.title}</h3>
            <p className="text-xs text-gray-400 mt-1 mb-4">{report.text}</p>
            <div className="flex gap-2">
              {report.formats.map((format) => (
                <Button key={format} size="sm" variant="outline" disabled={busy} onClick={() => download(report.key, format)}>
                  {format === "pdf" ? <FileText size={14} /> : <FileSpreadsheet size={14} />}
                  {format === "pdf" ? "PDF" : "Excel"}
                </Button>
              ))}
            </div>
          </Card>
        ))}
      </div>

      <div>
        <h3 className="font-semibold text-gray-800 mb-3">Results</h3>
        <ResultsTable programmeId={programme._id} busy={busy} onDownload={download} />
      </div>
      <div>
        <h3 className="font-semibold text-gray-800 mb-3">Audit log</h3>
        <AuditLog programmeId={programme._id} />
      </div>
    </div>
  );
}
