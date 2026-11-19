from sqlalchemy.orm import Session

from ..database.models import Budget

# Default monthly limits used when a user has never configured budgets. Keeping
# them here gives new registrations, seeded users, and existing accounts the same
# starting point so the dashboard's budget section is never empty.
DEFAULT_BUDGET_LIMITS = [
    ("Food & Dining", 15000.0),
    ("Transportation", 8000.0),
    ("Shopping", 12000.0),
    ("Entertainment", 5000.0),
    ("Housing", 25000.0),
    ("Utilities", 6000.0),
    ("Groceries", 10000.0),
    ("Healthcare", 5000.0),
    ("Personal Care", 4000.0),
    ("Education", 5000.0),
    ("Other", 5000.0),
]


def ensure_default_budgets(db: Session, user_id: int) -> None:
    """Create any default budgets a user is still missing."""
    existing = {
        category
        for (category,) in db.query(Budget.category)
        .filter(Budget.user_id == user_id)
        .all()
    }
    missing = [
        (category, limit)
        for category, limit in DEFAULT_BUDGET_LIMITS
        if category not in existing
    ]
    if not missing:
        return

    db.add_all(
        [
            Budget(user_id=user_id, category=category, monthly_limit=limit)
            for category, limit in missing
        ]
    )
    db.commit()
