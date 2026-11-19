import axios from 'axios';

// Resolution order:
//   1. VITE_API_URL, when provided at build time
//   2. Native Android/iOS builds -> deployed Render backend
//   3. Local dev server -> local FastAPI on port 8000
//   4. Web deployment -> same-origin /api (Vercel services)
const RENDER_API_URL = 'https://personal-expense-tracking-system-s630.onrender.com/api';

const isBrowser = typeof window !== 'undefined';
const isNativeApp = isBrowser && (
  window.Capacitor?.isNativePlatform?.()
  || window.location.protocol === 'capacitor:'
);
const isLocalhost = isBrowser
  && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

const API_BASE_URL = import.meta.env.VITE_API_URL
  || (isNativeApp ? RENDER_API_URL : isLocalhost ? 'http://localhost:8000/api' : '/api');

const API = axios.create({
  baseURL: API_BASE_URL,
});

// Inject JWT token into headers if available
API.interceptors.request.use((config) => {
  const token = localStorage.getItem('pets_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
}, (error) => {
  return Promise.reject(error);
});

export default API;
