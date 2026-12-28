import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Maximize, X } from "lucide-react";
import { getCode, getLive, getProgramme, getQr } from "./offlineService";
import { errorText, useLoad } from "./shared";

// A QR code lives for 60 seconds. It is replaced every 25, so whatever is on the
// screen always has at least half a minute left for a slow phone.
const QR_REFRESH_MS = 25 * 1000;
const COUNT_REFRESH_MS = 4 * 1000;
const RETRY_MS = 3 * 1000;

export default function OfflineQr() {
  const { id } = useParams();
  const load = useCallback(() => getProgramme(id), [id]);
  const { data: programme, error: loadError } = useLoad(load);
  const [mode, setMode] = useState("in");
  const [qr, setQr] = useState(null);
  const [code, setCode] = useState("");
  const [count, setCount] = useState(null);
  const [error, setError] = useState("");
  const container = useRef(null);

  useEffect(() => {
    let active = true;
    let expiry;
    const timers = {};

    // Each loop waits for its own answer, then schedules the next call.
    const loop = async (name, action) => {
      let wait = RETRY_MS;
      try {
        wait = await action();
      } catch (err) {
        if (active && name === "qr") setError(errorText(err, "Connection lost. Trying again..."));
      }
      if (active) timers[name] = setTimeout(() => loop(name, action), wait);
    };

    loop("qr", async () => {
      const next = await getQr(id, mode);
      if (!active) return 0;
      setQr(next);
      setCount({ marked: next.marked, enrolled: next.enrolled });
      setError("");
      // If refreshing fails, do not leave a dead code on the projector.
      clearTimeout(expiry);
      expiry = setTimeout(() => setQr(null), next.seconds * 1000);
      return QR_REFRESH_MS;
    });
    loop("code", async () => {
      const next = await getCode(id, mode);
      if (active) setCode(next.code);
      return next.seconds * 1000 + 300;
    });
    loop("count", async () => {
      const next = await getLive(id, mode);
      if (active) setCount(next);
      return COUNT_REFRESH_MS;
    });

    return () => {
      active = false;
      clearTimeout(expiry);
      Object.values(timers).forEach(clearTimeout);
    };
  }, [id, mode]);

  // Keep the projector awake where the browser supports it.
  useEffect(() => {
    let lock;
    const request = () =>
      navigator.wakeLock
        ?.request("screen")
        .then((result) => {
          lock = result;
        })
        .catch(() => {});
    const onVisible = () => document.visibilityState === "visible" && request();
    request();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      lock?.release().catch(() => {});
    };
  }, []);

  const switchMode = (next) => {
    setMode(next);
    setQr(null);
    setCode("");
    setCount(null);
  };

  return (
    <div ref={container} className="min-h-screen bg-white flex flex-col">
      <header className="flex items-center gap-3 px-6 py-4 border-b">
        <div className="flex-1 min-w-0">
          <h1 className="text-xl md:text-3xl font-bold text-gray-800 truncate">{programme?.title || "Attendance"}</h1>
          <p className="text-sm md:text-lg text-gray-500">{qr?.day.label}</p>
        </div>
        {programme?.settings.checkOut && (
          <div className="flex rounded-xl border border-gray-200 overflow-hidden text-sm font-medium">
            {[
              ["in", "Check-in"],
              ["out", "Check-out"],
            ].map(([value, label]) => (
              <button
                key={value}
                onClick={() => switchMode(value)}
                className={`px-4 py-2 ${mode === value ? "bg-indigo-600 text-white" : "text-gray-600 hover:bg-gray-50"}`}
              >
                {label}
              </button>
            ))}
          </div>
        )}
        <button
          title="Full screen"
          onClick={() =>
            document.fullscreenElement
              ? document.exitFullscreen()
              : container.current.requestFullscreen?.().catch(() => {})
          }
          className="p-2 rounded-lg hover:bg-gray-100 text-gray-500"
        >
          <Maximize size={20} />
        </button>
        <Link to={`/admin/offline/${id}?tab=attendance`} title="Close" className="p-2 rounded-lg hover:bg-gray-100 text-gray-500">
          <X size={22} />
        </Link>
      </header>

      <main className="flex-1 flex flex-col lg:flex-row items-center justify-center gap-8 lg:gap-16 p-6">
        <div className="w-[min(80vw,68vh)] aspect-square flex items-center justify-center">
          {qr ? (
            <img src={qr.image} alt={`${mode === "in" ? "Check-in" : "Check-out"} QR code`} className="w-full h-full" />
          ) : loadError || error ? (
            <p role="alert" className="text-center text-lg text-red-600">
              {loadError || error}
            </p>
          ) : (
            <div className="w-12 h-12 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin" />
          )}
        </div>

        <div className="text-center space-y-8">
          <div>
            <p className="text-7xl md:text-8xl font-extrabold text-indigo-600" aria-live="polite">
              {count ? count.marked : "–"}
              {count && <span className="text-3xl md:text-4xl text-gray-400 font-bold"> / {count.enrolled}</span>}
            </p>
            <p className="text-lg text-gray-500 mt-1">{mode === "in" ? "checked in" : "checked out"}</p>
          </div>
          <div>
            <p className="text-gray-500 mb-1">Scan with your phone camera, or open</p>
            <p className="font-medium text-gray-800 break-all">{programme?.joinUrl}</p>
            <p className="text-gray-500 mt-3 mb-1">and enter this code</p>
            <p className="text-5xl md:text-6xl font-mono font-bold tracking-widest text-orange-500">{code || "······"}</p>
          </div>
          {qr && error && <p className="text-sm text-red-500">{error}</p>}
        </div>
      </main>
    </div>
  );
}
