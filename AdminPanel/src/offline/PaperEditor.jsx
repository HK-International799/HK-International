import { useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { Button, Input, Textarea } from "../components/ui";
import { Card, Notice } from "./shared";

const newQuestion = (type) => ({
  key: `${Date.now()}-${Math.random()}`,
  text: "",
  marks: type === "mcq" ? 1 : 5,
  options: type === "mcq" ? ["", "", "", ""] : [],
  correctIndex: type === "mcq" ? 0 : null,
  modelAnswer: "",
});

const LETTERS = "ABCDEF";

function QuestionCard({ question, index, count, type, onChange, onMove, onRemove }) {
  const setOption = (i, value) =>
    onChange({ options: question.options.map((o, n) => (n === i ? value : o)) });

  const removeOption = (i) => {
    const { correctIndex } = question;
    onChange({
      options: question.options.filter((_, n) => n !== i),
      correctIndex: correctIndex === i ? 0 : correctIndex > i ? correctIndex - 1 : correctIndex,
    });
  };

  return (
    <Card
      title={`Question ${index + 1}`}
      actions={
        <div className="flex items-center gap-1 text-gray-500">
          <label className="flex items-center gap-2 text-sm mr-2">
            Marks
            <input
              type="number"
              min="0.25"
              max="100"
              step="0.25"
              required
              value={question.marks}
              onChange={(e) => onChange({ marks: e.target.value })}
              className="w-20 px-2 py-1.5 bg-gray-50 border border-gray-200 rounded-lg text-sm"
            />
          </label>
          <button type="button" title="Move up" disabled={index === 0} onClick={() => onMove(-1)} className="p-2 rounded-lg hover:bg-gray-100 disabled:opacity-30">
            <ArrowUp size={16} />
          </button>
          <button type="button" title="Move down" disabled={index === count - 1} onClick={() => onMove(1)} className="p-2 rounded-lg hover:bg-gray-100 disabled:opacity-30">
            <ArrowDown size={16} />
          </button>
          <button type="button" title="Delete question" onClick={onRemove} className="p-2 rounded-lg hover:bg-red-50 text-red-500">
            <Trash2 size={16} />
          </button>
        </div>
      }
    >
      <Textarea
        aria-label={`Question ${index + 1} text`}
        placeholder="Question"
        required
        maxLength={3000}
        value={question.text}
        onChange={(e) => onChange({ text: e.target.value })}
      />
      {type === "mcq" ? (
        <div className="mt-3 space-y-2">
          <p className="text-xs text-gray-400">Select the correct answer.</p>
          {question.options.map((option, i) => (
            <div key={i} className="flex items-center gap-2">
              <input
                type="radio"
                name={`correct-${question.key}`}
                aria-label={`Option ${LETTERS[i]} is correct`}
                checked={question.correctIndex === i}
                onChange={() => onChange({ correctIndex: i })}
                className="w-4 h-4 accent-emerald-600"
              />
              <Input
                className="flex-1"
                aria-label={`Option ${LETTERS[i]}`}
                placeholder={`Option ${LETTERS[i]}`}
                required
                maxLength={500}
                value={option}
                onChange={(e) => setOption(i, e.target.value)}
              />
              <button
                type="button"
                title="Remove option"
                disabled={question.options.length <= 2}
                onClick={() => removeOption(i)}
                className="p-2 rounded-lg hover:bg-red-50 text-red-500 disabled:opacity-30"
              >
                <Trash2 size={15} />
              </button>
            </div>
          ))}
          {question.options.length < 6 && (
            <Button type="button" variant="ghost" size="sm" onClick={() => onChange({ options: [...question.options, ""] })}>
              <Plus size={14} /> Add option
            </Button>
          )}
        </div>
      ) : (
        <Textarea
          className="mt-3"
          label="Model answer (for markers; learners see it after results are published)"
          maxLength={5000}
          value={question.modelAnswer}
          onChange={(e) => onChange({ modelAnswer: e.target.value })}
        />
      )}
    </Card>
  );
}

export default function PaperEditor({ paper, busy, notice, onSave, onCancel }) {
  const [form, setForm] = useState({
    title: paper.title || "",
    instructions: paper.instructions || "",
    durationMinutes: paper.durationMinutes || 30,
    questions: paper.questions
      ? paper.questions.map((q) => ({ ...q, key: q._id }))
      : [newQuestion(paper.type)],
  });
  const set = (changes) => setForm((f) => ({ ...f, ...changes }));
  const { questions } = form;
  const total = questions.reduce((sum, q) => sum + (Number(q.marks) || 0), 0);

  const change = (index, changes) =>
    set({ questions: questions.map((q, i) => (i === index ? { ...q, ...changes } : q)) });
  const move = (index, step) => {
    const next = [...questions];
    [next[index], next[index + step]] = [next[index + step], next[index]];
    set({ questions: next });
  };

  return (
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        onSave({
          _id: paper._id,
          type: paper.type,
          title: form.title,
          instructions: form.instructions,
          durationMinutes: Number(form.durationMinutes),
          questions: questions.map(({ _id, text, marks, options, correctIndex, modelAnswer }) => ({
            _id,
            text,
            marks: Number(marks),
            options,
            correctIndex,
            modelAnswer,
          })),
        });
      }}
    >
      <Card title={`${paper._id ? "Edit" : "New"} ${paper.type === "mcq" ? "MCQ" : "written"} test`}>
        {paper.attempts?.total > 0 && (
          <p className="mb-4 px-4 py-3 rounded-xl bg-orange-50 border border-orange-200 text-sm text-orange-700">
            {paper.attempts.total} attempt(s) already exist. They keep the old questions and marks; your
            changes apply to new attempts only.
          </p>
        )}
        <div className="grid sm:grid-cols-3 gap-4">
          <Input
            className="sm:col-span-2"
            label="Title *"
            required
            maxLength={200}
            value={form.title}
            onChange={(e) => set({ title: e.target.value })}
          />
          <Input
            label="Duration (minutes) *"
            type="number"
            min="1"
            max="300"
            step="1"
            required
            value={form.durationMinutes}
            onChange={(e) => set({ durationMinutes: e.target.value })}
          />
        </div>
        <Textarea
          className="mt-4"
          label="Instructions"
          maxLength={5000}
          value={form.instructions}
          onChange={(e) => set({ instructions: e.target.value })}
        />
      </Card>

      {questions.map((question, index) => (
        <QuestionCard
          key={question.key}
          question={question}
          index={index}
          count={questions.length}
          type={paper.type}
          onChange={(changes) => change(index, changes)}
          onMove={(step) => move(index, step)}
          onRemove={() => set({ questions: questions.filter((_, i) => i !== index) })}
        />
      ))}

      <Button
        type="button"
        variant="outline"
        disabled={questions.length >= 100}
        onClick={() => set({ questions: [...questions, newQuestion(paper.type)] })}
      >
        <Plus size={16} /> Add question
      </Button>

      <Notice notice={notice} />
      <div className="flex items-center justify-end gap-3">
        <span className="text-sm text-gray-500 mr-auto">
          {questions.length} question{questions.length === 1 ? "" : "s"} · {total} marks
        </span>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" loading={busy}>
          Save test
        </Button>
      </div>
    </form>
  );
}
