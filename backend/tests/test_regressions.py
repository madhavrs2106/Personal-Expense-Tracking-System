from datetime import datetime

import pytest
from pydantic import ValidationError

from app.ml.ml_engine import MLEngine, ml_engine
from app.schemas.schemas import ExpenseCreate, IncomeCreate


def test_forecast_labels_continue_after_last_history_month():
    labels = MLEngine._future_month_labels([{"month": "2099-11"}])
    assert labels == ["Dec 2099", "Jan 2100", "Feb 2100"]


def test_forecast_labels_never_start_in_the_past_for_stale_history():
    labels = MLEngine._future_month_labels([{"month": "2000-01"}])
    current_month = datetime.utcnow().replace(day=1)
    assert datetime.strptime(labels[0], "%b %Y") > current_month


def test_forecast_fallback_uses_real_month_labels():
    forecast = ml_engine.forecast_expenses([])
    assert len(forecast) == 3
    assert all("Month +" not in point["month"] for point in forecast)


def test_forecast_bounds_sandwich_prediction():
    history = [
        {"month": "2026-09", "total": 10000.0},
        {"month": "2026-10", "total": 12000.0},
        {"month": "2026-11", "total": 15000.0},
    ]
    for point in ml_engine.forecast_expenses(history):
        assert point["lower_bound"] <= point["predicted_amount"] <= point["upper_bound"]


def test_average_daily_spending_groups_by_day():
    expenses = [
        {"amount": 100.0, "date": datetime(2026, 11, 1, 10, 0)},
        {"amount": 200.0, "date": datetime(2026, 11, 1, 18, 0)},
        {"amount": 300.0, "date": datetime(2026, 11, 2, 9, 0)},
    ]
    assert ml_engine.average_daily_spending(expenses) == 300.0


@pytest.mark.parametrize("model", [ExpenseCreate, IncomeCreate])
@pytest.mark.parametrize("amount", [0, -1, -500.0])
def test_amounts_must_be_positive(model, amount):
    with pytest.raises(ValidationError):
        model(title="Test", amount=amount)


@pytest.fixture
def db_session():
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker
    from app.database.models import Base

    engine = create_engine("sqlite:///:memory:")
    Base.metadata.create_all(engine)
    session = sessionmaker(bind=engine)()
    try:
        yield session
    finally:
        session.close()


def test_ensure_default_budgets_creates_them_once(db_session):
    from app.core.budgets import DEFAULT_BUDGET_LIMITS, ensure_default_budgets
    from app.database.models import Budget

    ensure_default_budgets(db_session, 42)
    budgets = db_session.query(Budget).filter(Budget.user_id == 42).all()
    assert {b.category for b in budgets} == {category for category, _ in DEFAULT_BUDGET_LIMITS}

    ensure_default_budgets(db_session, 42)
    assert db_session.query(Budget).filter(Budget.user_id == 42).count() == len(DEFAULT_BUDGET_LIMITS)


