from datetime import datetime
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from sqlalchemy import func
from ..core.budgets import ensure_default_budgets
from ..database.db import get_db
from ..database.models import Income, Expense, Budget, User
from .auth import get_current_user

router = APIRouter(prefix="/api/dashboard", tags=["Dashboard"])

def _next_month_start(moment: datetime) -> datetime:
    if moment.month == 12:
        return datetime(moment.year + 1, 1, 1)
    return datetime(moment.year, moment.month + 1, 1)

def _month_bounds(moment: datetime):
    start = datetime(moment.year, moment.month, 1)
    return start, _next_month_start(start)

@router.get("/summary")
def get_dashboard_summary(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    # Total Income
    total_income = db.query(func.sum(Income.amount)).filter(Income.user_id == current_user.id).scalar() or 0.0
    
    # Total Expense
    total_expense = db.query(func.sum(Expense.amount)).filter(Expense.user_id == current_user.id).scalar() or 0.0

    # Current calendar month totals
    now = datetime.utcnow()
    current_month_start, current_month_end = _month_bounds(now)
    current_month_income = db.query(func.sum(Income.amount)).filter(
        Income.user_id == current_user.id,
        Income.date >= current_month_start,
        Income.date < current_month_end
    ).scalar() or 0.0
    current_month_expense = db.query(func.sum(Expense.amount)).filter(
        Expense.user_id == current_user.id,
        Expense.date >= current_month_start,
        Expense.date < current_month_end
    ).scalar() or 0.0

    # Keep the real difference so overspending shows as negative savings.
    net_savings = total_income - total_expense
    savings_rate = round((net_savings / total_income * 100), 1) if total_income > 0 else 0.0

    # Monthly Trends (Income vs Expense)
    incomes = db.query(Income).filter(Income.user_id == current_user.id).all()
    expenses = db.query(Expense).filter(Expense.user_id == current_user.id).all()

    trends_dict = {}
    for inc in incomes:
        m = inc.date.strftime("%b %Y")
        if m not in trends_dict:
            trends_dict[m] = {"month": m, "income": 0.0, "expense": 0.0}
        trends_dict[m]["income"] += inc.amount

    for exp in expenses:
        m = exp.date.strftime("%b %Y")
        if m not in trends_dict:
            trends_dict[m] = {"month": m, "income": 0.0, "expense": 0.0}
        trends_dict[m]["expense"] += exp.amount

    # Trends must be returned in chronological order for the chart to render correctly.
    monthly_trends = sorted(
        trends_dict.values(),
        key=lambda t: datetime.strptime(t["month"], "%b %Y")
    )

    # Fill calendar months with no activity so the chart shows a continuous
    # monthly axis (e.g. Jul, Aug, Sep, Oct, Nov, Dec) instead of skipping gaps.
    if monthly_trends:
        first_month = datetime.strptime(monthly_trends[0]["month"], "%b %Y")
        last_month = datetime.strptime(monthly_trends[-1]["month"], "%b %Y")
        trends_by_month = {t["month"]: t for t in monthly_trends}
        filled_trends = []
        cursor = first_month
        while cursor <= last_month:
            label = cursor.strftime("%b %Y")
            filled_trends.append(
                trends_by_month.get(label, {"month": label, "income": 0.0, "expense": 0.0})
            )
            cursor = _next_month_start(cursor)
        monthly_trends = filled_trends

    # Monthly averages across distinct months that have any recorded activity.
    active_months = {
        (inc.date.year, inc.date.month) for inc in incomes if inc.date is not None
    } | {
        (exp.date.year, exp.date.month) for exp in expenses if exp.date is not None
    }
    active_month_count = len(active_months)
    monthly_average_income = total_income / active_month_count if active_month_count else 0.0
    monthly_average_expense = total_expense / active_month_count if active_month_count else 0.0
    monthly_average_net_savings = net_savings / active_month_count if active_month_count else 0.0

    # Category Distribution
    cat_query = db.query(Expense.category, func.sum(Expense.amount)).filter(
        Expense.user_id == current_user.id
    ).group_by(Expense.category).all()

    category_distribution = [
        {"category": cat, "amount": round(float(amt), 2)}
        for cat, amt in cat_query
    ]
    monthly_average_category_distribution = [
        {
            "category": item["category"],
            "amount": round(item["amount"] / active_month_count, 2),
        }
        for item in category_distribution
    ] if active_month_count else []

    current_month_cat_query = db.query(Expense.category, func.sum(Expense.amount)).filter(
        Expense.user_id == current_user.id,
        Expense.date >= current_month_start,
        Expense.date < current_month_end,
    ).group_by(Expense.category).all()
    current_month_category_distribution = [
        {"category": cat, "amount": round(float(amt), 2)}
        for cat, amt in current_month_cat_query
    ]

    # Budget Progress (current calendar month only, matching the "Monthly" label)
    ensure_default_budgets(db, current_user.id)

    budgets = db.query(Budget).filter(
        Budget.user_id == current_user.id
    ).order_by(Budget.id).all()

    budget_month = now
    month_start, month_end = _month_bounds(now)

    def spent_by_category(start: datetime, end: datetime):
        rows = db.query(Expense.category, func.sum(Expense.amount)).filter(
            Expense.user_id == current_user.id,
            Expense.date >= start,
            Expense.date < end
        ).group_by(Expense.category).all()
        return {category: float(amount) for category, amount in rows}

    spent = spent_by_category(month_start, month_end)

    # If nothing has been recorded in the current month yet (for example on
    # accounts whose latest data is older), fall back to the most recent month
    # that has expenses so the progress bars stay meaningful.
    if budgets and sum(spent.values()) == 0:
        latest_date = db.query(func.max(Expense.date)).filter(
            Expense.user_id == current_user.id
        ).scalar()
        if latest_date and (latest_date.year, latest_date.month) != (now.year, now.month):
            budget_month = latest_date
            month_start, month_end = _month_bounds(latest_date)
            spent = spent_by_category(month_start, month_end)

    budget_status = []
    for b in budgets:
        category_spent = spent.get(b.category, 0.0)
        budget_status.append({
            "id": b.id,
            "category": b.category,
            "monthly_limit": b.monthly_limit,
            "spent": category_spent,
            "percentage": round(min((category_spent / b.monthly_limit) * 100, 100.0), 1) if b.monthly_limit > 0 else 0
        })

    # Anomaly Count
    anomaly_count = db.query(Expense).filter(
        Expense.user_id == current_user.id,
        Expense.is_anomaly == True
    ).count()

    return {
        "total_income": round(total_income, 2),
        "total_expense": round(total_expense, 2),
        "net_savings": round(net_savings, 2),
        "savings_rate": savings_rate,
        "monthly_trends": monthly_trends,
        "category_distribution": category_distribution,
        "monthly_average_category_distribution": monthly_average_category_distribution,
        "current_month_category_distribution": current_month_category_distribution,
        "budget_status": budget_status,
        "budget_month": budget_month.strftime("%b %Y"),
        "budget_is_current_month": (budget_month.year, budget_month.month) == (now.year, now.month),
        "current_month_income": round(float(current_month_income), 2),
        "current_month_expense": round(float(current_month_expense), 2),
        "current_month_label": now.strftime("%B %Y"),
        "active_month_count": active_month_count,
        "monthly_average_income": round(float(monthly_average_income), 2),
        "monthly_average_expense": round(float(monthly_average_expense), 2),
        "monthly_average_net_savings": round(float(monthly_average_net_savings), 2),
        "anomaly_count": anomaly_count
    }
