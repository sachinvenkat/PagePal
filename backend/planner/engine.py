from __future__ import annotations

from dataclasses import dataclass
from datetime import date, timedelta
from math import ceil
from typing import Literal, Sequence


GoalMode = Literal["minutes_per_day", "units_per_day", "finish_by"]


@dataclass(frozen=True)
class ReadingSession:
    units_read: float
    active_minutes: float
    occurred_on: date


@dataclass(frozen=True)
class ReadingGoal:
    mode: GoalMode
    study_days: tuple[int, ...]
    minutes_per_day: float | None = None
    units_per_day: float | None = None
    target_date: date | None = None


def _recent_units_per_minute(
    sessions: Sequence[ReadingSession],
    lookback: int = 7,
) -> float | None:
    valid = [
        session
        for session in sessions
        if session.units_read > 0 and session.active_minutes > 0
    ]
    recent = sorted(valid, key=lambda session: session.occurred_on)[-lookback:]
    if not recent:
        return None

    weighted_rate = 0.0
    total_weight = 0
    for weight, session in enumerate(recent, start=1):
        weighted_rate += (session.units_read / session.active_minutes) * weight
        total_weight += weight
    return weighted_rate / total_weight


def _study_days_between(start: date, end: date, weekdays: set[int]) -> int:
    days = 0
    current = start
    while current <= end:
        if current.weekday() in weekdays:
            days += 1
        current += timedelta(days=1)
    return days


def _date_after_study_days(start: date, count: int, weekdays: set[int]) -> date:
    if count <= 0:
        return start

    current = start
    elapsed = 0
    while elapsed < count:
        if current.weekday() in weekdays:
            elapsed += 1
        if elapsed < count:
            current += timedelta(days=1)
    return current


def forecast_completion(
    *,
    total_units: float,
    completed_units: float,
    sessions: Sequence[ReadingSession],
    goal: ReadingGoal,
    today: date,
) -> dict[str, object]:
    if total_units <= 0:
        raise ValueError("total_units must be greater than zero.")
    if completed_units < 0 or completed_units > total_units:
        raise ValueError("completed_units must be between zero and total_units.")
    if any(
        session.units_read < 0
        or session.active_minutes < 0
        or session.occurred_on > today
        for session in sessions
    ):
        raise ValueError("Sessions must be non-negative and cannot be in the future.")
    if not goal.study_days or any(day < 0 or day > 6 for day in goal.study_days):
        raise ValueError("study_days must contain weekdays from 0 to 6.")
    if len(goal.study_days) != len(set(goal.study_days)):
        raise ValueError("study_days must not contain duplicates.")

    remaining = total_units - completed_units
    weekdays = set(goal.study_days)
    rate = _recent_units_per_minute(sessions)
    estimate: date | None = None
    daily_units: float | None = None
    required_minutes: float | None = None
    available_days: int | None = None
    can_meet_target: bool | None = None

    if remaining == 0:
        estimate = today
        daily_units = 0
    elif goal.mode == "units_per_day":
        if not goal.units_per_day or goal.units_per_day <= 0:
            raise ValueError("units_per_day must be positive for this goal.")
        daily_units = goal.units_per_day
        study_days_needed = ceil(remaining / daily_units)
        estimate = _date_after_study_days(today, study_days_needed, weekdays)
        if rate:
            required_minutes = daily_units / rate
    elif goal.mode == "minutes_per_day":
        if not goal.minutes_per_day or goal.minutes_per_day <= 0:
            raise ValueError("minutes_per_day must be positive for this goal.")
        if rate:
            daily_units = rate * goal.minutes_per_day
            study_days_needed = ceil(remaining / daily_units)
            estimate = _date_after_study_days(today, study_days_needed, weekdays)
    elif goal.mode == "finish_by":
        if goal.target_date is None or goal.target_date < today:
            raise ValueError("target_date must be today or in the future.")
        if goal.minutes_per_day is None or goal.minutes_per_day <= 0:
            raise ValueError("minutes_per_day must be positive for a finish-by goal.")
        available_days = _study_days_between(today, goal.target_date, weekdays)
        if available_days == 0:
            raise ValueError("No selected study days fall before the target date.")
        daily_units = remaining / available_days
        estimate = goal.target_date
        if rate:
            required_minutes = daily_units / rate
            can_meet_target = required_minutes <= goal.minutes_per_day
    else:
        raise ValueError("Unsupported goal mode.")

    return {
        "remaining_units": remaining,
        "units_per_active_minute": round(rate, 4) if rate else None,
        "estimated_units_per_study_day": round(daily_units, 2) if daily_units is not None else None,
        "required_minutes_per_study_day": round(required_minutes, 1) if required_minutes is not None else None,
        "available_study_days": available_days,
        "estimated_completion_date": estimate.isoformat() if estimate else None,
        "can_meet_target": can_meet_target,
        "needs_reading_history": remaining > 0 and rate is None and goal.mode != "units_per_day",
    }
