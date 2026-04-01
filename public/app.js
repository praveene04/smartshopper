function showMessage(text, isError = false) {
  const message = document.getElementById("message");
  message.style.color = isError ? "#b00020" : "green";
  message.textContent = text;
}

async function searchProduct() {
  const productName = document.getElementById("productName").value;

  const response = await fetch("/search", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ productName })
  });

  const data = await response.json();

  const bestDealDiv = document.getElementById("bestDeal");
  bestDealDiv.innerHTML = `
    <div class="best-deal">
      <p><strong>Product:</strong> ${data.bestDeal.name}</p>
      <p><strong>Platform:</strong> ${data.bestDeal.platform}</p>
      <p><strong>Price:</strong> $${data.bestDeal.price}</p>
    </div>
  `;

  const resultsDiv = document.getElementById("results");
  resultsDiv.innerHTML = data.results.map(item => `
    <div class="result-item">
      <p><strong>Product:</strong> ${item.name}</p>
      <p><strong>Platform:</strong> ${item.platform}</p>
      <p><strong>Price:</strong> $${item.price}</p>
    </div>
  `).join("");

  showMessage("Search completed.");
}