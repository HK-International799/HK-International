import { useCallback, useEffect, useState } from "react";
import {
  Files,
  Loader2,
  Settings2,
  UserPlus,
  AlertTriangle,
} from "lucide-react";
import { Badge, Button } from "../ui";
import {
  getCoursePaperSlots,
  bulkAssignPapers,
} from "../../services/paperAssignmentService";
import PaperVariantsModal from "./PaperVariantsModal";
import { errMsg, KIND_LABEL, useToasts, Toasts, useConfirm } from "./paperUi";

/**
 * Course-level overview of every assessment / assignment slot: how many
 * paper variants each has, and how many enrolled learners are still without
 * a paper. Opens the variants manager for a slot.
 */
export default function CoursePaperSlotsCard({ courseId, refreshKey = 0 }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [manage, setManage] = useState(null); // { slot, tab }
  const [busy, setBusy] = useState(null);
  const { toasts, push: toast, dismiss } = useToasts();
  const { confirm, dialog } = useConfirm();

  const load = useCallback(async () => {
    try {
      setError("");
      setData(await getCoursePaperSlots(courseId));
    } catch (err) {
      setError(errMsg(err, "Failed to load assessment papers"));
    } finally {
      setLoading(false);
    }
  }, [courseId]);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  const assignUnassigned = async (slot) => {
    const ok = await confirm({
      title: "Assign to unassigned learners",
      message: `Randomly assign a paper from "${slot.title}" to the ${slot.unassigned} enrolled learner(s) who have none yet? Existing assignments are not changed.`,
      confirmLabel: "Assign",
    });
    if (!ok) return;
    setBusy(slot._id);
    try {
      const res = await bulkAssignPapers(slot._id, { mode: "unassigned" });
      toast(res.message, "success");
      await load();
    } catch (err) {
      toast(errMsg(err, "Failed to assign papers"), "error");
    } finally {
      setBusy(null);
    }
  };

  const slots = data?.slots || [];

  return (
    <div className="bg-white rounded-2xl border shadow-sm p-5">
      <div className="flex items-center gap-2 mb-4">
        <Files size={16} className="text-purple-500" />
        <h2 className="font-semibold text-gray-800">
          Assessment &amp; Assignment Papers
        </h2>
      </div>

      {loading ? (
        <div className="text-sm text-gray-400 flex items-center gap-2">
          <Loader2 size={14} className="animate-spin" /> Loading…
        </div>
      ) : error ? (
        <p className="text-sm text-red-600">{error}</p>
      ) : slots.length === 0 ? (
        <p className="text-sm text-gray-400">
          This course has no assessments or assignments yet.
        </p>
      ) : (
        <div className="divide-y border rounded-xl">
          {slots.map((s) => (
            <div
              key={s._id}
              className="px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-2"
            >
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <p className="text-sm font-medium text-gray-800 truncate">
                    {s.title}
                  </p>
                  <Badge
                    variant={s.kind === "assessment" ? "primary" : "accent"}
                  >
                    {KIND_LABEL[s.kind]}
                  </Badge>
                  {!s.isPublished && <Badge variant="warning">Draft</Badge>}
                </div>
                <p className="text-xs text-gray-400 mt-0.5">
                  {s.fileCount} file{s.fileCount === 1 ? "" : "s"} (
                  {s.activeFileCount} active) · {s.assigned} assigned
                  {s.unassigned > 0 && s.fileCount > 0 && (
                    <span className="text-amber-600">
                      {" "}
                      · {s.unassigned} unassigned
                    </span>
                  )}
                </p>
                {s.fileCount > 0 && s.activeFileCount === 0 && (
                  <p className="text-xs text-amber-600 flex items-center gap-1 mt-0.5">
                    <AlertTriangle size={11} /> No active files — new learners
                    will not get a paper.
                  </p>
                )}
              </div>
              <div className="flex gap-2">
                {s.unassigned > 0 && s.activeFileCount > 0 && (
                  <Button
                    size="sm"
                    variant="outline"
                    loading={busy === s._id}
                    onClick={() => assignUnassigned(s)}
                  >
                    <UserPlus size={13} /> Assign unassigned
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setManage({ slot: s, tab: "files" })}
                >
                  <Settings2 size={13} /> Manage
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      <PaperVariantsModal
        open={!!manage}
        onClose={() => setManage(null)}
        assignmentId={manage?.slot?._id}
        title={manage?.slot?.title}
        initialTab={manage?.tab || "files"}
        onChanged={load}
      />
      {dialog}
      <Toasts toasts={toasts} onDismiss={dismiss} />
    </div>
  );
}
