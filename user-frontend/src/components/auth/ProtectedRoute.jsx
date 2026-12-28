// import { Navigate } from "react-router-dom";
// import { useAuth } from "../../contexts/AuthContext";

// const ProtectedRoute = ({ children }) => {
//   const { loading, isAuthenticated } = useAuth();

// if (loading) return <div className="text-center mt-10">Checking authentication...</div>;
//   return isAuthenticated ? children : <Navigate to="/login" replace />;
// };

// export default ProtectedRoute;



import { useState } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../../contexts/AuthContext";
import { loginPath } from "../../lib/returnPath";

const ProtectedRoute = ({ children }) => {
  const { loading, isAuthenticated } = useAuth();
  const location = useLocation();

  // After a logout the next person starts at the dashboard, not on the page the
  // previous user had open. Only a visitor who was not signed in is brought back.
  const [wasSignedIn, setWasSignedIn] = useState(isAuthenticated);
  if (isAuthenticated && !wasSignedIn) setWasSignedIn(true);

if (loading) return <div className="text-center mt-10">Checking authentication...</div>;
  return isAuthenticated ? children : <Navigate to={wasSignedIn ? "/login" : loginPath(location)} replace />;
};

export default ProtectedRoute;
