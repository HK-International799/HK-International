import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { ClipboardCheck, Copy, FileText, MessageSquare, Trash2, Users } from "lucide-react";
import { Button, Select, StatCard } from "../components/ui";
import { useAdminAuth } from "../contexts/AdminAuthContext";
import { deleteProgramme, setTutors as saveTutors, updateProgramme } from "./offlineService";
import ProgrammeForm from "./ProgrammeForm";
import TutorPicker from "./TutorPicker";
import { Card, Notice, titleCase, useNotice } from "./shared";

const STATUS_OPTIONS = ["draft", "active", "completed", "archived"].map((value) => ({
  value,
  label: titleCase(value),
}));

const STATUS_HINTS = {
  draft: "Learners cannot see or join this programme yet.",
  active: "Learners can join, attend, study and take open tests.",
  completed: "Learners can still see materials, feedback and results. No new attendance or tests.",
  archived: "Read-only for staff. Learners can still see their results.",
};

export default function OverviewTab({ programme, onChanged }) {
  const navigate = useNavigate();
  const { user } = useAdminAuth();
  const isAdmin = ["admin", "super_admin"].includes(user?.role);
  const { notice, busy, run } = useNotice();
  const [tutors, setTutors] = useState(programme.tutors.map((t) => t._id));
  const [copied, setCopied] = useState(false);
  const { counts } = programme;
  const id = programme._id;

  const save = (action, message) =>
    run(async () => {
      await action();
      await onChanged();
      return message;
    });

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(programme.joinUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt("Copy this link", programme.joinUrl);
    }
  };

  return (
    <div className="space-y-5">
      <Notice notice={notice} />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard title="Learners" value={counts.learners} icon={Users} />
        <StatCard title="Materials" value={counts.materials} icon={FileText} color="accent" />
        <StatCard title="To mark" value={counts.toMark} icon={ClipboardCheck} color="danger" />
        <StatCard title="Feedback" value={counts.responses} icon={MessageSquare} color="success" />
      </div>

      <div className="grid lg:grid-cols-3 gap-5 items-start">
        <Card title="Details" className="lg:col-span-2">
          <ProgrammeForm
            key={programme.updatedAt}
            programme={programme}
            saving={busy}
            submitLabel="Save details"
            onSubmit={(form) => save(() => updateProgramme(id, form), "Details saved")}
          />
        </Card>

        <div className="space-y-5">
          <Card title="Status">
            <Select
              aria-label="Status"
              options={STATUS_OPTIONS}
              value={programme.status}
              disabled={busy}
              onChange={(e) =>
                save(
                  () => updateProgramme(id, { status: e.target.value }),
                  `Programme is now ${e.target.value}`,
                )
              }
            />
            <p className="text-xs text-gray-400 mt-2">{STATUS_HINTS[programme.status]}</p>
          </Card>

          <Card title="Join link">
            <p className="text-xs text-gray-400 mb-2">
              Gives access to study materials. It never records attendance; only the QR code or the
              typed code does.
            </p>
            <div className="flex items-center gap-2">
              <code className="flex-1 min-w-0 truncate px-3 py-2 bg-gray-50 rounded-lg text-xs text-gray-600">
                {programme.joinUrl}
              </code>
              <Button variant="outline" size="sm" onClick={copyLink}>
                <Copy size={14} /> {copied ? "Copied" : "Copy"}
              </Button>
            </div>
          </Card>

          <Card title={isAdmin ? "" : "Tutors"}>
            {isAdmin ? (
              <>
                <TutorPicker value={tutors} onChange={setTutors} />
                <Button
                  size="sm"
                  className="mt-3"
                  loading={busy}
                  onClick={() => save(() => saveTutors(id, tutors), "Tutors updated")}
                >
                  Save tutors
                </Button>
              </>
            ) : (
              <p className="text-sm text-gray-600">{programme.tutors.map((t) => t.name).join(", ")}</p>
            )}
          </Card>

          {isAdmin && counts.learners === 0 && (
            <Button
              variant="ghost"
              size="sm"
              className="text-red-500"
              onClick={() => {
                if (!confirm("Delete this programme? This cannot be undone.")) return;
                run(async () => {
                  await deleteProgramme(id);
                  navigate("/admin/offline");
                });
              }}
            >
              <Trash2 size={14} /> Delete programme
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
