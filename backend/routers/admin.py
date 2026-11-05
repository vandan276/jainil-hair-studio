from fastapi import APIRouter, HTTPException, Depends
from pydantic import BaseModel, EmailStr
from typing import Optional, List
import json

from ..db import supabase
from ..utils import (
    unpack_data, new_id, now_iso, get_current_user, require_admin, require_employee, hash_password, verify_password,
    get_user_leaves, set_user_leaves, get_all_leave_requests, get_leave_request_by_id,
    insert_leave_request, update_leave_request_status,
    get_attendance_records, insert_attendance_record, update_attendance_record,
    cache_get, cache_set, cache_bust
)

router = APIRouter(tags=["admin"])

class RegisterIn(BaseModel):
    model_config = {"extra": "allow"}
    name: str
    email: EmailStr
    password: str
    phone: Optional[str] = None
    role: Optional[str] = None
    branch: Optional[str] = None
    section: Optional[str] = None
    base_salary: Optional[float] = None
    commission_rate: Optional[float] = None
    service_commission_inr: Optional[float] = None
    product_commission_rate: Optional[float] = None
    product_commission_inr: Optional[float] = None
    package_commission_rate: Optional[float] = None
    package_commission_inr: Optional[float] = None
    member_commission_rate: Optional[float] = None
    member_commission_inr: Optional[float] = None
    wigfitting_commission_rate: Optional[float] = None
    wigfitting_commission_inr: Optional[float] = None
    working_hours_from: Optional[str] = None
    working_hours_to: Optional[str] = None
    gender: Optional[str] = None
    monthly_target: Optional[float] = None
    sales_staff_type: Optional[str] = None
    service_provider_type: Optional[str] = None
    custom_commission_enabled: Optional[bool] = None
    commission_slabs: Optional[list] = None
    commission_type: Optional[str] = None
    phone_numbers: Optional[list] = None

class EmployeeUpdate(BaseModel):
    model_config = {"extra": "allow"}
    name: Optional[str] = None
    email: Optional[EmailStr] = None
    password: Optional[str] = None
    phone: Optional[str] = None
    role: Optional[str] = None
    branch: Optional[str] = None
    section: Optional[str] = None
    is_active: Optional[bool] = None
    base_salary: Optional[float] = None
    commission_rate: Optional[float] = None
    service_commission_inr: Optional[float] = None
    product_commission_rate: Optional[float] = None
    product_commission_inr: Optional[float] = None
    package_commission_rate: Optional[float] = None
    package_commission_inr: Optional[float] = None
    member_commission_rate: Optional[float] = None
    member_commission_inr: Optional[float] = None
    wigfitting_commission_rate: Optional[float] = None
    wigfitting_commission_inr: Optional[float] = None
    working_hours_from: Optional[str] = None
    working_hours_to: Optional[str] = None
    gender: Optional[str] = None
    monthly_target: Optional[float] = None
    sales_staff_type: Optional[str] = None
    service_provider_type: Optional[str] = None
    custom_commission_enabled: Optional[bool] = None
    commission_slabs: Optional[list] = None
    commission_type: Optional[str] = None
    phone_numbers: Optional[list] = None

@router.get("/admin/employees")
def list_employees(user: dict = Depends(require_employee)):
    cached = cache_get("employees_list")
    if cached is not None:
        return [dict(e) for e in cached]

    res = supabase.table("users").select("*").execute()
    employees = res.data or []
    
    # Fetch all employee metadata from settings
    meta_res = supabase.table("settings").select("*").like("id", "emp_meta_%").execute()
    meta_map = {}
    for m in (meta_res.data or []):
        mid = str(m.get("id", "")).replace("emp_meta_", "").strip()
        mdata = m.get("data")
        if isinstance(mdata, str):
            try:
                mdata = json.loads(mdata)
            except Exception:
                mdata = {}
        if isinstance(mdata, dict):
            meta_map[mid] = mdata
    
    for emp in employees:
        emp.pop("password_hash", None)
        emp_id = str(emp.get("id", "")).strip()
        # Merge metadata
        if emp_id in meta_map:
            emp.update(meta_map[emp_id])
            
    cache_set("employees_list", employees, ttl=60)
    return [dict(e) for e in employees]

@router.post("/admin/employees")
def create_employee(data: RegisterIn, user: dict = Depends(require_admin)):
    email = data.email.lower().strip()
    res = supabase.table("users").select("id").eq("email", email).execute()
    if res.data:
        raise HTTPException(400, "Email already exists")
        
    uid = new_id()
    user_doc = {
        "id": uid,
        "name": data.name,
        "email": email,
        "password_hash": hash_password(data.password),
        "phone": data.phone or "",
        "role": data.role or "sales",
        "created_at": now_iso()
    }
    
    supabase.table("users").insert(user_doc).execute()
    
    # Extract metadata fields
    meta_fields = {}
    allowed_cols = ["name", "email", "password_hash", "phone", "role"]
    for key, value in data.model_dump(exclude_unset=True).items():
        if key not in allowed_cols and key != "password":
            meta_fields[key] = value
            
    if meta_fields:
        clean_uid = str(uid).strip()
        supabase.table("settings").insert({"id": f"emp_meta_{clean_uid}", "data": meta_fields, "updated_at": now_iso()}).execute()
        
    user_doc.pop("password_hash", None)
    user_doc.update(meta_fields)
    cache_bust("employees_list")
    return user_doc

@router.patch("/admin/employees/{uid}")
def update_employee(uid: str, data: EmployeeUpdate, user: dict = Depends(require_admin)):
    clean_uid = str(uid).strip()
    res = supabase.table("users").select("id").eq("id", clean_uid).execute()
    if not res.data:
        res = supabase.table("users").select("id").eq("id", uid).execute()
        if not res.data:
            raise HTTPException(404, "Employee not found")
        clean_uid = str(res.data[0]["id"]).strip()
        
    update_data = {"updated_at": now_iso()}
    meta_fields = {}
    allowed_cols = ["name", "email", "phone", "role", "password_hash"]
    
    dumped_data = data.model_dump(exclude_unset=True)
    if "password" in dumped_data:
        update_data["password_hash"] = hash_password(dumped_data.pop("password"))
        
    for key, value in dumped_data.items():
        if key in allowed_cols:
            update_data[key] = value
        else:
            meta_fields[key] = value
            
    if len(update_data) > 1:
        supabase.table("users").update(update_data).eq("id", clean_uid).execute()
        
    if meta_fields:
        # Check if meta doc exists
        meta_res = supabase.table("settings").select("id,data").eq("id", f"emp_meta_{clean_uid}").execute()
        if meta_res.data:
            existing_meta = meta_res.data[0].get("data")
            if isinstance(existing_meta, str):
                try:
                    existing_meta = json.loads(existing_meta)
                except Exception:
                    existing_meta = {}
            elif not isinstance(existing_meta, dict):
                existing_meta = {}
            existing_meta.update(meta_fields)
            supabase.table("settings").update({"data": existing_meta, "updated_at": now_iso()}).eq("id", f"emp_meta_{clean_uid}").execute()
        else:
            supabase.table("settings").insert({"id": f"emp_meta_{clean_uid}", "data": meta_fields, "updated_at": now_iso()}).execute()
            
    cache_bust("employees_list")
    cache_bust(f"user_auth_{clean_uid}")
    return {"ok": True}

class AdminLeaveRequestIn(BaseModel):
    employee_id: str
    date: str

@router.get("/admin/leaves")
def admin_list_leaves(admin: dict = Depends(require_admin)):
    try:
        requests = get_all_leave_requests()
        is_super = admin.get("role") == "super_admin"
        branch = (admin.get("branch") or "").strip().lower()
        if not is_super and branch:
            requests = [
                r for r in requests
                if not r.get("branch") or (r.get("branch") or "").strip().lower() == branch
            ]
        return requests
    except Exception as e:
        print(f"Error in admin_list_leaves: {e}")
        return []

@router.post("/admin/leaves/request")
def admin_create_leave_request(body: AdminLeaveRequestIn, admin: dict = Depends(require_admin)):
    emp_res = supabase.table("users").select("id,name,branch").eq("id", body.employee_id).execute()
    emp = emp_res.data[0] if emp_res.data else {}
    emp_name = emp.get("name") or "Employee"
    emp_branch = emp.get("branch") or admin.get("branch") or "Baroda"
    
    is_super = admin.get("role") == "super_admin"
    status = "approved" if is_super else "branch_approved"
    
    req_doc = {
        "id": new_id(),
        "user_id": str(body.employee_id),
        "user_name": emp_name,
        "branch": emp_branch,
        "date": body.date,
        "status": status,
        "created_at": now_iso(),
        "updated_at": now_iso()
    }
    insert_leave_request(req_doc)
    if status == "approved":
        curr = get_user_leaves(str(body.employee_id))
        if body.date not in curr:
            curr.append(body.date)
            set_user_leaves(str(body.employee_id), curr)
    return {"ok": True, "request": req_doc}

@router.post("/admin/leaves/{rid}/approve")
def admin_approve_leave(rid: str, admin: dict = Depends(require_admin)):
    req = get_leave_request_by_id(rid)
    if not req:
        raise HTTPException(404, "Leave request not found")
        
    is_super = admin.get("role") == "super_admin"
    new_status = "approved" if is_super else "branch_approved"
    update_leave_request_status(rid, new_status)
    
    if new_status == "approved":
        uid = str(req.get("user_id") or "")
        date_str = req.get("date")
        if uid and date_str:
            curr = get_user_leaves(uid)
            if date_str not in curr:
                curr.append(date_str)
                set_user_leaves(uid, curr)
    return {"ok": True, "status": new_status}

@router.post("/admin/leaves/{rid}/reject")
def admin_reject_leave(rid: str, admin: dict = Depends(require_admin)):
    req = get_leave_request_by_id(rid)
    if not req:
        raise HTTPException(404, "Leave request not found")
        
    update_leave_request_status(rid, "rejected")
    uid = str(req.get("user_id") or "")
    date_str = req.get("date")
    if uid and date_str:
        curr = get_user_leaves(uid)
        if date_str in curr:
            curr = [d for d in curr if d != date_str]
            set_user_leaves(uid, curr)
    return {"ok": True, "status": "rejected"}

@router.get("/admin/appointments")
def admin_appointments(_: dict = Depends(require_admin)):
    try:
        return supabase.table("appointments").select("*").execute().data
    except:
        return []

@router.get("/admin/product-categories")
def admin_product_categories(_: dict = Depends(require_admin)):
    try:
        return unpack_data(supabase.table("product_categories").select("*").execute().data)
    except:
        return []

@router.get("/admin/users")
def admin_users(_: dict = Depends(require_admin)):
    try:
        return supabase.table("users").select("*").execute().data
    except:
        return []

@router.get("/admin/coupons")
def admin_coupons(_: dict = Depends(require_admin)):
    try:
        return supabase.table("coupons").select("*").execute().data
    except:
        return []

@router.get("/admin/attendance")
def admin_attendance(_: dict = Depends(require_admin)):
    try:
        return get_attendance_records()
    except Exception as e:
        print(f"Error in admin_attendance: {e}")
        return []


@router.patch("/admin/leaves/{rid}/status")
def admin_update_leave_status(rid: str, data: dict, user: dict = Depends(require_admin)):
    status = data.get("status")
    if status not in ["approved", "rejected", "branch_approved", "super_approved", "pending"]:
        raise HTTPException(400, "Invalid status")
        
    req = get_leave_request_by_id(rid)
    if not req:
        raise HTTPException(404, "Leave request not found")
        
    update_leave_request_status(rid, status)
    uid = str(req.get("user_id") or "")
    date_str = req.get("date")
    if uid and date_str:
        if status == "approved":
            curr = get_user_leaves(uid)
            if date_str not in curr:
                curr.append(date_str)
                set_user_leaves(uid, curr)
        elif status in ["rejected", "pending"]:
            curr = get_user_leaves(uid)
            if date_str in curr:
                curr = [d for d in curr if d != date_str]
                set_user_leaves(uid, curr)
                
    return {"ok": True, "status": status}

@router.get("/admin/clients/segmentation")
def get_clients_segmentation(user: dict = Depends(require_employee)):
    cached = cache_get("clients_segmentation")
    if cached is not None:
        return cached

    # 1. Fetch all orders to map by phone
    orders_res = supabase.table("orders").select("phone,created_at").execute()
    phone_to_orders = {}
    for od in (orders_res.data or []):
        phone = od.get("phone") or ""
        if phone:
            phone_clean = "".join(filter(str.isdigit, phone))
            if len(phone_clean) >= 10:
                phone_key = phone_clean[-10:]
                phone_to_orders.setdefault(phone_key, []).append(od)

    # 2. Fetch all leads (clients/customers)
    leads_res = supabase.table("leads").select("id,name,phone,grade,status,branch,assigned_to,created_at").execute()

    segments = {
        "all": [],
        "clients": [],
        "active": [],
        "lapse": [],
        "dormant": [],
        "churn": [],
        "one_time": []
    }

    import datetime
    today_date = datetime.datetime.now(datetime.timezone.utc)

    for ld in (leads_res.data or []):
        phone = ld.get("phone") or ""
        phone_clean = "".join(filter(str.isdigit, phone))
        phone_key = phone_clean[-10:] if len(phone_clean) >= 10 else None

        orders = phone_to_orders.get(phone_key, []) if phone_key else []
        
        # Sort orders by date descending
        orders.sort(key=lambda x: x.get("created_at") or "", reverse=True)
        
        client_data = {
            "id": ld.get("id"),
            "name": ld.get("name"),
            "phone": ld.get("phone"),
            "grade": ld.get("grade"),
            "status": ld.get("status"),
            "branch": ld.get("branch"),
            "visits": len(orders),
            "last_visit": orders[0].get("created_at") if orders else None
        }

        segments["all"].append(client_data)
        
        if len(orders) > 0:
            segments["clients"].append(client_data)
            
            if len(orders) == 1:
                segments["one_time"].append(client_data)
            
            last_visit_str = orders[0].get("created_at")
            if last_visit_str:
                try:
                    last_visit_dt = datetime.datetime.fromisoformat(last_visit_str.replace('Z', '+00:00'))
                    days_since = (today_date - last_visit_dt).days
                    
                    if days_since <= 60:
                        segments["active"].append(client_data)
                    elif days_since <= 120:
                        segments["lapse"].append(client_data)
                    elif days_since <= 180:
                        segments["dormant"].append(client_data)
                    else:
                        segments["churn"].append(client_data)
                except Exception:
                    pass

    cache_set("clients_segmentation", segments, ttl=60)
    return segments

@router.get("/admin/branches")
def admin_branches(_: dict = Depends(require_admin)):
    try:
        res = supabase.table("branches").select("*").execute()
        return unpack_data(res.data)
    except Exception as e:
        print("Error fetching branches:", e)
        return []

@router.post("/admin/branches")
def create_branch(data: dict, user: dict = Depends(require_admin)):
    name = data.get("name")
    if not name:
        raise HTTPException(400, "Branch name is required")
    doc = {
        "id": new_id(),
        "name": name,
        "data": data,
        "created_at": now_iso()
    }
    supabase.table("branches").insert(doc).execute()
    return doc

@router.get("/admin/permissions")
def admin_permissions(_: dict = Depends(require_admin)):
    cached = cache_get("admin_permissions")
    if cached is not None:
        return cached
    try:
        res = supabase.table("settings").select("data").eq("id", "admin_permissions").execute()
        if res.data:
            val = res.data[0].get("data")
            cache_set("admin_permissions", val, ttl=120)
            return val
        default_val = {"allowed_tabs": "__ALL__"}
        cache_set("admin_permissions", default_val, ttl=120)
        return default_val
    except Exception as e:
        print("Error fetching permissions:", e)
        return {"allowed_tabs": "__ALL__"}

@router.post("/admin/permissions")
def set_admin_permissions(data: dict, user: dict = Depends(require_admin)):
    try:
        # Check if row exists
        res = supabase.table("settings").select("id").eq("id", "admin_permissions").execute()
        if res.data:
            supabase.table("settings").update({"data": data}).eq("id", "admin_permissions").execute()
        else:
            supabase.table("settings").insert({"id": "admin_permissions", "data": data}).execute()
        cache_set("admin_permissions", data, ttl=120)
        return {"ok": True}
    except Exception as e:
        cache_bust("admin_permissions")
        print("Error setting permissions:", e)
        raise HTTPException(500, "Internal Server Error")
from datetime import datetime
import pytz

class KioskAttendanceIn(BaseModel):
    user_id: str
    is_checkout: bool
    photo_base64: str
    latitude: Optional[float] = 0.0
    longitude: Optional[float] = 0.0

@router.post("/admin/attendance/kiosk")
def kiosk_attendance(data: KioskAttendanceIn, user: dict = Depends(require_admin)):
    IST = pytz.timezone('Asia/Kolkata')
    now = datetime.now(IST)
    today = now.strftime("%Y-%m-%d")
    time_str = now.strftime("%H:%M")
    
    emp_res = supabase.table("users").select("*").eq("id", data.user_id).execute()
    if not emp_res.data:
        raise HTTPException(400, "Employee not found")
    emp = emp_res.data[0]
    
    # Check limit logic
    is_late = False
    role = emp.get("role", "")
    hour = now.hour
    minute = now.minute
    
    if not data.is_checkout:
        if role == "sales":
            # 10:30 AM limit
            if hour > 10 or (hour == 10 and minute > 30):
                is_late = True
        else:
            # 9:30 AM limit (Service and others)
            if hour > 9 or (hour == 9 and minute > 30):
                is_late = True

    # Find existing attendance
    existing_records = get_attendance_records(user_id=data.user_id, date_str=today)
    
    if data.is_checkout:
        if not existing_records:
            raise HTTPException(400, "Cannot checkout without check-in")
        record = existing_records[0]
        update_fields = {
            "checkout_time": time_str,
            "checkout_photo": data.photo_base64
        }
        update_attendance_record(record["id"], update_fields)
        return {"ok": True, "message": "Checkout recorded"}
    else:
        if existing_records:
            raise HTTPException(400, "Already checked in today")
            
        aid = new_id()
        att_data = {
            "id": aid,
            "user_id": data.user_id,
            "user_name": emp.get("name"),
            "role": emp.get("role") or "staff",
            "branch": emp.get("branch") or "Baroda",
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
        insert_attendance_record(att_data)
        
        msg = "Check-in successful!"
        if is_late:
            msg += " (Marked Late)"
        return {"ok": True, "message": msg}
import csv
from fastapi.responses import StreamingResponse
import io

@router.get("/admin/export/clients")
def export_clients(user: dict = Depends(require_admin)):
    try:
        # Fetch data
        leads = supabase.table("leads").select("*").execute().data or []
        consultations = supabase.table("consultations").select("*").execute().data or []
        
        # Build consultation lookup by phone (since lead might be linked by phone or id)
        cons_lookup = {}
        for c in consultations:
            cdata = c.get("data", {})
            phone = cdata.get("phone")
            if phone:
                # Store a dict instead of just string
                cons_lookup[phone] = {
                    "consulted_by": cdata.get("consulted_by", ""),
                    "date": cdata.get("date", "") or c.get("created_at", "")[:10]
                }

        export_data = []
        for lead in leads:
            phone = lead.get("phone", "")
            data = lead.get("data", {})
            
            # Combine purchased items and total revenue
            payments = data.get("payments", [])
            purchased_items = []
            total_spent = 0.0
            
            for p in payments:
                amt = float(p.get("amount") or 0)
                total_spent += amt
                items = p.get("items", [])
                for item in items:
                    name = item.get("name")
                    if name:
                        purchased_items.append(name)
                        
            export_data.append({
                "Client Name": lead.get("name", ""),
                "Phone": phone,
                "Branch": lead.get("branch", ""),
                "Status": lead.get("status", ""),
                "Consulted By": cons_lookup.get(phone, {}).get("consulted_by", ""),
                "Total Spent (₹)": total_spent,
                "Purchased Items": ", ".join(purchased_items),
                "Last Visited Date": cons_lookup.get(phone, {}).get("date", "") or data.get("visited_date") or "",
                "Created At": str(lead.get("created_at", ""))[:10]
            })

        # Create CSV in memory
        stream = io.StringIO()
        if export_data:
            writer = csv.DictWriter(stream, fieldnames=export_data[0].keys())
            writer.writeheader()
            writer.writerows(export_data)
        
        stream.seek(0)
        
        return StreamingResponse(
            iter([stream.getvalue()]),
            media_type="text/csv",
            headers={"Content-Disposition": "attachment; filename=clients_data.csv"}
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


def is_super_admin_user(user: dict) -> bool:
    if not user:
        return False
    role = str(user.get("role") or "").lower().strip()
    email = str(user.get("email") or "").lower().strip()
    if role == "super_admin" or user.get("is_super_admin") is True:
        return True
    if email in ["superadmin@jainil.com", "superadmin@jainilhairsaloon.com"] or email.startswith("superadmin@"):
        return True
    return False


class ChangeSuperadminPasswordIn(BaseModel):
    current_password: Optional[str] = None
    new_password: str
    confirm_password: Optional[str] = None
    target_email: Optional[str] = None


@router.post("/admin/change-superadmin-password")
def change_superadmin_password(data: ChangeSuperadminPasswordIn, current_user: dict = Depends(require_admin)):
    if not is_super_admin_user(current_user):
        raise HTTPException(status_code=403, detail="Access denied: Only Super Admin can change the Super Admin password.")

    new_pwd = (data.new_password or "").strip()
    if len(new_pwd) < 6:
        raise HTTPException(status_code=400, detail="New password must be at least 6 characters long.")

    if data.confirm_password is not None and data.confirm_password.strip() != new_pwd:
        raise HTTPException(status_code=400, detail="New password and confirm password do not match.")

    caller_email = str(current_user.get("email") or "").lower().strip()
    target_email = data.target_email.lower().strip() if data.target_email else caller_email

    # Find the target user in supabase users table
    res = supabase.table("users").select("id, email, password_hash, role").eq("email", target_email).limit(1).execute()
    if not res.data:
        caller_id = str(current_user.get("id") or "").strip()
        res = supabase.table("users").select("id, email, password_hash, role").eq("id", caller_id).limit(1).execute()
        if not res.data:
            raise HTTPException(status_code=404, detail=f"Super Admin account '{target_email}' not found.")

    target_user = res.data[0]
    target_uid = str(target_user["id"]).strip()
    current_hash = target_user.get("password_hash")

    # If modifying own account and current_hash exists, verify current password
    if target_email == caller_email and current_hash:
        if not data.current_password:
            raise HTTPException(status_code=400, detail="Current password is required to update your password.")
        if not verify_password(data.current_password, current_hash):
            raise HTTPException(status_code=400, detail="Current password is incorrect.")
    elif data.current_password and current_hash:
        if not verify_password(data.current_password, current_hash):
            raise HTTPException(status_code=400, detail="Current password is incorrect.")

    # Prevent identical password
    if current_hash and verify_password(new_pwd, current_hash):
        raise HTTPException(status_code=400, detail="New password must be different from the current password.")

    new_hash = hash_password(new_pwd)
    supabase.table("users").update({
        "password_hash": new_hash,
        "updated_at": now_iso()
    }).eq("id", target_uid).execute()

    cache_bust(f"user_auth_{target_uid}")
    cache_bust("employees_list")
    return {"ok": True, "message": "Super Admin password updated successfully."}

