function showMessage(text, isError = false) {
  const message = document.getElementById("message");
  if (!message) return;
  message.style.color = isError ? "#b00020" : "green";
  message.textContent = text;
}

async function signup() {
  const name = document.getElementById("signupName")?.value.trim();
  const email = document.getElementById("signupEmail")?.value.trim();
  const password = document.getElementById("signupPassword")?.value.trim();

  if (!name || !email || !password) {
    showMessage("Please fill all fields.", true);
    return;
  }

  try {
    const res = await fetch("/signup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, email, password })
    });

    const data = await res.json();

    if (res.ok) {
      showMessage("Signup successful. Redirecting to login...", false);
      setTimeout(() => {
        window.location.href = "login.html";
      }, 1000);
    } else {
      showMessage(data.message || "Signup failed.", true);
    }
  } catch (error) {
    console.error("Signup error:", error);
    showMessage("Unable to connect to server.", true);
  }
}

async function login() {
  const email = document.getElementById("loginEmail")?.value.trim();
  const password = document.getElementById("loginPassword")?.value.trim();

  if (!email || !password) {
    showMessage("Please enter email and password.", true);
    return;
  }

  try {
    const res = await fetch("/login", {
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
  } catch (error) {
    console.error("Login error:", error);
    showMessage("Unable to connect to server.", true);
  }
}

function ensureLoggedIn() {
  const user = JSON.parse(localStorage.getItem("smartshopper_user") || "null");

  if (!user) {
    window.location.href = "login.html";
    return null;
  }

  const welcomeText = document.getElementById("welcomeText");
  if (welcomeText) {
    welcomeText.textContent = `Welcome, ${user.name}`;
  }

  return user;
}

async function searchProduct() {
  const user = ensureLoggedIn();
  if (!user) return;

  const productName = document.getElementById("productName")?.value.trim();

  if (!productName) {
    showMessage("Please enter a product name.", true);
    return;
  }

  showMessage("Fetching real-time prices...", false);

  try {
    const res = await fetch("/search", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ productName })
    });

    const data = await res.json();

    const bestDealDiv = document.getElementById("bestDeal");
    const resultsDiv = document.getElementById("results");

    if (!res.ok) {
      showMessage(data.message || "Search failed.", true);
      return;
    }

    if (!data.results || data.results.length === 0) {
      if (bestDealDiv) bestDealDiv.innerHTML = "No best deal found.";
      if (resultsDiv) resultsDiv.innerHTML = "No results found.";
      showMessage("No products found.", true);
      return;
    }

    if (bestDealDiv) {
      bestDealDiv.innerHTML = `
        <div class="best-deal">
          <h3>Best Deal Found</h3>
          <p><strong>Product:</strong> ${data.bestDeal.name}</p>
          <p><strong>Platform:</strong> ${data.bestDeal.platform}</p>
          <p><strong>Price:</strong> $${data.bestDeal.price}</p>
        </div>
      `;
    }

    if (resultsDiv) {
      resultsDiv.innerHTML = data.results.map(item => `
        <div class="result-item">
          <p><strong>Product:</strong> ${item.name}</p>
          <p><strong>Platform:</strong> ${item.platform}</p>
          <p><strong>Price:</strong> $${item.price}</p>
        </div>
      `).join("");
    }

    showMessage("Search completed.", false);
  } catch (error) {
    console.error("Search error:", error);
    showMessage("Unable to fetch product data.", true);
  }
}

function logout() {
  localStorage.removeItem("smartshopper_user");
  window.location.href = "login.html";
}

window.addEventListener("DOMContentLoaded", () => {
  const currentPage = window.location.pathname.split("/").pop();

  if (currentPage === "search.html") {
    ensureLoggedIn();
  }
});