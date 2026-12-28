import { useCallback, useEffect, useState } from "react";
import { AlertCircle, Inbox, Loader2 } from "lucide-react";
import MainLayout from "../components/layout/MainLayout";
import { errorText } from "./offlineService";

// Dates are shown in IST, whatever the phone's time zone is.
const IST = { timeZone: "Asia/Kolkata" };

export const formatDate = (date) =>
  new Date(`${date}T00:00:00+05:30`).toLocaleDateString("en-GB", {
    ...IST,
    day: "2-digit",
    month: "short",
    year: "numeric",
  });

export const formatTime = (value) =>
  value
    ? new Date(value).toLocaleTimeString("en-GB", { ...IST, hour: "2-digit", minute: "2-digit" })
    : "";

/** `load` must be wrapped in useCallback by the caller. */
export function useLoad(load) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  const reload = useCallback(async () => {
    try {
      setData(await load());
      setError("");
    } catch (err) {
      setError(errorText(err));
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
      .catch((err) => active && setError(errorText(err)));
    return () => {
      active = false;
    };
  }, [load]);

  return { data, error, reload };
}

/** Page frame. "w-0 min-w-full" stops wide content from stretching the page on phones. */
export function Page({ children }) {
  return (
    <MainLayout>
      <div className="w-0 min-w-full">
        <div className="max-w-4xl -mx-3 sm:mx-auto">{children}</div>
      </div>
    </MainLayout>
  );
}

export function Loading() {
  return (
    <div className="flex justify-center py-16">
      <Loader2 className="w-8 h-8 animate-spin text-indigo-500" />
    </div>
  );
}

export function LoadError({ message, onRetry }) {
  return (
    <div className="text-center py-12 px-5 bg-white rounded-2xl border border-red-100 shadow-sm">
      <AlertCircle size={28} className="mx-auto text-red-500 mb-3" />
      <p className="text-slate-600 text-sm mb-4">{message}</p>
      {onRetry && (
        <button
          onClick={onRetry}
          className="px-6 py-2.5 bg-indigo-600 text-white rounded-xl font-semibold text-sm hover:bg-indigo-700 transition"
        >
          Try Again
        </button>
      )}
    </div>
  );
}

export function Empty({ icon: Icon = Inbox, title, text }) {
  return (
    <div className="text-center py-14 px-5 bg-white rounded-2xl border border-slate-100 shadow-sm">
      <Icon size={30} className="mx-auto text-slate-300 mb-3" />
      <h3 className="font-bold text-slate-800 mb-1">{title}</h3>
      {text && <p className="text-slate-500 text-sm">{text}</p>}
    </div>
  );
}

const PILLS = {
  green: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  orange: "bg-orange-50 text-orange-700 ring-orange-200",
  red: "bg-red-50 text-red-600 ring-red-200",
  indigo: "bg-indigo-50 text-indigo-700 ring-indigo-200",
  gray: "bg-slate-50 text-slate-600 ring-slate-200",
};

export function Pill({ color = "gray", children }) {
  return (
    <span className={`inline-block text-[11px] font-semibold px-2.5 py-1 rounded-full ring-1 whitespace-nowrap ${PILLS[color]}`}>
      {children}
    </span>
  );
}

export const primaryButton =
  "inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-indigo-600 text-white rounded-xl font-semibold text-sm hover:bg-indigo-700 transition disabled:opacity-60";
export const secondaryButton =
  "inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-slate-100 text-slate-700 rounded-xl font-semibold text-sm hover:bg-slate-200 transition disabled:opacity-60";
export const inputClass =
  "w-full border border-gray-300 rounded-lg px-4 py-2.5 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none text-base sm:text-sm";
