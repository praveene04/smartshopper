const express = require("express");
const bodyParser = require("body-parser");
const sqlite3 = require("sqlite3").verbose();
const axios = require("axios");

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

let users = [];

// Test route
app.get("/test", (req, res) => {
  res.send("Server is working!");
});

// Signup
app.post("/signup", (req, res) => {
  const { name, email, password } = req.body;

  if (!name || !email || !password) {
    return res.status(400).json({ message: "All fields required" });
  }

  const existingUser = users.find((u) => u.email === email);
  if (existingUser) {
    return res.status(400).json({ message: "User already exists" });
  }

  users.push({ name, email, password });
  res.json({ message: "Signup successful" });
});

// Login
app.post("/login", (req, res) => {
  const { email, password } = req.body;

  const user = users.find(
    (u) => u.email === email && u.password === password
  );

  if (!user) {
    return res.status(401).json({ message: "Invalid credentials" });
  }

  res.json({ message: "Login successful", user });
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
          "X-RapidAPI-Key": "9ae805e983mshbe029b2f66d55a6p1235dejsn037d5fdea3b5",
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
    console.error(
      "API ERROR:",
      error.response?.data || error.message
    );

    res.status(500).json({
      message: "Error fetching real product data"
    });
  }
});

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});