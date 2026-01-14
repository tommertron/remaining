from sqlalchemy import Column, Integer, String, Float, Boolean, Date, DateTime, Enum
from sqlalchemy.sql import func
from database import Base
import enum


class Recurrence(str, enum.Enum):
    MONTHLY = "monthly"
    BIWEEKLY = "biweekly"
    WEEKLY = "weekly"
    ONE_TIME = "one_time"


class Bill(Base):
    __tablename__ = "bills"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, nullable=False)
    amount = Column(Float, nullable=False)
    recurrence = Column(String, default=Recurrence.MONTHLY.value)
    recurrence_day = Column(Integer, nullable=True)  # day of month (1-31) or day of week (0-6 for weekly)
    due_date = Column(Date, nullable=False)
    is_payday = Column(Boolean, default=False)
    active = Column(Boolean, default=True)
    paid = Column(Boolean, default=False)
    created_at = Column(DateTime, server_default=func.now())


class Account(Base):
    __tablename__ = "account"

    id = Column(Integer, primary_key=True, index=True)
    checking_balance = Column(Float, default=0.0)
    last_updated = Column(DateTime, server_default=func.now(), onupdate=func.now())
