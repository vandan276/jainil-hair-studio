import os
import uuid
import bcrypt
import jwt
import time
import json
from datetime import datetime, timezone, timedelta
from typing import Optional
from fastapi import HTTPException, Depends, Request
from .db import supabase

JWT_SECRET = os.environ.get('JWT_SECRET', 'secret')
JWT_ALGO = "HS256"

# ----- Helpers -----
def hash_password(p: str) -> str:
    return bcrypt.hashpw(p.encode(), bcrypt.gensalt()).decode()


def verify_password(p: str, h: str) -> bool:
    try:
        return bcrypt.checkpw(p.encode(), h.encode())
    except Exception:
        return False


def create_access_token(uid: str, email: str, role: str) -> str:
    payload = {"sub": uid, "email": email, "role": role,
               "exp": datetime.now(timezone.utc) + timedelta(days=7), "type": "access"}
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGO)


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def new_id() -> str:
    return str(uuid.uuid4())


# ---- In-memory cache to reduce reads ----
_cache: dict = {}
_missing_tables: set = set()


def _is_missing_table_error(e: Exception) -> bool:
    err_str = str(e)
    return (
        "PGRST205" in err_str
        or "42P01" in err_str
        or "does not exist" in err_str
        or "Could not find the table" in err_str
    )


def cache_get(key: str):
    """Return cached value if not expired, else None."""
    entry = _cache.get(key)
    if entry and (time.time() - entry["ts"]) < entry["ttl"]:
        return entry["val"]
    return None


def cache_set(key: str, value, ttl: int = 300):
    """Store value in cache with given TTL in seconds."""
    _cache[key] = {"val": value, "ts": time.time(), "ttl": ttl}


def cache_bust(key: str):
    """Invalidate a specific cache key."""
    _cache.pop(key, None)


def cache_bust_prefix(prefix: str):
    """Invalidate all cache keys starting with prefix."""
    for k in [k for k in list(_cache.keys()) if k.startswith(prefix)]:
        _cache.pop(k, None)


def _resolve_user_by_id(uid: str) -> Optional[dict]:
    clean_uid = str(uid).strip()
    cache_key = f"user_auth_{clean_uid}"
    cached = cache_get(cache_key)
    if cached is not None:
        return dict(cached)

    try:
        res = supabase.table("users").select("*").eq("id", clean_uid).execute()
    except Exception as e:
        err_str = str(e)
        if "exceed_egress_quota" in err_str or "402" in err_str:
            raise HTTPException(503, "Database quota temporarily exceeded. Please upgrade plan or disable spend cap in Supabase.")
        raise HTTPException(503, "Database service temporarily unavailable.")

    if not res.data:
        return None

    user = dict(res.data[0])
    user.pop("password_hash", None)

    # Attach employee metadata (branch, section, target, etc.) from settings if present
    try:
        user_id_clean = str(user.get("id", "")).strip()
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

    # Normalize role
    if user.get("role"):
        user["role"] = str(user["role"]).lower().strip()

    cache_set(cache_key, dict(user), ttl=60)
    return user


async def get_current_user(request: Request) -> dict:
    token = request.cookies.get("access_token")
    if not token:
        auth = request.headers.get("Authorization", "")
        if auth.startswith("Bearer "):
            token = auth[7:]
    if not token:
        raise HTTPException(401, "Not authenticated")
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGO])
    except jwt.ExpiredSignatureError:
        raise HTTPException(401, "Token expired")
    except jwt.InvalidTokenError:
        raise HTTPException(401, "Invalid token")

    user = _resolve_user_by_id(payload["sub"])
    if not user:
        raise HTTPException(401, "User not found")
    return user


async def get_optional_user(request: Request) -> Optional[dict]:
    token = request.cookies.get("access_token")
    if not token:
        auth = request.headers.get("Authorization", "")
        if auth.startswith("Bearer "):
            token = auth[7:]
    if not token:
        return None
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGO])
        return _resolve_user_by_id(payload["sub"])
    except Exception:
        pass
    return None


async def require_admin(user: dict = Depends(get_current_user)) -> dict:
    if user.get("role") not in ["admin", "super_admin"]:
        raise HTTPException(403, "Admin access required")
    return user


async def require_receptionist(user: dict = Depends(get_current_user)) -> dict:
    if user.get("role") not in ["admin", "super_admin", "receptionist"]:
        raise HTTPException(403, "Receptionist or Admin access required")
    return user


async def require_employee(user: dict = Depends(get_current_user)) -> dict:
    if user.get("role") not in ["admin", "super_admin", "employee", "sales", "service", "receptionist"]:
        raise HTTPException(403, "Staff or Admin access required")
    return user

def unpack_data(rows: list, data_key: str = "data") -> list:
    """Unpacks a JSONB column into top-level dict keys for frontend compatibility.
    
    For each row, starts with the contents of the JSONB column (data_key),
    then overlays ALL other columns from the row on top. This ensures
    no data is lost regardless of what fields exist.
    Also ensures converted_date/converted_at are populated for converted leads.
    """
    import re
    result = []
    for r in rows:
        base = r.get(data_key, {})
        if not isinstance(base, dict):
            base = {}
        # Overlay ALL root-level columns on top of JSONB data
        for k, v in r.items():
            if k == data_key:
                continue  # skip the JSONB column itself
            if v is not None:
                base[k] = v

        # If lead is converted or closed, ensure converted_date and converted_at exist
        st = str(base.get("status") or "").strip().lower()
        if st in ["converted", "closed"]:
            c_date = base.get("converted_date")
            c_at = base.get("converted_at")
            if not c_date:
                if c_at:
                    c_date = str(c_at)[:10]
                else:
                    payments = base.get("payments") or []
                    for p in payments:
                        if isinstance(p, dict):
                            if (p.get("type") or "").lower() in ["closure", "full"]:
                                c_date = p.get("date") or (str(p.get("timestamp"))[:10] if p.get("timestamp") else None)
                                c_at = p.get("timestamp") or (f"{c_date}T12:00:00Z" if c_date else None)
                                break
                    if not c_date and payments:
                        last_p = payments[-1]
                        if isinstance(last_p, dict):
                            c_date = last_p.get("date") or (str(last_p.get("timestamp"))[:10] if last_p.get("timestamp") else None)
                            c_at = last_p.get("timestamp")
                    if not c_date and base.get("notes"):
                        for n in (base.get("notes") or []):
                            txt = (n.get("text") if isinstance(n, dict) else str(n)) or ""
                            if "Converted" in txt or "Closure Amount" in txt or "collected" in txt:
                                m = re.search(r"Date:\s*(\d{4}-\d{2}-\d{2})", txt)
                                if m:
                                    c_date = m.group(1)
                                    c_at = f"{c_date}T12:00:00Z"
                                elif isinstance(n, dict) and n.get("timestamp"):
                                    c_date = str(n.get("timestamp"))[:10]
                                    c_at = str(n.get("timestamp"))
                                break
                    if not c_date:
                        up = base.get("updated_at") or base.get("created_at")
                        if up:
                            c_date = str(up)[:10]
                            c_at = str(up)
            if c_date:
                base["converted_date"] = c_date
            if c_at and not base.get("converted_at"):
                base["converted_at"] = c_at

        elif st == "token received":
            t_date = base.get("token_received_date")
            t_at = base.get("token_received_at")
            if not t_date:
                if t_at:
                    t_date = str(t_at)[:10]
                else:
                    payments = base.get("payments") or []
                    for p in payments:
                        if isinstance(p, dict) and (p.get("type") or "").lower() == "token":
                            t_date = p.get("date") or (str(p.get("timestamp"))[:10] if p.get("timestamp") else None)
                            t_at = p.get("timestamp") or (f"{t_date}T12:00:00Z" if t_date else None)
                            break
                    if not t_date:
                        up = base.get("updated_at") or base.get("created_at")
                        if up:
                            t_date = str(up)[:10]
                            t_at = str(up)
            if t_date:
                base["token_received_date"] = t_date
            if t_at and not base.get("token_received_at"):
                base["token_received_at"] = t_at

        result.append(base)
    return result


# ----- Leave & Leave Request Helpers -----

def get_user_leaves(user_id: str) -> list:
    """Gets approved leaves array for a user from users table or emp_meta_{user_id} settings."""
    clean_uid = str(user_id).replace("emp_meta_", "").strip()
    try:
        res = supabase.table("users").select("leaves").eq("id", clean_uid).execute()
        if res.data and res.data[0].get("leaves") is not None:
            return res.data[0]["leaves"] or []
    except Exception:
        pass

    try:
        meta_res = supabase.table("settings").select("data").eq("id", f"emp_meta_{clean_uid}").execute()
        if meta_res.data:
            mdata = meta_res.data[0].get("data")
            if isinstance(mdata, str):
                import json
                try:
                    mdata = json.loads(mdata)
                except Exception:
                    mdata = {}
            if isinstance(mdata, dict):
                return mdata.get("leaves") or []
    except Exception:
        pass
    return []


def set_user_leaves(user_id: str, leaves: list) -> None:
    """Sets approved leaves array for a user in users table and emp_meta_{user_id} settings."""
    clean_uid = str(user_id).replace("emp_meta_", "").strip()
    try:
        supabase.table("users").update({"leaves": leaves}).eq("id", clean_uid).execute()
    except Exception:
        pass

    try:
        meta_res = supabase.table("settings").select("data").eq("id", f"emp_meta_{clean_uid}").execute()
        if meta_res.data:
            mdata = meta_res.data[0].get("data")
            if isinstance(mdata, str):
                try:
                    mdata = json.loads(mdata)
                except Exception:
                    mdata = {}
            if not isinstance(mdata, dict):
                mdata = {}
            mdata["leaves"] = leaves
            supabase.table("settings").update({"data": mdata, "updated_at": now_iso()}).eq("id", f"emp_meta_{clean_uid}").execute()
        else:
            supabase.table("settings").insert({"id": f"emp_meta_{clean_uid}", "data": {"leaves": leaves}, "updated_at": now_iso()}).execute()
    except Exception as e:
        print(f"Error updating emp_meta leaves: {e}")

    cache_bust(f"user_auth_{clean_uid}")
    cache_bust("employees_list")


def get_all_leave_requests() -> list:
    """Fetches all leave requests, trying dedicated table first then settings store."""
    cached = cache_get("leave_requests_all")
    if cached is not None:
        return [dict(r) for r in cached]

    if "leave_requests" not in _missing_tables:
        try:
            res = supabase.table("leave_requests").select("*").order("created_at", desc=True).execute()
            if res.data is not None:
                cache_set("leave_requests_all", res.data, ttl=60)
                return [dict(r) for r in res.data]
        except Exception as e:
            if _is_missing_table_error(e):
                _missing_tables.add("leave_requests")

    try:
        store_res = supabase.table("settings").select("data").eq("id", "leave_requests_store").execute()
        if store_res.data:
            data = store_res.data[0].get("data") or []
            if isinstance(data, list):
                sorted_reqs = sorted(data, key=lambda x: x.get("created_at", ""), reverse=True)
                cache_set("leave_requests_all", sorted_reqs, ttl=60)
                return [dict(r) for r in sorted_reqs]
    except Exception:
        pass
    return []


def get_user_leave_requests(user_id: str) -> list:
    """Fetches leave requests for a single user."""
    clean_uid = str(user_id).strip()
    if "leave_requests" not in _missing_tables:
        try:
            res = supabase.table("leave_requests").select("*").eq("user_id", clean_uid).execute()
            if res.data is not None:
                return res.data
        except Exception as e:
            if _is_missing_table_error(e):
                _missing_tables.add("leave_requests")

    all_reqs = get_all_leave_requests()
    return [r for r in all_reqs if str(r.get("user_id")).strip() == clean_uid]


def get_leave_request_by_id(rid: str) -> Optional[dict]:
    if "leave_requests" not in _missing_tables:
        try:
            res = supabase.table("leave_requests").select("*").eq("id", rid).execute()
            if res.data:
                return res.data[0]
        except Exception as e:
            if _is_missing_table_error(e):
                _missing_tables.add("leave_requests")

    all_reqs = get_all_leave_requests()
    for r in all_reqs:
        if r.get("id") == rid:
            return r
    return None


def insert_leave_request(req_doc: dict) -> None:
    table_ok = False
    if "leave_requests" not in _missing_tables:
        try:
            res = supabase.table("leave_requests").insert(req_doc).execute()
            if res.data:
                table_ok = True
        except Exception as e:
            if _is_missing_table_error(e):
                _missing_tables.add("leave_requests")
            else:
                print(f"leave_requests table insert failed: {e}")

    if not table_ok:
        try:
            store_res = supabase.table("settings").select("data").eq("id", "leave_requests_store").execute()
            reqs = []
            if store_res.data:
                reqs = store_res.data[0].get("data") or []
                if not isinstance(reqs, list):
                    reqs = []
                reqs.append(req_doc)
                supabase.table("settings").update({"data": reqs, "updated_at": now_iso()}).eq("id", "leave_requests_store").execute()
            else:
                reqs.append(req_doc)
                supabase.table("settings").insert({"id": "leave_requests_store", "data": reqs, "updated_at": now_iso()}).execute()
        except Exception as e:
            print(f"Error saving to leave_requests_store: {e}")
    cache_bust("leave_requests_all")


def delete_leave_request(user_id: str, date_str: str) -> None:
    clean_uid = str(user_id).strip()
    if "leave_requests" not in _missing_tables:
        try:
            supabase.table("leave_requests").delete().eq("user_id", clean_uid).eq("date", date_str).execute()
        except Exception as e:
            if _is_missing_table_error(e):
                _missing_tables.add("leave_requests")

    try:
        store_res = supabase.table("settings").select("data").eq("id", "leave_requests_store").execute()
        if store_res.data:
            reqs = store_res.data[0].get("data") or []
            if isinstance(reqs, list):
                reqs = [r for r in reqs if not (str(r.get("user_id")).strip() == clean_uid and r.get("date") == date_str)]
                supabase.table("settings").update({"data": reqs, "updated_at": now_iso()}).eq("id", "leave_requests_store").execute()
    except Exception:
        pass
    cache_bust("leave_requests_all")


def update_leave_request_status(rid: str, status: str) -> Optional[dict]:
    found_req = None
    if "leave_requests" not in _missing_tables:
        try:
            res = supabase.table("leave_requests").select("*").eq("id", rid).execute()
            if res.data:
                found_req = res.data[0]
                supabase.table("leave_requests").update({"status": status, "updated_at": now_iso()}).eq("id", rid).execute()
                found_req["status"] = status
        except Exception as e:
            if _is_missing_table_error(e):
                _missing_tables.add("leave_requests")

    try:
        store_res = supabase.table("settings").select("data").eq("id", "leave_requests_store").execute()
        if store_res.data:
            reqs = store_res.data[0].get("data") or []
            if isinstance(reqs, list):
                for r in reqs:
                    if r.get("id") == rid:
                        r["status"] = status
                        r["updated_at"] = now_iso()
                        if not found_req:
                            found_req = r
                supabase.table("settings").update({"data": reqs, "updated_at": now_iso()}).eq("id", "leave_requests_store").execute()
    except Exception:
        pass
    cache_bust("leave_requests_all")
    return found_req


# ----- Attendance Management Helpers -----

def _strip_attendance_photos(rec: dict) -> dict:
    """Remove large Base64 checkin/checkout photos from attendance records to prevent multi-MB settings payloads."""
    if not isinstance(rec, dict):
        return rec
    cleaned = dict(rec)
    cleaned.pop("checkin_photo", None)
    cleaned.pop("checkout_photo", None)
    return cleaned


def get_attendance_records(user_id: Optional[str] = None, date_str: Optional[str] = None) -> list:
    records = []
    # 1. Try dedicated supabase table if it exists
    if "attendance" not in _missing_tables:
        try:
            q = supabase.table("attendance").select("*")
            if user_id:
                q = q.eq("user_id", str(user_id).strip())
            if date_str:
                q = q.eq("date", date_str)
            res = q.execute()
            if res.data:
                for row in res.data:
                    if "data" in row and isinstance(row["data"], dict):
                        doc = _strip_attendance_photos(row["data"])
                        if "id" not in doc:
                            doc["id"] = row.get("id")
                        records.append(doc)
                    else:
                        records.append(_strip_attendance_photos(row))
        except Exception as e:
            if _is_missing_table_error(e):
                _missing_tables.add("attendance")

    # 2. Try settings store (cached in memory to avoid repeatedly downloading full JSON array)
    store_data = cache_get("attendance_store")
    if store_data is None:
        try:
            store_res = supabase.table("settings").select("data").eq("id", "attendance_store").execute()
            if store_res.data:
                raw_list = store_res.data[0].get("data") or []
                if isinstance(raw_list, list):
                    has_photos = any(
                        isinstance(r, dict) and ("checkin_photo" in r or "checkout_photo" in r)
                        for r in raw_list
                    )
                    store_data = [_strip_attendance_photos(r) for r in raw_list if isinstance(r, dict)]
                    cache_set("attendance_store", store_data, ttl=45)
                    if has_photos:
                        try:
                            supabase.table("settings").update(
                                {"data": store_data, "updated_at": now_iso()}
                            ).eq("id", "attendance_store").execute()
                        except Exception:
                            pass
                else:
                    store_data = []
                    cache_set("attendance_store", store_data, ttl=45)
            else:
                store_data = []
                cache_set("attendance_store", store_data, ttl=45)
        except Exception:
            store_data = []

    if isinstance(store_data, list) and store_data:
        existing_ids = {str(r.get("id")) for r in records if r.get("id")}
        for r in store_data:
            if str(r.get("id")) not in existing_ids:
                records.append(dict(r))

    if user_id:
        clean_uid = str(user_id).strip()
        records = [r for r in records if str(r.get("user_id", "")).strip() == clean_uid]
    if date_str:
        records = [r for r in records if r.get("date") == date_str]

    return records


def insert_attendance_record(att_doc: dict) -> None:
    att_doc.pop("checkin_photo", None)
    att_doc.pop("checkout_photo", None)
    clean_doc = _strip_attendance_photos(att_doc)

    if "attendance" not in _missing_tables:
        try:
            supabase.table("attendance").insert({"id": clean_doc["id"], "data": clean_doc}).execute()
        except Exception as e:
            if _is_missing_table_error(e):
                _missing_tables.add("attendance")
            else:
                try:
                    supabase.table("attendance").insert(clean_doc).execute()
                except Exception as e2:
                    if _is_missing_table_error(e2):
                        _missing_tables.add("attendance")

    try:
        store_res = supabase.table("settings").select("data").eq("id", "attendance_store").execute()
        att_list = []
        if store_res.data:
            raw_list = store_res.data[0].get("data") or []
            if isinstance(raw_list, list):
                att_list = [_strip_attendance_photos(r) for r in raw_list if isinstance(r, dict)]
            att_list.append(clean_doc)
            supabase.table("settings").update({"data": att_list, "updated_at": now_iso()}).eq("id", "attendance_store").execute()
        else:
            att_list.append(clean_doc)
            supabase.table("settings").insert({"id": "attendance_store", "data": att_list, "updated_at": now_iso()}).execute()
        cache_set("attendance_store", att_list, ttl=45)
    except Exception as e:
        cache_bust("attendance_store")
        print(f"Error persisting to attendance_store: {e}")


def update_attendance_record(aid: str, update_fields: dict) -> Optional[dict]:
    clean_fields = _strip_attendance_photos(update_fields)
    updated_doc = None
    if "attendance" not in _missing_tables:
        try:
            res = supabase.table("attendance").select("*").eq("id", aid).execute()
            if res.data:
                row = res.data[0]
                if "data" in row and isinstance(row["data"], dict):
                    merged = _strip_attendance_photos({**row["data"], **clean_fields, "updated_at": now_iso()})
                    supabase.table("attendance").update({"data": merged}).eq("id", aid).execute()
                    updated_doc = merged
                else:
                    supabase.table("attendance").update({**clean_fields, "updated_at": now_iso()}).eq("id", aid).execute()
                    updated_doc = _strip_attendance_photos({**row, **clean_fields})
        except Exception as e:
            if _is_missing_table_error(e):
                _missing_tables.add("attendance")

    try:
        store_res = supabase.table("settings").select("data").eq("id", "attendance_store").execute()
        if store_res.data:
            raw_list = store_res.data[0].get("data") or []
            if isinstance(raw_list, list):
                att_list = [_strip_attendance_photos(r) for r in raw_list if isinstance(r, dict)]
                for r in att_list:
                    if r.get("id") == aid:
                        r.update(clean_fields)
                        r["updated_at"] = now_iso()
                        if not updated_doc:
                            updated_doc = dict(r)
                supabase.table("settings").update({"data": att_list, "updated_at": now_iso()}).eq("id", "attendance_store").execute()
                cache_set("attendance_store", att_list, ttl=45)
    except Exception:
        cache_bust("attendance_store")

    return updated_doc



