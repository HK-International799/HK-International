

// import axios from "axios";

// const api = axios.create({
//   baseURL: import.meta.env.VITE_API_URL || "http://localhost:5000/api",
// });

// api.interceptors.request.use((config) => {
//   const token = localStorage.getItem("authToken");
//   if (token) {
//     config.headers.Authorization = `Bearer ${token}`;
//   }
//   return config;
// });

// api.interceptors.response.use(
//   (response) => response,
//   (error) => {
//     const isAuthMeRequest = error.config?.url?.includes("/auth/me");

//     if (error.response?.status === 401 && !isAuthMeRequest) {
//       localStorage.removeItem("authToken");
//       if (window.location.pathname !== "/login") {
//         window.location.href = "/login";
//       }
//     }

//     return Promise.reject(error);
//   },
// );

// export default api;



import axios from "axios";
import { loginPath } from "../lib/returnPath";

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "http://localhost:5000/api",
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem("authToken");
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const isAuthMeRequest = error.config?.url?.includes("/auth/me");

    if (error.response?.status === 401 && !isAuthMeRequest) {
      localStorage.removeItem("authToken");
      if (window.location.pathname !== "/login") {
        window.location.href = loginPath(window.location);
      }
    }

    return Promise.reject(error);
  },
);

export default api;