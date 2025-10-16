// =================== CONFIG ===================
// TOP OF script.js
const API_BASE = "http://127.0.0.1:5000";

// =================== STATE ===================
let expenses = [];
let incomes = [];
let categories = [];
let budget = null;

// Period state for dashboard views (monthly | annual)
let period = localStorage.getItem("period") || "monthly";

// Detect user currency automatically (for UI only)
const userLocale = navigator.language || "en-US";
const currency =
  new Intl.NumberFormat(userLocale, { style: "currency", currency: "USD" })
    .resolvedOptions().currency || "USD";

// =================== HTTP HELPERS ===================
async function fetchJSON(path, options = {}) {
  const res = await fetch(API_BASE + path, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  if (!res.ok) {
    const msg = await res.text().catch(() => "");
    throw new Error(`${res.status} ${res.statusText} — ${msg}`);
  }
  return res.json();
}

function safeAlert(msg) {
  console.error(msg);
  try { alert(msg); } catch {}
}

// =================== UTILS ===================
function formatCurrency(amount) {
  return new Intl.NumberFormat(userLocale, {
    style: "currency",
    currency: currency,
    minimumFractionDigits: 2
  }).format(amount || 0);
}

function isInCurrentMonth(dateStr) {
  if (!dateStr) return false;
  const d = new Date(dateStr);
  const now = new Date();
  return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
}

function isInCurrentYear(dateStr) {
  if (!dateStr) return false;
  const d = new Date(dateStr);
  const now = new Date();
  return d.getFullYear() === now.getFullYear();
}

function filterByPeriod(arr) {
  if (period === "monthly") return arr.filter(x => isInCurrentMonth(x.date));
  if (period === "annual")  return arr.filter(x => isInCurrentYear(x.date));
  return arr;
}

// =================== INITIAL LOAD ===================
async function loadAllFromAPI() {
  try {
    // Parallelize reads
    const [exp, inc, cats, bud] = await Promise.all([
      fetchJSON("/api/expenses?period=all"),
      fetchJSON("/api/incomes?period=all"),
      fetchJSON("/api/categories"),
      fetchJSON("/api/budget"),
    ]);

    expenses = exp || [];
    incomes  = inc || [];
    categories = cats || ["Food", "Transport", "Shopping", "Bills"];
    budget = (bud && typeof bud.budget !== "undefined") ? bud.budget : null;

    populateCategoryDropdowns();
    renderAll();
  } catch (err) {
    safeAlert("Could not load from server. Check if Flask is running and CORS is enabled.");
    console.error(err);
    // fallback: keep empty state to avoid UI crash
    renderAll();
  }
}

// =================== UI POPULATION ===================
function populateCategoryDropdowns() {
  const addSelect = document.getElementById("category");
  if (!addSelect) return;
  addSelect.innerHTML = "";
  categories.forEach(cat => {
    const option = document.createElement("option");
    option.value = cat;
    option.textContent = cat;
    addSelect.appendChild(option);
  });
}

// =================== NAVIGATION ===================
document.querySelectorAll(".nav-item").forEach(item => {
  item.addEventListener("click", () => {
    document.querySelectorAll(".nav-item").forEach(el => el.classList.remove("active"));
    item.classList.add("active");
    document.querySelectorAll(".page-section").forEach(sec => sec.style.display = "none");
    document.getElementById(item.getAttribute("data-section")).style.display = "block";
  });
});

// =================== ADD EXPENSE ===================
const expenseForm = document.getElementById("expense-form");
if (expenseForm) {
  expenseForm.addEventListener("submit", async function (e) {
    e.preventDefault();
    let category = document.getElementById("category").value;
    const newCat = document.getElementById("new-category").value.trim();

    try {
      if (newCat && !categories.includes(newCat)) {
        await fetchJSON("/api/categories", {
          method: "POST",
          body: JSON.stringify({ name: newCat })
        });
        categories.push(newCat);
        populateCategoryDropdowns();
        category = newCat;
      }

      const payload = {
        amount: parseFloat(document.getElementById("amount").value),
        category,
        date: document.getElementById("date").value,
        description: document.getElementById("description").value,
      };

      await fetchJSON("/api/expenses", { method: "POST", body: JSON.stringify(payload) });
      // re-fetch list to get latest indices/order
      expenses = await fetchJSON("/api/expenses?period=all");
      renderAll();
      e.target.reset();
    } catch (err) {
      safeAlert("Failed to add expense.");
      console.error(err);
    }
  });
}

// =================== ADD INCOME ===================
const incomeForm = document.getElementById("income-form");
if (incomeForm) {
  incomeForm.addEventListener("submit", async function (e) {
    e.preventDefault();
    try {
      const payload = {
        amount: parseFloat(document.getElementById("income-amount").value),
        source: document.getElementById("income-source").value,
        date: document.getElementById("income-date").value,
      };
      await fetchJSON("/api/incomes", { method: "POST", body: JSON.stringify(payload) });
      incomes = await fetchJSON("/api/incomes?period=all");
      renderAll();
      e.target.reset();
    } catch (err) {
      safeAlert("Failed to add income.");
      console.error(err);
    }
  });
}

// =================== BUDGET ===================
const setBudgetBtn = document.getElementById("set-budget");
if (setBudgetBtn) {
  setBudgetBtn.addEventListener("click", async () => {
    try {
      const val = document.getElementById("budget").value;
      const newBudget = isNaN(parseFloat(val)) ? null : parseFloat(val);
      if (newBudget === null) {
        // clear budget on server
        await fetchJSON("/api/budget", { method: "DELETE" });
        budget = null;
      } else {
        const res = await fetchJSON("/api/budget", {
          method: "POST",
          body: JSON.stringify({ budget: newBudget })
        });
        budget = res.budget;
      }
      renderAll();
    } catch (err) {
      safeAlert("Failed to set budget.");
      console.error(err);
    }
  });
}

// =================== RENDER HELPERS ===================
function renderTable(tbodyId, arr, fields, type) {
  const tbody = document.getElementById(tbodyId);
  if (!tbody) return;
  tbody.innerHTML = "";

  arr.forEach((item, index) => {
    const tr = document.createElement("tr");

    const cells = fields.map(f => {
      if (f === "amount") return `<td class="text-right">${formatCurrency(item[f])}</td>`;
      return `<td>${item[f] ?? ""}</td>`;
    }).join("");

    const deleteBtn = `
      <td class="text-right">
        <button class="delete-btn" data-type="${type}" data-index="${index}" title="Delete" aria-label="Delete row">
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
            <path d="M9 3V4H4V6H5V19C5 20.1 5.9 21 7 21H17C18.1 21 19 20.1 19 19V6H20V4H15V3H9ZM7 6H17V19H7V6Z"/>
          </svg>
        </button>
      </td>
    `;

    tr.innerHTML = cells + deleteBtn;
    tbody.appendChild(tr);
  });
}

// Delete buttons (works even when clicking SVG)
document.addEventListener("click", async function (e) {
  const btn = e.target.closest(".delete-btn");
  if (!btn) return;

  const type = btn.dataset.type;
  const index = Number(btn.dataset.index);

  try {
    if (type === "expense") {
      await fetchJSON(`/api/expenses/${index}`, { method: "DELETE" });
      expenses = await fetchJSON("/api/expenses?period=all");
    } else if (type === "income") {
      await fetchJSON(`/api/incomes/${index}`, { method: "DELETE" });
      incomes = await fetchJSON("/api/incomes?period=all");
    }
    renderAll();
  } catch (err) {
    safeAlert("Delete failed. If indices got out of sync, reload the page.");
    console.error(err);
  }
});

// =================== SUMMARY & CHARTS ===================
function renderSummary(incomesArr = incomes, expensesArr = expenses) {
  const totalIncome  = incomesArr.reduce((acc, i) => acc + (i.amount || 0), 0);
  const totalExpense = expensesArr.reduce((acc, e) => acc + (e.amount || 0), 0);
  const savings = totalIncome - totalExpense;

  document.getElementById("total-income").innerText  = formatCurrency(totalIncome);
  document.getElementById("total-expense").innerText = formatCurrency(totalExpense);
  document.getElementById("savings").innerText       = formatCurrency(savings);

  if (budget !== null && typeof budget !== "undefined") {
    const percent = Math.min((totalExpense / budget) * 100, 100);
    const progressBar = document.getElementById("budget-progress");

    progressBar.style.width = percent + "%";
    progressBar.textContent = Math.floor(percent) + "%";

    if (percent < 70) {
      progressBar.style.background = "linear-gradient(90deg, #34d399, #10b981)";
    } else if (percent < 90) {
      progressBar.style.background = "linear-gradient(90deg, #facc15, #eab308)";
    } else {
      progressBar.style.background = "linear-gradient(90deg, #f87171, #ef4444)";
    }

    document.getElementById("budget-status").innerText =
      `Spent ${formatCurrency(totalExpense)} of ${formatCurrency(budget)} (${period === "monthly" ? "this month" : "this year"})`;
  } else {
    document.getElementById("budget-progress").style.width = "0%";
    document.getElementById("budget-status").innerText = "No budget set";
  }
}

let categoryChart, monthlyChart;

async function renderCharts(expensesArr = expenses) {
  if (categoryChart) categoryChart.destroy();
  if (monthlyChart) monthlyChart.destroy();

  // ---- Donut: by category (ask server for the filtered period) ----
  // period affects donut (monthly vs annual vs all)
  let catTotals = {};
  try {
    const res = await fetchJSON(`/api/analytics/by-category?period=${encodeURIComponent(period)}`);
    catTotals = (res && res.totals) || {};
  } catch (err) {
    console.warn("Category analytics failed, falling back to client calc.", err);
    // fallback compute locally on filtered set
    const filtered = filterByPeriod(expensesArr);
    filtered.forEach(e => {
      catTotals[e.category || "Uncategorized"] = (catTotals[e.category || "Uncategorized"] || 0) + (e.amount || 0);
    });
  }

  // ---- Bar: monthly or annual series ----
  let labels = [];
  let values = [];

  try {
    if (period === "monthly") {
      // current year monthly totals from server
      const year = new Date().getFullYear();
      const monthly = await fetchJSON(`/api/analytics/monthly?year=${year}`);
      // monthly is like { "2025-01": 123, ... } — build sorted labels
      const entries = Object.entries(monthly).sort(([a], [b]) => a.localeCompare(b));
      labels = entries.map(([ym]) => {
        const [y, m] = ym.split("-");
        const date = new Date(Number(y), Number(m) - 1, 1);
        return date.toLocaleString("default", { month: "short", year: "numeric" });
      });
      values = entries.map(([, v]) => v);
    } else {
      // Annual: aggregate by year using full expenses (server already filtered for donut)
      const yearTotals = {};
      expenses.forEach(e => {
        if (!e.date) return;
        const y = new Date(e.date).getFullYear();
        if (!y) return;
        yearTotals[y] = (yearTotals[y] || 0) + (e.amount || 0);
      });
      const entries = Object.entries(yearTotals).sort(([a],[b]) => Number(a) - Number(b));
      labels = entries.map(([y]) => String(y));
      values = entries.map(([, v]) => v);
    }
  } catch (err) {
    console.warn("Series analytics failed, falling back to client calc.", err);
    // fallback client calc for monthly
    const map = {};
    expenses.forEach(e => {
      if (!e.date) return;
      if (period === "monthly") {
        const key = new Date(e.date).toLocaleString("default", { month: "short", year: "numeric" });
        map[key] = (map[key] || 0) + (e.amount || 0);
      } else {
        const key = String(new Date(e.date).getFullYear());
        map[key] = (map[key] || 0) + (e.amount || 0);
      }
    });
    const entries = Object.entries(map);
    // try to sort by actual date
    if (period === "monthly") {
      entries.sort((a, b) => {
        const da = new Date(a[0]);
        const db = new Date(b[0]);
        return da - db;
      });
    } else {
      entries.sort((a, b) => Number(a[0]) - Number(b[0]));
    }
    labels = entries.map(([k]) => k);
    values = entries.map(([, v]) => v);
  }

  // If no data, render empty charts gracefully
  const hasAnyExpense = (expensesArr.length > 0);

  const pastelColors = ["#A7D8FF", "#FFE599", "#B5EAD7", "#FFB7B2", "#D5C6E0", "#F9D1FF", "#D1E8FF", "#FFD1DC"];
  const pastelHover  = ["#7CC4FA", "#FFD966", "#99DFC1", "#FF9AA2", "#BCA8D9", "#F3B7FF", "#BBD8FF", "#FFB8C6"];

  const ctxCategory = document.getElementById("categoryChart").getContext("2d");
  categoryChart = new Chart(ctxCategory, {
    type: hasAnyExpense ? "doughnut" : "doughnut",
    data: hasAnyExpense ? {
      labels: Object.keys(catTotals),
      datasets: [{
        data: Object.values(catTotals),
        backgroundColor: pastelColors,
        hoverBackgroundColor: pastelHover,
        borderWidth: 1
      }]
    } : {
      labels: ["No Data"], datasets: [{ data: [1], backgroundColor: ["#e5e7eb"] }]
    },
    options: {
      responsive: true,
      plugins: {
        legend: { position: "bottom", labels: { color: "#374151" } },
        tooltip: { enabled: true }
      }
    }
  });

  const ctxMonthly = document.getElementById("monthlyChart").getContext("2d");
  monthlyChart = new Chart(ctxMonthly, {
    type: "bar",
    data: hasAnyExpense ? {
      labels,
      datasets: [{
        label: period === "monthly" ? "Expenses by Month" : "Expenses by Year",
        data: values,
        backgroundColor: "#A7D8FF",
        hoverBackgroundColor: "#7CC4FA",
        borderRadius: 8
      }]
    } : {
      labels: ["No Data"], datasets: [{ data: [0], backgroundColor: "#e5e7eb" }]
    },
    options: {
      responsive: true,
      plugins: { legend: { display: false }, tooltip: { enabled: true } },
      scales: {
        x: { ticks: { color: "#6b7280" }, grid: { display: false } },
        y: { ticks: { color: "#6b7280" }, grid: { color: "#f3f4f6" } }
      }
    }
  });
}

// =================== MAIN RENDER ===================
function renderAll() {
  // Tables render full history (not filtered)
  renderTable("expense-table-body", expenses, ["date", "category", "description", "amount"], "expense");
  renderTable("add-expense-table-body", expenses, ["date", "category", "description", "amount"], "expense");
  renderTable("income-table-body", incomes, ["date", "source", "amount"], "income");

  // Filter for summaries/charts
  const filteredExpenses = filterByPeriod(expenses);
  const filteredIncomes  = filterByPeriod(incomes);

  renderSummary(filteredIncomes, filteredExpenses);
  renderCharts(filteredExpenses);
}

// =================== PERIOD TOGGLE (Monthly/Annual) ===================
document.addEventListener("click", (e) => {
  const btn = e.target.closest(".period-btn");
  if (!btn) return;

  period = btn.dataset.period; // "monthly" | "annual"
  localStorage.setItem("period", period);

  document.querySelectorAll(".period-btn").forEach(b => b.classList.remove("active"));
  btn.classList.add("active");

  renderAll();
});

// Set active state on load if toggle exists
window.addEventListener("DOMContentLoaded", () => {
  const activeBtn = document.querySelector(`.period-btn[data-period="${period}"]`);
  if (activeBtn) {
    document.querySelectorAll(".period-btn").forEach(b => b.classList.remove("active"));
    activeBtn.classList.add("active");
  }
});

// =================== INITIAL RENDER (after fetching from API) ===================
loadAllFromAPI();

// =================== SETTINGS: EXPORTS (Excel / PDF) ===================
// Reuse your existing export logic; it now reads from state arrays (already loaded from API).
const exportBtn = document.getElementById("export-data");
if (exportBtn) {
  exportBtn.addEventListener("click", () => {
    try {
      function getCurrencySymbol(code = "USD", locale = userLocale) {
        try {
          const parts = new Intl.NumberFormat(locale, {
            style: "currency",
            currency: code,
            currencyDisplay: "narrowSymbol",
            minimumFractionDigits: 2
          }).formatToParts(1);
          const symPart = parts.find(p => p.type === "currency");
          return symPart ? symPart.value : code;
        } catch {
          return code;
        }
      }
      const currencySymbol = getCurrencySymbol(currency, userLocale);
      const excelCurrencyFormat = `[$${currencySymbol}] #,##0.00`;

      const expRows = [
        ["Date", "Category", "Description", `Amount (${currency})`],
        ...expenses.map(e => [e.date || "", e.category || "", e.description || "", Number(e.amount || 0)])
      ];
      const incRows = [
        ["Date", "Source", `Amount (${currency})`],
        ...incomes.map(i => [i.date || "", i.source || "", Number(i.amount || 0)])
      ];
      const catRows = [["Category"], ...categories.map(c => [c])];
      const budRows = [["Budget"], [budget == null ? "" : Number(budget)]];

      const wb = XLSX.utils.book_new();
      const wsExpenses = XLSX.utils.aoa_to_sheet(expRows);
      const wsIncomes  = XLSX.utils.aoa_to_sheet(incRows);
      const wsCats     = XLSX.utils.aoa_to_sheet(catRows);
      const wsBudget   = XLSX.utils.aoa_to_sheet(budRows);

      wsExpenses["!freeze"] = { xSplit: 0, ySplit: 1 };
      wsIncomes["!freeze"]  = { xSplit: 0, ySplit: 1 };

      function autofit(ws, rows) {
        const widths = rows[0].map((_, colIdx) => {
          const maxLen = rows.reduce((m, r) => Math.max(m, String(r[colIdx] ?? "").length), 0);
          return { wch: Math.min(Math.max(maxLen + 2, 10), 45) };
        });
        ws["!cols"] = widths;
      }
      autofit(wsExpenses, expRows);
      autofit(wsIncomes,  incRows);
      autofit(wsCats,     catRows);
      autofit(wsBudget,   budRows);

      function formatCurrencyColumn(ws, colLetter) {
        const range = XLSX.utils.decode_range(ws["!ref"]);
        for (let r = range.s.r + 1; r <= range.e.r; r++) {
          const addr = `${colLetter}${r + 1}`;
          const cell = ws[addr];
          if (!cell) continue;
          cell.t = "n";
          cell.z = excelCurrencyFormat;
        }
      }
      formatCurrencyColumn(wsExpenses, "D");
      formatCurrencyColumn(wsIncomes,  "C");
      if (wsBudget["A2"]) { wsBudget["A2"].t = "n"; wsBudget["A2"].z = excelCurrencyFormat; }

      const d = new Date();
      const filename = `ExpenseTracker_${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}.xlsx`;
      XLSX.writeFile(wb, filename);
    } catch (err) {
      console.error("Excel export failed:", err);
      alert("Sorry, export failed. Check the console for details.");
    }
  });
}

// ----- PDF export (unchanged logic, just uses current state) -----
const reportBtn = document.getElementById("export-report");
if (reportBtn) {
  reportBtn.addEventListener("click", async (e) => {
    e.preventDefault();
    try {
      if (!window.jspdf || !window.jspdf.jsPDF) {
        alert("PDF generator not loaded. Check jsPDF script order.");
        return;
      }
      const { jsPDF } = window.jspdf;

      const activeNav = document.querySelector(".nav-item.active");
      const prevSectionId = activeNav ? activeNav.getAttribute("data-section") : "dashboard";
      const sections = document.querySelectorAll(".page-section");
      sections.forEach(s => (s.style.display = "none"));
      document.getElementById("dashboard").style.display = "block";

      const nextFrame = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      const prevPeriod = period;
      const doc = new jsPDF({ orientation: "p", unit: "pt", format: "a4" });
      const pageW = doc.internal.pageSize.getWidth();
      const pageH = doc.internal.pageSize.getHeight();
      const margin = 36;
      let y = margin;

      function addTitle(t) {
        doc.setFont("helvetica", "bold"); doc.setFontSize(18);
        doc.text(t, margin, y); y += 20;
        doc.setFont("helvetica", "normal"); doc.setFontSize(11);
      }
      function addSubTitle(t) {
        doc.setFont("helvetica", "bold"); doc.setFontSize(13);
        doc.text(t, margin, y); y += 16;
        doc.setFont("helvetica", "normal"); doc.setFontSize(11);
      }
      function addKV(key, val, x, yLine) {
        doc.setFont("helvetica", "bold"); doc.text(key, x, yLine);
        doc.setFont("helvetica", "normal"); doc.text(val, x + 120, yLine);
      }
      function addChartFromImage(dataUrl, w) {
        const img = new Image();
        return new Promise(resolve => {
          img.onload = () => {
            const ratio = img.height / img.width;
            const h = w * ratio;
            if (y + h > pageH - margin) { doc.addPage(); y = margin; }
            doc.addImage(dataUrl, "PNG", margin, y, w, h);
            y += h + 14;
            resolve();
          };
          img.src = dataUrl;
        });
      }
      async function captureChart(chartInstance, w = pageW - margin*2) {
        if (!chartInstance) return;
        chartInstance.resize();
        chartInstance.update();
        await nextFrame();
        const dataUrl = chartInstance.toBase64Image();
        if (dataUrl) await addChartFromImage(dataUrl, w);
      }

      // Title & timestamp
      addTitle("Expense Tracker Report");
      doc.text(`Generated: ${new Date().toLocaleString()}`, margin, y); y += 18;

      // Key metrics (this month)
      const mExpenses = expenses.filter(x => isInCurrentMonth(x.date));
      const mIncomes  = incomes.filter(x => isInCurrentMonth(x.date));
      const totalIncM = mIncomes.reduce((a,i)=>a+(i.amount||0),0);
      const totalExpM = mExpenses.reduce((a,e)=>a+(e.amount||0),0);
      const savingsM  = totalIncM - totalExpM;
      const budgetUse = budget ? Math.min((totalExpM / budget) * 100, 100) : null;

      addSubTitle("Key Metrics (This Month)");
      addKV("Total Income:",  formatCurrency(totalIncM), margin, y);
      addKV("Total Expense:", formatCurrency(totalExpM), margin + 260, y); y += 16;
      addKV("Savings:",       formatCurrency(savingsM), margin, y);
      addKV("Budget:",        budget == null ? "—" : formatCurrency(budget), margin + 260, y); y += 16;
      addKV("Budget Used:",   budgetUse == null ? "—" : `${Math.floor(budgetUse)}%`, margin, y); y += 24;

      // MONTHLY view
      period = "monthly"; localStorage.setItem("period", period); renderAll();
      await nextFrame();
      addSubTitle("Monthly View");
      await captureChart(categoryChart);
      await captureChart(monthlyChart);

      // ANNUAL view
      period = "annual"; localStorage.setItem("period", period); renderAll();
      await nextFrame();
      addSubTitle("Annual View");
      await captureChart(categoryChart);
      await captureChart(monthlyChart);

      // Insights (year)
      const yrExpenses = expenses.filter(x => isInCurrentYear(x.date));
      const catTotals = yrExpenses.reduce((m,e)=>{ m[e.category]=(m[e.category]||0)+(e.amount||0); return m; },{});
      const topCats = Object.entries(catTotals).sort((a,b)=>b[1]-a[1]).slice(0,3);
      const byMonth = {};
      yrExpenses.forEach(e=>{
        if(!e.date) return;
        const key = new Date(e.date).toLocaleString("default",{month:"short",year:"numeric"});
        byMonth[key]=(byMonth[key]||0)+(e.amount||0);
      });
      const peakMonth = Object.entries(byMonth).sort((a,b)=>b[1]-a[1])[0];

      addSubTitle("Insights");
      const bullets = [];
      if (topCats.length) bullets.push(`Top categories this year: ${topCats.map(([c,v])=>`${c} (${formatCurrency(v)})`).join(", ")}.`);
      if (peakMonth)      bullets.push(`Highest spend month this year: ${peakMonth[0]} with ${formatCurrency(peakMonth[1])}.`);
      if (!bullets.length) bullets.push("Not enough data yet for insights.");

      const wrapWidth = pageW - margin*2 - 14;
      bullets.forEach(txt=>{
        if (y > pageH - margin - 14) { doc.addPage(); y = margin; }
        doc.circle(margin + 3, y - 3, 2, "F");
        doc.text(doc.splitTextToSize(txt, wrapWidth), margin + 14, y);
        y += 14;
      });

      // Save PDF
      const d = new Date();
      const name = `ExpenseReport_${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}.pdf`;
      doc.save(name);

      // restore UI
      period = prevPeriod; localStorage.setItem("period", period); renderAll();
      sections.forEach(s => (s.style.display = "none"));
      document.getElementById(prevSectionId || "dashboard").style.display = "block";
      if (activeNav) {
        document.querySelectorAll(".nav-item").forEach(el => el.classList.remove("active"));
        activeNav.classList.add("active");
      }
    } catch (err) {
      console.error("PDF export failed:", err);
      alert("PDF export failed. Open the console for details.");
    }
  });
}

// =================== DARK MODE (unchanged) ===================
const darkToggle = document.getElementById("dark-mode-toggle");
if (darkToggle) {
  if (localStorage.getItem("darkMode") === "true") {
    document.body.classList.add("dark");
    darkToggle.checked = true;
  }
  darkToggle.addEventListener("change", e => {
    document.body.classList.toggle("dark", e.target.checked);
    localStorage.setItem("darkMode", e.target.checked);
  });
}
