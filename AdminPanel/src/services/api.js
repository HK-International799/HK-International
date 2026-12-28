// import axios from "axios";

// const api = axios.create({
//   baseURL: import.meta.env.VITE_API_URL || "http://localhost:5000/api",
// });

// api.interceptors.request.use((config) => {
//   const token = localStorage.getItem("authToken");
//   if (token) config.headers.Authorization = `Bearer ${token}`;
//   return config;
// });

// api.interceptors.response.use(
//   (response) => response,
//   (error) => {
//     if (error.response?.status === 401) {
//       localStorage.removeItem("authToken");
//       localStorage.removeItem("authUser");
//       window.location.href = "/login";
//     }
//     return Promise.reject(error);
//   },
// );

// export default api;




import axios from "axios";
import { loginPath } from "../utils/returnPath";

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "http://localhost:5000/api",
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem("authToken");
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      localStorage.removeItem("authToken");
      localStorage.removeItem("authUser");
      // On the login page itself a 401 means "wrong password": stay there so the
      // error message and the ?next= return path are not lost.
      if (window.location.pathname !== "/login") {
        window.location.href = loginPath(window.location);
      }
    }
    return Promise.reject(error);
  },
);

export default api;
