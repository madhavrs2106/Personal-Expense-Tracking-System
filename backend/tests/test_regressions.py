from datetime import datetime, timedelta

import pytest
from pydantic import ValidationError

from app.ml.ml_engine import MLEngine, ml_engine
from app.schemas.schemas import BudgetUpdate, ExpenseCreate, IncomeCreate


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


@pytest.mark.parametrize("limit", [0, -1, -500.0])
def test_budget_limit_must_be_positive(limit):
    with pytest.raises(ValidationError):
        BudgetUpdate(monthly_limit=limit)


def test_anomaly_baseline_ignores_previously_flagged_anomalies():
    normal_history = [
        {"amount": amount, "is_anomaly": False}
        for amount in [800.0, 1000.0, 1200.0, 1400.0, 1600.0]
    ]
    first_flagged, _, _ = ml_engine.detect_anomaly(2999.0, normal_history)
    assert first_flagged is True

    # After the first 2999 expense was stored as an anomaly, another 2999
    # transaction should still be flagged rather than absorbed into the average.
    history_with_flagged = normal_history + [{"amount": 2999.0, "is_anomaly": True}]
    second_flagged, _, _ = ml_engine.detect_anomaly(2999.0, history_with_flagged)
    assert second_flagged is True

    # The same stored anomaly still does not affect normal transactions much.
    normal_flagged, _, _ = ml_engine.detect_anomaly(1200.0, history_with_flagged)
    assert normal_flagged is False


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


def test_dashboard_current_month_totals_ignore_other_months(db_session):
    from app.database.models import Expense, Income, User
    from app.routers.dashboard import get_dashboard_summary

    user = User(full_name="Test User", email="test@pets.com", hashed_password="hashed")
    db_session.add(user)
    db_session.commit()
    db_session.refresh(user)

    this_month = datetime.utcnow().replace(day=1, hour=12, minute=0, second=0, microsecond=0)
    previous_month = this_month - timedelta(days=40)

    db_session.add_all([
        Income(user_id=user.id, title="Salary", amount=50000.0, category="Salary", date=this_month),
        Income(user_id=user.id, title="Old Salary", amount=40000.0, category="Salary", date=previous_month),
        Expense(user_id=user.id, title="Coffee", amount=350.0, category="Food & Dining", date=this_month),
        Expense(user_id=user.id, title="Old Rent", amount=12000.0, category="Housing", date=previous_month),
    ])
    db_session.commit()

    summary = get_dashboard_summary(current_user=user, db=db_session)

    assert summary["current_month_income"] == 50000.0
    assert summary["current_month_expense"] == 350.0
    assert summary["total_income"] == 90000.0
    assert summary["total_expense"] == 12350.0
    assert summary["current_month_label"] == datetime.utcnow().strftime("%B %Y")
    assert summary["active_month_count"] == 2
    assert summary["monthly_average_income"] == 45000.0
    assert summary["monthly_average_expense"] == 6175.0
    assert summary["monthly_average_net_savings"] == 38825.0
    avg_categories = {
        item["category"]: item["amount"]
        for item in summary["monthly_average_category_distribution"]
    }
    assert avg_categories == {"Food & Dining": 175.0, "Housing": 6000.0}
    assert summary["current_month_category_distribution"] == [
        {"category": "Food & Dining", "amount": 350.0}
    ]
    # Trends include gap months between the first and last activity month.
    trend_months = [t["month"] for t in summary["monthly_trends"]]
    gap_month_start = (previous_month.replace(day=1) + timedelta(days=32)).replace(day=1)
    assert trend_months == [
        previous_month.strftime("%b %Y"),
        gap_month_start.strftime("%b %Y"),
        this_month.strftime("%b %Y"),
    ]
    gap_row = summary["monthly_trends"][1]
    assert gap_row["income"] == 0.0 and gap_row["expense"] == 0.0


def test_update_budget_only_allows_owner(db_session):
    from fastapi import HTTPException

    from app.database.models import Budget, User
    from app.routers.budgets import update_budget

    owner = User(full_name="Owner", email="owner@pets.com", hashed_password="hashed")
    other = User(full_name="Other", email="other@pets.com", hashed_password="hashed")
    db_session.add_all([owner, other])
    db_session.commit()
    db_session.refresh(owner)
    db_session.refresh(other)

    own_budget = Budget(user_id=owner.id, category="Food & Dining", monthly_limit=15000.0)
    other_budget = Budget(user_id=other.id, category="Food & Dining", monthly_limit=15000.0)
    db_session.add_all([own_budget, other_budget])
    db_session.commit()
    db_session.refresh(own_budget)
    db_session.refresh(other_budget)

    updated = update_budget(
        own_budget.id,
        BudgetUpdate(monthly_limit=22000.0),
        current_user=owner,
        db=db_session,
    )
    assert updated.monthly_limit == 22000.0

    with pytest.raises(HTTPException) as exc:
        update_budget(
            other_budget.id,
            BudgetUpdate(monthly_limit=1000.0),
            current_user=owner,
            db=db_session,
        )
    assert exc.value.status_code == 404


