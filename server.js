const express = require("express");
const bodyParser = require("body-parser");
const sqlite3 = require("sqlite3").verbose();
const axios = require("axios");
const path = require("path");

const app = express();
const PORT = 3000;

app.use(bodyParser.json());
app.use(express.static("public"));

const db = new sqlite3.Database("./database.db", (err) => {
  if (err) {
    console.error("DB error:", err.message);
  } else {
    console.log("Connected to SQLite database.");
  }
});

db.serialize(() => {
  db.run(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password TEXT NOT NULL
    )
  `);
});

// Default route
app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "login.html"));
});

// Test route
app.get("/test", (req, res) => {
  res.send("Server is working!");
});

// Signup with SQLite
app.post("/signup", (req, res) => {
  const { name, email, password } = req.body;

  if (!name || !email || !password) {
    return res.status(400).json({ message: "All fields required" });
  }

  const cleanName = name.trim();
  const cleanEmail = email.trim().toLowerCase();
  const cleanPassword = password.trim();

  const checkSql = "SELECT * FROM users WHERE email = ?";

  db.get(checkSql, [cleanEmail], (err, row) => {
    if (err) {
      console.error("Signup check error:", err.message);
      return res.status(500).json({ message: "Database error" });
    }

    if (row) {
      return res.status(400).json({ message: "User already exists" });
    }

    const insertSql = "INSERT INTO users (name, email, password) VALUES (?, ?, ?)";

    db.run(insertSql, [cleanName, cleanEmail, cleanPassword], function (err) {
      if (err) {
        console.error("Signup insert error:", err.message);
        return res.status(500).json({ message: "Signup failed" });
      }

      res.json({
        message: "Signup successful",
        user: {
          id: this.lastID,
          name: cleanName,
          email: cleanEmail
        }
      });
    });
  });
});

// Login with SQLite
app.post("/login", (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({ message: "Email and password required" });
  }

  const cleanEmail = email.trim().toLowerCase();
  const cleanPassword = password.trim();

  const sql = "SELECT * FROM users WHERE email = ? AND password = ?";

  db.get(sql, [cleanEmail, cleanPassword], (err, user) => {
    if (err) {
      console.error("Login error:", err.message);
      return res.status(500).json({ message: "Database error" });
    }

    if (!user) {
      return res.status(401).json({ message: "Invalid credentials" });
    }

    res.json({
      message: "Login successful",
      user: {
        id: user.id,
        name: user.name,
        email: user.email
      }
    });
  });
});

// Real API search
app.post("/search", async (req, res) => {
  try {
    const { productName } = req.body;

    if (!productName) {
      return res.status(400).json({ message: "Product name is required" });
    }

    const response = await axios.get(
      "https://real-time-product-search.p.rapidapi.com/search-v2",
      {
        params: {
          q: productName,
          country: "us",
          language: "en"
        },
        headers: {
          "X-RapidAPI-Key": "YOUR_API_KEY",
          "X-RapidAPI-Host": "real-time-product-search.p.rapidapi.com"
        }
      }
    );

    console.log("API RESPONSE:", JSON.stringify(response.data, null, 2));

    const raw =
      response.data?.data?.shopping_results ||
      response.data?.data?.products ||
      response.data?.data?.results ||
      response.data?.data?.items ||
      response.data?.data ||
      response.data?.results ||
      response.data?.products ||
      [];

    const safeItems = Array.isArray(raw) ? raw : [];

    const data = safeItems
      .map((item) => {
        const shops = Array.isArray(item.shops) ? item.shops : [];
        const firstShop = shops[0] || {};

        const rawPrice =
          firstShop.price ??
          item.offer?.price ??
          item.offer?.price_numeric ??
          item.price ??
          item.extracted_price ??
          0;

        const numericPrice = Number(
          String(rawPrice).replace(/[^0-9.]/g, "")
        );

        return {
          name:
            item.product_title ||
            item.title ||
            item.product_name ||
            productName,
          platform:
            firstShop.store ||
            firstShop.shop ||
            item.offer?.store_name ||
            item.store_name ||
            item.seller_name ||
            item.shop ||
            "Online Store",
          price: numericPrice
        };
      })
      .filter((item) => item.price > 0)
      .slice(0, 5);

    if (data.length === 0) {
      return res.json({
        results: [],
        bestDeal: null,
        message: "No products found"
      });
    }

    const bestDeal = data.reduce((a, b) => (a.price < b.price ? a : b));

    res.json({ results: data, bestDeal });
  } catch (error) {
    console.error("API ERROR:", error.response?.data || error.message);
    res.status(500).json({
      message: "Error fetching real product data"
    });
  }
});

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});