import { useCallback, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ClipboardList, Clock } from "lucide-react";
import { listPapers } from "./offlineService";
import { Empty, LoadError, Loading, Pill, primaryButton, secondaryButton, useLoad } from "./shared";

const STATES = {
  ready: { label: "Open", color: "green" },
  in_progress: { label: "In progress", color: "orange" },
  submitted: { label: "Submitted", color: "indigo" },
  closed: { label: "Closed", color: "gray" },
  attendance_needed: { label: "Attendance needed", color: "red" },
};

export default function TestsTab({ programme, onOpenTab }) {
  const navigate = useNavigate();
  const load = useCallback(() => listPapers(programme._id), [programme._id]);
  const { data: papers, error, reload } = useLoad(load);
  const [confirming, setConfirming] = useState(null);

  if (error) return <LoadError message={error} onRetry={reload} />;
  if (!papers) return <Loading />;
  if (!papers.length) {
    return <Empty icon={ClipboardList} title="No tests yet" text="Tests appear here when your tutor opens them." />;
  }

  const openTest = (paper) => navigate(`/student/offline/${programme._id}/test/${paper._id}`);

  return (
    <div className="space-y-4">
      {papers.map((paper) => (
        <div key={paper._id} className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="font-bold text-slate-900 break-words">{paper.title}</h2>
              <p className="text-xs text-slate-500 mt-1">
                {paper.type === "mcq" ? "Multiple choice" : "Written answers"} · {paper.questionCount} questions ·{" "}
                {paper.totalMarks} marks · {paper.durationMinutes} min
              </p>
            </div>
            <Pill color={STATES[paper.state].color}>{STATES[paper.state].label}</Pill>
          </div>
          {paper.state === "ready" && (
            <button onClick={() => setConfirming(paper)} className={`${primaryButton} w-full sm:w-auto mt-4`}>
              {paper.attemptsUsed > 0 ? "Retake test" : "Start test"}
            </button>
          )}
          {paper.state === "in_progress" && (
            <button onClick={() => openTest(paper)} className={`${primaryButton} w-full sm:w-auto mt-4`}>
              <Clock size={16} /> Continue test
            </button>
          )}
          {paper.state === "attendance_needed" && (
            <div className="mt-4 text-sm text-slate-600">
              Your attendance must be recorded before you can take this test.{" "}
              <button onClick={() => onOpenTab("attendance")} className="text-indigo-600 font-semibold">
                Go to Attendance
              </button>
            </div>
          )}
        </div>
      ))}

      {confirming && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div role="dialog" aria-modal="true" aria-labelledby="start-title" className="bg-white rounded-2xl p-6 max-w-sm w-full shadow-2xl max-h-[85vh] overflow-y-auto">
            <h3 id="start-title" className="text-lg font-extrabold text-slate-900 mb-2 break-words">
              Start {confirming.title}?
            </h3>
            {confirming.instructions && (
              <p className="text-sm text-slate-600 whitespace-pre-line break-words mb-3">{confirming.instructions}</p>
            )}
            <ul className="text-sm text-slate-600 space-y-1.5 list-disc pl-5 mb-5">
              <li>
                You have <strong>{confirming.durationMinutes} minutes</strong>. The timer starts now and does
                not stop if you leave the page.
              </li>
              <li>Every answer is saved automatically. If the page reloads, you continue where you were.</li>
              <li>When the time ends, your saved answers are submitted.</li>
            </ul>
            <div className="flex gap-3">
              <button onClick={() => setConfirming(null)} className={`${secondaryButton} flex-1`}>
                Not yet
              </button>
              <button onClick={() => openTest(confirming)} className={`${primaryButton} flex-1`}>
                Start now
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
