# PETS — Project Report Material

Source of truth for the project document. Every feature described here exists in the repository and was verified against production/deployment checks; anything not implemented is explicitly listed under **Future Scope**.

- **Repository:** https://github.com/madhavrs2106/Personal-Expense-Tracking-System
- **Live deployment:** https://personal-expense-tracking-system-chi.vercel.app
- **Demo login:** `demo@pets.com` / `password123`
- **Latest commit:** `4561537` (trend chart fills gap months and shows up to 6 X-axis verticals; navbar profile label hides email in `5623d59`; category distribution defaults to This Month in `85d9999`; anomaly detection baseline fix in `12fde08`; dashboard lifetime + monthly-average cards in `906fc4f`; manual budget limit editing in `cc22d9e`)

---

## 1. Project Metadata (fill before submission)

| Field | Value |
|---|---|
| Project title | PETS — Personal Expense Tracking System (AI Expense Tracker) |
| Student / Author | Madhav Shukla |
| Guide / Supervisor | _[to be provided]_ |
| Department | _[to be provided — author profile states Computer Science & Engineering (AI)]_ |
| Institution | _[to be provided]_ |
| Course | _[to be provided]_ |
| Semester | _[to be provided]_ |
| Academic Year | _[to be provided]_ |

---

## 2. Abstract (draft)

PETS (Personal Expense Tracking System) is a full-stack, AI-assisted personal finance web application. Users register or sign in with email and password, record income and expense transactions, and view an interactive dashboard with lifetime totals, monthly-average income/expenses/net savings, income-versus-expense trends, category distribution, monthly category budget progress and anomaly alerts. The system applies machine learning in three places: a TF-IDF + Logistic Regression text classifier suggests an expense category from the transaction title, a linear-trend model with volatility bands forecasts the next three months of spending, and a z-score rule flags unusually large transactions at insert time. The frontend is a React + Vite single-page application, the backend is a FastAPI REST API, and both are deployed together on Vercel Services with Supabase PostgreSQL as the production database.

---

## 3. Objectives

1. Provide secure, per-user tracking of income and expenses through a REST API with JWT authentication.
2. Automatically categorize expenses from free-text descriptions using a trained text-classification pipeline.
3. Forecast near-term monthly expenses from the user's historical monthly totals.
4. Detect potentially anomalous transactions and surface them on the dashboard and in the AI hub.
5. Offer household-style monthly budgets with visual progress bars for 11 expense categories.
6. Deploy the complete frontend + backend + database stack on free-tier cloud infrastructure (Vercel + Supabase).

---

## 4. System Architecture

**Diagram:** `docs/report/diagrams/architecture.svg`

| Layer | Technology | Notes |
|---|---|---|
| Client | React 18 SPA built with Vite | Pages: Auth, Dashboard, Transactions, Smart Hub (AI) |
| UI libraries | Recharts (charts), Lucide React (icons), custom CSS (`index.css`) | Dark glassmorphism theme |
| API | FastAPI (Python), Uvicorn locally | REST/JSON, Swagger at `/docs`, OpenAPI at `/openapi.json` |
| Auth | OAuth2 bearer + JWT (HS256, `python-jose`), password hashing with `passlib`/bcrypt | Token stored in `localStorage` as `pets_token` |
| ORM / DB driver | SQLAlchemy 2 + `psycopg[binary]` (PostgreSQL) | SQLite file fallback locally when `DATABASE_URL` is unset |
| Database | Supabase PostgreSQL via Session pooler (`:5432`, `sslmode=require`) | Tables auto-created at backend startup |
| ML | scikit-learn, pandas, numpy, joblib | Classifier persisted to `category_classifier.joblib` |
| Hosting | Vercel Services (single project, single domain) | Root `vercel.json`; `frontend/` + `backend/` services |

### Request routing (production)

- `/api/(.*)` → FastAPI backend service
- `/docs`, `/redoc`, `/openapi.json` → FastAPI backend service
- everything else → Vite static build of the frontend (SPA rewrite to `/index.html`)

### Production environment variables

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | Supabase Session pooler PostgreSQL URI (`sslmode=require`) |
| `SECRET_KEY` | Secret used to sign JWT tokens |
| `VITE_API_URL` (optional) | `/api`; production frontend defaults to same-origin `/api`, local dev uses `http://localhost:8000/api` |

---

## 5. Database Design

**Diagram:** `docs/report/diagrams/er-diagram.svg`

Models are defined in `backend/app/database/models.py`.

### `users`
| Column | Type | Constraints |
|---|---|---|
| id | Integer | PK, indexed |
| full_name | String | NOT NULL |
| email | String | UNIQUE, indexed, NOT NULL, stored lowercase |
| hashed_password | String | NOT NULL (bcrypt hash) |
| created_at | DateTime | default UTC now |

### `incomes`
| Column | Type | Constraints |
|---|---|---|
| id | Integer | PK |
| user_id | Integer | FK → `users.id`, NOT NULL |
| title | String | NOT NULL |
| amount | Float | NOT NULL, validated `> 0` by Pydantic |
| category | String | default `"Salary"` |
| date | DateTime | default UTC now |
| notes | String | nullable |

### `expenses`
| Column | Type | Constraints |
|---|---|---|
| id | Integer | PK |
| user_id | Integer | FK → `users.id`, NOT NULL |
| title | String | NOT NULL |
| amount | Float | NOT NULL, validated `> 0` by Pydantic |
| category | String | NOT NULL (manual or ML-predicted) |
| date | DateTime | default UTC now |
| notes | String | nullable |
| is_anomaly | Boolean | default `false` |
| anomaly_score | Float | default `0.0` |

### `budgets`
| Column | Type | Constraints |
|---|---|---|
| id | Integer | PK |
| user_id | Integer | FK → `users.id`, NOT NULL |
| category | String | NOT NULL |
| monthly_limit | Float | NOT NULL |

Default budgets (11 categories) are created for each user on registration via `ensure_default_budgets()` in `backend/app/core/budgets.py`; the dashboard also backfills them for pre-existing accounts.

### `categories`
| Column | Type | Constraints |
|---|---|---|
| id | Integer | PK |
| name | String | UNIQUE, NOT NULL |
| type | String | default `"expense"` |
| icon | String | default `"tag"` |

Defined in the ORM models but not currently referenced by any foreign key — category values are stored as strings on `expenses`/`incomes`.

**Relationships:** `users` 1 : N `incomes`, `expenses`, `budgets` (ORM cascade `all, delete-orphan`).

---

## 6. Use-Case and Activity Diagrams

- **Use-case diagram:** `docs/report/diagrams/use-case-diagram.svg`
- **Activity diagram (add expense flow):** `docs/report/diagrams/activity-diagram.svg`

### Implemented user-facing features

1. **Authentication** — register a new account, sign in with email/password, JWT-protected endpoints; demo credentials shown on login screen.
2. **Dashboard** — seven metric cards in two rows: **Row 1 (3 cards):** *Lifetime Income*, *Lifetime Expenses*, *Lifetime Net Savings* (with savings rate); **Row 2 (4 cards):** *Monthly Average Income*, *Monthly Average Expenses*, *Monthly Average Net Savings* (averaged over distinct months with recorded activity), and *Spending Anomalies* count; anomaly alert banner with expandable details; interactive monthly income-vs-expense trend chart (gap months filled with zero values so the monthly axis is continuous; X-axis shows up to 6 vertical ticks/labels); interactive category distribution donut chart with a **This Month / Lifetime / Monthly Average** selection box (defaults to This Month); monthly category budget progress bars with manual limit editing.
3. **Transactions** — add expense or income from a modal, AI category suggestion while typing an expense title, date and notes, list view with search, category filter, and delete (expenses also support update via API).
4. **Smart Hub (AI)** — interactive category prediction with top-3 confidence scores; three-month expense forecast chart with lower/upper bounds; anomaly detection center listing flagged expenses with severity and average daily spending.

---

## 7. API Endpoint List

Base URL (production): `https://personal-expense-tracking-system-chi.vercel.app` — interactive documentation at `/docs`. "Auth" = requires `Authorization: Bearer <JWT>`.

| Method | Endpoint | Auth | Purpose / Request body | Success response |
|---|---|---|---|---|
| GET | `/api/health` | No | Deployment probe + `SELECT 1` database check | `{"status":"ok","database":"connected"}` |
| POST | `/api/auth/register` | No | `{full_name, email, password}` — creates user, default budgets, returns token | `{access_token, token_type, user}` |
| POST | `/api/auth/login` | No | `{email, password}` | `{access_token, token_type, user}` |
| GET | `/api/auth/me` | Yes | Current user profile | `{id, full_name, email, created_at}` |
| GET | `/api/expenses` | Yes | Optional query params `search`, `category` | Array of `ExpenseOut` |
| POST | `/api/expenses` | Yes | `{title, amount, category?, date?, notes?}`; blank/`"Auto"` category triggers ML prediction; runs anomaly detection | `ExpenseOut` (includes `is_anomaly`, `anomaly_score`) |
| PUT | `/api/expenses/{expense_id}` | Yes | Update own expense (re-predicts if category is `"Auto"`) | `ExpenseOut` |
| DELETE | `/api/expenses/{expense_id}` | Yes | Delete own expense | `{"message":"Expense deleted successfully"}` |
| GET | `/api/incomes` | Yes | Optional query params `search`, `category` | Array of `IncomeOut` |
| POST | `/api/incomes` | Yes | `{title, amount, category?, date?, notes?}` | `IncomeOut` |
| DELETE | `/api/incomes/{income_id}` | Yes | Delete own income | `{"message":"Income deleted successfully"}` |
| GET | `/api/dashboard/summary` | Yes | Aggregated dashboard data | `total_income`, `total_expense`, `net_savings`, `savings_rate`, `monthly_trends`, `category_distribution`, `monthly_average_category_distribution`, `current_month_category_distribution`, `budget_status` (items include `id`, `category`, `monthly_limit`, `spent`, `percentage`), `budget_month`, `budget_is_current_month`, `current_month_income`, `current_month_expense`, `current_month_label`, `active_month_count`, `monthly_average_income`, `monthly_average_expense`, `monthly_average_net_savings`, `anomaly_count` |
| GET | `/api/budgets` | Yes | List current user's category budgets (auto-creates defaults if missing) | Array of `BudgetOut` (`id`, `user_id`, `category`, `monthly_limit`) |
| POST | `/api/budgets` | Yes | `{category, monthly_limit}` — create or update a category budget | `BudgetOut` |
| PUT | `/api/budgets/{budget_id}` | Yes | `{monthly_limit}` (validated `> 0`); updates only a budget owned by the current user | `BudgetOut` or `404` if not found/not owned |
| POST | `/api/ml/predict-category` | No* | `{title}` | `{title, predicted_category, confidence, top_categories}` (top 3 with probabilities) |
| GET | `/api/ml/forecast` | Yes | User's monthly expense history + 3-month forecast | `{historical:[{month,total}], forecast:[{month,predicted_amount,lower_bound,upper_bound}]}` |
| GET | `/api/ml/anomalies` | Yes | Flagged expenses for current user | `{average_daily_spending, anomalies_count, items:[{expense_id,title,amount,category,date,anomaly_score,severity}]}` |
| GET | `/` | No | Backend service info (direct backend only; production `/` serves frontend) | `{system,status,version,docs}` |
| GET | `/docs`, `/redoc`, `/openapi.json` | No | Swagger UI / ReDoc / OpenAPI schema | HTML / JSON |

\* `predict-category` currently has no `get_current_user` dependency in `ml_router.py`; this is intentional for the typing-suggestion call made from the public modal flow but can be tightened in future work.

---

## 8. Machine Learning Details

All ML logic lives in `backend/app/ml/ml_engine.py`.

### 8.1 Expense Category Classifier

| Aspect | Implementation |
|---|---|
| Task | Multi-class text classification of expense title → category (10 classes) |
| Dataset | `TRAINING_DATA` embedded in `ml_engine.py`: 52 hand-written labelled transaction descriptions |
| Class distribution | Food & Dining 9, Transportation 8, Entertainment 7, Shopping 7, Groceries 5, Healthcare 5, Utilities 4, Education 3, Housing 2, Personal Care 2 |
| Preprocessing | `TfidfVectorizer(ngram_range=(1, 2), lowercase=True, stop_words="english")` — TF-IDF over unigrams and bigrams with English stop-word removal |
| Model | `LogisticRegression(C=1.0, max_iter=200)` inside a scikit-learn `Pipeline` |
| Persistence | Trained pipeline saved with `joblib` to `backend/app/ml/category_classifier.joblib`; loaded on startup, retrained automatically if missing/unreadable |
| Inference | `predict_proba` → best class + confidence + top-3 categories; if confidence `< 0.25` predicted category falls back to `"Other"`; titles shorter than 2 characters return `"Other"` with confidence 0.5 |
| Backend integration | Automatic when `category` is omitted/`"Auto"` in `POST /api/expenses`; also exposed directly via `POST /api/ml/predict-category` and used by the Add Transaction modal for live suggestions |

#### Evaluation (run on the embedded 52-sample dataset)

Evaluation was performed with the same pipeline definition (separate script using scikit-learn, not part of the runtime app):

| Evaluation | Accuracy | Macro F1 |
|---|---|---|
| 5-fold Stratified CV | **0.325 ± 0.031** (folds: 0.364, 0.364, 0.300, 0.300, 0.300) | **0.201 ± 0.072** (folds: 0.258, 0.156, 0.312, 0.146, 0.131) |
| 80/20 stratified hold-out (`random_state=42`) | **0.455** | **0.259** |

**Honest interpretation for the report:** the training set is very small (52 samples; smallest classes have only 2 examples, producing a scikit-learn warning that the least-populated class has fewer members than the 5 CV splits). On unseen paraphrased titles the classifier is unreliable, which is why the UI pre-fills a suggestion the user can override and why low-confidence predictions fall back to `"Other"`; the backend only uses the model automatically when the user leaves category on Auto. Improving accuracy requires a larger, real-world labelled dataset, e.g., crowdsourced or synthetic augmentation plus regular re-training — listed as future scope.

### 8.2 Expense Forecasting

| Aspect | Implementation |
|---|---|
| Input | User's expenses grouped by calendar month (`YYYY-MM`) and summed, ordered ascending |
| Method | Ordinary least-squares linear trend via `numpy.polyfit(x, amounts, 1)` over monthly totals |
| Forecast horizon | Next 3 months; labels start after the latest history month, or after the current month if history is stale |
| Point forecast | `max(intercept + slope * step, 0.5 * mean(amounts))` (baseline floor prevents negative/implausibly low predictions) |
| Interval | `predicted ± 1.2 × std(amounts)` for ≥3 data points; for 2 points uses `0.1 × mean` as the error; lower bound clipped at 0 |
| Fallback | With 0 history: baseline ₹15,000 growing 3% per month, bounds −10% / +12%. With 1 month: last total growing 3% per month with the same ± bands |
| Validation | Unit tests verify month labels continue correctly across year boundaries, never start in the past, all forecast rows have real month labels, and bounds always sandwich the prediction |

Forecast quality was not benchmarked against held-out real months because the demo/real accounts contain only a handful of monthly data points; this is acknowledged as a limitation.

### 8.3 Anomaly Detection

| Aspect | Implementation |
|---|---|
| Baseline | Normal (non-flagged) past expense amounts only — previously flagged anomalies are excluded so repeated large transactions do not inflate the baseline; requires ≥ 3 normal past expenses |
| Cold start (< 3 past expenses) | Assumed daily average ₹700; flag if amount > ₹2,800 (`4 × 700`); score = `min(amount / 2800, 5.0)` |
| Normal path | `z = (amount − mean) / std`; if std = 0 uses `std = 0.3 × mean`; flag if `z ≥ 2.2` **or** (`amount ≥ 3.5 × mean` and `amount > ₹2,500`); score = `max(z, 0)` rounded to 2 decimals |
| Storage | `is_anomaly` and `anomaly_score` persisted on the expense row at creation time |
| Reporting | `GET /api/ml/anomalies` returns flagged items with severity `High` if score > 3.0 else `Medium`, plus average daily spending (sum of daily totals ÷ number of active days) |

Anomaly detection is heuristic/statistical (not supervised ML) and is described as such in the report.

---

## 9. Screenshots (captured from the live production deployment)

All files are in `docs/report/screenshots/`.

| File | What it shows |
|---|---|
| `01-login.png` | Login page with demo credentials hint and Register link |
| `02-register.png` | Registration form (Create PETS Account) |
| `03-dashboard.png` | Dashboard for the primary account: lifetime cards (income, expenses, net savings), monthly-average cards (income, expenses, net savings, anomalies), anomaly banner, interactive trend chart, category donut, editable monthly budgets |
| `04-add-expense.png` | Add Transaction modal (Expense) with title "Starbucks Coffee", amount 350, and AI-suggested category |
| `05-add-income.png` | Add Transaction modal switched to Income with salary example |
| `06-transactions.png` | Transaction history page with search/category filter and delete actions |
| `07-smart-hub.png` | AI & Machine Learning Hub: category predictor, forecast chart, anomaly detection center |
| `08-forecast.png` | Close-up of the Time-Series Expense Forecasting card |
| `09-anomalies.png` | Close-up of the Spending Anomaly Detection Center card |
| `10-api-docs.png` | Swagger UI at `/docs` listing the backend endpoints |

Suggested placement in the report: Figure 1 login, Figure 2 registration, Figure 3 dashboard (main result), Figure 4 add expense with AI suggestion, Figure 5 add income, Figure 6 transactions, Figure 7 Smart Hub overview, Figures 8–9 forecast/anomalies close-ups, Figure 10 API documentation. Diagrams: architecture (Section 4), ER (Section 5), use-case and activity (Section 6).

---

## 10. Testing

### 10.1 Automated regression tests

Command (from `backend/`):

```powershell
.\venv\Scripts\python.exe -m pytest tests -q
```

Latest result: **18 passed** (warnings only: NumPy/joblib deprecation notices, `datetime.utcnow()` deprecation, and SQLAlchemy `declarative_base` notice).

| # | Test case | Purpose | Result |
|---|---|---|---|
| 1 | `test_forecast_labels_continue_after_last_history_month` | Month labels advance correctly across a year boundary (Dec 2099 → Jan/Feb 2100) | Pass |
| 2 | `test_forecast_labels_never_start_in_the_past_for_stale_history` | Stale history produces future labels based on current month | Pass |
| 3 | `test_forecast_fallback_uses_real_month_labels` | Empty history returns 3 rows with real `%b %Y` labels | Pass |
| 4 | `test_forecast_bounds_sandwich_prediction` | `lower_bound ≤ predicted_amount ≤ upper_bound` for all forecast points | Pass |
| 5 | `test_average_daily_spending_groups_by_day` | Average daily spend groups multiple transactions by calendar day (100+200 on day 1, 300 on day 2 → 300) | Pass |
| 6–11 | `test_amounts_must_be_positive` (parametrized) | Both `ExpenseCreate` and `IncomeCreate` reject amounts 0, −1, −500 with validation error (2 models × 3 amounts = 6 tests) | 6 Pass |
| 12 | `test_ensure_default_budgets_creates_them_once` | Default budgets created exactly once per user (11 categories) and are idempotent | Pass |
| 13 | `test_dashboard_current_month_totals_ignore_other_months` | Dashboard current-month income/expense include only current calendar month rows while lifetime totals include all months; monthly average totals and category distribution divide lifetime values by distinct active months; current-month category distribution only includes current-month expenses | Pass |
| 14–16 | `test_budget_limit_must_be_positive` (parametrized) | `BudgetUpdate` rejects monthly limits 0, −1, −500 with validation error (3 cases) | 3 Pass |
| 17 | `test_update_budget_only_allows_owner` | Owner can update their budget limit; updating another user's budget returns 404 | Pass |
| 18 | `test_anomaly_baseline_ignores_previously_flagged_anomalies` | A 2999 expense is flagged, and a second 2999 after the first is stored as an anomaly is still flagged because flagged expenses are excluded from the baseline; normal 1200 stays unflagged | Pass |

### 10.2 Build and deployment verification

| Check | Command / request | Observed result |
|---|---|---|
| Frontend production build | `cd frontend && npm run build` | Vite build succeeds (`dist/index.html`, CSS, JS bundles) |
| Backend health in production | `GET https://personal-expense-tracking-system-chi.vercel.app/api/health` | `200 {"status":"ok","database":"connected"}` |
| Production login | `POST /api/auth/login` with `demo@pets.com` / `password123` | `200` with bearer `access_token` |
| Authenticated endpoints | `/api/auth/me`, `/api/expenses`, `/api/incomes`, `/api/dashboard/summary`, `/api/ml/forecast`, `/api/ml/anomalies`, `/api/ml/predict-category` | All `200` (one transient network reset retried successfully) |
| Docs endpoints | `/docs`, `/openapi.json`, `/` | `200` |
| Dashboard feature in production UI | Loaded as real user `madhavrs2106@gmail.com` | Row 1 shows Lifetime Income, Lifetime Expenses, Lifetime Net Savings; Row 2 shows Monthly Average Income, Monthly Average Expenses, Monthly Average Net Savings and Spending Anomalies (averages computed over active months) |
| Budget progress UI | Loaded dashboard | All 11 category budget cards display visible progress bars (e.g., Transportation 10%, Other 18%) |
| Manual budget limit editing | Browser **Edit Budgets** button → edit category limit → Save Changes + `PUT /api/budgets/{id}` | Limits updated in UI and persisted in database/dashboard summary (verified and restored to original value) |

### 10.3 Manual UI verification

- Login and registration forms work against production backend.
- Add Transaction modal: typing an expense title returns an AI-suggested category; switching to Income changes fields and categories.
- Transactions page lists seeded/live records with search and category filters; delete removes records.
- Smart Hub renders predicted category with confidence, forecast chart, and anomaly list.
- Browser tab session/token persisted through reload via `localStorage`.

---

## 11. Installation and Running Instructions

### Prerequisites

- Python 3.11/3.12 (project venv was used locally on Windows)
- Node.js 18+ and npm
- Git (optional: Supabase account for cloud PostgreSQL, Vercel account for deployment)

### 11.1 Backend (local, SQLite by default)

```powershell
cd backend
python -m venv venv                       # first time only
.\venv\Scripts\python.exe -m pip install -r requirements.txt   # first time only
.\venv\Scripts\python.exe seed.py         # first run only: demo user + sample data
.\venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

- API: `http://localhost:8000`
- Swagger docs: `http://localhost:8000/docs`
- Local database file: `backend/app/pets.db` (delete it and re-run `seed.py` to reset)
- Windows shortcut: double-click `backend/run_server.bat`

### 11.2 Frontend (local)

```powershell
cd frontend
npm install                               # first time only
npm run dev
```

Open `http://localhost:3000`. `frontend/.env.local` points the UI at `http://localhost:8000/api`. On Windows PowerShell, if `npm.ps1` is blocked by execution policy, use `npm.cmd install` / `npm.cmd run dev`.

Demo login: `demo@pets.com` / `password123`.

### 11.3 Using Supabase PostgreSQL locally (optional)

1. Supabase → Project Settings → Database → Connection string → URI → **Session pooler**.
2. Put the URI (password URL-encoded) in `backend/.env`:
   ```dotenv
   DATABASE_URL=postgresql://postgres.<project-ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres?sslmode=require
   ```
3. Run `.\venv\Scripts\python.exe seed.py`, then start uvicorn as above.

### 11.4 Deploying to Vercel (Services)

1. Import the GitHub repository in Vercel and leave **Root Directory empty**; Framework Preset is **Services** driven by the root `vercel.json`.
2. Add Production environment variables `DATABASE_URL` (Supabase Session pooler URI) and `SECRET_KEY` (long random string).
3. Deploy (or push to `main`).
4. Verify with `GET /api/health` and a login request (see Section 10.2).

### 11.5 Running tests

```powershell
cd backend
.\venv\Scripts\python.exe -m pytest tests -q
```

### 11.6 Re-running the ML evaluation

The classifier evaluation was executed with a separate scikit-learn script against `TRAINING_DATA` from `app.ml.ml_engine` using the same pipeline (`TfidfVectorizer(ngram_range=(1,2), lowercase=True, stop_words="english")` + `LogisticRegression(C=1.0, max_iter=200)`), 5-fold `StratifiedKFold(shuffle=True, random_state=42)` with accuracy and macro-F1, plus an 80/20 `train_test_split(stratify=labels, random_state=42)`. There is no permanent evaluation script checked into the repo (future scope); the evaluation command is documented here for reproducibility:

```powershell
cd backend
.\venv\Scripts\python.exe -c @"
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import Pipeline
from sklearn.model_selection import StratifiedKFold, cross_val_score, train_test_split
from sklearn.metrics import accuracy_score, f1_score
from app.ml.ml_engine import TRAINING_DATA
texts = [t for t, _ in TRAINING_DATA]; labels = [c for _, c in TRAINING_DATA]
make = lambda: Pipeline([('tfidf', TfidfVectorizer(ngram_range=(1,2), lowercase=True, stop_words='english')),
                         ('clf', LogisticRegression(C=1.0, max_iter=200, random_state=42))])
cv = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
acc = cross_val_score(make(), texts, labels, cv=cv, scoring='accuracy')
f1 = cross_val_score(make(), texts, labels, cv=cv, scoring='f1_macro')
print('5-fold CV accuracy %.3f +/- %.3f' % (acc.mean(), acc.std()))
print('5-fold CV macro F1 %.3f +/- %.3f' % (f1.mean(), f1.std()))
X_tr, X_te, y_tr, y_te = train_test_split(texts, labels, test_size=0.2, random_state=42, stratify=labels)
pred = make().fit(X_tr, y_tr).predict(X_te)
print('holdout accuracy', round(accuracy_score(y_te, pred), 3), 'macro F1', round(f1_score(y_te, pred, average='macro'), 3))
"@
```

---

## 12. Deployment and Repository Links

| Item | URL |
|---|---|
| GitHub repository | https://github.com/madhavrs2106/Personal-Expense-Tracking-System |
| Live web application | https://personal-expense-tracking-system-chi.vercel.app |
| Swagger API docs | https://personal-expense-tracking-system-chi.vercel.app/docs |
| OpenAPI schema | https://personal-expense-tracking-system-chi.vercel.app/openapi.json |
| Health check | https://personal-expense-tracking-system-chi.vercel.app/api/health |
| Demo credentials | `demo@pets.com` / `password123` |

---

## 13. Implemented vs. Future Scope (accuracy guardrail for the report)

### Implemented and demonstrable
- Email/password registration and login with JWT protection
- Expense + income CRUD (income: create/list/delete; expense: create/list/update API/delete)
- Dashboard: lifetime income, lifetime expenses, lifetime net savings; monthly average income, expenses and net savings (across active months); anomaly count and alerts
- Interactive dashboard controls: refresh with last-updated time, clickable metric cards, trend period filter (`3M/6M/12M/All`), income/expense series toggles, month selection with income/expense/net breakdown, interactive donut chart with clickable slices/legend, budget status filters (All/On track/Near limit/Over limit), expandable anomaly details
- Recharts trend area chart and category distribution donut chart
- Monthly budgets for 11 categories with progress bars (auto-created defaults) and **manual editing of each category's monthly limit** from the dashboard (**Edit Budgets** button at the bottom-right of the card opens edit mode with a limit input for every category; Save Changes → `PUT /api/budgets/{id}`); `GET`/`POST` budget endpoints also available
- AI category suggestion (TF-IDF + Logistic Regression) in the UI and API
- Three-month expense forecast (linear trend + bands)
- Anomaly detection (z-score/ratio heuristic) stored per expense
- Smart Hub page, Swagger docs, Vercel Services deployment with Supabase PostgreSQL

### Future scope / NOT implemented (do not present as completed)
- **Reports page/export** — no dedicated Reports section or PDF/CSV export exists in the UI. If the report specification asks for a Reports module, label it as proposed/future scope.
- **ML-driven budget recommendations** — mentioned in README as "Coming Soon"; not implemented (budget limits are currently set manually).
- **Larger ML dataset / higher classifier accuracy** — current embedded dataset is 52 samples and cross-validated accuracy is ~33%; expanding the dataset and improving the model is future work.
- **Persistent ML evaluation script / experiment tracking** — evaluation was run manually; adding an `evaluate.py` script and metrics logging is future work.
- **Password reset / email verification**, **refresh tokens**, **rate limiting**, **auth on `/api/ml/predict-category`**
- **`categories` table integration** — table exists but categories are stored as strings.
- **Forecast backtesting on real long-term data** — not performed due to limited monthly history.

---

## 14. Conclusion (draft)

PETS demonstrates an end-to-end, cloud-deployed personal finance application that combines a modern React interface with a FastAPI/SQLAlchemy backend and a Supabase PostgreSQL database. The system successfully delivers secure per-user transaction management, a comprehensive interactive dashboard including lifetime and monthly-average metrics, editable budget progress tracking, and practical ML-assisted features for category suggestion, expense forecasting and anomaly detection. Testing shows the core API logic and regression behaviors pass automated tests, and production verification confirms the full stack is operational. The main limitation identified is the small labelled dataset for the category classifier; expanding real training data and adding the planned future-scope features (reports export, ML-driven budget recommendations) are the natural next steps.

---

## 15. References (starting list)

1. React documentation — https://react.dev
2. Vite documentation — https://vitejs.dev
3. FastAPI documentation — https://fastapi.tiangolo.com
4. SQLAlchemy 2.0 documentation — https://docs.sqlalchemy.org
5. scikit-learn: Text feature extraction & Logistic Regression — https://scikit-learn.org
6. Supabase documentation (Database connections / Session pooler) — https://supabase.com/docs
7. Vercel Services documentation — https://vercel.com/docs/services
8. Recharts — https://recharts.org
