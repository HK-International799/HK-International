import { useCallback, useEffect, useState } from "react";
import {
  FileText,
  Shuffle,
  History,
  Loader2,
  ExternalLink,
  AlertTriangle,
} from "lucide-react";
import { Badge } from "../ui";
import {
  getLearnerPapers,
  assignPaper,
  rerandomizePaper,
} from "../../services/paperAssignmentService";
import {
  fmtDate,
  errMsg,
  KIND_LABEL,
  METHOD_LABEL,
  FileStateBadge,
  useToasts,
  Toasts,
  useConfirm,
  withForceConfirm,
  PaperHistoryModal,
} from "./paperUi";

/**
 * A learner's assigned paper per assessment / assignment slot, with manual
 * change, re-randomize and history. Assessment and assignment slots are
 * changed independently of each other.
 *
 * Props: studentId, studentName, courseId (optional — limit to one course),
 *        compact (no course headings; used inside CourseEnrollments rows)
 */
export default function LearnerPaperAssignments({
  studentId,
  studentName,
  courseId,
  compact = false,
}) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(null);
  const [historyFor, setHistoryFor] = useState(null); // { assignmentId }
  const { toasts, push: toast, dismiss } = useToasts();
  const { confirm, dialog } = useConfirm();

  const load = useCallback(async () => {
    try {
      setError("");
      setData(await getLearnerPapers(studentId, courseId ? { courseId } : {}));
    } catch (err) {
      setError(errMsg(err, "Failed to load assigned papers"));
    } finally {
      setLoading(false);
    }
  }, [studentId, courseId]);

  useEffect(() => {
    setLoading(true);
    load();
  }, [load]);

  const learner = studentName || data?.student?.name || "This learner";

  const change = async (slot, fileId) => {
    if (!fileId || fileId === String(slot.assignment?.fileId || "")) return;
    setBusy(slot._id);
    try {
      const res = await withForceConfirm(
        (force) => assignPaper(slot._id, { studentId, fileId, force }),
        confirm,
        learner,
      );
      if (res) {
        toast(res.message || "Paper assigned", "success");
        await load();
      }
    } catch (err) {
      toast(errMsg(err, "Failed to assign paper"), "error");
    } finally {
      setBusy(null);
    }
  };

  const reRandomize = async (slot) => {
    setBusy(slot._id);
    try {
      const res = await withForceConfirm(
        (force) => rerandomizePaper(slot._id, { studentId, force }),
        confirm,
        learner,
      );
      if (res) {
        toast(
          res.message || "New random paper assigned",
          res.data?.changed ? "success" : "info",
        );
        await load();
      }
    } catch (err) {
      toast(errMsg(err, "Failed to re-randomize"), "error");
    } finally {
      setBusy(null);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center gap-2 text-sm text-gray-400 py-4">
        <Loader2 size={14} className="animate-spin" /> Loading assigned papers…
      </div>
    );
  }
  if (error) return <p className="text-sm text-red-600 py-2">{error}</p>;

  const courses = (data?.courses || []).filter((c) => c.slots.length > 0);
  if (!courses.length) {
    return (
      <p className="text-sm text-gray-400 py-3">
        No assessment or assignment papers have been uploaded for{" "}
        {courseId ? "this course" : "this learner's courses"} yet.
      </p>
    );
  }

  return (
    <div className="space-y-5">
      {courses.map(({ course, slots }) => (
        <div key={course._id}>
          {!compact && (
            <h4 className="text-sm font-semibold text-gray-700 mb-2">
              {course.title}
            </h4>
          )}
          <div className="border rounded-2xl divide-y bg-white">
            {slots.map((slot) => {
              const a = slot.assignment;
              const active = slot.files.filter((f) => f.state === "active");
              const options = [...active];
              if (a && !options.some((f) => f._id === String(a.fileId))) {
                options.unshift({
                  _id: String(a.fileId),
                  originalName: `${a.fileName} (${a.fileState})`,
                });
              }
              const current =
                a && slot.files.find((f) => f._id === String(a.fileId));
              const isBusy = busy === slot._id;
              return (
                <div
                  key={slot._id}
                  className="px-4 py-3 flex flex-col md:flex-row md:items-center gap-3"
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <FileText size={14} className="text-gray-400" />
                      <p className="text-sm font-medium text-gray-800 truncate">
                        {slot.title}
                      </p>
                      <Badge
                        variant={
                          slot.kind === "assessment" ? "primary" : "accent"
                        }
                      >
                        {KIND_LABEL[slot.kind]}
                      </Badge>
                      {slot.submission && (
                        <Badge variant="success">Submitted</Badge>
                      )}
                    </div>
                    {a ? (
                      <p className="text-[11px] text-gray-400 mt-0.5 ml-5">
                        {METHOD_LABEL[a.method] || a.method} ·{" "}
                        {fmtDate(a.assignedAt)}
                        {a.fileState !== "active" && (
                          <span className="ml-2 inline-block align-middle">
                            <FileStateBadge state={a.fileState} />
                          </span>
                        )}
                      </p>
                    ) : (
                      <p className="text-[11px] text-amber-600 mt-0.5 ml-5 flex items-center gap-1">
                        <AlertTriangle size={11} /> Not assigned yet (assigned
                        automatically when the learner opens it)
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <select
                      value={a ? String(a.fileId) : ""}
                      disabled={isBusy || !active.length}
                      onChange={(e) => change(slot, e.target.value)}
                      className="border rounded-lg px-2 py-1.5 text-xs bg-white w-full md:w-56"
                      aria-label={`Assigned file for ${slot.title}`}
                    >
                      {!a && <option value="">Choose file…</option>}
                      {options.map((f) => (
                        <option key={f._id} value={f._id}>
                          {f.originalName}
                        </option>
                      ))}
                    </select>
                    {current?.url && (
                      <a
                        href={current.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-1.5 rounded-lg hover:bg-indigo-50"
                        title="Preview assigned file"
                      >
                        <ExternalLink size={14} className="text-indigo-600" />
                      </a>
                    )}
                    <button
                      onClick={() => reRandomize(slot)}
                      disabled={isBusy || !active.length}
                      className="p-1.5 rounded-lg hover:bg-indigo-50 disabled:opacity-40"
                      title={
                        a
                          ? "Re-randomize (pick a different file)"
                          : "Assign a random file"
                      }
                    >
                      {isBusy ? (
                        <Loader2
                          size={14}
                          className="animate-spin text-indigo-500"
                        />
                      ) : (
                        <Shuffle size={14} className="text-indigo-600" />
                      )}
                    </button>
                    <button
                      onClick={() => setHistoryFor({ assignmentId: slot._id })}
                      className="p-1.5 rounded-lg hover:bg-gray-100"
                      title="Assignment history"
                    >
                      <History size={14} className="text-gray-500" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ))}

      <PaperHistoryModal
        open={!!historyFor}
        onClose={() => setHistoryFor(null)}
        assignmentId={historyFor?.assignmentId}
        student={{ _id: studentId, name: learner }}
      />
      {dialog}
      <Toasts toasts={toasts} onDismiss={dismiss} />
    </div>
  );
}
