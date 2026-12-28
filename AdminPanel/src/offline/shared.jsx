import { useCallback, useEffect, useState } from "react";
import { AlertCircle, CheckCircle2 } from "lucide-react";
import { Button, Modal, Textarea } from "../components/ui";

export const errorText = (err, fallback = "Something went wrong") =>
  err?.response?.data?.message || err?.message || fallback;

// ── Formatting (always IST, whatever the computer's time zone is) ────────────
const IST = { timeZone: "Asia/Kolkata" };

export const formatDate = (day) =>
  new Date(`${day}T00:00:00+05:30`).toLocaleDateString("en-GB", {
    ...IST,
    day: "2-digit",
    month: "short",
    year: "numeric",
  });

export const formatDay = (day) => formatDate(day.date) + (day.label ? ` · ${day.label}` : "");

export const formatTime = (value) =>
  value
    ? new Date(value).toLocaleTimeString("en-GB", { ...IST, hour: "2-digit", minute: "2-digit" })
    : "";

export const formatDateTime = (value) =>
  value
    ? new Date(value).toLocaleString("en-GB", {
        ...IST,
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "";

export const todayIST = () => new Date().toLocaleDateString("en-CA", IST);

export const titleCase = (text = "") =>
  text.charAt(0).toUpperCase() + text.slice(1).replaceAll("_", " ");

export const STATUS_VARIANT = {
  draft: "default",
  active: "success",
  completed: "primary",
  archived: "warning",
};

// ── Data loading ─────────────────────────────────────────────────────────────
/** `load` must be wrapped in useCallback by the caller. */
export function useLoad(load) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  const reload = useCallback(async () => {
    try {
      setData(await load());
      setError("");
    } catch (err) {
      setError(errorText(err, "Failed to load"));
    }
  }, [load]);

  useEffect(() => {
    let active = true;
    load()
      .then((result) => {
        if (!active) return;
        setData(result);
        setError("");
      })
      .catch((err) => active && setError(errorText(err, "Failed to load")));
    return () => {
      active = false;
    };
  }, [load]);

  return { data, setData, error, reload };
}

export function Loading() {
  return (
    <div className="flex justify-center py-16">
      <div className="w-10 h-10 border-3 border-indigo-500 border-t-transparent rounded-full animate-spin" />
    </div>
  );
}

export function LoadError({ message, onRetry }) {
  return (
    <div className="bg-white border border-gray-100 rounded-2xl shadow-sm py-12 text-center">
      <AlertCircle size={28} className="mx-auto text-red-500 mb-3" />
      <p className="text-sm text-gray-600 mb-4">{message}</p>
      <Button variant="outline" onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
}

// ── Messages ─────────────────────────────────────────────────────────────────
/** const [notice, run] = useNotice();  run(async () => "Saved") */
export function useNotice() {
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(false);

  const run = async (action) => {
    setBusy(true);
    setNotice(null);
    try {
      const text = await action();
      if (typeof text === "string") setNotice({ type: "success", text });
      return true;
    } catch (err) {
      setNotice({ type: "error", text: errorText(err) });
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { notice, busy, run };
}

export function Notice({ notice }) {
  if (!notice) return null;
  const isError = notice.type === "error";
  const Icon = isError ? AlertCircle : CheckCircle2;
  return (
    <div
      role={isError ? "alert" : "status"}
      className={`mb-4 px-4 py-3 rounded-xl border text-sm flex items-start gap-2 ${
        isError
          ? "bg-red-50 border-red-200 text-red-600"
          : "bg-emerald-50 border-emerald-200 text-emerald-700"
      }`}
    >
      <Icon size={16} className="shrink-0 mt-0.5" />
      <span className="whitespace-pre-line">{notice.text}</span>
    </div>
  );
}

// ── Small pieces ─────────────────────────────────────────────────────────────
export function Card({ title, actions, children, className = "" }) {
  return (
    <div className={`bg-white border border-gray-100 rounded-2xl shadow-sm p-5 ${className}`}>
      {(title || actions) && (
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <h3 className="font-semibold text-gray-800">{title}</h3>
          {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
        </div>
      )}
      {children}
    </div>
  );
}

export function Toggle({ label, hint, checked, onChange, disabled }) {
  return (
    <label className="flex items-start gap-3 text-sm text-gray-700">
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 w-4 h-4 accent-indigo-600"
      />
      <span>
        <span className="font-medium">{label}</span>
        {hint && <span className="block text-xs text-gray-400">{hint}</span>}
      </span>
    </label>
  );
}

/** Asks for the reason that every manual change needs. */
export function ReasonModal({ title, text, confirmLabel = "Confirm", busy, onConfirm, onClose }) {
  const [reason, setReason] = useState("");
  return (
    <Modal open onClose={onClose} title={title} size="sm">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onConfirm(reason);
        }}
        className="space-y-4"
      >
        {text && <p className="text-sm text-gray-500">{text}</p>}
        <Textarea
          label="Reason (saved in the audit log)"
          value={reason}
          maxLength={500}
          required
          onChange={(e) => setReason(e.target.value)}
        />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={busy}>
            {confirmLabel}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
