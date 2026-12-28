import { useCallback, useState } from "react";
import { Link } from "react-router-dom";
import { Pencil, QrCode, RefreshCw } from "lucide-react";
import { Badge, Button, EmptyState, Input, Modal, Select, Textarea } from "../components/ui";
import { editAttendance, getAttendance } from "./offlineService";
import { LoadError, Loading, Notice, formatDay, formatTime, titleCase, todayIST, useLoad, useNotice } from "./shared";

const VARIANTS = { present: "success", late: "warning", absent: "danger", excused: "primary" };
const METHODS = { qr: "QR", code: "Code", manual: "Manual" };
const STATUS_OPTIONS = ["present", "late", "absent", "excused"].map((value) => ({
  value,
  label: titleCase(value),
}));

function EditModal({ learners, record, day, checkOut, busy, notice, onSave, onClose }) {
  const [form, setForm] = useState({
    status: record?.status || "present",
    checkIn: formatTime(record?.checkInAt),
    checkOut: formatTime(record?.checkOutAt),
    reason: "",
  });
  const attended = ["present", "late"].includes(form.status);
  // With several learners selected, an empty time leaves each learner's own time.
  const timeOf = (value) => (learners.length > 1 && !value ? undefined : value);

  return (
    <Modal
      open
      onClose={onClose}
      size="sm"
      title={learners.length === 1 ? learners[0].name : `${learners.length} learners`}
    >
      <Notice notice={notice} />
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          onSave({
            dayId: day._id,
            learnerIds: learners.map((l) => l.id),
            status: form.status,
            reason: form.reason,
            ...(attended ? { checkIn: timeOf(form.checkIn) } : {}),
            ...(attended && checkOut ? { checkOut: timeOf(form.checkOut) } : {}),
          });
        }}
      >
        <p className="text-sm text-gray-500">{formatDay(day)}</p>
        <Select
          label="Status"
          options={STATUS_OPTIONS}
          value={form.status}
          onChange={(e) => setForm({ ...form, status: e.target.value })}
        />
        {attended && (
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Check-in (IST)"
              type="time"
              value={form.checkIn}
              onChange={(e) => setForm({ ...form, checkIn: e.target.value })}
            />
            {checkOut && (
              <Input
                label="Check-out (IST)"
                type="time"
                value={form.checkOut}
                onChange={(e) => setForm({ ...form, checkOut: e.target.value })}
              />
            )}
          </div>
        )}
        <Textarea
          label="Reason * (saved in the audit log)"
          required
          maxLength={500}
          value={form.reason}
          onChange={(e) => setForm({ ...form, reason: e.target.value })}
        />
        <div className="flex justify-end">
          <Button type="submit" loading={busy}>
            Save attendance
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export default function AttendanceTab({ programme, onChanged }) {
  const id = programme._id;
  const readOnly = programme.status === "archived";
  const load = useCallback(() => getAttendance(id), [id]);
  const { data, error, reload } = useLoad(load);
  const { notice, busy, run } = useNotice();
  const [dayId, setDayId] = useState(
    programme.todayId ||
      programme.days.filter((d) => d.date <= todayIST()).at(-1)?._id ||
      programme.days[0]._id,
  );
  const [selected, setSelected] = useState([]);
  const [editing, setEditing] = useState(null);

  if (error) return <LoadError message={error} onRetry={reload} />;
  if (!data) return <Loading />;

  const day = data.days.find((d) => d._id === dayId) || data.days[0];
  const recordOf = new Map(data.records.filter((r) => r.dayId === day._id).map((r) => [r.learner, r]));
  const canEdit = !readOnly && day.date <= todayIST();
  const attended = data.learners.filter((l) => ["present", "late"].includes(recordOf.get(l.id)?.status));
  const allSelected = data.learners.length > 0 && selected.length === data.learners.length;

  const handleSave = async (payload) => {
    const ok = await run(async () => {
      const { updated } = await editAttendance(id, payload);
      await Promise.all([reload(), onChanged()]);
      return `Attendance updated for ${updated} learner${updated > 1 ? "s" : ""}`;
    });
    if (ok) {
      setEditing(null);
      setSelected([]);
    }
  };

  return (
    <div>
      {!editing && <Notice notice={notice} />}
      <div className="flex flex-wrap items-end gap-3 mb-4">
        <Select
          label="Training day"
          className="min-w-60"
          value={day._id}
          onChange={(e) => {
            setDayId(e.target.value);
            setSelected([]);
          }}
          options={data.days.map((d, i) => ({
            value: d._id,
            label: `Day ${i + 1}: ${formatDay(d)}${d._id === programme.todayId ? " (today)" : ""}`,
          }))}
        />
        <p className="text-sm text-gray-500 py-2.5">
          <strong className="text-gray-800">{attended.length}</strong> of {data.learners.length} attended
        </p>
        <div className="ml-auto flex flex-wrap gap-2">
          <Button variant="outline" onClick={reload}>
            <RefreshCw size={15} /> Refresh
          </Button>
          {programme.status === "active" && programme.todayId && (
            <Link
              to={`/admin/offline/${id}/qr`}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm rounded-xl font-medium bg-orange-500 text-white hover:bg-orange-600 transition-all"
            >
              <QrCode size={16} /> QR page
            </Link>
          )}
          {canEdit && selected.length > 0 && (
            <Button onClick={() => setEditing(data.learners.filter((l) => selected.includes(l.id)))}>
              <Pencil size={15} /> Mark {selected.length} selected
            </Button>
          )}
        </div>
      </div>

      {!data.learners.length ? (
        <EmptyState title="No learners yet" subtitle="Learners appear here when they scan the QR code or are added." />
      ) : (
        <div className="bg-white border border-gray-100 rounded-2xl shadow-sm overflow-x-auto">
          <table className="w-full">
            <thead className="bg-gray-50">
              <tr className="text-left text-xs font-semibold text-gray-400 uppercase">
                {canEdit && (
                  <th className="pl-5 py-3 w-8">
                    <input
                      type="checkbox"
                      aria-label="Select all learners"
                      className="w-4 h-4 accent-indigo-600"
                      checked={allSelected}
                      onChange={() => setSelected(allSelected ? [] : data.learners.map((l) => l.id))}
                    />
                  </th>
                )}
                <th className="px-5 py-3">Learner</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3">Check-in</th>
                {data.checkOut && <th className="px-5 py-3">Check-out</th>}
                <th className="px-5 py-3">Marked by</th>
                {canEdit && <th className="px-5 py-3" />}
              </tr>
            </thead>
            <tbody className="divide-y text-sm text-gray-700">
              {data.learners.map((learner) => {
                const record = recordOf.get(learner.id);
                return (
                  <tr key={learner.id} className="hover:bg-indigo-50/40">
                    {canEdit && (
                      <td className="pl-5 py-3">
                        <input
                          type="checkbox"
                          aria-label={`Select ${learner.name}`}
                          className="w-4 h-4 accent-indigo-600"
                          checked={selected.includes(learner.id)}
                          onChange={(e) =>
                            setSelected(
                              e.target.checked
                                ? [...selected, learner.id]
                                : selected.filter((x) => x !== learner.id),
                            )
                          }
                        />
                      </td>
                    )}
                    <td className="px-5 py-3">
                      <p className="font-medium text-gray-800">{learner.name}</p>
                      <p className="text-xs text-gray-400">{learner.email}</p>
                    </td>
                    <td className="px-5 py-3">
                      {record ? (
                        <Badge variant={VARIANTS[record.status]}>{titleCase(record.status)}</Badge>
                      ) : (
                        <span className="text-xs text-gray-400">Not marked</span>
                      )}
                    </td>
                    <td className="px-5 py-3">{formatTime(record?.checkInAt) || "—"}</td>
                    {data.checkOut && <td className="px-5 py-3">{formatTime(record?.checkOutAt) || "—"}</td>}
                    <td className="px-5 py-3">{record ? METHODS[record.method] : "—"}</td>
                    {canEdit && (
                      <td className="px-5 py-3 text-right">
                        <button
                          title={`Edit attendance of ${learner.name}`}
                          onClick={() => setEditing([learner])}
                          className="p-2 rounded-lg hover:bg-indigo-50 text-indigo-600"
                        >
                          <Pencil size={15} />
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {editing && (
        <EditModal
          learners={editing}
          record={editing.length === 1 ? recordOf.get(editing[0].id) : null}
          day={day}
          checkOut={data.checkOut}
          busy={busy}
          notice={notice}
          onSave={handleSave}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}
