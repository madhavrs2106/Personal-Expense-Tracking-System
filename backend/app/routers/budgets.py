from typing import List

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from ..core.budgets import ensure_default_budgets
from ..database.db import get_db
from ..database.models import Budget, User
from ..schemas.schemas import BudgetCreate, BudgetOut, BudgetUpdate
from .auth import get_current_user

router = APIRouter(prefix="/api/budgets", tags=["Budgets"])


@router.get("", response_model=List[BudgetOut])
def get_budgets(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ensure_default_budgets(db, current_user.id)
    return (
        db.query(Budget)
        .filter(Budget.user_id == current_user.id)
        .order_by(Budget.id)
        .all()
    )


@router.post("", response_model=BudgetOut)
def upsert_budget(
    budget_in: BudgetCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ensure_default_budgets(db, current_user.id)
    budget = (
        db.query(Budget)
        .filter(
            Budget.user_id == current_user.id,
            Budget.category == budget_in.category,
        )
        .first()
    )
    if budget:
        budget.monthly_limit = budget_in.monthly_limit
    else:
        budget = Budget(
            user_id=current_user.id,
            category=budget_in.category,
            monthly_limit=budget_in.monthly_limit,
        )
        db.add(budget)
    db.commit()
    db.refresh(budget)
    return budget


@router.put("/{budget_id}", response_model=BudgetOut)
def update_budget(
    budget_id: int,
    budget_in: BudgetUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    budget = (
        db.query(Budget)
        .filter(Budget.id == budget_id, Budget.user_id == current_user.id)
        .first()
    )
    if not budget:
        raise HTTPException(status_code=404, detail="Budget not found")

    budget.monthly_limit = budget_in.monthly_limit
    db.commit()
    db.refresh(budget)
    return budget
