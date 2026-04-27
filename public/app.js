/* ── Smart Shopper — app.js (improved) ── */

let allResults = [];
let priceChartInstance = null;

// ── Utility ──────────────────────────────
function showMessage(text, isError = false) {
  const el = document.getElementById("message");
  if (!el) return;
  el.style.color = isError ? "#ff6b6b" : "#4fffb0";
  el.textContent = text;
}

function setLoading(isLoading) {
  const btn    = document.getElementById("searchBtn");
  const label  = document.getElementById("btnLabel");
  const spinner = document.getElementById("btnSpinner");
  if (!btn) return;
  btn.disabled = isLoading;
  label?.classList.toggle("hidden", isLoading);
  spinner?.classList.toggle("hidden", !isLoading);
}

// ── Auth ──────────────────────────────────
async function signup() {
  const name     = document.getElementById("signupName")?.value.trim();
  const email    = document.getElementById("signupEmail")?.value.trim();
  const password = document.getElementById("signupPassword")?.value.trim();

  if (!name || !email || !password) {
    showMessage("Please fill all fields.", true);
    return;
  }

  try {
    const res  = await fetch("/signup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, email, password })
    });
    const data = await res.json();

    if (res.ok) {
      showMessage("Signup successful. Redirecting…", false);
      setTimeout(() => { window.location.href = "login.html"; }, 1000);
    } else {
      showMessage(data.message || "Signup failed.", true);
    }
  } catch {
    showMessage("Unable to connect to server.", true);
  }
}

async function login() {
  const email    = document.getElementById("loginEmail")?.value.trim();
  const password = document.getElementById("loginPassword")?.value.trim();

  if (!email || !password) {
    showMessage("Please enter email and password.", true);
    return;
  }

  try {
    const res  = await fetch("/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password })
    });
    const data = await res.json();

    if (res.ok) {
      localStorage.setItem("smartshopper_user", JSON.stringify(data.user));
      window.location.href = "search.html";
    } else {
      showMessage(data.message || "Login failed.", true);
    }
  } catch {
    showMessage("Unable to connect to server.", true);
  }
}

function ensureLoggedIn() {
  const user = JSON.parse(localStorage.getItem("smartshopper_user") || "null");
  if (!user) { window.location.href = "login.html"; return null; }

  const el = document.getElementById("welcomeText");
  if (el) el.textContent = `👋 ${user.name}`;
  return user;
}

function logout() {
  localStorage.removeItem("smartshopper_user");
  window.location.href = "login.html";
}

// ── Chart ────────────────────────────────
function renderPriceChart(priceTimeline) {
  const canvas  = document.getElementById("priceChart");
  const section = document.getElementById("chartSection");
  if (!canvas || !section) return;

  if (!priceTimeline || priceTimeline.length === 0) {
    section.classList.add("hidden");
    return;
  }

  section.classList.remove("hidden");

  const labels = priceTimeline.map(r => r.day);
  const prices = priceTimeline.map(r => r.best_price);

  if (priceChartInstance) priceChartInstance.destroy();

  priceChartInstance = new Chart(canvas, {
    type: "line",
    data: {
      labels,
      datasets: [{
        label: "Best Price",
        data: prices,
        borderColor: "#4fffb0",
        backgroundColor: "rgba(79,255,176,0.07)",
        pointBackgroundColor: "#4fffb0",
        pointBorderColor: "#0b1220",
        pointBorderWidth: 2,
        pointRadius: 5,
        pointHoverRadius: 7,
        fill: true,
        tension: 0.4
      }]
    },
    options: {
      responsive: true,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            title: items => items[0].label,
            label: ctx => ` Best price: $${ctx.parsed.y.toFixed(2)}`
          },
          backgroundColor: "#111c30",
          borderColor: "rgba(255,255,255,0.1)",
          borderWidth: 1,
          titleColor: "#7a8ba8",
          bodyColor: "#4fffb0",
          padding: 12
        }
      },
      scales: {
        x: {
          ticks: { color: "#4a5a72", maxTicksLimit: 7 },
          grid: { color: "rgba(255,255,255,0.04)" }
        },
        y: {
          ticks: {
            color: "#4a5a72",
            callback: v => `$${v}`
          },
          grid: { color: "rgba(255,255,255,0.04)" }
        }
      }
    }
  });
}

// ── Sort ─────────────────────────────────
function sortResults(by) {
  document.querySelectorAll(".filter-chip").forEach(c => c.classList.remove("active"));
  event?.target?.classList.add("active");

  const sorted = [...allResults].sort((a, b) => {
    if (by === "price")    return a.price - b.price;
    if (by === "name")     return a.name.localeCompare(b.name);
    if (by === "platform") return a.platform.localeCompare(b.platform);
    return 0;
  });

  renderResults(sorted, allResults[0]); // keep original bestDeal reference
}

// ── Render results ────────────────────────
function renderResults(results, bestDeal) {
  const div = document.getElementById("results");
  if (!div) return;

  div.innerHTML = results.map((item, i) => {
    const isBest = bestDeal && item.name === bestDeal.name && item.price === bestDeal.price;
    return `
      <div class="product-card" style="animation-delay:${i * 0.06}s">
        <img
          src="${item.image || 'https://placehold.co/200x140/111c30/4a5a72?text=No+Image'}"
          alt="${item.name}"
          onerror="this.src='https://placehold.co/200x140/111c30/4a5a72?text=No+Image'"
        />
        <p class="product-name">${item.name}</p>
        <p class="product-store">${item.platform}</p>
        <p class="product-price">$${item.price.toFixed(2)}</p>
        <div class="product-footer">
          <a class="card-link" href="${item.url || `https://www.google.com/search?q=${encodeURIComponent(item.name + ' ' + item.platform)}`}" target="_blank" rel="noopener">
            View deal →
          </a>
          ${isBest ? '<span class="best-tag">Best</span>' : ''}
          <button class="card-alert-btn" onclick="alertContext={productName:'${item.name.replace(/'/g,"\'")}',currentPrice:${item.price}};openAlertModal()">🔔</button>
        </div>
      </div>
    `;
  }).join("");
}

// ── Search ────────────────────────────────
async function searchProduct() {
  const user = ensureLoggedIn();
  if (!user) return;

  const rawQuery = document.getElementById("productName")?.value.trim();
  if (!rawQuery) { showMessage("Please enter a product name.", true); return; }

  setLoading(true);

  // Hide stale UI
  document.getElementById("bestDealWrap")?.classList.add("hidden");
  document.getElementById("resultsSection")?.classList.add("hidden");
  document.getElementById("chartSection")?.classList.add("hidden");
  document.getElementById("filterRow").style.display = "none";
  document.getElementById("aiSummaryWrap")?.classList.add("hidden");

  // ── Step 1: Smart search — AI refines the query ──
  let productName = rawQuery;
  try {
    showMessage("🤖 Understanding your search…", false);
    const aiRes  = await fetch("/smart-search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: rawQuery })
    });
    const aiData = await aiRes.json();
    if (aiData.refined && aiData.refined !== rawQuery) {
      productName = aiData.refined;
      // Show the refined query in the input so the user can see what was searched
      document.getElementById("productName").value = productName;
      showMessage(`🔍 Searching for: "${productName}"`, false);
    } else {
      showMessage("Fetching real-time prices…", false);
    }
  } catch {
    showMessage("Fetching real-time prices…", false);
  }

  try {
    const res  = await fetch("/search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ productName })
    });
    const data = await res.json();

    if (!res.ok || !data.results?.length) {
      showMessage(data.message || "No products found.", true);
      document.getElementById("resultCount").textContent = "0";
      document.getElementById("savingsStat").textContent = "—";
      setLoading(false);
      return;
    }

    allResults = data.results;
    const bestDeal = data.bestDeal;

    // Store context for the alert modal
    alertContext = { productName: bestDeal.name, currentPrice: bestDeal.price };

    // Stats bar
    const prices = data.results.map(r => r.price);
    const maxSaving = (Math.max(...prices) - Math.min(...prices)).toFixed(2);
    document.getElementById("resultCount").textContent = data.results.length;
    document.getElementById("savingsStat").textContent = `$${maxSaving}`;

    // Best deal banner
    const wrap = document.getElementById("bestDealWrap");
    document.getElementById("bdName").textContent  = bestDeal.name;
    document.getElementById("bdStore").textContent = `Available at ${bestDeal.platform}`;
    document.getElementById("bdPrice").textContent = `$${bestDeal.price.toFixed(2)}`;
    document.getElementById("bdLink").href = bestDeal.url || `https://www.google.com/search?q=${encodeURIComponent(bestDeal.name + ' ' + bestDeal.platform)}`;
    wrap?.classList.remove("hidden");

    // Results
    const resultsSection = document.getElementById("resultsSection");
    renderResults(data.results, bestDeal);
    resultsSection?.classList.remove("hidden");

    // Sort filters
    document.getElementById("filterRow").style.display = "flex";

    // Chart
    renderPriceChart(data.priceTimeline);

    // ── Step 2: Deal summary — AI verdict on results ──
    fetchDealSummary(productName, data.results, data.bestDeal);

    showMessage(`Found ${data.results.length} results.`, false);
  } catch {
    showMessage("Unable to fetch product data.", true);
  } finally {
    setLoading(false);
  }
}

// ── Init ──────────────────────────────────
window.addEventListener("DOMContentLoaded", () => {
  const page = window.location.pathname.split("/").pop();
  if (page === "search.html" || page === "") ensureLoggedIn();

  // Load alerts badge
  loadAlertsBadge();

  // Enter key on search
  document.getElementById("productName")?.addEventListener("keydown", e => {
    if (e.key === "Enter") searchProduct();
  });

  // Enter key on auth forms
  ["loginPassword", "signupPassword"].forEach(id => {
    document.getElementById(id)?.addEventListener("keydown", e => {
      if (e.key === "Enter") {
        id.startsWith("login") ? login() : signup();
      }
    });
  });
});

// ── Deal Summary ─────────────────────────
async function fetchDealSummary(productName, results, bestDeal) {
  const wrap = document.getElementById("aiSummaryWrap");
  const text = document.getElementById("aiSummaryText");
  if (!wrap || !text) return;

  // Show loading state
  text.textContent = "Analysing deals…";
  wrap.classList.remove("hidden");

  try {
    const res  = await fetch("/deal-summary", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ productName, results, bestDeal })
    });
    const data = await res.json();
    if (data.summary) {
      text.textContent = data.summary;
    } else {
      wrap.classList.add("hidden");
    }
  } catch {
    wrap.classList.add("hidden");
  }
}

// ── Price Alert ───────────────────────────
let alertContext = null; // { productName, currentPrice }

function openAlertModal() {
  const user = ensureLoggedIn();
  if (!user || !alertContext) return;

  document.getElementById("modalProductName").textContent  = alertContext.productName;
  document.getElementById("modalCurrentPrice").textContent = `$${alertContext.currentPrice.toFixed(2)}`;
  document.getElementById("modalUserEmail").textContent    = user.email;
  document.getElementById("alertTargetPrice").value        = "";
  document.getElementById("alertMessage").textContent      = "";
  document.getElementById("alertMessage").style.color      = "";
  document.getElementById("alertModalBg").classList.remove("hidden");
}

function closeAlertModal() {
  document.getElementById("alertModalBg").classList.add("hidden");
}

async function submitAlert() {
  const user = ensureLoggedIn();
  if (!user || !alertContext) return;

  const targetPrice = parseFloat(document.getElementById("alertTargetPrice").value);
  const msgEl       = document.getElementById("alertMessage");

  if (!targetPrice || targetPrice <= 0) {
    msgEl.style.color = "#ff6b6b";
    msgEl.textContent = "Please enter a valid target price.";
    return;
  }

  // Set loading state
  document.getElementById("alertBtnLabel").classList.add("hidden");
  document.getElementById("alertBtnSpinner").classList.remove("hidden");

  try {
    const res  = await fetch("/alert", {
      method:  "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        userId:       user.id,
        userEmail:    user.email,
        userName:     user.name,
        productName:  alertContext.productName,
        targetPrice,
        currentPrice: alertContext.currentPrice
      })
    });
    const data = await res.json();

    if (res.ok) {
      msgEl.style.color = "#4fffb0";
      msgEl.textContent = "✓ " + data.message;
      loadAlertsBadge();
      setTimeout(closeAlertModal, 2000);
    } else {
      msgEl.style.color = "#ff6b6b";
      msgEl.textContent = data.message || "Failed to set alert.";
    }
  } catch {
    msgEl.style.color = "#ff6b6b";
    msgEl.textContent = "Unable to connect to server.";
  } finally {
    document.getElementById("alertBtnLabel").classList.remove("hidden");
    document.getElementById("alertBtnSpinner").classList.add("hidden");
  }
}

// ── Alerts Panel ──────────────────────────
async function openAlertsPanel() {
  const user = ensureLoggedIn();
  if (!user) return;
  document.getElementById("alertsPanelBg").classList.remove("hidden");
  await loadAlerts(user.id);
}

function closeAlertsPanel() {
  document.getElementById("alertsPanelBg").classList.add("hidden");
}

async function loadAlerts(userId) {
  const listEl = document.getElementById("alertsList");
  listEl.innerHTML = `<p class="alerts-empty">Loading…</p>`;

  try {
    const res  = await fetch(`/alerts/${userId}`);
    const data = await res.json();
    const alerts = data.alerts || [];

    if (!alerts.length) {
      listEl.innerHTML = `<p class="alerts-empty">No alerts set yet.<br/>Search a product and click 🔔 Set Alert.</p>`;
      return;
    }

    listEl.innerHTML = alerts.map(a => `
      <div class="alert-item ${a.active ? '' : 'alert-item--inactive'}">
        <div class="alert-item-top">
          <span class="alert-item-name">${a.product_name}</span>
          <span class="alert-status-pill ${a.active ? 'pill--active' : 'pill--done'}">
            ${a.active ? '● Watching' : a.triggered_at ? '✓ Triggered' : '○ Inactive'}
          </span>
        </div>
        <div class="alert-item-prices">
          <span>Target: <strong>$${a.target_price.toFixed(2)}</strong></span>
          <span>Was: <strong>$${a.current_price.toFixed(2)}</strong></span>
        </div>
        <div class="alert-item-bottom">
          <span class="alert-item-date">Set ${new Date(a.created_at).toLocaleDateString()}</span>
          ${a.active ? `<button class="alert-delete-btn" onclick="deleteAlert(${a.id})">Remove</button>` : ''}
        </div>
      </div>
    `).join("");
  } catch {
    listEl.innerHTML = `<p class="alerts-empty" style="color:#ff6b6b">Failed to load alerts.</p>`;
  }
}

async function deleteAlert(alertId) {
  const user = ensureLoggedIn();
  if (!user) return;
  await fetch(`/alert/${alertId}`, { method: "DELETE" });
  await loadAlerts(user.id);
  loadAlertsBadge();
}

async function loadAlertsBadge() {
  const user = ensureLoggedIn();
  if (!user) return;
  try {
    const res  = await fetch(`/alerts/${user.id}`);
    const data = await res.json();
    const active = (data.alerts || []).filter(a => a.active).length;
    const badge  = document.getElementById("alertsBadge");
    if (badge) {
      badge.textContent = active;
      badge.classList.toggle("hidden", active === 0);
    }
  } catch {}
}
