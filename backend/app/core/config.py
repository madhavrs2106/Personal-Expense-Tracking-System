import logging
import os

from dotenv import load_dotenv

# Load backend/.env regardless of the current working directory
BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
load_dotenv(os.path.join(BACKEND_DIR, ".env"))

DEFAULT_SECRET_KEY = "pets_super_secret_jwt_key_2026_finance_ai_app"
SECRET_KEY = os.getenv("SECRET_KEY") or DEFAULT_SECRET_KEY

if os.getenv("VERCEL") and SECRET_KEY == DEFAULT_SECRET_KEY:
    logging.getLogger("pets.config").warning(
        "SECRET_KEY is not set; using the public development key. "
        "Set SECRET_KEY in Vercel environment variables."
    )

ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 60 * 24 * 7  # 7 days
