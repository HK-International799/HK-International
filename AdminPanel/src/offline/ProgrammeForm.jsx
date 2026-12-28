import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button, Input, Textarea } from "../components/ui";
import { Toggle, todayIST } from "./shared";

const emptyForm = () => ({
  title: "",
  description: "",
  venue: "",
  client: "",
  passMark: 50,
  days: [{ date: todayIST(), label: "" }],
  settings: { checkOut: false, feedbackBeforeResult: false },
});

const nextDate = (date) => {
  const next = new Date(`${date}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return next.toISOString().slice(0, 10);
};

export default function ProgrammeForm({ programme, saving, submitLabel, onSubmit, children }) {
  const [form, setForm] = useState(() => {
    if (!programme) return emptyForm();
    const { title, description, venue, client, passMark, days, settings } = programme;
    return { title, description, venue, client, passMark, days, settings };
  });
  const set = (changes) => setForm((f) => ({ ...f, ...changes }));
  const setDay = (index, changes) =>
    set({ days: form.days.map((d, i) => (i === index ? { ...d, ...changes } : d)) });

  const addDay = () => {
    const last = [...form.days].map((d) => d.date).filter(Boolean).sort().at(-1);
    set({ days: [...form.days, { date: last ? nextDate(last) : todayIST(), label: "" }] });
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit({ ...form, passMark: Number(form.passMark) });
      }}
      className="space-y-4"
    >
      <Input
        label="Title *"
        value={form.title}
        maxLength={200}
        required
        onChange={(e) => set({ title: e.target.value })}
      />
      <Textarea
        label="Description"
        value={form.description}
        maxLength={5000}
        onChange={(e) => set({ description: e.target.value })}
      />
      <div className="grid sm:grid-cols-3 gap-4">
        <Input label="Venue" value={form.venue} maxLength={300} onChange={(e) => set({ venue: e.target.value })} />
        <Input label="Client" value={form.client} maxLength={200} onChange={(e) => set({ client: e.target.value })} />
        <Input
          label="Pass mark (%)"
          type="number"
          min="0"
          max="100"
          step="any"
          required
          value={form.passMark}
          onChange={(e) => set({ passMark: e.target.value })}
        />
      </div>

      <div>
        <p className="text-sm font-medium text-gray-600 mb-1">Training days *</p>
        <div className="space-y-2">
          {form.days.map((day, index) => (
            <div key={day._id || index} className="flex gap-2 items-center">
              <Input
                type="date"
                aria-label={`Date of day ${index + 1}`}
                value={day.date}
                required
                onChange={(e) => setDay(index, { date: e.target.value })}
              />
              <Input
                className="flex-1"
                aria-label={`Label of day ${index + 1}`}
                placeholder={`Day ${index + 1} label (optional)`}
                value={day.label}
                maxLength={100}
                onChange={(e) => setDay(index, { label: e.target.value })}
              />
              <button
                type="button"
                title="Remove day"
                disabled={form.days.length === 1}
                onClick={() => set({ days: form.days.filter((_, i) => i !== index) })}
                className="p-2 rounded-lg hover:bg-red-50 text-red-500 disabled:opacity-30"
              >
                <Trash2 size={16} />
              </button>
            </div>
          ))}
        </div>
        <Button type="button" variant="ghost" size="sm" className="mt-2" onClick={addDay}>
          <Plus size={14} /> Add day
        </Button>
      </div>

      <div className="space-y-3 p-4 bg-gray-50 rounded-xl">
        <Toggle
          label="Record check-out"
          hint="Adds a second QR code for the end of the day."
          checked={form.settings.checkOut}
          onChange={(checkOut) => set({ settings: { ...form.settings, checkOut } })}
        />
        <Toggle
          label="Feedback before result"
          hint="Learners see their published result only after sending feedback."
          checked={form.settings.feedbackBeforeResult}
          onChange={(feedbackBeforeResult) => set({ settings: { ...form.settings, feedbackBeforeResult } })}
        />
      </div>

      {children}

      <div className="flex justify-end">
        <Button type="submit" loading={saving}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
