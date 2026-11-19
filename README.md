# 🤖 PETS — AI Expense Tracker

**PETS** (Personal Expense Tracking System) is a full-stack, AI-powered financial application designed to simplify expense management, predict future spending trends, and flag unusual transactions using machine learning algorithms.

---

## ✨ Features

* 📊 **Interactive Financial Dashboard:** Real-time visibility into overall spending, income, and account balances.
* 🏷️ **Automated Expense Categorization:** Uses a trained **TF-IDF + Scikit-Learn ML model** to auto-predict category classification based on transaction descriptions.
* 📈 **Time-Series Expense Forecasting:** Leverages historical spending patterns to forecast future monthly expense bounds (upper/lower limits).
* 🚨 **Spending Anomaly Detection:** Flags irregular or unexpectedly high transactions automatically.
* 🔒 **Secure Authentication:** User authentication and protected API endpoints.
* 🔮 **Smart Budget Recommendations** *(Coming Soon)*: Intelligent, tailored budget limits based on ML spending insights.

---

## 🛠️ Tech Stack

### **Frontend**
* **Framework:** React.js (Vite)
* **Styling:** Tailwind CSS / Custom CSS
* **Icons & Charts:** Lucide React, Chart.js / Recharts

### **Backend**
* **Framework:** Python (FastAPI / Uvicorn)
* **Machine Learning:** Scikit-Learn, NumPy, Pandas
* **Database:** SQLite / PostgreSQL (Supabase)

---

## 🚀 Local Development (SQLite)

By default PETS runs against a local SQLite database — no database server or cloud account required.

### 1. Start the backend

```powershell
cd backend
.\venv\Scripts\python.exe seed.py                              # first run only: demo user + sample data
.\venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

> Calling `venv\Scripts\python.exe` directly is the most reliable option — it works in PowerShell, CMD, and VS Code terminals without activating anything. On Windows you can also double-click `backend\run_server.bat`.

Activation is optional. If you prefer it, use `.\venv\Scripts\Activate.ps1` in PowerShell or `venv\Scripts\activate.bat` in CMD; after activation your prompt should start with `(venv)`.

API: <http://localhost:8000> · Interactive docs: <http://localhost:8000/docs>

### 2. Start the frontend

```powershell
cd frontend
npm install                         # first run only
npm run dev
```

Open <http://localhost:3000>. `frontend/.env.local` points the UI at `http://localhost:8000/api`.

> Windows note: if PowerShell blocks `npm.ps1` ("running scripts is disabled"), use `npm.cmd install` and `npm.cmd run dev`.

Demo login: `demo@pets.com` / `password123`

### Database

* Local database file: `backend/app/pets.db`
* Reset it: stop the backend, delete `backend/app/pets.db`, then run `python seed.py` again.
* To use PostgreSQL/MySQL instead, set `DATABASE_URL` in `backend/.env`. The backend now loads that file regardless of the directory `uvicorn` is started from.

### Optional: use Supabase as the database

The Supabase **publishable/anon key is not a database credential** — it is for the Supabase client SDK. The FastAPI backend connects over PostgreSQL, so it needs the connection string:

1. In Supabase, open **Project Settings → Database → Connection string → URI**.
2. Choose **Session pooler** (IPv4-friendly; the direct `db.<ref>.supabase.co` host is IPv6-only on free projects).
3. Add it to `backend/.env` (URL-encode special characters in the password):

```dotenv
DATABASE_URL=postgresql://postgres.<project-ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres?sslmode=require
```

4. Create the schema and demo data, then restart the backend:

```powershell
cd backend
.\venv\Scripts\python.exe seed.py
.\venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

Keep `DATABASE_URL` only in `backend/.env`; never put the database password in the frontend.

---

## ☁️ Deploy to Vercel (frontend + backend in one project)

The repository root contains a `vercel.json` that uses **[Vercel Services](https://vercel.com/docs/services)** to deploy both apps on one domain:

| Path | Service | Build |
|---|---|---|
| `/` | `frontend/` | Vite static build (`dist/`) |
| `/api/*`, `/docs`, `/openapi.json` | `backend/` | FastAPI (`app.main:app`) |

### 1. Import the repository

In Vercel, import the GitHub repository. **Leave the Root Directory empty** (the repository root), not `frontend`. Services are defined from the root `vercel.json`; a project rooted at `frontend/` cannot see or build the backend.

### 2. Add environment variables

Project → **Settings → Environment Variables** (Production, Preview, and Development):

| Name | Value |
|---|---|
| `DATABASE_URL` | Supabase **Session pooler** URI, ending in `?sslmode=require` |
| `SECRET_KEY` | Long random string used to sign JWT tokens |
| `VITE_API_URL` | `/api` (optional; the frontend defaults to same-origin `/api` in production) |

Do **not** add `VITE_SUPABASE_URL` / `VITE_SUPABASE_PUBLISHABLE_KEY` — the backend talks to PostgreSQL directly and does not use the Supabase JS client.

SQLite is not supported on Vercel: serverless functions have no persistent disk. The backend refuses to start on Vercel without `DATABASE_URL` instead of silently losing data.

### 3. Deploy

Push to `main` (or click **Redeploy**). The build creates two services and routes:

* `https://<project>.vercel.app/` → React app
* `https://<project>.vercel.app/api/...` → FastAPI
* `https://<project>.vercel.app/docs` → Swagger UI

### 4. Verify

```powershell
curl.exe "https://<project>.vercel.app/api/auth/login" -X POST -H "Content-Type: application/json" -d "{\"email\":\"demo@pets.com\",\"password\":\"password123\"}"
```

A `200` with an `access_token` means the frontend, backend, and Supabase are all connected.

> **Cold starts:** the backend imports pandas/scikit-learn for the ML endpoints, so the first request after idle can take a few seconds.

---

## 👨‍💻 Author

**Madhav Shukla**

Computer Science & Engineering (AI)

Passionate about
- C++
- Data Structures & Algorithms
- Data Analytics
- Software Development