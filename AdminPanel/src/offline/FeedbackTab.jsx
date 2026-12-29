import { useCallback, useState } from "react";
import { MessageSquare, Plus, Trash2 } from "lucide-react";
import { Badge, Button, EmptyState, Input, Select } from "../components/ui";
import { getFeedback, saveFeedbackForm, setFeedbackOpen } from "./offlineService";
import { Card, LoadError, Loading, Notice, Toggle, formatDateTime, useLoad, useNotice } from "./shared";

const TYPE_OPTIONS = [
  { value: "rating", label: "Rating (1 to 5)" },
  { value: "choice", label: "Choice" },
  { value: "text", label: "Text" },
];

const question = (type, text, extra = {}) => ({
  key: `${Date.now()}-${Math.random()}`,
  type,
  text,
  options: [],
  required: true,
  ...extra,
});

const starterForm = () => [
  question("rating", "How would you rate the training overall?"),
  question("rating", "How would you rate the trainer?"),
  question("choice", "How was the pace of the training?", { options: ["Too slow", "Just right", "Too fast"] }),
  question("text", "What should we improve?", { required: false }),
];

function FormEditor({ form, busy, onSave }) {
  const [questions, setQuestions] = useState(() =>
    form ? form.questions.map((q) => ({ ...q, key: q._id })) : starterForm(),
  );
  const change = (index, changes) =>
    setQuestions(questions.map((q, i) => (i === index ? { ...q, ...changes } : q)));

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        onSave(questions.map(({ _id, type, text, options, required }) => ({ _id, type, text, options, required })));
      }}
    >
      {questions.map((q, index) => (
        <div key={q.key} className="border border-gray-100 rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap gap-3 items-start">
            <Input
              className="flex-1 min-w-60"
              aria-label={`Question ${index + 1}`}
              placeholder={`Question ${index + 1}`}
              required
              maxLength={1000}
              value={q.text}
              onChange={(e) => change(index, { text: e.target.value })}
            />
            <Select
              aria-label={`Type of question ${index + 1}`}
              options={TYPE_OPTIONS}
              value={q.type}
              onChange={(e) =>
                change(index, { type: e.target.value, options: e.target.value === "choice" ? ["", ""] : [] })
              }
            />
            <button
              type="button"
              title="Delete question"
              disabled={questions.length === 1}
              onClick={() => setQuestions(questions.filter((_, i) => i !== index))}
              className="p-2.5 rounded-lg hover:bg-red-50 text-red-500 disabled:opacity-30"
            >
              <Trash2 size={16} />
            </button>
          </div>
          {q.type === "choice" && (
            <div className="space-y-2 pl-4 border-l-2 border-gray-100">
              {q.options.map((option, i) => (
                <div key={i} className="flex gap-2">
                  <Input
                    className="flex-1"
                    aria-label={`Option ${i + 1}`}
                    placeholder={`Option ${i + 1}`}
                    required
                    maxLength={200}
                    value={option}
                    onChange={(e) =>
                      change(index, { options: q.options.map((o, n) => (n === i ? e.target.value : o)) })
                    }
                  />
                  <button
                    type="button"
                    title="Remove option"
                    disabled={q.options.length <= 2}
                    onClick={() => change(index, { options: q.options.filter((_, n) => n !== i) })}
                    className="p-2 rounded-lg hover:bg-red-50 text-red-500 disabled:opacity-30"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              ))}
              {q.options.length < 10 && (
                <Button type="button" variant="ghost" size="sm" onClick={() => change(index, { options: [...q.options, ""] })}>
                  <Plus size={14} /> Add option
                </Button>
              )}
            </div>
          )}
          <Toggle label="Answer required" checked={q.required} onChange={(required) => change(index, { required })} />
        </div>
      ))}
      <div className="flex justify-between">
        <Button type="button" variant="outline" disabled={questions.length >= 40} onClick={() => setQuestions([...questions, question("rating", "")])}>
          <Plus size={16} /> Add question
        </Button>
        <Button type="submit" loading={busy}>
          Save form
        </Button>
      </div>
    </form>
  );
}

export default function FeedbackTab({ programme, onChanged }) {
  const id = programme._id;
  const readOnly = programme.status === "archived";
  const load = useCallback(() => getFeedback(id), [id]);
  const { data, error, reload } = useLoad(load);
  const { notice, busy, run } = useNotice();

  if (error) return <LoadError message={error} onRetry={reload} />;
  if (!data) return <Loading />;
  const { form, summary, responses } = data;

  const act = (action, message) =>
    run(async () => {
      await action();
      await Promise.all([reload(), onChanged()]);
      return message;
    });

  return (
    <div className="space-y-5">
      <Notice notice={notice} />
      <Card
        title="Feedback form"
        actions={
          form && (
            <>
              <Badge variant={form.isOpen ? "success" : "default"}>{form.isOpen ? "Open" : "Closed"}</Badge>
              {!readOnly && (
                <Button
                  size="sm"
                  variant={form.isOpen ? "outline" : "success"}
                  loading={busy}
                  onClick={() =>
                    act(() => setFeedbackOpen(id, !form.isOpen), form.isOpen ? "Feedback closed" : "Feedback opened")
                  }
                >
                  {form.isOpen ? "Close feedback" : "Open feedback"}
                </Button>
              )}
            </>
          )
        }
      >
        {programme.settings.feedbackBeforeResult && !form?.isOpen && (
          <p className="mb-4 px-4 py-3 rounded-xl bg-orange-50 border border-orange-200 text-sm text-orange-700">
            Learners must send feedback before they can see their result. Save and open this form, or switch
            the setting off in Overview.
          </p>
        )}
        {readOnly ? (
          <p className="text-sm text-gray-500">This programme is archived.</p>
        ) : (
          <>
            {responses.length > 0 && (
              <p className="text-sm text-gray-500 mb-4">
                {responses.length} {responses.length === 1 ? "learner has" : "learners have"} already responded. You can
                still change the form: their answers stay exactly as they gave them, and questions you reword or delete
                are shown in the results as an earlier version.
              </p>
            )}
            <FormEditor
              key={form?.version || "new"}
              form={form}
              busy={busy}
              onSave={(questions) =>
                act(() => saveFeedbackForm(id, questions, form?.version), "Feedback form saved")
              }
            />
          </>
        )}
      </Card>

      {!responses.length ? (
        <EmptyState icon={MessageSquare} title="No responses yet" />
      ) : (
        <>
          <Card title={`Summary (${responses.length} responses)`}>
            <div className="grid md:grid-cols-2 gap-5">
              {summary
                .filter((q) => q.type !== "text")
                .map((q) => {
                  const max = Math.max(1, ...q.counts.map((c) => c.count));
                  return (
                    <div key={q.id}>
                      <p className="text-sm font-medium text-gray-700 mb-2">
                        {q.text}
                        {!q.current && <span className="ml-2 text-xs text-gray-400">(earlier version)</span>}
                        {q.average !== undefined && q.average !== null && (
                          <span className="ml-2 text-indigo-600 font-bold">{q.average} / 5</span>
                        )}
                      </p>
                      {q.counts.map((c) => (
                        <div key={c.label} className="flex items-center gap-2 text-xs text-gray-500 mb-1">
                          <span className="w-24 truncate" title={c.label}>
                            {c.label}
                          </span>
                          <div className="flex-1 h-2 bg-gray-100 rounded-full overflow-hidden">
                            <div className="h-full bg-indigo-500" style={{ width: `${(c.count / max) * 100}%` }} />
                          </div>
                          <span className="w-6 text-right">{c.count}</span>
                        </div>
                      ))}
                    </div>
                  );
                })}
            </div>
          </Card>
          <Card title="Responses">
            <div className="divide-y">
              {responses.map((r) => (
                <details key={r._id} className="py-3">
                  <summary className="cursor-pointer text-sm font-medium text-gray-800">
                    {r.learner.name}
                    <span className="ml-2 text-xs text-gray-400 font-normal">{formatDateTime(r.submittedAt)}</span>
                  </summary>
                  <dl className="mt-3 space-y-2 text-sm pl-4">
                    {r.answers.map((a) => (
                      <div key={a.id}>
                        <dt className="text-gray-500">{a.question}</dt>
                        <dd className="text-gray-800 whitespace-pre-wrap break-words">{a.text || "—"}</dd>
                      </div>
                    ))}
                  </dl>
                </details>
              ))}
            </div>
          </Card>
        </>
      )}
    </div>
  );
}
