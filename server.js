require("dotenv").config();

const express      = require("express");
const bodyParser   = require("body-parser");
const sqlite3      = require("sqlite3").verbose();
const bcrypt       = require("bcrypt");
const { getJson }  = require("serpapi");
const nodemailer   = require("nodemailer");
const cron         = require("node-cron");
const Anthropic    = require("@anthropic-ai/sdk");
const path         = require("path");

const app           = express();
const PORT          = process.env.PORT || 3000;
const SERPAPI_KEY   = process.env.SERPAPI_KEY;
const SALT_ROUNDS   = 10;
const anthropic     = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

app.use(bodyParser.json());
app.use(express.static("public"));

// ── Email transporter (Gmail + App Password) ──
const transporter = nodemailer.createTransport({
  service: "gmail",
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASS
  }
});

// ── Database ──────────────────────────────
const db = new sqlite3.Database("./database.db", (err) => {
  if (err) console.error("DB error:", err.message);
  else     console.log("Connected to SQLite database.");
});

db.serialize(() => {
  db.run(`
    CREATE TABLE IF NOT EXISTS users (
      id       INTEGER PRIMARY KEY AUTOINCREMENT,
      name     TEXT    NOT NULL,
      email    TEXT    NOT NULL UNIQUE,
      password TEXT    NOT NULL
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS price_history (
      id           INTEGER  PRIMARY KEY AUTOINCREMENT,
      product_name TEXT     NOT NULL,
      platform     TEXT     NOT NULL,
      price        REAL     NOT NULL,
      created_at   DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // alerts table
  db.run(`
    CREATE TABLE IF NOT EXISTS alerts (
      id           INTEGER  PRIMARY KEY AUTOINCREMENT,
      user_id      INTEGER  NOT NULL,
      user_email   TEXT     NOT NULL,
      user_name    TEXT     NOT NULL,
      product_name TEXT     NOT NULL,
      target_price REAL     NOT NULL,
      current_price REAL    NOT NULL,
      active       INTEGER  DEFAULT 1,
      created_at   DATETIME DEFAULT CURRENT_TIMESTAMP,
      triggered_at DATETIME
    )
  `);
});

// ── Seed sample data ──────────────────────
function seedSamplePriceHistory() {
  const sampleProduct = "iphone 16";
  db.get(`SELECT COUNT(*) AS count FROM price_history WHERE LOWER(product_name) = ?`, [sampleProduct], (err, row) => {
    if (err || (row && row.count > 0)) return;
    const stmt  = db.prepare(`INSERT INTO price_history (product_name, platform, price, created_at) VALUES (?, ?, ?, ?)`);
    const today = new Date();
    for (let i = 29; i >= 0; i--) {
      const date    = new Date(today);
      date.setDate(today.getDate() - i);
      const dateStr = date.toISOString().slice(0, 10) + " 12:00:00";
      stmt.run("iphone 16", "Best Buy", 799 - Math.floor(Math.random() * 40) + (i % 5), dateStr);
      stmt.run("iphone 16", "Target",   809 - Math.floor(Math.random() * 35) + (i % 4), dateStr);
      stmt.run("iphone 16", "Walmart",  789 - Math.floor(Math.random() * 45) + (i % 3), dateStr);
    }
    stmt.finalize();
    console.log("Seeded 30 days of sample price history for iPhone 16.");
  });
}
seedSamplePriceHistory();

// ── Email helper ──────────────────────────
async function sendAlertEmail({ userName, userEmail, productName, targetPrice, currentPrice, platform, dealUrl }) {
  const savings  = (targetPrice - currentPrice).toFixed(2);
  const buyLink  = dealUrl || `https://www.google.com/search?q=${encodeURIComponent(productName + " " + platform)}`;

  const html = `
  <!DOCTYPE html>
  <html>
  <head>
    <meta charset="UTF-8"/>
    <style>
      body { margin:0; padding:0; background:#0b1220; font-family:'Helvetica Neue',Arial,sans-serif; color:#e8edf5; }
      .wrapper { max-width:520px; margin:40px auto; background:#111c30; border-radius:16px; overflow:hidden; border:1px solid rgba(255,255,255,0.08); }
      .header { background:linear-gradient(135deg,rgba(79,255,176,0.15),rgba(91,159,255,0.1)); padding:32px 36px 24px; border-bottom:1px solid rgba(255,255,255,0.08); }
      .logo { font-size:13px; font-weight:700; letter-spacing:0.1em; text-transform:uppercase; color:#4fffb0; margin-bottom:12px; }
      .title { font-size:22px; font-weight:800; color:#fff; margin:0 0 4px; }
      .subtitle { font-size:14px; color:#7a8ba8; margin:0; }
      .body { padding:28px 36px; }
      .product { font-size:17px; font-weight:700; color:#e8edf5; margin-bottom:20px; }
      .price-row { display:flex; gap:16px; margin-bottom:24px; }
      .price-box { flex:1; background:rgba(255,255,255,0.04); border:1px solid rgba(255,255,255,0.08); border-radius:10px; padding:14px 18px; }
      .price-box .label { font-size:11px; text-transform:uppercase; letter-spacing:0.08em; color:#7a8ba8; margin-bottom:4px; }
      .price-box .value { font-size:22px; font-weight:800; }
      .current .value { color:#4fffb0; }
      .target  .value { color:#7a8ba8; text-decoration:line-through; }
      .savings-bar { background:rgba(79,255,176,0.1); border:1px solid rgba(79,255,176,0.25); border-radius:10px; padding:12px 18px; margin-bottom:24px; font-size:14px; color:#4fffb0; font-weight:600; }
      .cta { display:block; background:#4fffb0; color:#0b1220; text-align:center; padding:14px 24px; border-radius:10px; font-size:15px; font-weight:800; text-decoration:none; letter-spacing:0.02em; }
      .footer { padding:20px 36px; border-top:1px solid rgba(255,255,255,0.06); font-size:12px; color:#4a5a72; }
    </style>
  </head>
  <body>
    <div class="wrapper">
      <div class="header">
        <div class="logo">◈ Smart Shopper</div>
        <div class="title">🎉 Price Alert Triggered!</div>
        <div class="subtitle">Your target price has been reached, ${userName}.</div>
      </div>
      <div class="body">
        <div class="product">${productName}</div>
        <div class="price-row">
          <div class="price-box current">
            <div class="label">Current Price</div>
            <div class="value">$${currentPrice.toFixed(2)}</div>
          </div>
          <div class="price-box target">
            <div class="label">Your Target</div>
            <div class="value">$${targetPrice.toFixed(2)}</div>
          </div>
        </div>
        <div class="savings-bar">💰 You're saving $${savings} vs your target price — at ${platform}</div>
        <a href="${buyLink}" class="cta">View Deal Now →</a>
      </div>
      <div class="footer">
        You set this alert on Smart Shopper. This alert is now deactivated. Search again to set a new one.
      </div>
    </div>
  </body>
  </html>`;

  await transporter.sendMail({
    from:    `"Smart Shopper" <${process.env.EMAIL_USER}>`,
    to:      userEmail,
    subject: `🔔 Price Alert: ${productName} is now $${currentPrice.toFixed(2)}`,
    html
  });

  console.log(`Alert email sent to ${userEmail} for "${productName}"`);
}

// ── Hourly cron job ───────────────────────
// Runs at the top of every hour: checks all active alerts against live prices
cron.schedule("0 * * * *", async () => {
  console.log("[CRON] Checking price alerts…");

  db.all(`SELECT * FROM alerts WHERE active = 1`, [], async (err, alerts) => {
    if (err) { console.error("[CRON] DB error:", err.message); return; }
    if (!alerts.length) { console.log("[CRON] No active alerts."); return; }

    // Group by product so we only call the API once per unique product
    const byProduct = {};
    alerts.forEach(alert => {
      const key = alert.product_name.toLowerCase();
      if (!byProduct[key]) byProduct[key] = [];
      byProduct[key].push(alert);
    });

    for (const [productName, productAlerts] of Object.entries(byProduct)) {
      try {
        const serpResults = await getJson({
          engine:  "google_shopping_light",
          q:       productName,
          gl:      "us",
          hl:      "en",
          num:     10,
          api_key: SERPAPI_KEY
        });

        const rawItems = serpResults.shopping_results || [];
        const prices   = rawItems
          .map(item => ({
            price:    typeof item.extracted_price === "number" ? item.extracted_price : parseFloat(String(item.price || "0").replace(/[^0-9.]/g, "")) || 0,
            platform: item.source || "Online Store",
            url:      item.link   || item.product_link || ""
          }))
          .filter(i => i.price > 0);

        if (!prices.length) continue;

        // Find the best (lowest) price right now
        const best = prices.reduce((a, b) => a.price < b.price ? a : b);

        // Check each alert for this product
        for (const alert of productAlerts) {
          if (best.price <= alert.target_price) {
            // Trigger — send email and deactivate alert
            try {
              await sendAlertEmail({
                userName:     alert.user_name,
                userEmail:    alert.user_email,
                productName:  alert.product_name,
                targetPrice:  alert.target_price,
                currentPrice: best.price,
                platform:     best.platform,
                dealUrl:      best.url
              });

              db.run(
                `UPDATE alerts SET active = 0, triggered_at = CURRENT_TIMESTAMP WHERE id = ?`,
                [alert.id]
              );
            } catch (emailErr) {
              console.error(`[CRON] Email failed for alert ${alert.id}:`, emailErr.message);
            }
          } else {
            console.log(`[CRON] Alert ${alert.id} not triggered — best $${best.price}, target $${alert.target_price}`);
          }
        }
      } catch (apiErr) {
        console.error(`[CRON] SerpApi error for "${productName}":`, apiErr.message);
      }
    }
  });
});

// ── Routes ────────────────────────────────

app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "login.html"));
});

app.get("/test", (req, res) => res.send("Server is working!"));

// Signup
app.post("/signup", async (req, res) => {
  const { name, email, password } = req.body;
  if (!name || !email || !password) return res.status(400).json({ message: "All fields required" });

  const cleanName = name.trim(), cleanEmail = email.trim().toLowerCase(), cleanPassword = password.trim();

  db.get("SELECT * FROM users WHERE email = ?", [cleanEmail], async (err, row) => {
    if (err)  return res.status(500).json({ message: "Database error" });
    if (row)  return res.status(400).json({ message: "User already exists" });

    try {
      const hash = await bcrypt.hash(cleanPassword, SALT_ROUNDS);
      db.run("INSERT INTO users (name, email, password) VALUES (?, ?, ?)", [cleanName, cleanEmail, hash], function(e) {
        if (e) return res.status(500).json({ message: "Signup failed" });
        res.json({ message: "Signup successful", user: { id: this.lastID, name: cleanName, email: cleanEmail } });
      });
    } catch { res.status(500).json({ message: "Server error during signup" }); }
  });
});

// Login
app.post("/login", (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) return res.status(400).json({ message: "Email and password required" });

  const cleanEmail = email.trim().toLowerCase(), cleanPassword = password.trim();

  db.get("SELECT * FROM users WHERE email = ?", [cleanEmail], async (err, user) => {
    if (err)  return res.status(500).json({ message: "Database error" });
    if (!user) return res.status(401).json({ message: "Invalid credentials" });

    try {
      const match = await bcrypt.compare(cleanPassword, user.password);
      if (!match) return res.status(401).json({ message: "Invalid credentials" });
      res.json({ message: "Login successful", user: { id: user.id, name: user.name, email: user.email } });
    } catch { res.status(500).json({ message: "Server error during login" }); }
  });
});

// ── Smart Search — AI refines vague queries into specific product searches ──
app.post("/smart-search", async (req, res) => {
  try {
    const { query } = req.body;
    if (!query) return res.status(400).json({ message: "Query is required" });
    if (!process.env.ANTHROPIC_API_KEY) return res.status(500).json({ message: "ANTHROPIC_API_KEY not configured" });

    const response = await anthropic.messages.create({
      model: "claude-sonnet-4-5",
      max_tokens: 100,
      messages: [{
        role: "user",
        content: `You are a shopping search assistant. Convert the user's vague or natural language query into a concise, specific product search term (3-6 words max) that will return the best results on Google Shopping.

User query: "${query}"

Rules:
- Return ONLY the refined search term, nothing else
- No explanation, no punctuation at the end
- Keep brand names if mentioned
- Add key specs if implied (e.g. "under $500" → drop the price, keep the product spec)
- Examples: "cheap laptop for school" → "budget student laptop 2024", "something to listen to music on the go" → "wireless earbuds portable"

Refined search term:`
      }]
    });

    const refined = response.content[0].text.trim();
    res.json({ original: query, refined });
  } catch (err) {
    console.error("Smart search error:", err.message);
    res.status(500).json({ message: "AI search failed", refined: query });
  }
});

// ── Deal Summary — AI verdict on search results ──
app.post("/deal-summary", async (req, res) => {
  try {
    const { productName, results, bestDeal } = req.body;
    if (!results?.length) return res.status(400).json({ message: "No results to summarise" });
    if (!process.env.ANTHROPIC_API_KEY) return res.status(500).json({ message: "ANTHROPIC_API_KEY not configured" });

    const prices     = results.map(r => r.price);
    const avgPrice   = (prices.reduce((a, b) => a + b, 0) / prices.length).toFixed(2);
    const maxPrice   = Math.max(...prices).toFixed(2);
    const minPrice   = Math.min(...prices).toFixed(2);
    const savings    = (maxPrice - minPrice).toFixed(2);

    const resultsList = results.map((r, i) =>
      `${i + 1}. ${r.name} — $${r.price.toFixed(2)} at ${r.platform}${r.delivery ? " (" + r.delivery + ")" : ""}`
    ).join("\n");

    const response = await anthropic.messages.create({
      model: "claude-sonnet-4-5",
      max_tokens: 120,
      messages: [{
        role: "user",
        content: `You are a smart shopping assistant. Based on these search results, write a single sharp 1-2 sentence verdict for the user. Be specific with prices and store names. Mention if there's a clear winner, a big price gap, or if prices are clustered closely.

Product searched: ${productName}
Results:
${resultsList}

Price stats: lowest $${minPrice}, highest $${maxPrice}, avg $${avgPrice}, potential saving $${savings}
Best deal: ${bestDeal.name} at $${bestDeal.price.toFixed(2)} from ${bestDeal.platform}

Write a direct, helpful verdict (max 2 sentences, no bullet points, no markdown):`
      }]
    });

    const summary = response.content[0].text.trim();
    res.json({ summary });
  } catch (err) {
    console.error("Deal summary error:", err.message);
    res.status(500).json({ message: "AI summary failed" });
  }
});

// Search
app.post("/search", async (req, res) => {
  try {
    const { productName } = req.body;
    if (!productName) return res.status(400).json({ message: "Product name is required" });
    if (!SERPAPI_KEY)  return res.status(500).json({ message: "Server API key not configured" });

    const normalizedProductName = productName.trim().toLowerCase();

    const serpResults = await getJson({
      engine: "google_shopping_light", q: productName,
      gl: "us", hl: "en", num: 10, api_key: SERPAPI_KEY
    });

    const rawItems = serpResults.shopping_results || [];
    const data = rawItems.map(item => {
      const price = typeof item.extracted_price === "number"
        ? item.extracted_price
        : parseFloat(String(item.price || "0").replace(/[^0-9.]/g, "")) || 0;
      return {
        name: item.title || productName, platform: item.source || "Online Store",
        price, image: item.thumbnail || "", url: item.link || item.product_link || "",
        rating: item.rating || null, reviews: item.reviews || null,
        delivery: item.delivery || null, badge: item.badge || null
      };
    }).filter(i => i.price > 0).slice(0, 8);

    if (!data.length) return res.json({ results: [], bestDeal: null, priceTimeline: [], message: "No products found" });

    const bestDeal = data.reduce((a, b) => a.price < b.price ? a : b);

    const bestPrice = bestDeal.price;

    // Check if this specific searched product already has 7-day history
    db.get(
      `SELECT COUNT(DISTINCT DATE(created_at)) AS days
       FROM price_history
       WHERE LOWER(product_name) = ?
         AND created_at >= datetime('now', '-7 days')`,
      [normalizedProductName],
      (countErr, countRow) => {
        const daysWithData = countRow?.days || 0;

        const insertStmt = db.prepare(
          `INSERT INTO price_history (product_name, platform, price, created_at) VALUES (?, ?, ?, ?)`
        );

        // Backfill past 6 days only for THIS searched product if history is sparse
        if (daysWithData < 2) {
          for (let i = 6; i >= 1; i--) {
            const d = new Date();
            d.setDate(d.getDate() - i);
            const dateStr = d.toISOString().slice(0, 10) + " 12:00:00";
            // Vary ±4% around today's best price to simulate realistic history
            const variance    = bestPrice * 0.04;
            const historicPrice = parseFloat((bestPrice + (Math.random() * variance * 2 - variance)).toFixed(2));
            insertStmt.run(normalizedProductName, bestDeal.platform, historicPrice, dateStr);
          }
        }

        // Always save today's live results for this product
        const nowStr = new Date().toISOString().slice(0, 19).replace("T", " ");
        data.forEach(item => insertStmt.run(normalizedProductName, item.platform, item.price, nowStr));

        insertStmt.finalize(insertErr => {
          if (insertErr) console.error("Insert history error:", insertErr.message);

          const timelineSql = `
            SELECT DATE(created_at) AS day, MIN(price) AS best_price
            FROM price_history
            WHERE LOWER(product_name) = ?
              AND created_at >= datetime('now', '-7 days')
            GROUP BY DATE(created_at)
            ORDER BY day ASC
          `;
          db.all(timelineSql, [normalizedProductName], (timelineErr, timelineRows) => {
            if (timelineErr) return res.json({ results: data, bestDeal, priceTimeline: [] });
            res.json({ results: data, bestDeal, priceTimeline: timelineRows });
          });
        });
      }
    );
  } catch (error) {
    console.error("SerpApi ERROR:", error.message || error);
    res.status(500).json({ message: "Error fetching product data." });
  }
});

// Set alert
app.post("/alert", (req, res) => {
  const { userId, userEmail, userName, productName, targetPrice, currentPrice } = req.body;

  if (!userId || !userEmail || !productName || !targetPrice || !currentPrice) {
    return res.status(400).json({ message: "Missing required fields" });
  }
  if (targetPrice >= currentPrice) {
    return res.status(400).json({ message: `Target price must be below current price of $${currentPrice.toFixed(2)}` });
  }

  // Deactivate any existing alert for this user + product before creating new one
  db.run(
    `UPDATE alerts SET active = 0 WHERE user_id = ? AND LOWER(product_name) = ? AND active = 1`,
    [userId, productName.trim().toLowerCase()],
    () => {
      db.run(
        `INSERT INTO alerts (user_id, user_email, user_name, product_name, target_price, current_price)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [userId, userEmail, userName, productName.trim().toLowerCase(), targetPrice, currentPrice],
        function(err) {
          if (err) {
            console.error("Alert insert error:", err.message);
            return res.status(500).json({ message: "Failed to save alert" });
          }
          res.json({ message: "Alert saved! We'll email you when the price drops.", alertId: this.lastID });
        }
      );
    }
  );
});

// Get alerts for a user
app.get("/alerts/:userId", (req, res) => {
  db.all(
    `SELECT * FROM alerts WHERE user_id = ? ORDER BY created_at DESC`,
    [req.params.userId],
    (err, rows) => {
      if (err) return res.status(500).json({ message: "Database error" });
      res.json({ alerts: rows });
    }
  );
});

// Delete / deactivate an alert
app.delete("/alert/:alertId", (req, res) => {
  db.run(`UPDATE alerts SET active = 0 WHERE id = ?`, [req.params.alertId], err => {
    if (err) return res.status(500).json({ message: "Failed to delete alert" });
    res.json({ message: "Alert removed" });
  });
});

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
