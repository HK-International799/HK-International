import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { AlertCircle, CheckCircle2, KeyRound, Loader2, LogIn, MapPin, UserPlus } from "lucide-react";
import SEO from "../components/SEO";
import { useAuth } from "../contexts/AuthContext";
import { claim, errorText, joinAsNewLearner, scan } from "./offlineService";
import { LoadError, Loading, inputClass, primaryButton, secondaryButton } from "./shared";

// ── Scan ticket ──────────────────────────────────────────────────────────────
// Kept in sessionStorage, so it survives logging in or registering in this tab.
const storageKey = (code) => `offline-ticket:${code}`;

const readTicket = (code) => {
  try {
    const saved = JSON.parse(sessionStorage.getItem(storageKey(code)));
    return saved && new Date(saved.expiresAt) > new Date() ? saved : null;
  } catch {
    return null;
  }
};

const saveTicket = (code, ticket) => {
  try {
    if (ticket) sessionStorage.setItem(storageKey(code), JSON.stringify(ticket));
    else sessionStorage.removeItem(storageKey(code));
  } catch {
    // Storage is blocked: a learner who is already logged in is not affected.
  }
};

/** Reads #t=TOKEN and removes it from the address bar and the history. */
const takeToken = () => {
  const token = new URLSearchParams(window.location.hash.slice(1)).get("t");
  if (token) window.history.replaceState(window.history.state, "", window.location.pathname);
  return token;
};

function Alert({ children }) {
  return (
    <div role="alert" className="mb-4 p-3 bg-red-50 border border-red-200 text-red-600 rounded-lg text-sm flex gap-2">
      <AlertCircle size={16} className="shrink-0 mt-0.5" />
      <span>{children}</span>
    </div>
  );
}

const yesterdayIST = () =>
  new Date(Date.now() - 24 * 60 * 60 * 1000).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

function NewLearnerForm({ joinCode, loginLink, onBack }) {
  const [form, setForm] = useState({
    firstName: "",
    lastName: "",
    dateOfBirth: "",
    email: "",
    mobile: "",
  });
  const [error, setError] = useState("");
  const [loginRequired, setLoginRequired] = useState(false);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    setLoginRequired(false);
    try {
      const { token } = await joinAsNewLearner({ ...form, joinCode });
      localStorage.setItem("authToken", token);
      // Reload so the whole app picks up the new login; the ticket is kept.
      window.location.reload();
    } catch (err) {
      setError(errorText(err));
      setLoginRequired(!!err.response?.data?.details?.loginRequired);
      setBusy(false);
    }
  };

  const field = (name, label, type, autoComplete, limits = { maxLength: 50 }) => (
    <div>
      <label htmlFor={`join-${name}`} className="block text-sm font-medium text-gray-700 mb-1">
        {label}
      </label>
      <input
        id={`join-${name}`}
        type={type}
        autoComplete={autoComplete}
        required
        {...limits}
        value={form[name]}
        onChange={(e) => setForm({ ...form, [name]: e.target.value })}
        className={inputClass}
      />
    </div>
  );

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <h2 className="font-bold text-slate-900">New learner</h2>
      {error && <Alert>{error}</Alert>}
      {loginRequired && (
        <Link to={loginLink} className={`${primaryButton} w-full`}>
          <LogIn size={16} /> Log in to continue
        </Link>
      )}
      {field("firstName", "First name", "text", "given-name")}
      {field("lastName", "Last name", "text", "family-name")}
      {field("dateOfBirth", "Date of birth", "date", "bday", { min: "1900-01-01", max: yesterdayIST() })}
      {field("email", "Email", "email", "email", { maxLength: 254 })}
      {field("mobile", "Mobile number", "tel", "tel", { maxLength: 25 })}
      <p className="text-xs text-slate-500">We will email you a password for your next login.</p>
      <button type="submit" disabled={busy} className={`${primaryButton} w-full`}>
        {busy ? <Loader2 size={16} className="animate-spin" /> : <UserPlus size={16} />}
        {busy ? "Creating your account..." : "Create account and continue"}
      </button>
      <button type="button" onClick={onBack} className={`${secondaryButton} w-full`}>
        Back
      </button>
    </form>
  );
}

export default function JoinPage() {
  const joinCode = (useParams().code || "").toUpperCase();
  const navigate = useNavigate();
  const { user, loading: authLoading, isAuthenticated, logout } = useAuth();
  const person = user?.data;

  const [programme, setProgramme] = useState(null);
  const [pageError, setPageError] = useState("");
  const [message, setMessage] = useState("");
  const [ticket, setTicket] = useState(null);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [registering, setRegistering] = useState(false);
  const [code, setCode] = useState("");
  const loaded = useRef("");
  const claiming = useRef(false);

  // Exchange the QR token for a ticket at once: the token lives only a minute.
  const open = useCallback(async () => {
    const token = takeToken();
    setPageError("");
    try {
      if (token) {
        try {
          const data = await scan(joinCode, token);
          const fresh = { ticket: data.ticket, expiresAt: data.ticketExpiresAt };
          saveTicket(joinCode, fresh);
          setTicket(fresh);
          setProgramme(data.programme);
          return;
        } catch (err) {
          if (!err.response) throw err;
          setMessage(errorText(err));
        }
      }
      const data = await scan(joinCode);
      setTicket(token ? null : readTicket(joinCode));
      setProgramme(data.programme);
    } catch (err) {
      setPageError(errorText(err));
    }
  }, [joinCode]);

  useEffect(() => {
    if (loaded.current === joinCode) return;
    loaded.current = joinCode;
    open();
  }, [joinCode, open]);

  // Scanning again in the same tab only changes the #hash.
  useEffect(() => {
    const onHashChange = () => window.location.hash.includes("t=") && window.location.reload();
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  const send = useCallback(async (payload) => {
    if (claiming.current) return;
    claiming.current = true;
    setBusy(true);
    setMessage("");
    try {
      setResult(await claim(payload));
    } catch (err) {
      setMessage(errorText(err));
      // Keep the ticket only when the request never reached the server.
      if (err.response && payload.ticket) {
        saveTicket(joinCode, null);
        setTicket(null);
      }
    } finally {
      claiming.current = false;
      setBusy(false);
    }
  }, [joinCode]);

  const isLearner = isAuthenticated && person?.role === "student";
  useEffect(() => {
    if (isLearner && ticket && !result && programme) send({ ticket: ticket.ticket });
  }, [isLearner, ticket, result, programme, send]);

  const switchAccount = () => {
    setResult(null);
    setRegistering(false);
    logout();
  };

  const loginLink = `/login?next=${encodeURIComponent(`/o/${joinCode}`)}`;
  const attendance = result?.attendance;
  const isWarning = attendance && ["absent", "excused"].includes(attendance.status);

  let content;
  if (pageError) {
    content = <LoadError message={pageError} onRetry={open} />;
  } else if (!programme || authLoading || (busy && !code && !result)) {
    content = <Loading />;
  } else if (result) {
    content = (
      <div className="text-center">
        {isWarning ? (
          <AlertCircle size={56} className="mx-auto text-orange-500 mb-3" />
        ) : (
          <CheckCircle2 size={56} className="mx-auto text-emerald-500 mb-3" />
        )}
        <h2 className="text-lg font-bold text-slate-900">{result.message}</h2>
        <p className="text-sm text-slate-500 mt-1 mb-6">{person?.name}</p>
        <button onClick={() => navigate(`/student/offline/${programme.id}`)} className={`${primaryButton} w-full`}>
          Open programme
        </button>
        <button onClick={switchAccount} className="mt-4 text-sm text-slate-500 underline">
          Not {person?.name?.split(" ")[0] || "you"}? Use another account
        </button>
      </div>
    );
  } else if (isAuthenticated && !isLearner) {
    content = (
      <div>
        <Alert>You are logged in with a staff account. Only learners can join a programme.</Alert>
        <button onClick={switchAccount} className={`${secondaryButton} w-full`}>
          Use another account
        </button>
      </div>
    );
  } else if (isLearner) {
    content = (
      <div className="space-y-5">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            send({ joinCode, code });
          }}
        >
          {message && <Alert>{message}</Alert>}
          <h2 className="font-bold text-slate-900 mb-1">Record your attendance</h2>
          <p className="text-sm text-slate-500 mb-3">
            Scan the QR code in the classroom, or type the 6-digit code shown below it.
          </p>
          <input
            aria-label="6-digit code"
            inputMode="numeric"
            autoComplete="off"
            pattern="\d{6}"
            maxLength={6}
            required
            placeholder="000000"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
            className={`${inputClass} text-center !text-2xl tracking-[0.4em] font-mono`}
          />
          <button type="submit" disabled={busy || code.length !== 6} className={`${primaryButton} w-full mt-3`}>
            <KeyRound size={16} /> {busy ? "Checking..." : "Submit code"}
          </button>
        </form>
        <div className="border-t border-slate-100 pt-5">
          <p className="text-sm text-slate-500 mb-3">
            Not in the classroom? You can join to study the materials. This does not record attendance.
          </p>
          <button disabled={busy} onClick={() => send({ joinCode })} className={`${secondaryButton} w-full`}>
            Join for study materials
          </button>
        </div>
        <p className="text-center text-xs text-slate-400">
          Logged in as {person?.name}.{" "}
          <button onClick={switchAccount} className="underline">
            Use another account
          </button>
        </p>
      </div>
    );
  } else if (registering) {
    content = <NewLearnerForm joinCode={joinCode} loginLink={loginLink} onBack={() => setRegistering(false)} />;
  } else {
    content = (
      <div className="space-y-3">
        {message && <Alert>{message}</Alert>}
        {ticket && (
          <p className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-700 rounded-lg text-sm">
            QR code accepted. Continue within 15 minutes to record your attendance.
          </p>
        )}
        <button onClick={() => setRegistering(true)} className={`${primaryButton} w-full !py-3.5`}>
          <UserPlus size={18} /> I am a new learner
        </button>
        <Link to={loginLink} className={`${secondaryButton} w-full !py-3.5`}>
          <LogIn size={18} /> I already have an account
        </Link>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <SEO title="Join training | 1A HK International" description="Join your classroom training." noIndex />
      <div className="bg-gradient-to-br from-indigo-950 via-indigo-900 to-slate-900 px-5 pt-10 pb-20 text-center">
        <p className="text-orange-300 text-xs font-bold uppercase tracking-widest mb-3">1A HK International</p>
        <h1 className="text-2xl font-extrabold text-white break-words max-w-md mx-auto">
          {programme?.title || "Classroom training"}
        </h1>
        {programme?.venue && (
          <p className="text-indigo-200 text-sm mt-2 inline-flex items-center gap-1.5">
            <MapPin size={14} /> {programme.venue}
          </p>
        )}
        {programme?.today && <p className="text-indigo-200 text-sm mt-1">Today: {programme.today}</p>}
      </div>
      <main className="max-w-md mx-auto px-4 -mt-12 pb-10">
        <div className="bg-white rounded-2xl shadow-md border border-slate-100 p-6">{content}</div>
      </main>
    </div>
  );
}
