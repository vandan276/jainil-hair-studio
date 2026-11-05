from fastapi import APIRouter, HTTPException, Depends
from pydantic import BaseModel
from typing import Optional, List
import json

from ..db import supabase
from ..utils import (
    unpack_data, new_id, now_iso, get_current_user, require_admin, require_employee,
    cache_get, cache_set, cache_bust
)

router = APIRouter(tags=["products_services"])

# ==========================================
# MODELS
# ==========================================

class ProductIn(BaseModel):
    model_config = {"extra": "allow"}
    name: str
    category: str
    description: Optional[str] = ""
    price: Optional[float] = 0.0
    stock: int = 100
    target_audience: Optional[str] = "Women"
    image_url: Optional[str] = None
    is_retail: Optional[bool] = True


class ServiceIn(BaseModel):
    model_config = {"extra": "allow"}
    name: str
    category: str
    description: Optional[str] = ""
    price: float
    duration_min: int
    image_url: Optional[str] = None
    membership_price: Optional[float] = 0.0
    reward_points: Optional[int] = 0
    service_for: Optional[str] = "Men & Women"
    hide_on_website: Optional[bool] = False


class ServiceCategoryIn(BaseModel):
    name: str


class PackageIn(BaseModel):
    model_config = {"extra": "allow"}
    name: str
    duration_days: int
    price: float
    services: List[dict] = []
    valid_till: Optional[str] = None


class MembershipIn(BaseModel):
    model_config = {"extra": "allow"}
    name: str
    price: float
    duration_days: int
    reward_points_on_purchase: Optional[int] = 0
    discount_on_services: Optional[float] = 0.0
    discount_on_services_type: Optional[str] = "%"
    discount_on_products: Optional[float] = 0.0
    discount_on_products_type: Optional[str] = "%"
    discount_on_packages: Optional[float] = 0.0
    discount_on_packages_type: Optional[str] = "%"
    reward_points_boost: Optional[float] = 1.0
    min_reward_points_earned: Optional[int] = 0
    condition: Optional[str] = "None"
    min_billed_amount: Optional[float] = 0.0


# ==========================================
# PRODUCTS
# ==========================================

@router.get("/products")
@router.get("/admin/products")
def list_products():
    cached = cache_get("products_all")
    if cached is not None:
        return [dict(p) for p in cached]
    try:
        res = supabase.table("products").select("*").execute()
        data = res.data or []
        cache_set("products_all", data, ttl=120)
        return [dict(p) for p in data]
    except Exception as e:
        print(f"Error in list_products: {e}")
        return []


@router.post("/admin/products")
@router.post("/products")
def create_product(data: ProductIn, user: dict = Depends(require_admin)):
    pid = new_id()
    doc = {
        "id": pid,
        "name": data.name,
        "category": data.category,
        "description": data.description,
        "price": data.price,
        "stock": data.stock,
        "target_audience": data.target_audience,
        "image_url": data.image_url,
        "is_retail": data.is_retail,
        "created_at": now_iso()
    }
    supabase.table("products").insert(doc).execute()
    cache_bust("products_all")
    return doc


@router.get("/products/{pid}")
@router.get("/admin/products/{pid}")
def get_product(pid: str):
    res = supabase.table("products").select("*").eq("id", pid).execute()
    if not res.data:
        raise HTTPException(404, "Product not found")
    return res.data[0]


@router.patch("/admin/products/{pid}")
@router.patch("/products/{pid}")
def update_product(pid: str, data: dict, user: dict = Depends(require_admin)):
    res = supabase.table("products").select("id").eq("id", pid).execute()
    if not res.data:
        raise HTTPException(404, "Product not found")

    update_data = {"updated_at": now_iso()}
    for key, value in data.items():
        update_data[key] = value

    res = supabase.table("products").update(update_data).eq("id", pid).execute()
    cache_bust("products_all")
    return res.data[0] if res.data else {}


@router.delete("/admin/products/{pid}")
@router.delete("/products/{pid}")
def delete_product(pid: str, user: dict = Depends(require_admin)):
    supabase.table("products").delete().eq("id", pid).execute()
    cache_bust("products_all")
    return {"ok": True}


# ==========================================
# SERVICES
# ==========================================

@router.get("/services")
@router.get("/admin/services")
def list_services():
    cached = cache_get("services_all")
    if cached is not None:
        return [dict(s) for s in cached]
    try:
        res = supabase.table("services").select("*").execute()
        data = unpack_data(res.data or [])
        cache_set("services_all", data, ttl=120)
        return [dict(s) for s in data]
    except Exception as e:
        print(f"Error in list_services: {e}")
        return []


@router.post("/admin/services")
@router.post("/services")
def create_service(data: ServiceIn, user: dict = Depends(require_admin)):
    sid = new_id()
    now = now_iso()
    
    svc_data = {
        "id": sid,
        "name": data.name,
        "category": data.category,
        "description": data.description or "",
        "price": float(data.price),
        "duration_min": int(data.duration_min),
        "image_url": data.image_url,
        "membership_price": float(data.membership_price or 0.0),
        "reward_points": int(data.reward_points or 0),
        "service_for": data.service_for or "Men & Women",
        "hide_on_website": bool(data.hide_on_website),
        "created_at": now,
        "updated_at": now
    }
    
    for k, v in data.model_dump().items():
        if k not in svc_data:
            svc_data[k] = v

    doc = {
        "id": sid,
        "name": data.name,
        "data": svc_data,
        "created_at": now,
        "updated_at": now
    }
    supabase.table("services").insert(doc).execute()
    cache_bust("services_all")
    cache_bust("service_categories")

    if data.category:
        try:
            add_service_category_internal(data.category)
        except Exception:
            pass

    return svc_data


@router.patch("/admin/services/{sid}")
@router.patch("/services/{sid}")
def update_service(sid: str, data: dict, user: dict = Depends(require_admin)):
    res = supabase.table("services").select("*").eq("id", sid).execute()
    if not res.data:
        raise HTTPException(404, "Service not found")

    existing = res.data[0]
    existing_data = existing.get("data") or {}
    if isinstance(existing_data, str):
        try:
            existing_data = json.loads(existing_data)
        except Exception:
            existing_data = {}
    if not isinstance(existing_data, dict):
        existing_data = {}

    merged_data = {**existing_data, **data, "id": sid, "updated_at": now_iso()}

    update_doc = {
        "name": data.get("name", existing.get("name", merged_data.get("name"))),
        "data": merged_data,
        "updated_at": now_iso()
    }
    supabase.table("services").update(update_doc).eq("id", sid).execute()
    cache_bust("services_all")
    cache_bust("service_categories")

    if merged_data.get("category"):
        try:
            add_service_category_internal(merged_data["category"])
        except Exception:
            pass

    return {"ok": True, "service": merged_data}


@router.delete("/admin/services/{sid}")
@router.delete("/services/{sid}")
def delete_service(sid: str, user: dict = Depends(require_admin)):
    supabase.table("services").delete().eq("id", sid).execute()
    cache_bust("services_all")
    cache_bust("service_categories")
    return {"ok": True}


# ==========================================
# SERVICE CATEGORIES
# ==========================================

def add_service_category_internal(name: str):
    name_clean = str(name).strip()
    if not name_clean:
        return
    current_cats = list_service_categories()
    if name_clean not in current_cats:
        current_cats.append(name_clean)
        current_cats.sort()
        try:
            res = supabase.table("settings").select("id").eq("id", "service_categories").execute()
            if res.data:
                supabase.table("settings").update({"data": current_cats, "updated_at": now_iso()}).eq("id", "service_categories").execute()
            else:
                supabase.table("settings").insert({"id": "service_categories", "data": current_cats, "updated_at": now_iso()}).execute()
            cache_set("service_categories", list(current_cats), ttl=180)
        except Exception as e:
            cache_bust("service_categories")
            print("Error persisting service category:", e)


@router.get("/admin/service-categories")
@router.get("/service-categories")
def list_service_categories():
    cached = cache_get("service_categories")
    if cached is not None:
        return list(cached)

    default_cats = ["Hair", "Facial", "Hair Cut", "massage", "Hair Color", "Beard Grooming", "service"]
    cats_set = set(default_cats)

    try:
        res = supabase.table("settings").select("data").eq("id", "service_categories").execute()
        if res.data and res.data[0].get("data"):
            val = res.data[0].get("data")
            if isinstance(val, str):
                try:
                    val = json.loads(val)
                except Exception:
                    val = []
            if isinstance(val, list):
                for c in val:
                    if c and str(c).strip():
                        cats_set.add(str(c).strip())
    except Exception:
        pass

    try:
        for svc in list_services():
            if isinstance(svc, dict) and svc.get("category"):
                cats_set.add(str(svc.get("category")).strip())
    except Exception:
        pass

    result = sorted(list(cats_set))
    cache_set("service_categories", result, ttl=180)
    return list(result)


@router.post("/admin/service-categories")
@router.post("/service-categories")
def add_service_category(data: ServiceCategoryIn, user: dict = Depends(require_admin)):
    name = (data.name or "").strip()
    if not name:
        raise HTTPException(400, "Category name is required")
    add_service_category_internal(name)
    return {"ok": True, "categories": list_service_categories()}


@router.delete("/admin/service-categories/{category_name}")
@router.delete("/service-categories/{category_name}")
def delete_service_category(category_name: str, user: dict = Depends(require_admin)):
    cat_to_del = str(category_name).strip()
    current_cats = [c for c in list_service_categories() if c.lower() != cat_to_del.lower()]
    try:
        res = supabase.table("settings").select("id").eq("id", "service_categories").execute()
        if res.data:
            supabase.table("settings").update({"data": current_cats, "updated_at": now_iso()}).eq("id", "service_categories").execute()
        else:
            supabase.table("settings").insert({"id": "service_categories", "data": current_cats, "updated_at": now_iso()}).execute()
        cache_set("service_categories", list(current_cats), ttl=180)
    except Exception as e:
        cache_bust("service_categories")
        print("Error deleting service category:", e)
    return {"ok": True, "categories": current_cats}


# ==========================================
# PACKAGES
# ==========================================

@router.get("/packages")
@router.get("/admin/packages")
def list_packages():
    cached = cache_get("packages_all")
    if cached is not None:
        return [dict(p) for p in cached]
    try:
        res = supabase.table("packages").select("*").execute()
        data = unpack_data(res.data or [])
        cache_set("packages_all", data, ttl=180)
        return [dict(p) for p in data]
    except Exception as e:
        print(f"Error in list_packages: {e}")
        return []


@router.post("/admin/packages")
@router.post("/packages")
def create_package(data: PackageIn, user: dict = Depends(require_admin)):
    pkid = new_id()
    now = now_iso()
    pkg_data = {
        "id": pkid,
        "name": data.name,
        "duration_days": data.duration_days,
        "price": float(data.price),
        "services": data.services,
        "valid_till": data.valid_till,
        "created_at": now,
        "updated_at": now
    }
    for k, v in data.model_dump().items():
        if k not in pkg_data:
            pkg_data[k] = v

    doc = {
        "id": pkid,
        "name": data.name,
        "data": pkg_data,
        "created_at": now,
        "updated_at": now
    }
    supabase.table("packages").insert(doc).execute()
    cache_bust("packages_all")
    return pkg_data


@router.patch("/admin/packages/{pkid}")
@router.patch("/packages/{pkid}")
def update_package(pkid: str, data: dict, user: dict = Depends(require_admin)):
    res = supabase.table("packages").select("*").eq("id", pkid).execute()
    if not res.data:
        raise HTTPException(404, "Package not found")

    existing = res.data[0]
    existing_data = existing.get("data") or {}
    if isinstance(existing_data, str):
        try:
            existing_data = json.loads(existing_data)
        except Exception:
            existing_data = {}
    if not isinstance(existing_data, dict):
        existing_data = {}

    merged_data = {**existing_data, **data, "id": pkid, "updated_at": now_iso()}
    update_doc = {
        "name": data.get("name", existing.get("name", merged_data.get("name"))),
        "data": merged_data,
        "updated_at": now_iso()
    }
    supabase.table("packages").update(update_doc).eq("id", pkid).execute()
    cache_bust("packages_all")
    return {"ok": True, "package": merged_data}


@router.delete("/admin/packages/{pkid}")
@router.delete("/packages/{pkid}")
def delete_package(pkid: str, user: dict = Depends(require_admin)):
    supabase.table("packages").delete().eq("id", pkid).execute()
    cache_bust("packages_all")
    return {"ok": True}


# ==========================================
# MEMBERSHIPS
# ==========================================

@router.get("/memberships")
@router.get("/admin/memberships")
def list_memberships():
    cached = cache_get("memberships_all")
    if cached is not None:
        return [dict(m) for m in cached]
    try:
        res = supabase.table("settings").select("data").eq("id", "memberships_catalog").execute()
        if res.data and res.data[0].get("data"):
            val = res.data[0].get("data")
            if isinstance(val, str):
                try:
                    val = json.loads(val)
                except Exception:
                    val = []
            if isinstance(val, list):
                cache_set("memberships_all", val, ttl=180)
                return [dict(m) for m in val if isinstance(m, dict)]
    except Exception:
        pass
    return []


@router.post("/admin/memberships")
@router.post("/memberships")
def create_membership(data: MembershipIn, user: dict = Depends(require_admin)):
    mid = new_id()
    mem_data = {"id": mid, **data.model_dump(), "created_at": now_iso(), "updated_at": now_iso()}
    current = list_memberships()
    current.append(mem_data)
    try:
        res = supabase.table("settings").select("id").eq("id", "memberships_catalog").execute()
        if res.data:
            supabase.table("settings").update({"data": current, "updated_at": now_iso()}).eq("id", "memberships_catalog").execute()
        else:
            supabase.table("settings").insert({"id": "memberships_catalog", "data": current, "updated_at": now_iso()}).execute()
        cache_set("memberships_all", current, ttl=180)
    except Exception as e:
        cache_bust("memberships_all")
        print("Error saving membership:", e)
    return mem_data


@router.patch("/admin/memberships/{mid}")
@router.patch("/memberships/{mid}")
def update_membership(mid: str, data: dict, user: dict = Depends(require_admin)):
    current = list_memberships()
    found = False
    for i, m in enumerate(current):
        if str(m.get("id")) == str(mid):
            current[i] = {**m, **data, "id": mid, "updated_at": now_iso()}
            found = True
            break
    if not found:
        raise HTTPException(404, "Membership not found")
    try:
        res = supabase.table("settings").select("id").eq("id", "memberships_catalog").execute()
        if res.data:
            supabase.table("settings").update({"data": current, "updated_at": now_iso()}).eq("id", "memberships_catalog").execute()
        else:
            supabase.table("settings").insert({"id": "memberships_catalog", "data": current, "updated_at": now_iso()}).execute()
        cache_set("memberships_all", current, ttl=180)
    except Exception as e:
        cache_bust("memberships_all")
        print("Error updating membership:", e)
    return {"ok": True}


@router.delete("/admin/memberships/{mid}")
@router.delete("/memberships/{mid}")
def delete_membership(mid: str, user: dict = Depends(require_admin)):
    current = [m for m in list_memberships() if str(m.get("id")) != str(mid)]
    try:
        res = supabase.table("settings").select("id").eq("id", "memberships_catalog").execute()
        if res.data:
            supabase.table("settings").update({"data": current, "updated_at": now_iso()}).eq("id", "memberships_catalog").execute()
        else:
            supabase.table("settings").insert({"id": "memberships_catalog", "data": current, "updated_at": now_iso()}).execute()
        cache_set("memberships_all", current, ttl=180)
    except Exception as e:
        cache_bust("memberships_all")
        print("Error deleting membership:", e)
    return {"ok": True}
