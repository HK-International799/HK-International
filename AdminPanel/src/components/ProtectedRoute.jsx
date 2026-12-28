// import { Navigate } from "react-router-dom";
// import { useAdminAuth } from "../contexts/AdminAuthContext";

// export default function ProtectedRoute({ children }) {
//   const { token, user, loading } = useAdminAuth();

//   if (loading) {
//     return (
//       <div className="min-h-screen flex items-center justify-center bg-surface">
//         <div className="flex flex-col items-center gap-3">
//           <div className="w-10 h-10 border-3 border-primary border-t-transparent rounded-full animate-spin" />
//           <p className="text-sm text-gray-500">Loading...</p>
//         </div>
//       </div>
//     );
//   }

//   if (!token || !user) return <Navigate to="/login" replace />;
//   return children;
// }




import { useState } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAdminAuth } from "../contexts/AdminAuthContext";
import { loginPath } from "../utils/returnPath";

export default function ProtectedRoute({ children }) {
  const { token, user, loading } = useAdminAuth();
  const location = useLocation();
  const isSignedIn = !!token && !!user;

  // After a logout the next person starts at the dashboard, not on the page the
  // previous user had open. Only a visitor who was not signed in is brought back.
  const [wasSignedIn, setWasSignedIn] = useState(isSignedIn);
  if (isSignedIn && !wasSignedIn) setWasSignedIn(true);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-surface">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 border-3 border-primary border-t-transparent rounded-full animate-spin" />
          <p className="text-sm text-gray-500">Loading...</p>
        </div>
      </div>
    );
  }

  if (!isSignedIn) {
    return <Navigate to={wasSignedIn ? "/login" : loginPath(location)} replace />;
  }
  // Tutors use this panel for Offline Training only (the server enforces it too).
  if (user.role === "tutor" && !/^\/admin\/offline(\/|$)/.test(location.pathname)) {
    return <Navigate to="/admin/offline" replace />;
  }
  return children;
}
