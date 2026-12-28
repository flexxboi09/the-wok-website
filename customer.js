
import { auth } from "./firebase.js";

import {
  GoogleAuthProvider,
  signInWithPopup,
  onAuthStateChanged,
  signOut
} from "https://www.gstatic.com/firebasejs/12.7.0/firebase-auth.js";

const provider = new GoogleAuthProvider();

const style = document.createElement("style");
style.textContent = `
#wok-account{position:fixed;right:16px;bottom:18px;z-index:20}
#wok-account button,#wok-auth button{background:#ff7628;color:#160d07;border:0;border-radius:10px;padding:12px;font-weight:bold;cursor:pointer}
#wok-auth{display:none;position:fixed;inset:0;z-index:30;background:#000c;align-items:center;justify-content:center;padding:18px}
#wok-auth .panel{background:#1a1a1a;color:white;padding:24px;border-radius:16px;width:100%;max-width:390px;max-height:85vh;overflow:auto}
#wok-auth input,#wok-auth textarea{display:block;width:100%;box-sizing:border-box;margin:8px 0 14px;padding:12px;border-radius:8px;border:1px solid #555;background:#292929;color:white}
#wok-auth label{font-size:14px}
#wok-auth .secondary{background:#444;color:white}
#wok-orders{margin-top:20px;border-top:1px solid #444;padding-top:14px}
#wok-orders-list{display:grid;gap:12px;margin-top:12px}
.wok-order{background:#292929;border:1px solid #444;border-radius:12px;padding:13px}
.wok-order p{margin:6px 0;font-size:13px;color:#ddd}
.wok-order strong{color:#fff}
.wok-order-items{border-top:1px solid #555;margin-top:10px;padding-top:8px}
#wok-orders button{margin-top:8px}
.wok-review{border-top:1px solid #555;margin-top:12px;padding-top:12px}
.wok-review select,.wok-review textarea{width:100%;box-sizing:border-box;margin:8px 0;padding:10px;border-radius:8px;background:#171717;color:white;border:1px solid #555}
.wok-review button{background:#ff7628;color:#160d07;border:0;border-radius:8px;padding:10px 14px;font-weight:bold}
`;

document.head.append(style);

document.body.insertAdjacentHTML("beforeend", `
<div id="wok-account">
  <button id="wok-open">👤 Login</button>
</div>

<div id="wok-auth">
  <div class="panel">
    <button class="secondary" id="wok-close">✕ Close</button>

    <h2>THE WOK Account</h2>
    <p id="wok-message">Sign in to continue.</p>

    <button id="wok-google">Continue with Google</button>

    <div id="wok-profile" style="display:none">
      <label>Full name</label>
      <input id="wok-name" maxlength="80" placeholder="Enter your name">

      <label>Google email</label>
      <input id="wok-email" disabled>

      <label>Delivery address (optional)</label>
      <textarea id="wok-address" maxlength="300" rows="3"
        placeholder="House, street, area, Hiranpur"></textarea>

      <button id="wok-save">Save Profile</button>

      <div id="wok-orders">
        <h3>📦 My Orders</h3>
        <button id="wok-load-orders">View Order History</button>
        <p id="wok-orders-message"></p>
        <div id="wok-orders-list"></div>
      </div>

      <button class="secondary" id="wok-logout">Logout</button>
    </div>
  </div>
</div>
`);

const $ = id => document.getElementById(id);

let currentUser = null;
let currentCustomer = null;

$("wok-open").onclick = () => {
  $("wok-auth").style.display = "flex";
};

$("wok-close").onclick = () => {
  $("wok-auth").style.display = "none";
};

$("wok-google").onclick = async () => {
  try {
    $("wok-message").textContent = "Opening Google sign-in...";
    await signInWithPopup(auth, provider);
  } catch (error) {
    $("wok-message").textContent = error.message;
  }
};

async function customerRequest(body = {}) {
  if (!currentUser) {
    throw new Error("Please log in first.");
  }

  const token = await currentUser.getIdToken();

  const response = await fetch("/customer/me", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify(body)
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.error || "Request failed.");
  }

  currentCustomer = data.customer;
  return data.customer;
}

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]);
}

function formatMoney(paise) {
  return "₹" + (Number(paise || 0) / 100).toFixed(2);
}

async function loadOrders() {
  try {
    if (!currentUser) {
      throw new Error("Please log in first.");
    }

    $("wok-orders-message").textContent = "Loading your orders...";
    $("wok-orders-list").innerHTML = "";

    const token = await currentUser.getIdToken();

    const response = await fetch("/orders", {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`
      }
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || "Unable to load orders.");
    }

    const orders = data.orders || [];

    if (!orders.length) {
      $("wok-orders-message").textContent = "No previous orders found.";
      return;
    }

    $("wok-orders-message").textContent =
      `${orders.length} order(s) found.`;

    $("wok-orders-list").innerHTML = orders.map(order => {
      const safeOrderId = escapeHTML(order.id);

      const items = (order.items || []).map(item => `
        <p>
          ${escapeHTML(item.item_name)}
          × ${Number(item.quantity || 0)}
          — ${formatMoney(item.line_total_paise)}
        </p>
      `).join("");

      return `
        <div class="wok-order">
          <p><strong>Order:</strong> ${safeOrderId}</p>
          <p><strong>Date:</strong> ${escapeHTML(order.created_at)}</p>
          <p><strong>Total:</strong> ${formatMoney(order.total_paise)}</p>
          <p><strong>Payment:</strong> ${escapeHTML(order.payment_status)}</p>
          <p><strong>Status:</strong> ${escapeHTML(order.order_status)}</p>

          <div class="wok-order-items">
            <strong>Items</strong>
            ${items || "<p>Item details unavailable.</p>"}
          </div>

          <div class="wok-review" id="review-${safeOrderId}">
            <strong>⭐ Rate your order</strong>

            <select id="rating-${safeOrderId}">
              <option value="5">⭐⭐⭐⭐⭐ Excellent</option>
              <option value="4">⭐⭐⭐⭐ Very Good</option>
              <option value="3">⭐⭐⭐ Good</option>
              <option value="2">⭐⭐ Poor</option>
              <option value="1">⭐ Very Poor</option>
            </select>

            <textarea
              id="review-text-${safeOrderId}"
              maxlength="500"
              placeholder="Write your experience (optional)"
            ></textarea>

            <button
              type="button"
              onclick="submitWokReview('${safeOrderId}')"
            >
              Submit Review
            </button>

            <p id="review-message-${safeOrderId}"></p>
          </div>
        </div>
      `;
    }).join("");

  } catch (error) {
    $("wok-orders-message").textContent = error.message;
  }
}

window.submitWokReview = async function(orderId) {
  const message = $("review-message-" + orderId);
  const reviewBox = $("review-" + orderId);
  const button = reviewBox.querySelector("button");

  try {
    button.disabled = true;
    message.textContent = "Submitting review...";

    const token = await currentUser.getIdToken();

    const response = await fetch("/reviews", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({
        order_id: orderId,
        rating: Number($("rating-" + orderId).value),
        review_text: $("review-text-" + orderId).value.trim()
      })
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || "Could not submit review.");
    }

    reviewBox.innerHTML =
      "<strong>⭐ Review submitted. Thank you!</strong>";

  } catch (error) {
    message.textContent = error.message;
    button.disabled = false;
  }
};

$("wok-load-orders").onclick = loadOrders;

onAuthStateChanged(auth, async user => {
  currentUser = user;
  currentCustomer = null;

  $("wok-orders-list").innerHTML = "";
  $("wok-orders-message").textContent = "";

  if (!user) {
    $("wok-open").textContent = "👤 Login";
    $("wok-profile").style.display = "none";
    $("wok-google").style.display = "inline-block";
    $("wok-message").textContent = "Sign in to continue.";
    return;
  }

  $("wok-open").textContent = "👤 My Account";
  $("wok-google").style.display = "none";
  $("wok-profile").style.display = "block";
  $("wok-message").textContent = "Loading profile...";

  try {
    const customer = await customerRequest();

    $("wok-name").value = customer.name || "";
    $("wok-email").value = user.email || "";
    $("wok-address").value = customer.address || "";

    $("wok-message").textContent =
      "Welcome, " + (customer.name || user.displayName || "Customer");

  } catch (error) {
    $("wok-message").textContent = error.message;
  }
});

$("wok-save").onclick = async () => {
  try {
    $("wok-message").textContent = "Saving...";

    const customer = await customerRequest({
      name: $("wok-name").value,
      address: $("wok-address").value
    });

    $("wok-message").textContent = "Profile saved successfully!";

    $("wok-name").value = customer.name || "";
    $("wok-address").value = customer.address || "";

  } catch (error) {
    $("wok-message").textContent = error.message;
  }
};

$("wok-logout").onclick = async () => {
  await signOut(auth);
  $("wok-auth").style.display = "none";
};

window.THEWOK_AUTH = {
  async getCheckoutData() {
    if (!currentUser) {
      $("wok-auth").style.display = "flex";
      throw new Error("Please sign in with Google before checkout.");
    }

    const customer = await customerRequest();
    const name = (customer.name || "").trim();

    if (name.length < 2) {
      $("wok-auth").style.display = "flex";
      throw new Error(
        "Please complete and save your name in My Account."
      );
    }

    return {
      token: await currentUser.getIdToken(),
      uid: currentUser.uid,
      email: currentUser.email,
      name,
      address: (customer.address || "").trim()
    };
  }
};
