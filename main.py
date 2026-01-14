from fastapi import FastAPI, Depends, HTTPException
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session
from pydantic import BaseModel
from datetime import date, datetime, timedelta
from typing import Optional
import random

from database import engine, get_db, Base
from models import Bill, Account, Recurrence

Base.metadata.create_all(bind=engine)

app = FastAPI(title="remaining")

# Allow CORS for dailyDashboard
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.mount("/static", StaticFiles(directory="static"), name="static")


# Pydantic schemas
class BillCreate(BaseModel):
    name: str
    amount: float
    recurrence: str = "monthly"
    recurrence_day: Optional[int] = None
    due_date: date
    is_payday: bool = False


class BillUpdate(BaseModel):
    name: Optional[str] = None
    amount: Optional[float] = None
    recurrence: Optional[str] = None
    recurrence_day: Optional[int] = None
    due_date: Optional[date] = None
    is_payday: Optional[bool] = None
    active: Optional[bool] = None


class BalanceUpdate(BaseModel):
    checking_balance: float


# Whimsical messages
PAID_MESSAGES = [
    "Poof! Gone but not forgotten.",
    "Another one bites the dust!",
    "Goodbye, money. You were good while you lasted.",
    "And stay out!",
    "Bills paid, vibes stayed.",
    "One less thing to worry about!",
    "Ka-ching! Wait, that's backwards...",
    "Responsibility feels weird, right?",
]

LOW_FUNDS_MESSAGES = [
    "Ramen week, here we come!",
    "Time to check the couch cushions...",
    "The vibes are... tight.",
    "Creative budgeting mode: activated.",
    "Money is just a social construct anyway.",
]

GOOD_FUNDS_MESSAGES = [
    "Looking good! Treat yourself (responsibly).",
    "Comfortable cushion detected.",
    "You've got room to breathe.",
    "Not too shabby!",
    "The vibes are immaculate.",
]


def get_next_due_date(current_due: date, recurrence: str, recurrence_day: Optional[int]) -> date:
    """Calculate the next due date after marking a bill as paid."""
    if recurrence == Recurrence.ONE_TIME.value:
        return None  # One-time bills don't recur

    if recurrence == Recurrence.WEEKLY.value:
        return current_due + timedelta(weeks=1)

    if recurrence == Recurrence.BIWEEKLY.value:
        return current_due + timedelta(weeks=2)

    if recurrence == Recurrence.MONTHLY.value:
        # Move to same day next month
        year = current_due.year
        month = current_due.month + 1
        if month > 12:
            month = 1
            year += 1
        day = recurrence_day or current_due.day
        # Handle months with fewer days
        while True:
            try:
                return date(year, month, day)
            except ValueError:
                day -= 1

    return current_due


def get_or_create_account(db: Session) -> Account:
    """Get the account or create it if it doesn't exist."""
    account = db.query(Account).first()
    if not account:
        account = Account(checking_balance=0.0)
        db.add(account)
        db.commit()
        db.refresh(account)
    return account


def get_next_payday(db: Session) -> Optional[date]:
    """Find the next payday from active payday bills."""
    today = date.today()
    payday_bill = db.query(Bill).filter(
        Bill.is_payday == True,
        Bill.active == True,
        Bill.due_date >= today
    ).order_by(Bill.due_date).first()
    return payday_bill.due_date if payday_bill else None


# API Routes
@app.get("/")
async def root():
    return FileResponse("templates/index.html")


@app.get("/api/summary")
def get_summary(db: Session = Depends(get_db)):
    """Main endpoint for dailyDashboard - everything you need in one call."""
    account = get_or_create_account(db)
    today = date.today()
    next_payday = get_next_payday(db)

    # Get unpaid bills due before (or on) next payday
    bills_query = db.query(Bill).filter(
        Bill.active == True,
        Bill.paid == False,
        Bill.is_payday == False
    )

    if next_payday:
        bills_due = bills_query.filter(Bill.due_date <= next_payday).order_by(Bill.due_date).all()
        days_until_payday = (next_payday - today).days
    else:
        bills_due = bills_query.order_by(Bill.due_date).all()
        days_until_payday = None

    total_due = sum(b.amount for b in bills_due)
    remaining = account.checking_balance - total_due

    # Pick a whimsical message based on remaining funds
    if remaining < 50:
        vibe = random.choice(LOW_FUNDS_MESSAGES)
    else:
        vibe = random.choice(GOOD_FUNDS_MESSAGES)

    return {
        "checking_balance": account.checking_balance,
        "balance_updated": account.last_updated.isoformat() if account.last_updated else None,
        "next_payday": next_payday.isoformat() if next_payday else None,
        "days_until_payday": days_until_payday,
        "bills_due_before_payday": [
            {
                "id": b.id,
                "name": b.name,
                "amount": b.amount,
                "due": b.due_date.isoformat(),
                "recurrence": b.recurrence
            }
            for b in bills_due
        ],
        "total_due": total_due,
        "spending_money_left": remaining,
        "vibe": vibe
    }


@app.get("/api/bills")
def list_bills(include_paid: bool = False, db: Session = Depends(get_db)):
    """List all bills, optionally including paid ones."""
    query = db.query(Bill).filter(Bill.active == True)
    if not include_paid:
        query = query.filter(Bill.paid == False)
    bills = query.order_by(Bill.due_date).all()
    return [
        {
            "id": b.id,
            "name": b.name,
            "amount": b.amount,
            "recurrence": b.recurrence,
            "recurrence_day": b.recurrence_day,
            "due_date": b.due_date.isoformat(),
            "is_payday": b.is_payday,
            "active": b.active,
            "paid": b.paid
        }
        for b in bills
    ]


@app.post("/api/bills")
def create_bill(bill: BillCreate, db: Session = Depends(get_db)):
    """Create a new bill."""
    # If this is a payday, unset any existing payday
    if bill.is_payday:
        db.query(Bill).filter(Bill.is_payday == True).update({"is_payday": False})

    db_bill = Bill(
        name=bill.name,
        amount=bill.amount,
        recurrence=bill.recurrence,
        recurrence_day=bill.recurrence_day or bill.due_date.day,
        due_date=bill.due_date,
        is_payday=bill.is_payday
    )
    db.add(db_bill)
    db.commit()
    db.refresh(db_bill)
    return {"id": db_bill.id, "message": "Bill created!"}


@app.put("/api/bills/{bill_id}")
def update_bill(bill_id: int, bill: BillUpdate, db: Session = Depends(get_db)):
    """Update a bill."""
    db_bill = db.query(Bill).filter(Bill.id == bill_id).first()
    if not db_bill:
        raise HTTPException(status_code=404, detail="Bill not found")

    # If setting this as payday, unset others
    if bill.is_payday:
        db.query(Bill).filter(Bill.is_payday == True, Bill.id != bill_id).update({"is_payday": False})

    for field, value in bill.model_dump(exclude_unset=True).items():
        setattr(db_bill, field, value)

    db.commit()
    return {"message": "Bill updated!"}


@app.delete("/api/bills/{bill_id}")
def delete_bill(bill_id: int, db: Session = Depends(get_db)):
    """Delete (deactivate) a bill."""
    db_bill = db.query(Bill).filter(Bill.id == bill_id).first()
    if not db_bill:
        raise HTTPException(status_code=404, detail="Bill not found")

    db_bill.active = False
    db.commit()
    return {"message": "Bill deleted!"}


@app.post("/api/bills/{bill_id}/pay")
def mark_bill_paid(bill_id: int, db: Session = Depends(get_db)):
    """Mark a bill as paid. For recurring bills, creates the next occurrence."""
    db_bill = db.query(Bill).filter(Bill.id == bill_id).first()
    if not db_bill:
        raise HTTPException(status_code=404, detail="Bill not found")

    message = random.choice(PAID_MESSAGES)

    if db_bill.recurrence == Recurrence.ONE_TIME.value:
        # One-time bills just get marked as paid
        db_bill.paid = True
        db.commit()
        return {"message": message, "regenerated": False}

    # For recurring bills: create next occurrence, mark current as paid
    next_due = get_next_due_date(db_bill.due_date, db_bill.recurrence, db_bill.recurrence_day)

    if next_due:
        new_bill = Bill(
            name=db_bill.name,
            amount=db_bill.amount,
            recurrence=db_bill.recurrence,
            recurrence_day=db_bill.recurrence_day,
            due_date=next_due,
            is_payday=db_bill.is_payday
        )
        db.add(new_bill)

    db_bill.paid = True
    db_bill.is_payday = False  # Transfer payday status to new bill
    db.commit()

    return {
        "message": message,
        "regenerated": True,
        "next_due": next_due.isoformat() if next_due else None
    }


@app.post("/api/balance")
def update_balance(balance: BalanceUpdate, db: Session = Depends(get_db)):
    """Update the checking balance."""
    account = get_or_create_account(db)
    account.checking_balance = balance.checking_balance
    account.last_updated = datetime.now()
    db.commit()
    return {"message": "Balance updated!", "checking_balance": account.checking_balance}


@app.get("/api/balance")
def get_balance(db: Session = Depends(get_db)):
    """Get current balance."""
    account = get_or_create_account(db)
    return {
        "checking_balance": account.checking_balance,
        "last_updated": account.last_updated.isoformat() if account.last_updated else None
    }


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
