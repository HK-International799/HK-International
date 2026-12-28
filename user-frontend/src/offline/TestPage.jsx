import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { AlertCircle, Check, CheckCircle2, Clock, Loader2, WifiOff } from "lucide-react";
import { errorText, saveAnswer, startAttempt, submitAttempt } from "./offlineService";
import { LoadError, Loading, primaryButton, secondaryButton } from "./shared";

const TYPING_DELAY_MS = 800;
const RETRY_MS = 3000;
const FINAL_SAVE_SECONDS = 3;

const isBlank = (answer) => answer === undefined || answer === null || answer === "";

const formatLeft = (seconds) => {
  const pad = (n) => String(n).padStart(2, "0");
  const hours = Math.floor(seconds / 3600);
  const rest = `${pad(Math.floor((seconds % 3600) / 60))}:${pad(seconds % 60)}`;
  return hours ? `${hours}:${rest}` : rest;
};

export default function TestPage() {
  const { id, paperId } = useParams();
  const navigate = useNavigate();
  const [attempt, setAttempt] = useState(null);
  const [answers, setAnswers] = useState({});
  const [secondsLeft, setSecondsLeft] = useState(null);
  const [error, setError] = useState("");
  const [saveState, setSaveState] = useState("saved"); // saved | saving | offline
  const [saveError, setSaveError] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState("");

  const pending = useRef(new Map()); // question id → newest answer not yet saved
  const flushing = useRef(null);
  const timer = useRef(null);
  const deadline = useRef(0);
  const finished = useRef(false);

  // ── Start or resume ────────────────────────────────────────────────────────
  const start = useCallback(async () => {
    setError("");
    try {
      const data = await startAttempt(id, paperId);
      deadline.current = Date.now() + data.secondsLeft * 1000;
      setAnswers(data.answers);
      setSecondsLeft(data.secondsLeft);
      setAttempt(data);
    } catch (err) {
      setError(errorText(err));
    }
  }, [id, paperId]);

  useEffect(() => {
    start();
  }, [start]);

  const finish = useCallback((message) => {
    finished.current = true;
    clearTimeout(timer.current);
    pending.current.clear();
    setConfirming(false);
    setDone(message);
  }, []);

  // ── Autosave ───────────────────────────────────────────────────────────────
  // One request at a time, so an older answer can never overwrite a newer one.
  const attemptId = attempt?.attemptId;
  const flush = useCallback(() => {
    clearTimeout(timer.current);
    if (flushing.current) return flushing.current;

    const run = async () => {
      while (pending.current.size && !finished.current) {
        const [questionId, answer] = pending.current.entries().next().value;
        setSaveState("saving");
        try {
          await saveAnswer(id, attemptId, questionId, answer);
          if (pending.current.get(questionId) === answer) pending.current.delete(questionId);
        } catch (err) {
          const status = err.response?.status;
          if (status === 410) {
            finish(errorText(err));
            return;
          }
          if (status === 400) {
            pending.current.delete(questionId);
            setSaveError(errorText(err));
            continue;
          }
          setSaveState("offline");
          timer.current = setTimeout(flush, RETRY_MS);
          return;
        }
      }
      if (!finished.current) setSaveState("saved");
    };

    flushing.current = run().finally(() => {
      flushing.current = null;
    });
    return flushing.current;
  }, [id, attemptId, finish]);

  const answerQuestion = (questionId, answer, isTyping) => {
    setAnswers((current) => ({ ...current, [questionId]: answer }));
    pending.current.set(questionId, answer);
    setSaveError("");
    setSaveState("saving");
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, isTyping ? TYPING_DELAY_MS : 0);
  };

  useEffect(() => () => clearTimeout(timer.current), []);

  // Warn before leaving while something is unsaved.
  useEffect(() => {
    const onBeforeUnload = (e) => {
      if (pending.current.size && !finished.current) e.preventDefault();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, []);

  // ── Timer (the server has the final word) ──────────────────────────────────
  const submitNow = useCallback(
    async (timeIsUp) => {
      setSubmitting(true);
      setSaveError("");
      try {
        await flush();
        if (finished.current) return;
        if (pending.current.size && !timeIsUp) {
          throw new Error("unsaved");
        }
        await submitAttempt(id, attemptId);
        finish(timeIsUp ? "Time is up. Your saved answers were submitted." : "Your test was submitted.");
      } catch (err) {
        if (timeIsUp) {
          // No connection: the server submits the saved answers by itself.
          finish("Time is up. The answers that were saved are submitted automatically.");
        } else {
          setConfirming(false);
          setSaveError(
            err.message === "unsaved"
              ? "Some answers are not saved yet. Check your internet connection, then submit again."
              : errorText(err),
          );
        }
      } finally {
        setSubmitting(false);
      }
    },
    [id, attemptId, flush, finish],
  );

  useEffect(() => {
    if (!attemptId || done) return undefined;
    let finalSaveDone = false;
    const interval = setInterval(() => {
      const left = Math.max(0, Math.ceil((deadline.current - Date.now()) / 1000));
      setSecondsLeft(left);
      if (left <= FINAL_SAVE_SECONDS && !finalSaveDone) {
        finalSaveDone = true;
        flush();
      }
      if (left === 0) {
        clearInterval(interval);
        submitNow(true);
      }
    }, 500);
    return () => clearInterval(interval);
  }, [attemptId, done, flush, submitNow]);

  const backToTests = () => navigate(`/student/offline/${id}?tab=tests`, { replace: true });

  // ── Screens ────────────────────────────────────────────────────────────────
  if (error) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-5">
        <div className="max-w-sm w-full">
          <LoadError message={error} onRetry={start} />
          <button onClick={backToTests} className={`${secondaryButton} w-full mt-4`}>
            Back to tests
          </button>
        </div>
      </div>
    );
  }
  if (!attempt) return <Loading />;

  if (done) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-5">
        <div className="bg-white rounded-2xl border border-slate-100 shadow-md p-8 max-w-sm w-full text-center">
          <CheckCircle2 size={56} className="mx-auto text-emerald-500 mb-4" />
          <h1 className="text-lg font-bold text-slate-900 mb-2">{done}</h1>
          <p className="text-sm text-slate-500 mb-6">Your result appears in the Result tab when your tutor publishes it.</p>
          <button onClick={backToTests} className={`${primaryButton} w-full`}>
            Back to tests
          </button>
        </div>
      </div>
    );
  }

  const { questions, paper } = attempt;
  const answered = questions.filter((q) => !isBlank(answers[q.id])).length;
  const locked = submitting || secondsLeft === 0;

  return (
    <div className="min-h-screen bg-slate-50 pb-28">
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-4 py-3">
        <div className="max-w-2xl mx-auto flex items-center gap-3">
          <div className="flex-1 min-w-0">
            <h1 className="font-bold text-slate-900 text-sm sm:text-base truncate">{paper.title}</h1>
            <p className="text-xs flex items-center gap-1" aria-live="polite">
              {saveState === "saving" && (
                <span className="text-slate-500 inline-flex items-center gap-1">
                  <Loader2 size={12} className="animate-spin" /> Saving...
                </span>
              )}
              {saveState === "saved" && (
                <span className="text-emerald-600 inline-flex items-center gap-1">
                  <Check size={12} /> All answers saved
                </span>
              )}
              {saveState === "offline" && (
                <span className="text-red-600 inline-flex items-center gap-1">
                  <WifiOff size={12} /> Not saved. Trying again...
                </span>
              )}
            </p>
          </div>
          <div
            role="timer"
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-mono font-extrabold border ${
              secondsLeft < 60
                ? "bg-red-50 border-red-200 text-red-600"
                : secondsLeft < 300
                  ? "bg-orange-50 border-orange-200 text-orange-600"
                  : "bg-indigo-50 border-indigo-200 text-indigo-700"
            }`}
          >
            <Clock size={15} /> {formatLeft(secondsLeft)}
          </div>
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-4 pt-5 space-y-4">
        {paper.instructions && (
          <p className="text-sm text-slate-600 whitespace-pre-line break-words bg-white border border-slate-100 rounded-2xl p-4">
            {paper.instructions}
          </p>
        )}
        {questions.map((q, index) => (
          <section key={q.id} className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 sm:p-5">
            <div className="flex justify-between gap-3 mb-3">
              <p id={`q-${q.id}`} className="font-semibold text-slate-900 whitespace-pre-wrap break-words min-w-0">
                {index + 1}. {q.text}
              </p>
              <span className="text-xs text-slate-400 whitespace-nowrap pt-1">
                {q.marks} {q.marks === 1 ? "mark" : "marks"}
              </span>
            </div>
            {paper.type === "mcq" ? (
              <div role="radiogroup" aria-labelledby={`q-${q.id}`} className="space-y-2.5">
                {q.options.map((option, i) => {
                  const selected = answers[q.id] === i;
                  return (
                    <button
                      key={i}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      disabled={locked}
                      onClick={() => !selected && answerQuestion(q.id, i, false)}
                      className={`w-full flex items-center gap-3 px-4 py-3.5 rounded-xl border-2 text-left text-sm transition ${
                        selected
                          ? "border-indigo-500 bg-indigo-50 text-indigo-900 font-semibold"
                          : "border-slate-100 bg-slate-50/60 text-slate-700"
                      }`}
                    >
                      <span
                        className={`w-7 h-7 rounded-full flex items-center justify-center font-bold text-xs shrink-0 ${
                          selected ? "bg-indigo-600 text-white" : "bg-slate-200 text-slate-600"
                        }`}
                      >
                        {"ABCDEF"[i]}
                      </span>
                      <span className="min-w-0 break-words">{option}</span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <textarea
                aria-labelledby={`q-${q.id}`}
                rows={6}
                maxLength={10000}
                disabled={locked}
                value={answers[q.id] || ""}
                onChange={(e) => answerQuestion(q.id, e.target.value, true)}
                onBlur={() => pending.current.size && flush()}
                placeholder="Type your answer"
                className="w-full border border-gray-300 rounded-xl px-4 py-3 text-base focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none"
              />
            )}
          </section>
        ))}
      </main>

      <footer className="fixed bottom-0 inset-x-0 bg-white border-t border-slate-200 px-4 py-3 z-30">
        <div className="max-w-2xl mx-auto">
          {saveError && (
            <p role="alert" className="text-sm text-red-600 flex gap-2 mb-2">
              <AlertCircle size={16} className="shrink-0 mt-0.5" /> {saveError}
            </p>
          )}
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm text-slate-500">
              {answered} of {questions.length} answered
            </span>
            <button disabled={locked} onClick={() => setConfirming(true)} className={primaryButton}>
              Submit test
            </button>
          </div>
        </div>
      </footer>

      {confirming && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div role="dialog" aria-modal="true" aria-labelledby="submit-title" className="bg-white rounded-2xl p-6 max-w-sm w-full text-center shadow-2xl">
            <h3 id="submit-title" className="text-lg font-extrabold text-slate-900 mb-2">
              Submit your test?
            </h3>
            <p className="text-sm text-slate-500 mb-5">
              {answered === questions.length
                ? "You have answered every question."
                : `${questions.length - answered} of ${questions.length} questions are not answered.`}{" "}
              You cannot change your answers after submitting.
            </p>
            <div className="flex gap-3">
              <button disabled={submitting} onClick={() => setConfirming(false)} className={`${secondaryButton} flex-1`}>
                Go back
              </button>
              <button disabled={submitting} onClick={() => submitNow(false)} className={`${primaryButton} flex-1`}>
                {submitting ? "Submitting..." : "Submit"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
