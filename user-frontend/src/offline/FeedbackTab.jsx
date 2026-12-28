import { useCallback, useState } from "react";
import { AlertCircle, CheckCircle2, MessageSquare } from "lucide-react";
import { errorText, getFeedback, submitFeedback } from "./offlineService";
import { Empty, LoadError, Loading, inputClass, primaryButton, useLoad } from "./shared";

const optionClass = (selected) =>
  `rounded-xl border-2 text-sm transition ${
    selected
      ? "border-indigo-500 bg-indigo-50 text-indigo-900 font-semibold"
      : "border-slate-100 bg-slate-50/60 text-slate-700 hover:border-indigo-200"
  }`;

export default function FeedbackTab({ programme }) {
  const load = useCallback(() => getFeedback(programme._id), [programme._id]);
  const { data, error, reload } = useLoad(load);
  const [answers, setAnswers] = useState({});
  const [sendError, setSendError] = useState("");
  const [busy, setBusy] = useState(false);

  if (error) return <LoadError message={error} onRetry={reload} />;
  if (!data) return <Loading />;
  if (data.state === "submitted") {
    return <Empty icon={CheckCircle2} title="Thank you for your feedback" text="Your response has been sent." />;
  }
  if (data.state === "closed") {
    return <Empty icon={MessageSquare} title="Feedback is not open" text="Your tutor will open it during the programme." />;
  }

  const answer = (id, value) => {
    setAnswers({ ...answers, [id]: value });
    setSendError("");
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const missing = data.questions.findIndex(
      (q) => q.required && (answers[q.id] === undefined || String(answers[q.id]).trim() === ""),
    );
    if (missing !== -1) {
      setSendError(`Please answer question ${missing + 1}`);
      return;
    }
    setBusy(true);
    setSendError("");
    try {
      await submitFeedback(programme._id, answers);
      await reload();
    } catch (err) {
      setSendError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <p className="text-sm text-slate-500">Your tutor can see your name with your answers. You can send feedback once.</p>
      {data.questions.map((q, index) => (
        <fieldset key={q.id} className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 sm:p-5">
          <legend className="sr-only">{q.text}</legend>
          <p className="font-semibold text-slate-900 text-sm mb-3 break-words">
            {index + 1}. {q.text} {q.required && <span className="text-red-500">*</span>}
          </p>
          {q.type === "rating" && (
            <>
              <div className="grid grid-cols-5 gap-2">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    aria-pressed={answers[q.id] === n}
                    aria-label={`${n} out of 5`}
                    onClick={() => answer(q.id, n)}
                    className={`py-3 text-center font-bold ${optionClass(answers[q.id] === n)}`}
                  >
                    {n}
                  </button>
                ))}
              </div>
              <div className="flex justify-between text-xs text-slate-400 mt-1">
                <span>Poor</span>
                <span>Excellent</span>
              </div>
            </>
          )}
          {q.type === "choice" && (
            <div className="space-y-2">
              {q.options.map((option, i) => (
                <button
                  key={i}
                  type="button"
                  aria-pressed={answers[q.id] === i}
                  onClick={() => answer(q.id, i)}
                  className={`w-full text-left px-4 py-3 ${optionClass(answers[q.id] === i)}`}
                >
                  {option}
                </button>
              ))}
            </div>
          )}
          {q.type === "text" && (
            <textarea
              rows={4}
              maxLength={3000}
              aria-label={q.text}
              value={answers[q.id] || ""}
              onChange={(e) => answer(q.id, e.target.value)}
              className={inputClass}
            />
          )}
        </fieldset>
      ))}
      {sendError && (
        <p role="alert" className="text-sm text-red-600 flex gap-2">
          <AlertCircle size={16} className="shrink-0 mt-0.5" /> {sendError}
        </p>
      )}
      <button type="submit" disabled={busy} className={`${primaryButton} w-full sm:w-auto`}>
        {busy ? "Sending..." : "Send feedback"}
      </button>
    </form>
  );
}
