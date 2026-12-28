// Remembers the page a visitor was on when they were sent to /login.
const AUTH_PATHS = ["/login", "/register", "/forgot-password", "/reset-password"];

/**
 * Returns `value` only when it is a path inside this site, otherwise "".
 * Blocks open redirects such as https://evil.com, //evil.com, /\evil.com and
 * /x/..//evil.com, and never returns to a login/registration page.
 */
export const safeReturnPath = (value) => {
  if (typeof value !== "string" || !value.startsWith("/")) return "";

  let url;
  try {
    url = new URL(value, window.location.origin);
  } catch {
    return "";
  }

  const path = url.pathname.toLowerCase();
  if (url.origin !== window.location.origin || path.startsWith("//")) return "";
  if (AUTH_PATHS.some((p) => path === p || path.startsWith(`${p}/`))) return "";

  return url.pathname + url.search + url.hash;
};

/**
 * Login URL that brings the visitor back to `location` afterwards. The #hash is
 * left out on purpose: it can hold a one-time token, which must not be copied
 * into a query string.
 */
export const loginPath = ({ pathname, search }) => {
  const next = safeReturnPath(pathname + search);
  return next && next !== "/" ? `/login?next=${encodeURIComponent(next)}` : "/login";
};
