from fastapi import APIRouter, HTTPException, Depends, Response
from pydantic import BaseModel, EmailStr
from typing import Optional, List
from datetime import datetime
import json

from ..db import supabase
from ..utils import (
    hash_password, verify_password, create_access_token, 
    new_id, now_iso, get_current_user,
    get_user_leaves, set_user_leaves, get_user_leave_requests,
    insert_leave_request, delete_leave_request,
    cache_set, cache_bust
)

router = APIRouter(tags=["auth"])

class RegisterIn(BaseModel):
    name: str
    email: EmailStr
    password: str
    phone: Optional[str] = None
    role: Optional[str] = None
    branch: Optional[str] = None
    section: Optional[str] = None

class LoginIn(BaseModel):
    email: EmailStr
    password: str

@router.post("/auth/register")
def register(data: RegisterIn, response: Response):
    email = data.email.lower()
    try:
        res = supabase.table("users").select("id").eq("email", email).limit(1).execute()
    except Exception as e:
        err_str = str(e)
        if "exceed_egress_quota" in err_str or "402" in err_str:
            raise HTTPException(503, "Database quota temporarily exceeded. Please upgrade plan or disable spend cap in Supabase.")
        raise HTTPException(503, "Database service temporarily unavailable.")

    if res.data:
        raise HTTPException(400, "Email already registered")
    
    uid = new_id()
    user_doc = {
        "id": uid,
        "name": data.name,
        "email": email,
        "password_hash": hash_password(data.password),
        "phone": data.phone or "",
        "role": "user",
        "created_at": now_iso(),
    }
    
    try:
        supabase.table("users").insert(user_doc).execute()
    except Exception as e:
        err_str = str(e)
        if "exceed_egress_quota" in err_str or "402" in err_str:
            raise HTTPException(503, "Database quota temporarily exceeded. Please upgrade plan or disable spend cap in Supabase.")
        raise HTTPException(503, "Database service temporarily unavailable.")

    token = create_access_token(uid, email, "user")
    
    response.set_cookie("access_token", token, httponly=True, samesite="lax", max_age=7 * 24 * 3600, path="/")
    user_doc.pop("password_hash", None)
    cache_set(f"user_auth_{uid}", dict(user_doc), ttl=60)
    return {**user_doc, "token": token}


@router.post("/auth/login")
def login(data: LoginIn, response: Response):
    email = data.email.lower()
    try:
        res = supabase.table("users").select("*").eq("email", email).limit(1).execute()
    except Exception as e:
        err_str = str(e)
        if "exceed_egress_quota" in err_str or "402" in err_str:
            raise HTTPException(503, "Database quota temporarily exceeded. Please upgrade plan or disable spend cap in Supabase.")
        raise HTTPException(503, "Database service temporarily unavailable.")

    if not res.data:
        raise HTTPException(401, "Invalid email or password")
        
    user = dict(res.data[0])
    if not verify_password(data.password, user["password_hash"]):
        raise HTTPException(401, "Invalid email or password")
        
    token = create_access_token(user["id"], email, user.get("role", "user"))
    response.set_cookie("access_token", token, httponly=True, samesite="lax", max_age=7 * 24 * 3600, path="/")
    
    user.pop("password_hash", None)

    # Attach employee metadata (branch, section, target, etc.) from settings if present
    user_id_clean = str(user.get("id", "")).strip()
    try:
        meta_res = supabase.table("settings").select("data").eq("id", f"emp_meta_{user_id_clean}").execute()
        if meta_res.data and meta_res.data[0].get("data") is not None:
            mdata = meta_res.data[0].get("data")
            if isinstance(mdata, str):
                try:
                    mdata = json.loads(mdata)
                except Exception:
                    mdata = {}
            if isinstance(mdata, dict):
                user.update(mdata)
    except Exception:
        pass

    if user.get("role"):
        user["role"] = str(user["role"]).lower().strip()

    if user_id_clean:
        cache_set(f"user_auth_{user_id_clean}", dict(user), ttl=60)

    return {**user, "token": token}


@router.post("/auth/logout")
async def logout(response: Response):
    response.delete_cookie("access_token", path="/")
    return {"ok": True}


@router.get("/auth/me")
async def me(user: dict = Depends(get_current_user)):
    return user

# ----- User Leaves -----

@router.get("/users/me/leaves")
def get_my_leaves(user: dict = Depends(get_current_user)):
    try:
        uid = str(user.get("id", ""))
        official_leaves = get_user_leaves(uid)
        requests = get_user_leave_requests(uid)
        return {"leaves": official_leaves, "requests": requests}
    except Exception as e:
        print(f"Error in get_my_leaves: {e}")
        return {"leaves": [], "requests": []}


@router.post("/users/me/leaves/request")
def request_my_leave(data: dict, user: dict = Depends(get_current_user)):
    date_str = data.get("date")
    if not date_str:
        raise HTTPException(400, "Date is required")
    try:
        datetime.strptime(date_str, "%Y-%m-%d")
    except ValueError:
        raise HTTPException(400, "Invalid date format. Expected YYYY-MM-DD")

    uid = str(user.get("id", ""))
    user_requests = get_user_leave_requests(uid)
    existing = [r for r in user_requests if r.get("date") == date_str and r.get("status") in ["pending", "branch_approved", "super_approved", "approved"]]
    official_leaves = get_user_leaves(uid)
    if existing or (date_str in official_leaves):
        raise HTTPException(400, "A leave request or approved leave already exists for this date")

    rid = new_id()
    request_doc = {
        "id": rid,
        "user_id": uid,
        "user_name": user.get("name") or "Employee",
        "branch": user.get("branch") or "Baroda",
        "date": date_str,
        "status": "pending",
        "created_at": now_iso()
    }

    insert_leave_request(request_doc)
    return {"ok": True, "request": request_doc}


@router.post("/users/me/leaves/cancel")
def cancel_my_leave(data: dict, user: dict = Depends(get_current_user)):
    date_str = data.get("date")
    if not date_str:
        raise HTTPException(400, "Date is required")

    uid = str(user.get("id", ""))
    delete_leave_request(uid, date_str)

    official_leaves = get_user_leaves(uid)
    if date_str in official_leaves:
        new_leaves = [d for d in official_leaves if d != date_str]
        set_user_leaves(uid, new_leaves)

    return {"ok": True}


class ChangePasswordIn(BaseModel):
    current_password: Optional[str] = None
    new_password: str
    confirm_password: Optional[str] = None


@router.post("/auth/change-password")
def change_user_password(data: ChangePasswordIn, current_user: dict = Depends(get_current_user)):
    user_id = str(current_user.get("id") or "").strip()
    res = supabase.table("users").select("id, password_hash").eq("id", user_id).limit(1).execute()
    if not res.data:
        raise HTTPException(status_code=404, detail="User account not found.")

    user = res.data[0]
    current_hash = user.get("password_hash")
    if current_hash:
        if not data.current_password:
            raise HTTPException(status_code=400, detail="Current password is required.")
        if not verify_password(data.current_password, current_hash):
            raise HTTPException(status_code=400, detail="Current password is incorrect.")

    new_pwd = (data.new_password or "").strip()
    if len(new_pwd) < 6:
        raise HTTPException(status_code=400, detail="New password must be at least 6 characters long.")
    if data.confirm_password and data.confirm_password.strip() != new_pwd:
        raise HTTPException(status_code=400, detail="Passwords do not match.")

    if current_hash and verify_password(new_pwd, current_hash):
        raise HTTPException(status_code=400, detail="New password must be different from current password.")

    new_hash = hash_password(new_pwd)
    supabase.table("users").update({
        "password_hash": new_hash,
        "updated_at": now_iso()
    }).eq("id", user_id).execute()

    cache_bust(f"user_auth_{user_id}")
    return {"ok": True, "message": "Password updated successfully."}

