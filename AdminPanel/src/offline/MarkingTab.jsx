import { useCallback, useState } from "react";
import { ClipboardCheck, RotateCcw } from "lucide-react";
import { Badge, Button, DataTable, EmptyState, Modal, Select, Textarea } from "../components/ui";
import { allowRetake, getAttempt, listAttempts, listPapers, saveMarks } from "./offlineService";
import {
  LoadError,
  Loading,
  Notice,
  ReasonModal,
  formatDateTime,
  useLoad,
  useNotice,
} from "./shared";

const STATES = {
  in_progress: { label: "In progress", variant: "warning" },
  submitted: { label: "To mark", variant: "danger" },
  marked: { label: "Marked", variant: "success" },
};

function McqAnswer({ question, answer }) {
  return (
    <ul className="space-y-1.5 mt-3">
      {question.options.map((option, i) => {
        const isCorrect = i === question.correctIndex;
        const isChosen = i === answer;
        return (
          <li
            key={i}
            className={`px-3 py-2 rounded-lg text-sm border ${
              isCorrect
                ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                : isChosen
                  ? "bg-red-50 border-red-200 text-red-600"
                  : "border-gray-100 text-gray-600"
            }`}
          >
            {option}
            {isCorrect && <span className="text-xs ml-2">(correct)</span>}
            {isChosen && <span className="text-xs ml-2 font-semibold">(chosen)</span>}
          </li>
        );
      })}
    </ul>
  );
}

function AttemptModal({ programmeId, attemptId, readOnly, onSaved, onClose }) {
  const load = useCallback(() => getAttempt(programmeId, attemptId), [programmeId, attemptId]);
  const { data: attempt, error, reload } = useLoad(load);
  const { notice, busy, run } = useNotice();
  const [marks, setMarks] = useState({});
  const [comments, setComments] = useState({});
  const [reason, setReason] = useState("");

  const isWritten = attempt?.questions[0]?.type === "written";
  const canMark = isWritten && attempt.status !== "in_progress" && !readOnly;
  // Blank answers start at 0; the marker can still change them.
  const markOf = (q) =>
    marks[q._id] ?? attempt.manualMarks?.[q._id] ?? (attempt.answers?.[q._id] ? "" : 0);
  const needsReason =
    canMark &&
    attempt.questions.some(
      (q) => attempt.manualMarks?.[q._id] !== undefined && Number(markOf(q)) !== attempt.manualMarks[q._id],
    );

  const handleSave = async (e) => {
    e.preventDefault();
    const ok = await run(async () => {
      const values = Object.fromEntries(
        attempt.questions.filter((q) => markOf(q) !== "").map((q) => [q._id, Number(markOf(q))]),
      );
      const { message, data } = await saveMarks(programmeId, attemptId, { marks: values, comments, reason });
      await onSaved();
      if (data.status === "marked") onClose();
      return message;
    });
    if (ok) reload();
  };

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title={attempt ? `${attempt.learner.name} · ${attempt.paper?.title || "Test"}` : "Attempt"}
    >
      {error && <LoadError message={error} onRetry={reload} />}
      {!error && !attempt && <Loading />}
      {attempt && (
        <form onSubmit={handleSave} className="space-y-5">
          <p className="text-sm text-gray-500">
            Attempt {attempt.attemptNo} · {STATES[attempt.status].label}
            {attempt.submittedAt && ` · submitted ${formatDateTime(attempt.submittedAt)}`}
            {attempt.marks !== null && ` · ${attempt.marks} / ${attempt.total} marks`}
            {attempt.markedBy && ` · marked by ${attempt.markedBy}`}
          </p>
          {attempt.questions.map((q, index) => (
            <div key={q._id} className="border border-gray-100 rounded-xl p-4">
              <div className="flex justify-between gap-3">
                <p className="text-sm font-medium text-gray-800 whitespace-pre-wrap break-words min-w-0">
                  {index + 1}. {q.text}
                </p>
                <span className="text-xs text-gray-400 whitespace-nowrap">{q.marks} marks</span>
              </div>
              {q.type === "mcq" ? (
                <McqAnswer question={q} answer={attempt.answers?.[q._id]} />
              ) : (
                <>
                  <p className="mt-3 p-3 bg-gray-50 rounded-lg text-sm text-gray-700 whitespace-pre-wrap break-words">
                    {attempt.answers?.[q._id] || <span className="text-gray-400">Not answered</span>}
                  </p>
                  {q.modelAnswer && (
                    <details className="mt-2 text-sm">
                      <summary className="cursor-pointer text-indigo-600 text-xs font-medium">Model answer</summary>
                      <p className="mt-1 p-3 bg-indigo-50 rounded-lg whitespace-pre-wrap break-words">{q.modelAnswer}</p>
                    </details>
                  )}
                  <div className="flex flex-wrap items-start gap-3 mt-3">
                    <label className="text-sm text-gray-600">
                      <span className="block mb-1 font-medium">Marks (max {q.marks})</span>
                      <input
                        type="number"
                        min="0"
                        max={q.marks}
                        step="0.25"
                        disabled={!canMark}
                        value={markOf(q)}
                        onChange={(e) => setMarks({ ...marks, [q._id]: e.target.value })}
                        className="w-28 px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:ring-2 focus:ring-indigo-200"
                      />
                    </label>
                    <label className="flex-1 min-w-52 text-sm text-gray-600">
                      <span className="block mb-1 font-medium">Comment for the learner</span>
                      <input
                        maxLength={2000}
                        disabled={!canMark}
                        value={comments[q._id] ?? attempt.comments?.[q._id] ?? ""}
                        onChange={(e) => setComments({ ...comments, [q._id]: e.target.value })}
                        className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:ring-2 focus:ring-indigo-200"
                      />
                    </label>
                  </div>
                </>
              )}
            </div>
          ))}
          {needsReason && (
            <Textarea
              label="Reason for changing the marks * (saved in the audit log)"
              required
              maxLength={500}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          )}
          <Notice notice={notice} />
          {canMark && (
            <div className="flex justify-end">
              <Button type="submit" loading={busy}>
                Save marks
              </Button>
            </div>
          )}
        </form>
      )}
    </Modal>
  );
}

export default function MarkingTab({ programme, onChanged }) {
  const id = programme._id;
  const readOnly = programme.status === "archived";
  const load = useCallback(
    () => Promise.all([listAttempts(id), listPapers(id)]).then(([attempts, papers]) => ({ attempts, papers })),
    [id],
  );
  const { data, error, reload } = useLoad(load);
  const { notice, busy, run } = useNotice();
  const [paperId, setPaperId] = useState("");
  const [status, setStatus] = useState("");
  const [openId, setOpenId] = useState(null);
  const [retake, setRetake] = useState(null);

  if (error) return <LoadError message={error} onRetry={reload} />;
  if (!data) return <Loading />;

  const refresh = () => Promise.all([reload(), onChanged()]);
  const titleOf = new Map(data.papers.map((p) => [p._id, p]));
  const latestNo = new Map();
  data.attempts.forEach((a) => {
    const key = `${a.paper}|${a.learner.id}`;
    latestNo.set(key, Math.max(latestNo.get(key) || 0, a.attemptNo));
  });
  const filtered = data.attempts.filter(
    (a) => (!paperId || a.paper === paperId) && (!status || a.status === status),
  );

  const columns = [
    {
      key: "learner",
      label: "Learner",
      render: (a) => (
        <div>
          <p className="font-medium text-gray-800">{a.learner.name}</p>
          <p className="text-xs text-gray-400">{a.learner.email}</p>
        </div>
      ),
    },
    {
      key: "paper",
      label: "Test",
      render: (a) => (
        <span>
          {titleOf.get(a.paper)?.title || "—"}
          {a.attemptNo > 1 && <span className="text-xs text-gray-400"> · attempt {a.attemptNo}</span>}
        </span>
      ),
    },
    { key: "submittedAt", label: "Submitted", render: (a) => formatDateTime(a.submittedAt) || "—" },
    { key: "marks", label: "Marks", render: (a) => (a.marks === null ? `— / ${a.total}` : `${a.marks} / ${a.total}`) },
    {
      key: "status",
      label: "Status",
      render: (a) => <Badge variant={STATES[a.status].variant}>{STATES[a.status].label}</Badge>,
    },
    {
      key: "actions",
      label: "",
      render: (a) =>
        programme.status === "active" &&
        a.status !== "in_progress" &&
        latestNo.get(`${a.paper}|${a.learner.id}`) === a.attemptNo && (
          <button
            title="Allow a retake"
            onClick={(e) => {
              e.stopPropagation();
              setRetake(a);
            }}
            className="p-2 rounded-lg hover:bg-orange-50 text-orange-600"
          >
            <RotateCcw size={16} />
          </button>
        ),
    },
  ];

  return (
    <div>
      <Notice notice={notice} />
      {!data.attempts.length ? (
        <EmptyState icon={ClipboardCheck} title="No attempts yet" subtitle="Attempts appear here as soon as learners start a test." />
      ) : (
        <>
          <div className="flex flex-wrap gap-3 mb-4">
            <Select
              aria-label="Test"
              className="min-w-52"
              value={paperId}
              onChange={(e) => setPaperId(e.target.value)}
              options={[{ value: "", label: "All tests" }, ...data.papers.map((p) => ({ value: p._id, label: p.title }))]}
            />
            <Select
              aria-label="Status"
              className="min-w-40"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              options={[
                { value: "", label: "All statuses" },
                ...Object.entries(STATES).map(([value, { label }]) => ({ value, label })),
              ]}
            />
          </div>
          <DataTable columns={columns} data={filtered} emptyMessage="No attempts match" onRowClick={(a) => setOpenId(a._id)} />
        </>
      )}

      {openId && (
        <AttemptModal
          programmeId={id}
          attemptId={openId}
          readOnly={readOnly}
          onSaved={refresh}
          onClose={() => setOpenId(null)}
        />
      )}
      {retake && (
        <ReasonModal
          title={`Allow a retake for ${retake.learner.name}`}
          text={`One more attempt at "${titleOf.get(retake.paper)?.title}". The best marked attempt counts.`}
          confirmLabel="Allow retake"
          busy={busy}
          onClose={() => setRetake(null)}
          onConfirm={async (reason) => {
            await run(async () => {
              const { message } = await allowRetake(id, {
                paperId: retake.paper,
                learnerId: retake.learner.id,
                reason,
              });
              return message;
            });
            setRetake(null);
          }}
        />
      )}
    </div>
  );
}
