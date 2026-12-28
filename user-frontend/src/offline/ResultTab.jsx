import { useCallback } from "react";
import { Award, MessageSquare } from "lucide-react";
import { getResult } from "./offlineService";
import { Empty, LoadError, Loading, Pill, primaryButton, useLoad } from "./shared";

const RESULTS = {
  pass: { label: "Pass", box: "bg-emerald-50 border-emerald-200 text-emerald-700" },
  fail: { label: "Not passed", box: "bg-red-50 border-red-200 text-red-600" },
  awaiting: { label: "Awaiting marking", box: "bg-orange-50 border-orange-200 text-orange-700" },
  incomplete: { label: "Incomplete", box: "bg-slate-50 border-slate-200 text-slate-600" },
};
const STATES = {
  not_attempted: "Not attempted",
  in_progress: "In progress",
  submitted: "Awaiting marking",
};

function Answer({ question: q, index, type }) {
  return (
    <div className="border-t border-slate-100 pt-4">
      <div className="flex justify-between gap-3">
        <p className="text-sm font-semibold text-slate-900 whitespace-pre-wrap break-words min-w-0">
          {index + 1}. {q.text}
        </p>
        <span className="text-xs font-bold text-slate-500 whitespace-nowrap">
          {q.awarded ?? "–"} / {q.marks}
        </span>
      </div>
      {type === "mcq" ? (
        <ul className="mt-2 space-y-1.5">
          {q.options.map((option, i) => {
            const isCorrect = i === q.correctIndex;
            const isChosen = i === q.answer;
            return (
              <li
                key={i}
                className={`px-3 py-2 rounded-lg border text-sm break-words ${
                  isCorrect
                    ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                    : isChosen
                      ? "bg-red-50 border-red-200 text-red-600"
                      : "border-slate-100 text-slate-600"
                }`}
              >
                {option}
                {isCorrect && <span className="text-xs"> (correct)</span>}
                {isChosen && <span className="text-xs font-semibold"> (your answer)</span>}
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="mt-2 space-y-2 text-sm">
          <p className="p-3 bg-slate-50 rounded-lg text-slate-700 whitespace-pre-wrap break-words">
            {q.answer || "Not answered"}
          </p>
          {q.comment && (
            <p className="text-slate-700 break-words whitespace-pre-wrap">
              <strong>Tutor:</strong> {q.comment}
            </p>
          )}
          {q.modelAnswer && (
            <details>
              <summary className="cursor-pointer text-indigo-600 text-xs font-semibold">Model answer</summary>
              <p className="mt-1 p-3 bg-indigo-50 rounded-lg whitespace-pre-wrap break-words">{q.modelAnswer}</p>
            </details>
          )}
        </div>
      )}
    </div>
  );
}

export default function ResultTab({ programme, onOpenTab }) {
  const load = useCallback(() => getResult(programme._id), [programme._id]);
  const { data, error, reload } = useLoad(load);

  if (error) return <LoadError message={error} onRetry={reload} />;
  if (!data) return <Loading />;
  if (data.state === "not_published") {
    return <Empty icon={Award} title="Result not published yet" text="It appears here when your tutor publishes it." />;
  }
  if (data.state === "feedback_needed") {
    return (
      <div className="text-center py-12 px-5 bg-white rounded-2xl border border-slate-100 shadow-sm">
        <MessageSquare size={30} className="mx-auto text-orange-400 mb-3" />
        <h3 className="font-bold text-slate-800 mb-1">Your result is ready</h3>
        <p className="text-slate-500 text-sm mb-4">
          {data.feedbackOpen
            ? "Please send your feedback first, then your result will show here."
            : "Feedback is needed first, but it is not open. Please ask your tutor to open it."}
        </p>
        {data.feedbackOpen && (
          <button onClick={() => onOpenTab("feedback")} className={primaryButton}>
            Give feedback
          </button>
        )}
      </div>
    );
  }

  const overall = data.complete && RESULTS[data.result];
  return (
    <div className="space-y-4">
      {overall ? (
        <div className={`rounded-2xl border p-6 text-center ${overall.box}`}>
          <p className="text-3xl font-extrabold">{overall.label}</p>
          <p className="text-sm mt-1">
            {data.marks} of {data.total} marks ({data.percent}%) · pass mark {data.passMark}%
          </p>
        </div>
      ) : (
        <p className="p-4 rounded-2xl bg-orange-50 border border-orange-200 text-sm text-orange-700">
          Some results are not published yet. Your overall result shows when all of them are.
        </p>
      )}
      {data.items.map((item) => (
        <div key={item.paperId} className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 sm:p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="font-bold text-slate-900 break-words">{item.title}</h2>
              {item.attempts > 1 && <p className="text-xs text-slate-500">Best of {item.attempts} attempts</p>}
            </div>
            {item.state === "marked" ? (
              <span className="font-extrabold text-indigo-600 whitespace-nowrap">
                {item.marks} / {item.total}
              </span>
            ) : (
              <Pill>{STATES[item.state]}</Pill>
            )}
          </div>
          {item.canRetake && item.attempts > 0 && (
            <p className="text-sm text-slate-500">You can retake this test. The answers show after your retake.</p>
          )}
          {item.questions?.map((q, index) => (
            <Answer key={q.id} question={q} index={index} type={item.type} />
          ))}
        </div>
      ))}
    </div>
  );
}
