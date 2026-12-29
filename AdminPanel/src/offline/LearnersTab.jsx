import { useCallback, useRef, useState } from "react";
import { Download, Upload, UserMinus, UserPlus } from "lucide-react";
import { Badge, Button, DataTable, Input, Modal } from "../components/ui";
import { addLearner, downloadImportTemplate, importLearners, listLearners, removeLearner } from "./offlineService";
import { LoadError, Loading, Notice, formatDateTime, useLoad, useNotice } from "./shared";

const SOURCES = { qr: "QR / code", link: "Join link", admin: "Added by staff", import: "Excel" };
const EMPTY = { firstName: "", lastName: "", dateOfBirth: "", email: "", mobile: "" };
const yesterdayIST = () =>
  new Date(Date.now() - 24 * 60 * 60 * 1000).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

const importMessage = (result) => {
  const lines = [
    `${result.created} new accounts, ${result.enrolled} existing learners added, ${result.already_enrolled} already in the programme.`,
    ...result.errors.map((e) => `Row ${e.row}${e.email ? ` (${e.email})` : ""}: ${e.message}`),
  ];
  if (result.notEmailed.length) {
    lines.push("Password email not sent. Please give these passwords to the learners:");
    result.notEmailed.forEach((l) => lines.push(`${l.email}: ${l.password}`));
  }
  return lines.join("\n");
};

export default function LearnersTab({ programme, onChanged }) {
  const id = programme._id;
  const readOnly = programme.status === "archived";
  const load = useCallback(() => listLearners(id), [id]);
  const { data: learners, error, reload } = useLoad(load);
  const { notice, busy, run } = useNotice();
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [search, setSearch] = useState("");
  const fileInput = useRef(null);

  const save = (action) =>
    run(async () => {
      const message = await action();
      await Promise.all([reload(), onChanged()]);
      return message;
    });

  const handleAdd = async (e) => {
    e.preventDefault();
    const ok = await save(async () => {
      const result = await addLearner(id, form);
      if (!result.credentials) return result.message;
      return `${result.message}. Password: ${result.credentials.password} (${
        result.emailed ? "also emailed to the learner" : "the email could not be sent"
      })`;
    });
    if (ok) {
      setShowAdd(false);
      setForm(EMPTY);
    }
  };

  const handleImport = (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (file) save(async () => importMessage(await importLearners(id, file)));
  };

  if (error) return <LoadError message={error} onRetry={reload} />;
  if (!learners) return <Loading />;

  const query = search.trim().toLowerCase();
  const filtered = learners.filter((l) =>
    [l.name, l.email, l.mobile].some((text) => text.toLowerCase().includes(query)),
  );

  const columns = [
    {
      key: "name",
      label: "Learner",
      render: (l) => (
        <div>
          <p className="font-medium text-gray-800">{l.name}</p>
          <p className="text-xs text-gray-400">{l.email}</p>
        </div>
      ),
    },
    { key: "mobile", label: "Mobile" },
    { key: "source", label: "Joined by", render: (l) => SOURCES[l.source] },
    { key: "joinedAt", label: "Joined", render: (l) => formatDateTime(l.joinedAt) },
    { key: "days", label: "Days attended", render: (l) => `${l.daysAttended} / ${programme.days.length}` },
    {
      key: "status",
      label: "Status",
      render: (l) => (
        <Badge variant={l.status === "active" ? "success" : "default"}>
          {l.status === "active" ? "Active" : "Removed"}
        </Badge>
      ),
    },
    {
      key: "actions",
      label: "",
      render: (l) =>
        l.status === "active" &&
        !readOnly && (
          <button
            title="Remove learner"
            onClick={() => {
              if (!confirm(`Remove ${l.name}? Their records are kept, but they lose access.`)) return;
              save(async () => {
                await removeLearner(id, l.id);
                return `${l.name} was removed`;
              });
            }}
            className="p-2 rounded-lg hover:bg-red-50 text-red-500"
          >
            <UserMinus size={16} />
          </button>
        ),
    },
  ];

  return (
    <div>
      {!showAdd && <Notice notice={notice} />}
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <Input
          className="flex-1 min-w-52 max-w-md"
          placeholder="Search name, email or mobile"
          aria-label="Search learners"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        {!readOnly && (
          <>
            <Button variant="outline" loading={busy} onClick={() => fileInput.current.click()}>
              <Upload size={16} /> Import Excel
            </Button>
            <Button onClick={() => setShowAdd(true)}>
              <UserPlus size={16} /> Add learner
            </Button>
            <input ref={fileInput} type="file" accept=".xlsx" className="hidden" onChange={handleImport} />
          </>
        )}
      </div>
      {!readOnly && (
        <p className="text-xs text-gray-400 mb-4">
          The Excel file needs the headings First name, Last name, Date of birth (DD/MM/YYYY), Email and Mobile in
          the first row (up to 200 learners). New learners get their password by email.{" "}
          <button
            type="button"
            disabled={busy}
            onClick={() => run(() => downloadImportTemplate(id))}
            className="inline-flex items-center gap-1 text-indigo-600 font-medium hover:underline"
          >
            <Download size={12} /> Download template
          </button>
        </p>
      )}

      <DataTable
        columns={columns}
        data={filtered}
        emptyMessage={learners.length ? "No learners match your search" : "No learners yet"}
      />

      <Modal open={showAdd} onClose={() => setShowAdd(false)} title="Add learner" size="sm">
        <Notice notice={notice} />
        <form onSubmit={handleAdd} className="space-y-4">
          <Input label="First name *" required maxLength={50} value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} />
          <Input label="Last name *" required maxLength={50} value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} />
          <Input label="Date of birth *" type="date" required min="1900-01-01" max={yesterdayIST()} value={form.dateOfBirth} onChange={(e) => setForm({ ...form, dateOfBirth: e.target.value })} />
          <Input label="Email *" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          <Input label="Mobile *" type="tel" required value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} />
          <p className="text-xs text-gray-400">
            If the email already has a learner account, that account is added and nothing in it changes.
          </p>
          <div className="flex justify-end">
            <Button type="submit" loading={busy}>
              Add learner
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
