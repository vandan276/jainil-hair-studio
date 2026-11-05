from fastapi import APIRouter, HTTPException, Depends
from pydantic import BaseModel
from typing import Optional
from datetime import datetime
import pytz

from ..utils import (
    new_id, now_iso, get_current_user, require_employee,
    get_attendance_records, insert_attendance_record, update_attendance_record
)

router = APIRouter(tags=["attendance"])

class AttendanceVerifyIn(BaseModel):
    photo_base64: str
    latitude: Optional[float] = None
    longitude: Optional[float] = None


def get_kolkata_now():
    tz = pytz.timezone("Asia/Kolkata")
    return datetime.now(tz)


@router.get("/attendance/today")
def get_today_attendance(user: dict = Depends(require_employee)):
    now = get_kolkata_now()
    today = now.strftime("%Y-%m-%d")
    uid = str(user.get("id", "")).strip()

    records = get_attendance_records(user_id=uid, date_str=today)
    if records:
        record = records[0]
        return {
            "verified": True,
            "shift_completed": bool(record.get("checkout_time")),
            "check_in_time": record.get("time"),
            "check_out_time": record.get("checkout_time"),
            "recess_start_time": record.get("recess_start_time"),
            "recess_end_time": record.get("recess_end_time"),
            "attendance": record
        }
    return {
        "verified": False,
        "shift_completed": False,
        "check_in_time": None,
        "check_out_time": None,
        "recess_start_time": None,
        "recess_end_time": None
    }


@router.post("/attendance/verify")
def verify_attendance(data: AttendanceVerifyIn, user: dict = Depends(require_employee)):
    now = get_kolkata_now()
    today = now.strftime("%Y-%m-%d")
    time_str = now.strftime("%H:%M:%S")
    uid = str(user.get("id", "")).strip()

    records = get_attendance_records(user_id=uid, date_str=today)
    if records:
        return {"ok": True, "message": "Already verified", "attendance": records[0]}

    # Check late arrival rules
    is_late = False
    role = (user.get("role") or "").lower()
    hour = now.hour
    minute = now.minute

    if role == "sales":
        # 10:30 AM limit
        if hour > 10 or (hour == 10 and minute > 30):
            is_late = True
    else:
        # 9:30 AM limit for service and other staff
        if hour > 9 or (hour == 9 and minute > 30):
            is_late = True

    aid = new_id()
    doc = {
        "id": aid,
        "user_id": uid,
        "user_name": user.get("name") or "Employee",
        "role": user.get("role") or "staff",
        "branch": user.get("branch") or "Baroda",
        "date": today,
        "time": time_str,
        "status": "present",
        "is_late": is_late,
        "checkin_photo": data.photo_base64,
        "latitude": data.latitude,
        "longitude": data.longitude,
        "created_at": now_iso(),
        "updated_at": now_iso()
    }
    insert_attendance_record(doc)

    msg = "Attendance verified successfully!"
    if is_late:
        msg += " (Marked Late)"

    return {"ok": True, "message": msg, "attendance": doc}


@router.post("/attendance/checkout")
def verify_checkout(data: AttendanceVerifyIn, user: dict = Depends(require_employee)):
    now = get_kolkata_now()
    today = now.strftime("%Y-%m-%d")
    time_str = now.strftime("%H:%M:%S")
    uid = str(user.get("id", "")).strip()

    records = get_attendance_records(user_id=uid, date_str=today)
    if not records:
        raise HTTPException(400, "No attendance record found for today. Please check-in first.")

    record = records[0]
    if record.get("checkout_time"):
        return {"ok": True, "message": "Already checked out", "attendance": record}

    update_fields = {
        "checkout_time": time_str,
        "checkout_photo": data.photo_base64,
        "checkout_latitude": data.latitude,
        "checkout_longitude": data.longitude,
        "checkout_created_at": now_iso()
    }
    updated = update_attendance_record(record["id"], update_fields)
    return {"ok": True, "message": "Checkout verified successfully!", "attendance": updated or {**record, **update_fields}}


@router.post("/attendance/recess/start")
def start_recess(user: dict = Depends(require_employee)):
    now = get_kolkata_now()
    today = now.strftime("%Y-%m-%d")
    time_str = now.strftime("%H:%M:%S")
    uid = str(user.get("id", "")).strip()

    records = get_attendance_records(user_id=uid, date_str=today)
    if not records:
        raise HTTPException(400, "Must be checked in to start recess")

    record = records[0]
    if record.get("recess_start_time") and not record.get("recess_end_time"):
        return {"ok": True, "message": "Recess already in progress", "recess_start_time": record.get("recess_start_time")}

    update_fields = {
        "recess_start_time": time_str,
        "recess_end_time": None
    }
    update_attendance_record(record["id"], update_fields)
    return {"ok": True, "message": "Recess started", "recess_start_time": time_str}


@router.post("/attendance/recess/end")
def end_recess(user: dict = Depends(require_employee)):
    now = get_kolkata_now()
    today = now.strftime("%Y-%m-%d")
    time_str = now.strftime("%H:%M:%S")
    uid = str(user.get("id", "")).strip()

    records = get_attendance_records(user_id=uid, date_str=today)
    if not records:
        raise HTTPException(400, "No attendance record found for today")

    record = records[0]
    start_time_str = record.get("recess_start_time")
    if not start_time_str:
        raise HTTPException(400, "Recess was not started")

    half_day_penalty = False
    try:
        start_dt = datetime.strptime(f"{today} {start_time_str}", "%Y-%m-%d %H:%M:%S")
        end_dt = datetime.strptime(f"{today} {time_str}", "%Y-%m-%d %H:%M:%S")
        duration_mins = (end_dt - start_dt).total_seconds() / 60
        if duration_mins > 35:
            half_day_penalty = True
    except Exception:
        pass

    update_fields = {
        "recess_end_time": time_str,
        "half_day_penalty": half_day_penalty
    }
    update_attendance_record(record["id"], update_fields)
    return {
        "ok": True,
        "message": "Recess ended",
        "half_day_penalty": half_day_penalty,
        "recess_end_time": time_str
    }
