from fastapi import APIRouter, Depends, Query, HTTPException
from typing import Optional
from ..db import supabase
from ..utils import require_admin, now_iso, get_attendance_records, cache_bust
import calendar
import json

router = APIRouter(tags=["reports"])

PAYROLL_SETTINGS_ID = "payroll_config"

def get_payroll_config() -> dict:
    try:
        res = supabase.table("settings").select("data").eq("id", PAYROLL_SETTINGS_ID).execute()
        if res.data:
            return res.data[0].get("data") or {}
    except:
        pass
    return {}

def save_payroll_config(config: dict):
    try:
        res = supabase.table("settings").select("id").eq("id", PAYROLL_SETTINGS_ID).execute()
        if res.data:
            supabase.table("settings").update({"data": config, "updated_at": now_iso()}).eq("id", PAYROLL_SETTINGS_ID).execute()
        else:
            supabase.table("settings").insert({"id": PAYROLL_SETTINGS_ID, "data": config, "updated_at": now_iso()}).execute()
    except Exception as e:
        print("Error saving payroll config:", e)


@router.patch("/admin/employees/{uid}/payroll")
def update_employee_payroll(uid: str, body: dict, user: dict = Depends(require_admin)):
    clean_uid = str(uid).strip()
    config = get_payroll_config()
    emp_cfg = config.get(clean_uid) or {}
    for field in ["base_salary", "commission_rate", "allowed_weekoffs",
                  "product_commission_rate", "package_commission_rate", "membership_commission_rate",
                  "service_commission_inr", "product_commission_inr", "package_commission_inr", "member_commission_inr"]:
        if field in body:
            emp_cfg[field] = body[field]
    config[clean_uid] = emp_cfg
    save_payroll_config(config)

    # Sync directly into employee metadata as well
    try:
        meta_res = supabase.table("settings").select("id,data").eq("id", f"emp_meta_{clean_uid}").execute()
        if meta_res.data:
            existing_meta = meta_res.data[0].get("data")
            if isinstance(existing_meta, str):
                try: existing_meta = json.loads(existing_meta)
                except: existing_meta = {}
            elif not isinstance(existing_meta, dict):
                existing_meta = {}
            for field in ["base_salary", "commission_rate", "allowed_weekoffs",
                          "product_commission_rate", "package_commission_rate", "membership_commission_rate",
                          "service_commission_inr", "product_commission_inr", "package_commission_inr", "member_commission_inr"]:
                if field in body:
                    existing_meta[field] = body[field]
            supabase.table("settings").update({"data": existing_meta, "updated_at": now_iso()}).eq("id", f"emp_meta_{clean_uid}").execute()
        else:
            new_meta = {k: body[k] for k in ["base_salary", "commission_rate", "allowed_weekoffs",
                                             "product_commission_rate", "package_commission_rate", "membership_commission_rate",
                                             "service_commission_inr", "product_commission_inr", "package_commission_inr", "member_commission_inr"] if k in body}
            supabase.table("settings").insert({"id": f"emp_meta_{clean_uid}", "data": new_meta, "updated_at": now_iso()}).execute()
    except Exception as e:
        print("Error syncing payroll to emp_meta:", e)

    cache_bust("employees_list")
    cache_bust(f"user_auth_{clean_uid}")
    return {"ok": True}


def calculate_sales_commission(amt: float, slabs: list, base_rate: float = 0.05, base_inr: float = 0.0, comm_type: str = "%") -> float:
    """
    Calculates commission for a converted / closure sale amount.
    If target slabs are configured and enabled, matches the sale amount to the corresponding slab.
    Otherwise falls back to base percentage rate or base fixed INR.
    """
    if slabs and isinstance(slabs, list) and len(slabs) > 0:
        parsed_slabs = []
        for s in slabs:
            if not isinstance(s, dict):
                continue
            try:
                min_t = float(s.get("min_target") if s.get("min_target") not in [None, ""] else 0)
            except (ValueError, TypeError):
                min_t = 0.0

            raw_max = s.get("max_target")
            max_t = None
            if raw_max not in [None, ""]:
                try:
                    max_t = float(raw_max)
                except (ValueError, TypeError):
                    max_t = None

            try:
                val = float(s.get("value") if s.get("value") not in [None, ""] else 0)
            except (ValueError, TypeError):
                val = 0.0

            stype = str(s.get("type") or "%").strip()
            parsed_slabs.append({
                "min_target": min_t,
                "max_target": max_t,
                "value": val,
                "type": stype
            })

        if parsed_slabs:
            parsed_slabs.sort(key=lambda x: x["min_target"])

            # 1. Direct match where min_target <= amt <= max_target (or amt >= min_target if max_target is None)
            matched_slab = None
            for s in parsed_slabs:
                min_t = s["min_target"]
                max_t = s["max_target"]
                if max_t is not None:
                    if min_t <= amt <= max_t:
                        matched_slab = s
                        break
                else:
                    if amt >= min_t:
                        matched_slab = s
                        break

            # 2. 1-unit boundary padding (e.g. 15001-19999 matching 15000 or 20000)
            if not matched_slab:
                for s in parsed_slabs:
                    min_t = s["min_target"]
                    max_t = s["max_target"]
                    if max_t is not None and (min_t - 1 <= amt <= max_t + 1):
                        matched_slab = s
                        break

            # 3. If amt exceeds all slab ranges, fall into the top slab
            if not matched_slab and amt >= parsed_slabs[-1]["min_target"]:
                matched_slab = parsed_slabs[-1]

            # 4. If amt falls between slabs
            if not matched_slab:
                for i in range(len(parsed_slabs) - 1):
                    if parsed_slabs[i]["min_target"] <= amt <= parsed_slabs[i + 1]["min_target"]:
                        matched_slab = parsed_slabs[i]
                        break

            if not matched_slab and len(parsed_slabs) > 0:
                matched_slab = parsed_slabs[0]

            if matched_slab:
                val = matched_slab["value"]
                stype = matched_slab["type"]
                if stype in ["₹", "INR", "inr", "Rs", "rs"]:
                    return round(val, 2)
                else:
                    rate = val / 100.0 if val > 1 else val
                    return round(amt * rate, 2)

    # Fallback to base commission
    if comm_type in ["₹", "INR", "inr"] and base_inr > 0:
        return round(base_inr, 2)
    elif base_rate > 0:
        rate = base_rate / 100.0 if base_rate > 1 else base_rate
        return round(amt * rate, 2)

    return 0.0


@router.get("/admin/payroll")
def get_payroll(month: Optional[str] = Query(None), user: dict = Depends(require_admin)):
    filter_val = month if month else now_iso()[:7]

    try:
        year, mon = int(filter_val[:4]), int(filter_val[5:7])
        days_in_month = calendar.monthrange(year, mon)[1]
        next_month_year = year if mon < 12 else year + 1
        next_month_mon = mon + 1 if mon < 12 else 1
        next_month_start = f"{next_month_year}-{next_month_mon:02d}-01"
        month_start = f"{filter_val}-01"
    except:
        days_in_month = 30
        next_month_start = filter_val + "-32"
        month_start = filter_val + "-01"

    payroll_cfg = get_payroll_config()

    emp_res = supabase.table("users").select("*").in_("role", ["employee", "sales", "service"]).execute()
    employees = emp_res.data or []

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

    orders_res = supabase.table("orders").select("*").gte("created_at", month_start).lt("created_at", next_month_start).execute()
    orders = orders_res.data or []

    try:
        ms_res = supabase.table("manual_sales").select("*").gte("date", month_start).lt("date", next_month_start).execute()
        manual_sales = ms_res.data or []
    except:
        manual_sales = []

    leads_res = supabase.table("leads").select("id,name,data,assigned_to,status").execute()
    all_lead_payments = []
    for lead in (leads_res.data or []):
        emp_id = lead.get("assigned_to")
        if not emp_id or emp_id == "walkin":
            continue
        payments = (lead.get("data") or {}).get("payments") or []
        for p in payments:
            if isinstance(p, dict):
                # Token payments do not earn commission
                if (p.get("type") or "").strip().lower() == "token":
                    continue
                ts = p.get("timestamp") or ""
                if ts.startswith(filter_val):
                    pc = dict(p)
                    pc["recorded_by_id"] = emp_id
                    pc["lead_id"] = lead.get("id")
                    pc["client_name"] = lead.get("name")
                    all_lead_payments.append(pc)

    try:
        all_attendance = get_attendance_records()
    except Exception as e:
        print(f"Error fetching attendance in reports: {e}")
        all_attendance = []

    payroll_data = []

    for emp in employees:
        emp_id = str(emp.get("id", "")).strip()
        meta = meta_map.get(emp_id, {})
        cfg = payroll_cfg.get(emp_id) or {}

        base_salary = float(cfg.get("base_salary") if cfg.get("base_salary") is not None else (meta.get("base_salary") if meta.get("base_salary") is not None else (emp.get("base_salary") or 0)))

        raw_comm_rate = cfg.get("commission_rate") if cfg.get("commission_rate") is not None else (meta.get("commission_rate") if meta.get("commission_rate") is not None else emp.get("commission_rate"))
        comm_rate = float(raw_comm_rate or 0)
        if comm_rate > 1:
            comm_rate = comm_rate / 100.0

        service_comm_inr = float(meta.get("service_commission_inr") or emp.get("service_commission_inr") or 0)

        # Target slabs configuration
        custom_commission_enabled = bool(
            meta.get("custom_commission_enabled") 
            if meta.get("custom_commission_enabled") is not None 
            else emp.get("custom_commission_enabled")
        )
        commission_slabs = (
            meta.get("commission_slabs") 
            if meta.get("commission_slabs") is not None 
            else emp.get("commission_slabs")
        ) or []
        if commission_slabs and len(commission_slabs) > 0 and meta.get("custom_commission_enabled") is not False:
            custom_commission_enabled = True

        commission_type = str(meta.get("commission_type") or emp.get("commission_type") or "%").strip()
        emp_role = str(emp.get("role") or "").strip().lower()
        is_sales = emp_role == "sales"

        raw_prod_rate = cfg.get("product_commission_rate") if cfg.get("product_commission_rate") is not None else (meta.get("product_commission_rate") if meta.get("product_commission_rate") is not None else emp.get("product_commission_rate"))
        product_comm_rate = float(raw_prod_rate or 0)
        if product_comm_rate > 1:
            product_comm_rate = product_comm_rate / 100.0
        product_comm_inr = float(meta.get("product_commission_inr") or emp.get("product_commission_inr") or 0)

        raw_pkg_rate = cfg.get("package_commission_rate") if cfg.get("package_commission_rate") is not None else (meta.get("package_commission_rate") if meta.get("package_commission_rate") is not None else emp.get("package_commission_rate"))
        package_comm_rate = float(raw_pkg_rate or 0)
        if package_comm_rate > 1:
            package_comm_rate = package_comm_rate / 100.0
        package_comm_inr = float(meta.get("package_commission_inr") or emp.get("package_commission_inr") or 0)

        raw_mem_rate = cfg.get("membership_commission_rate") if cfg.get("membership_commission_rate") is not None else (meta.get("membership_commission_rate") if meta.get("membership_commission_rate") is not None else emp.get("member_commission_rate"))
        membership_comm_rate = float(raw_mem_rate or 0)
        if membership_comm_rate > 1:
            membership_comm_rate = membership_comm_rate / 100.0
        membership_comm_inr = float(meta.get("member_commission_inr") or emp.get("member_commission_inr") or 0)

        raw_wig_rate = meta.get("wigfitting_commission_rate") or emp.get("wigfitting_commission_rate")
        wigfitting_comm_rate = float(raw_wig_rate or 0)
        if wigfitting_comm_rate > 1:
            wigfitting_comm_rate = wigfitting_comm_rate / 100.0
        wigfitting_comm_inr = float(meta.get("wigfitting_commission_inr") or emp.get("wigfitting_commission_inr") or 0)

        monthly_target = float(meta.get("monthly_target") or emp.get("monthly_target") or 0)
        allowed_weekoffs = int(cfg.get("allowed_weekoffs") if cfg.get("allowed_weekoffs") is not None else (meta.get("allowed_weekoffs") or emp.get("allowed_weekoffs") or 2))

        service_commission = 0.0
        product_commission = 0.0
        package_commission = 0.0
        membership_commission = 0.0
        sales_commission = 0.0
        monthly_sales = 0.0
        service_sales_amount = 0.0
        daily_comms = []

        for order in orders:
            if order.get("status") in ["cancelled", "refunded"]:
                continue
            od = order.get("order_data") or {}
            items = od.get("items") or []
            client_name = od.get("full_name") or od.get("user_name") or od.get("client_name") or order.get("client_name") or "Walk-in"
            order_date = (order.get("created_at") or "")[:10]
            order_top_emp_id = str(order.get("employee_id") or od.get("employee_id") or order.get("stylist_id") or "").strip()

            for idx, item in enumerate(items):
                sp = str(item.get("service_provider") or "").strip()
                sp2 = str(item.get("service_provider_2") or "").strip()
                extra_providers = [str(ep).strip() for ep in (item.get("extra_providers") or []) if ep]
                item_providers = set([p for p in ([sp, sp2] + extra_providers) if p])

                if not item_providers and order_top_emp_id and order_top_emp_id != "walkin":
                    item_providers.add(order_top_emp_id)

                emp_name = (emp.get("name") or "").strip()
                is_match = (emp_id in item_providers) or (emp_name and emp_name in item_providers)
                if not is_match:
                    continue

                qty = int(item.get("quantity") or item.get("qty") or 1)
                unit_price = float(item.get("price") or 0)
                disc = float(item.get("discount") or 0)
                disc_type = str(item.get("discount_type") or "INR")
                line_disc = (unit_price * qty * (disc / 100.0)) if disc_type == "%" else disc
                line_total = float(item.get("line_total") or max(0.0, (unit_price * qty) - line_disc))
                monthly_sales += line_total

                item_type = (item.get("type") or "").strip().lower()
                item_name = str(item.get("name") or "").strip()
                item_name_lower = item_name.lower()

                is_product = item_type == "product"
                is_package = item_type == "package" or bool(item.get("is_package"))
                is_membership = item_type == "membership" or bool(item.get("is_membership"))
                is_wigfitting = bool(item.get("is_wigfitting_done"))

                # Check if item is a token payment
                is_token = (
                    item_type == "token"
                    or (item_type == "crm" and "token" in item_name_lower)
                    or item_name_lower == "token"
                    or item_name_lower.startswith("token ")
                    or item_name_lower.startswith("token-")
                )

                if is_token:
                    # Token payments DO NOT earn commission. Commission is only on converting / closures.
                    daily_comms.append({
                        "date": order_date,
                        "type": "token",
                        "name": item_name or "Token",
                        "client_name": client_name,
                        "price": line_total,
                        "commission": 0.0,
                        "is_token": True,
                        "order_id": order.get("id"),
                        "item_idx": idx,
                        "lead_id": order.get("lead_id") or od.get("lead_id")
                    })
                elif is_wigfitting and (wigfitting_comm_inr > 0 or wigfitting_comm_rate > 0):
                    comm = (wigfitting_comm_inr * qty) if wigfitting_comm_inr > 0 else (line_total * wigfitting_comm_rate)
                    service_commission += comm
                    service_sales_amount += line_total
                    daily_comms.append({"date": order_date, "type": "service",
                        "name": f"{item_name or 'Service'} (Wig Fitting)", "client_name": client_name,
                        "price": line_total, "commission": round(comm, 2),
                        "order_id": order.get("id"), "item_idx": idx})
                elif is_product:
                    comm = (product_comm_inr * qty) if product_comm_inr > 0 else (line_total * product_comm_rate)
                    product_commission += comm
                    daily_comms.append({"date": order_date, "type": "product",
                        "name": item_name or "Product", "client_name": client_name,
                        "price": line_total, "commission": round(comm, 2),
                        "order_id": order.get("id"), "item_idx": idx})
                elif is_package:
                    comm = (package_comm_inr * qty) if package_comm_inr > 0 else (line_total * package_comm_rate)
                    package_commission += comm
                    daily_comms.append({"date": order_date, "type": "package",
                        "name": item_name or "Package", "client_name": client_name,
                        "price": line_total, "commission": round(comm, 2),
                        "order_id": order.get("id"), "item_idx": idx})
                elif is_membership:
                    comm = (membership_comm_inr * qty) if membership_comm_inr > 0 else (line_total * membership_comm_rate)
                    membership_commission += comm
                    daily_comms.append({"date": order_date, "type": "membership",
                        "name": item_name or "Membership", "client_name": client_name,
                        "price": line_total, "commission": round(comm, 2),
                        "order_id": order.get("id"), "item_idx": idx})
                else:
                    # Service or Sales Closure
                    is_sales_item = is_sales or (item_type == "crm") or ("closure" in item_name_lower) or ("converted" in item_name_lower)
                    if is_sales_item:
                        if custom_commission_enabled and commission_slabs:
                            comm = calculate_sales_commission(line_total, commission_slabs, comm_rate, service_comm_inr, commission_type)
                        else:
                            if commission_type in ["₹", "INR"] and service_comm_inr > 0:
                                comm = service_comm_inr
                            else:
                                comm = line_total * comm_rate if comm_rate > 0 else 0.0
                        sales_commission += comm
                        daily_comms.append({
                            "date": order_date,
                            "type": "sales",
                            "name": item_name or "Closure Amount",
                            "client_name": client_name,
                            "price": line_total,
                            "commission": round(comm, 2),
                            "order_id": order.get("id"),
                            "item_idx": idx,
                            "lead_id": order.get("lead_id") or od.get("lead_id")
                        })
                    else:
                        if custom_commission_enabled and commission_slabs:
                            comm = calculate_sales_commission(line_total, commission_slabs, comm_rate, service_comm_inr, commission_type)
                        else:
                            comm = (service_comm_inr * qty) if service_comm_inr > 0 else (line_total * comm_rate)
                        service_commission += comm
                        service_sales_amount += line_total
                        daily_comms.append({
                            "date": order_date,
                            "type": "service",
                            "name": item_name or "Service",
                            "client_name": client_name,
                            "price": line_total,
                            "commission": round(comm, 2),
                            "order_id": order.get("id"),
                            "item_idx": idx
                        })

        # Apply monthly target to service commissions for service providers
        if monthly_target > 0 and service_sales_amount < monthly_target:
            service_commission = 0.0
            for c in daily_comms:
                if c.get("type") == "service":
                    c["commission"] = 0.0

        for m in [s for s in manual_sales if str(s.get("employee_id") or "").strip() == emp_id]:
            amt = float(m.get("amount") or 0)
            if is_sales:
                if custom_commission_enabled and commission_slabs:
                    comm = calculate_sales_commission(amt, commission_slabs, comm_rate, service_comm_inr, commission_type)
                else:
                    if commission_type in ["₹", "INR"] and service_comm_inr > 0:
                        comm = service_comm_inr
                    else:
                        comm = amt * comm_rate if comm_rate > 0 else 0.0
                sales_commission += comm
                item_comm_type = "sales"
            else:
                comm = (service_comm_inr if service_comm_inr > 0 else (amt * comm_rate if comm_rate > 0 else amt))
                service_commission += comm
                item_comm_type = "service"

            monthly_sales += amt
            daily_comms.append({
                "date": (m.get("date") or "")[:10],
                "type": item_comm_type,
                "name": m.get("item_name") or "Manual Service Entry",
                "client_name": m.get("client_name") or "Walk-in",
                "price": amt,
                "commission": round(comm, 2),
                "order_id": m.get("order_id") or m.get("id"),
                "item_idx": m.get("item_idx") or 0
            })

        processed_lead_order_keys = set(
            (str(c.get("lead_id") or "").strip(), c.get("date"), round(float(c.get("price") or 0), 2)) 
            for c in daily_comms if c.get("lead_id")
        )

        for p in [p for p in all_lead_payments if str(p.get("recorded_by_id") or "").strip() == emp_id]:
            p_lead_id = str(p.get("lead_id") or "").strip()
            p_date = (p.get("timestamp") or "")[:10]
            amt = float(p.get("amount") or 0)
            p_type = (p.get("type") or "").strip().lower()

            # Skip tokens - commission is only on converting
            if p_type == "token":
                continue

            # Prevent double-counting if this lead payment was already captured via orders table
            if (p_lead_id, p_date, round(amt, 2)) in processed_lead_order_keys:
                continue

            if custom_commission_enabled and commission_slabs:
                comm = calculate_sales_commission(amt, commission_slabs, comm_rate, service_comm_inr, commission_type)
            else:
                if commission_type in ["₹", "INR"] and service_comm_inr > 0:
                    comm = service_comm_inr
                else:
                    comm = amt * comm_rate if comm_rate > 0 else 0.0

            sales_commission += comm
            monthly_sales += amt
            daily_comms.append({
                "date": p_date,
                "type": "sales",
                "name": p.get("payment_method") or "Payment",
                "client_name": p.get("client_name") or "Lead Client",
                "price": amt,
                "commission": round(comm, 2),
                "lead_id": p.get("lead_id"),
                "payment_id": p.get("id") or p.get("timestamp")
            })

        total_daily_commission = service_commission + product_commission + package_commission + membership_commission + sales_commission

        # Attendance
        emp_att = []
        for att in all_attendance:
            att_data = att.get("data") if ("data" in att and isinstance(att.get("data"), dict)) else att
            if str(att_data.get("user_id") or "").strip() == emp_id:
                d = att_data.get("date") or ""
                if d.startswith(filter_val):
                    emp_att.append(att_data)

        present_days = len([a for a in emp_att if a.get("status") == "present"])
        leave_days = len([a for a in emp_att if a.get("status") in ["leave", "approved_leave"]])
        weekoff_days = len([a for a in emp_att if a.get("status") == "weekoff"])
        late_days = len([a for a in emp_att if a.get("is_late")])

        unpaid_leaves = max(0, days_in_month - present_days - leave_days - weekoff_days)
        weekoffs_cancelled = unpaid_leaves >= 5
        late_penalty = max(0, (late_days - 3)) * 100 if late_days > 3 else 0
        per_day = base_salary / days_in_month if days_in_month > 0 else 0
        attendance_deduction = per_day * unpaid_leaves
        total_payout = base_salary - attendance_deduction - late_penalty + total_daily_commission

        # Group by date
        grouped = {}
        for c in daily_comms:
            d = c["date"]
            if d not in grouped:
                grouped[d] = {"date": d, "items": [], "services_count": 0, "total_sales": 0.0, "total_commission": 0.0}
            grouped[d]["items"].append(c)
            grouped[d]["services_count"] += 1
            grouped[d]["total_sales"] += c["price"]
            grouped[d]["total_commission"] += c["commission"]

        grouped_list = sorted(grouped.values(), key=lambda x: x["date"], reverse=True)

        payroll_data.append({
            "id": emp_id,
            "name": emp.get("name"),
            "email": emp.get("email"),
            "role": emp.get("role") or "employee",
            "branch": cfg.get("branch") or meta.get("branch") or emp.get("branch") or "Main",
            "base_salary": base_salary,
            "commission_rate": comm_rate,
            "custom_commission_enabled": custom_commission_enabled,
            "commission_slabs": commission_slabs,
            "commission_type": commission_type,
            "service_commission_inr": service_comm_inr,
            "product_commission_rate": product_comm_rate,
            "product_commission_inr": product_comm_inr,
            "package_commission_rate": package_comm_rate,
            "package_commission_inr": package_comm_inr,
            "membership_commission_rate": membership_comm_rate,
            "membership_commission_inr": membership_comm_inr,
            "wigfitting_commission_rate": wigfitting_comm_rate,
            "wigfitting_commission_inr": wigfitting_comm_inr,
            "allowed_weekoffs": allowed_weekoffs,
            "monthly_sales": round(monthly_sales, 2),
            "service_commission": round(service_commission, 2),
            "sales_commission": round(sales_commission, 2),
            "product_commission": round(product_commission, 2),
            "package_commission": round(package_commission, 2),
            "membership_commission": round(membership_commission, 2),
            "total_daily_commission": round(total_daily_commission, 2),
            "attendance_deduction": round(attendance_deduction, 2),
            "late_penalty": round(late_penalty, 2),
            "total_payout": round(total_payout, 2),
            "attendance_details": {
                "present_days": present_days,
                "leave_days": leave_days,
                "weekoffs_taken": weekoff_days,
                "unpaid_leaves": unpaid_leaves,
                "late_days": late_days,
                "weekoffs_cancelled": weekoffs_cancelled,
            },
            "daily_commissions": grouped_list,
        })

    return payroll_data


@router.get("/admin/reports")
def get_reports(month: Optional[str] = Query(None), branch: Optional[str] = None, user: dict = Depends(require_admin)):
    filter_val = month if month else now_iso()[:7]

    emp_query = supabase.table("users").select("*").in_("role", ["employee", "sales", "service"])
    if branch and branch != "All Branches":
        emp_query = emp_query.eq("branch", branch)
    employees = emp_query.execute().data

    try:
        ms_query = supabase.table("manual_sales").select("*").ilike("date", f"{filter_val}%")
        if branch and branch != "All Branches":
            ms_query = ms_query.eq("branch", branch)
        manual_sales = ms_query.execute().data
    except:
        manual_sales = []

    leads_query = supabase.table("leads").select("id,assigned_to,source,data,status,created_at,updated_at,branch,section,is_repeated")
    if branch and branch != "All Branches":
        leads_query = leads_query.eq("branch", branch)
    leads = leads_query.execute().data

    calls_query = supabase.table("calls").select("user_id,timestamp").ilike("timestamp", f"{filter_val}%")
    calls = calls_query.execute().data

    leads_by_emp = {}
    all_payments = []

    for d in leads:
        emp_id = d.get("assigned_to")
        lead_source = (d.get("source") or "").strip().lower()
        lead_status = (d.get("status") or "").strip().lower()
        is_repeated = bool(d.get("is_repeated")) or ("repeat" in lead_source)

        if not emp_id or emp_id == "walkin": continue
        if lead_source in ["walk-in", "walkin", "direct", "walk in", "billing"]: continue
        if is_repeated: continue
        if lead_status not in ["converted", "closed"]: continue

        created_at = d.get("created_at") or ""
        if created_at.startswith(filter_val) and emp_id:
            leads_by_emp.setdefault(emp_id, []).append(d)

        payments = (d.get("data") or {}).get("payments") or []
        for p in payments:
            if isinstance(p, dict):
                if (p.get("type") or "").strip().lower() == "token": continue
                ts = p.get("timestamp") or d.get("updated_at") or ""
                pc = dict(p)
                pc["timestamp"] = ts
                pc["recorded_by_id"] = emp_id
                all_payments.append(pc)

    calls_by_emp = {}
    for c in calls:
        uid = c.get("user_id")
        if uid:
            calls_by_emp[uid] = calls_by_emp.get(uid, 0) + 1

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

    reports = []
    for emp in employees:
        emp_id = str(emp.get("id", "")).strip()
        emp_payments = [p for p in all_payments if p.get("recorded_by_id") == emp_id and p.get("timestamp", "").startswith(filter_val)]
        emp_manual = [s for s in manual_sales if s.get("employee_id") == emp_id and s.get("date", "").startswith(filter_val)]

        total_sales = sum(float(p.get("amount") or 0) for p in emp_payments) + sum(float(s.get("amount") or 0) for s in emp_manual)
        total_calls = calls_by_emp.get(emp_id, 0)
        emp_leads = leads_by_emp.get(emp_id, [])
        conversion_rate = round((len(emp_leads) / total_calls * 100), 2) if total_calls > 0 else 0

        target_val = meta_map.get(emp_id, {}).get("monthly_target") or emp.get("monthly_target")
        try:
            emp_target = float(target_val) if target_val and float(target_val) > 0 else 100000.0
        except (ValueError, TypeError):
            emp_target = 100000.0

        reports.append({
            "employee_id": emp_id,
            "employee_name": emp.get("name"),
            "role": emp.get("role"),
            "total_sales": total_sales,
            "total_calls": total_calls,
            "conversion_rate": conversion_rate,
            "target": emp_target
        })

    return reports
