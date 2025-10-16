# app.py
from flask import Flask, request, jsonify
from flask_cors import CORS
from datetime import datetime
from collections import defaultdict

app = Flask(__name__)
CORS(app)  # allow JS frontend to call these APIs from the browser

# ---------------------------
# In-memory "database"
# ---------------------------
data = {
    "expenses": [],   # each: {amount: float, category: str, date: "YYYY-MM-DD", description: str}
    "incomes":  [],   # each: {amount: float, source: str, date: "YYYY-MM-DD"}
    "budget":  None,  # float or None
    "categories": ["Food", "Transport", "Shopping", "Bills"]
}

# ---------------------------
# Helpers
# ---------------------------
def today():
    return datetime.today()

def parse_date(d):
    """Return datetime.date or None if invalid/empty."""
    if not d:
        return None
    try:
        return datetime.strptime(d, "%Y-%m-%d").date()
    except Exception:
        return None

def is_in_current_month(date_str):
    d = parse_date(date_str)
    if not d:
        return False
    now = today().date()
    return d.year == now.year and d.month == now.month

def is_in_current_year(date_str):
    d = parse_date(date_str)
    if not d:
        return False
    now = today().date()
    return d.year == now.year

def filter_by_period(items, period: str):
    """period in {'monthly','annual','all'}"""
    if period == "monthly":
        return [x for x in items if is_in_current_month(x.get("date"))]
    if period == "annual":
        return [x for x in items if is_in_current_year(x.get("date"))]
    return items  # "all" or anything else

def ok_amount(v):
    try:
        return float(v)
    except Exception:
        return None

def clamp_index(arr, idx):
    return 0 <= idx < len(arr)

# ---------------------------
# Health
# ---------------------------
@app.route("/api/health", methods=["GET"])
def health():
    return jsonify({"status": "ok"}), 200

# ---------------------------
# Expenses (list + create)
# ---------------------------
@app.route("/api/expenses", methods=["GET", "POST"])
def expenses():
    if request.method == "POST":
        payload = request.get_json(silent=True) or {}
        amt = ok_amount(payload.get("amount"))
        if amt is None:
            return jsonify({"error": "Invalid or missing 'amount'"}), 400
        item = {
            "amount": amt,
            "category": (payload.get("category") or "").strip() or "Uncategorized",
            "date": payload.get("date") or "",
            "description": payload.get("description") or ""
        }
        data["expenses"].append(item)
        return jsonify({"message": "Expense added", "index": len(data["expenses"]) - 1, "item": item}), 201

    # GET (optional filtering)
    period = request.args.get("period", "all")  # monthly | annual | all
    arr = filter_by_period(data["expenses"], period)
    return jsonify(arr)

# Expense by index (read / update / delete)
@app.route("/api/expenses/<int:idx>", methods=["GET", "PUT", "DELETE"])
def expense_by_idx(idx):
    if not clamp_index(data["expenses"], idx):
        return jsonify({"error": "Expense not found"}), 404

    if request.method == "GET":
        return jsonify(data["expenses"][idx])

    if request.method == "PUT":
        payload = request.get_json(silent=True) or {}
        item = data["expenses"][idx]
        if "amount" in payload:
            amt = ok_amount(payload["amount"])
            if amt is None:
                return jsonify({"error": "Invalid 'amount'"}), 400
            item["amount"] = amt
        if "category" in payload:
            item["category"] = (payload["category"] or "").strip() or item["category"]
        if "date" in payload:
            item["date"] = payload["date"] or item["date"]
        if "description" in payload:
            item["description"] = payload["description"] or item["description"]
        return jsonify({"message": "Expense updated", "item": item})

    # DELETE
    removed = data["expenses"].pop(idx)
    return jsonify({"message": "Expense deleted", "item": removed})

# ---------------------------
# Incomes (list + create)
# ---------------------------
@app.route("/api/incomes", methods=["GET", "POST"])
def incomes():
    if request.method == "POST":
        payload = request.get_json(silent=True) or {}
        amt = ok_amount(payload.get("amount"))
        if amt is None:
            return jsonify({"error": "Invalid or missing 'amount'"}), 400
        item = {
            "amount": amt,
            "source": (payload.get("source") or "").strip() or "Other",
            "date": payload.get("date") or ""
        }
        data["incomes"].append(item)
        return jsonify({"message": "Income added", "index": len(data["incomes"]) - 1, "item": item}), 201

    # GET (optional filtering)
    period = request.args.get("period", "all")  # monthly | annual | all
    arr = filter_by_period(data["incomes"], period)
    return jsonify(arr)

# Income by index (read / update / delete)
@app.route("/api/incomes/<int:idx>", methods=["GET", "PUT", "DELETE"])
def income_by_idx(idx):
    if not clamp_index(data["incomes"], idx):
        return jsonify({"error": "Income not found"}), 404

    if request.method == "GET":
        return jsonify(data["incomes"][idx])

    if request.method == "PUT":
        payload = request.get_json(silent=True) or {}
        item = data["incomes"][idx]
        if "amount" in payload:
            amt = ok_amount(payload["amount"])
            if amt is None:
                return jsonify({"error": "Invalid 'amount'"}), 400
            item["amount"] = amt
        if "source" in payload:
            item["source"] = (payload["source"] or "").strip() or item["source"]
        if "date" in payload:
            item["date"] = payload["date"] or item["date"]
        return jsonify({"message": "Income updated", "item": item})

    # DELETE
    removed = data["incomes"].pop(idx)
    return jsonify({"message": "Income deleted", "item": removed})

# ---------------------------
# Categories (list / add / delete)
# ---------------------------
@app.route("/api/categories", methods=["GET", "POST", "DELETE"])
def categories():
    if request.method == "GET":
        return jsonify(data["categories"])

    if request.method == "POST":
        payload = request.get_json(silent=True) or {}
        name = (payload.get("name") or "").strip()
        if not name:
            return jsonify({"error": "Missing 'name'"}), 400
        if name not in data["categories"]:
            data["categories"].append(name)
        return jsonify({"message": "Category added", "categories": data["categories"]})

    # DELETE (expects {"name": "..."})
    payload = request.get_json(silent=True) or {}
    name = (payload.get("name") or "").strip()
    if not name:
        return jsonify({"error": "Missing 'name'"}), 400
    try:
        data["categories"].remove(name)
        return jsonify({"message": "Category deleted", "categories": data["categories"]})
    except ValueError:
        return jsonify({"error": "Category not found"}), 404

# ---------------------------
# Budget (get / set / clear)
# ---------------------------
@app.route("/api/budget", methods=["GET", "POST", "DELETE"])
def budget():
    if request.method == "POST":
        payload = request.get_json(silent=True) or {}
        amt = ok_amount(payload.get("budget"))
        if amt is None:
            return jsonify({"error": "Invalid or missing 'budget'"}), 400
        data["budget"] = amt
        return jsonify({"message": "Budget set", "budget": data["budget"]}), 200

    if request.method == "DELETE":
        data["budget"] = None
        return jsonify({"message": "Budget cleared"}), 200

    return jsonify({"budget": data["budget"]})

# ---------------------------
# Summary (totals)
# ---------------------------
@app.route("/api/summary", methods=["GET"])
def summary():
    period = request.args.get("period", "all")  # monthly | annual | all
    exps = filter_by_period(data["expenses"], period)
    incs = filter_by_period(data["incomes"], period)

    total_income  = sum(i.get("amount") or 0 for i in incs)
    total_expense = sum(e.get("amount") or 0 for e in exps)
    savings = total_income - total_expense
    return jsonify({
        "period": period,
        "total_income": total_income,
        "total_expense": total_expense,
        "savings": savings,
        "budget": data["budget"]
    })

# ---------------------------
# Analytics: monthly totals (by YYYY-MM)
# Optional: ?year=2025 or omit for "all years"
# ---------------------------
@app.route("/api/analytics/monthly", methods=["GET"])
def analytics_monthly():
    year = request.args.get("year", type=int)
    totals = defaultdict(float)  # "YYYY-MM" -> sum
    for e in data["expenses"]:
        d = parse_date(e.get("date"))
        if not d:
            continue
        if year and d.year != year:
            continue
        key = f"{d.year:04d}-{d.month:02d}"
        totals[key] += float(e.get("amount") or 0)
    # Return ordered by date
    out = dict(sorted(totals.items()))
    return jsonify(out)

# ---------------------------
# Analytics: by category (period filter)
# /api/analytics/by-category?period=monthly|annual|all
# ---------------------------
@app.route("/api/analytics/by-category", methods=["GET"])
def analytics_by_category():
    period = request.args.get("period", "all")
    exps = filter_by_period(data["expenses"], period)
    cat_totals = defaultdict(float)
    for e in exps:
        cat = (e.get("category") or "Uncategorized").strip() or "Uncategorized"
        cat_totals[cat] += float(e.get("amount") or 0)
    # sort desc by amount
    out = dict(sorted(cat_totals.items(), key=lambda kv: kv[1], reverse=True))
    return jsonify({"period": period, "totals": out})

# ---------------------------
# Reset everything
# ---------------------------
@app.route("/api/reset", methods=["POST"])
def reset():
    data["expenses"].clear()
    data["incomes"].clear()
    data["budget"] = None
    data["categories"] = ["Food", "Transport", "Shopping", "Bills"]
    return jsonify({"message": "All data cleared"})

# ---------------------------
# Run
# ---------------------------
if __name__ == "__main__":
    # For local dev: python app.py
    app.run(debug=True)
