import logging
import os

from dotenv import load_dotenv
from sqlalchemy import create_engine
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import sessionmaker

logger = logging.getLogger("pets.database")

# Load environment variables from backend/.env regardless of the working directory
BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
load_dotenv(os.path.join(BACKEND_DIR, ".env"))

DATABASE_URL = (os.getenv("DATABASE_URL") or "").strip()
IS_VERCEL = bool(os.getenv("VERCEL"))

# SQLite cannot persist data on serverless platforms: every cold start gets a
# fresh, read-only bundle. Fail with an actionable message instead of silently
# losing the user's data.
if IS_VERCEL and (not DATABASE_URL or DATABASE_URL.startswith("sqlite")):
    raise RuntimeError(
        "DATABASE_URL is required on Vercel. Add your Supabase PostgreSQL "
        "connection string under Project Settings -> Environment Variables, "
        "then redeploy."
    )

if not DATABASE_URL or DATABASE_URL.startswith("sqlite"):
    # Fallback to local SQLite if DATABASE_URL is not set or refers to sqlite
    BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    DB_PATH = os.path.join(BASE_DIR, "pets.db")
    SQLALCHEMY_DATABASE_URL = f"sqlite:///{DB_PATH}"
    engine_options = {"connect_args": {"check_same_thread": False}}
else:
    # Use postgres/supabase connection
    SQLALCHEMY_DATABASE_URL = DATABASE_URL
    # Fix protocol if supabase dashboard provides postgres:// (which SQLAlchemy needs postgresql://)
    if SQLALCHEMY_DATABASE_URL.startswith("postgres://"):
        SQLALCHEMY_DATABASE_URL = SQLALCHEMY_DATABASE_URL.replace("postgres://", "postgresql://", 1)
    # Serverless-friendly pooling. Supabase's session pooler has a limited
    # number of clients, and every warm lambda keeps its own small pool.
    engine_options = {
        "connect_args": {},
        "pool_pre_ping": True,
        "pool_recycle": 180,
        "pool_size": 2,
        "max_overflow": 3,
    }

engine = create_engine(
    SQLALCHEMY_DATABASE_URL, **engine_options
)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

Base = declarative_base()

def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
