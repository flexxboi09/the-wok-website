
const FIREBASE_API_KEY = "AIzaSyBUvCTXhhZCkPWgKe5EsOwYtIzXRbRHpQE";

const PRODUCTS = {
  1: { name: "Chicken Biryani Full Plate", price: 149 },
  2: { name: "Chicken Biryani Half Plate", price: 79 },
  3: { name: "Veg Momos", price: 59 },
  4: { name: "Chicken Momos", price: 79 },
  5: { name: "Veg Fried Momos", price: 69 },
  6: { name: "Chicken Fried Momos", price: 89 },
  7: { name: "Egg Roll", price: 40 },
  8: { name: "Chicken Roll", price: 79 },
  9: { name: "Veg Burger", price: 49 },
  10: { name: "Cheese Burger", price: 59 },
  11: { name: "Chicken Burger", price: 79 },
  12: { name: "Paneer Burger", price: 69 },
  13: { name: "Chilli Chicken (8 Pieces)", price: 159 },
  14: { name: "Chicken Tikka (6 Pieces)", price: 129 },
  15: { name: "Chicken Lollipop (4 Pieces)", price: 159 },
  16: { name: "Crispy Fried Chicken", price: 149 }
};

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" }
  });

async function verifyFirebaseToken(request) {
  const authorization = request.headers.get("Authorization") || "";

  if (!authorization.startsWith("Bearer ")) {
    throw new Error("Please log in with Google.");
  }

  const idToken = authorization.slice(7);

  const response = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${FIREBASE_API_KEY}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idToken })
    }
  );

  const data = await response.json();

  if (!response.ok || !data.users?.length) {
    throw new Error("Your login has expired. Please sign in again.");
  }

  const user = data.users[0];

  if (!user.localId || !user.email) {
    throw new Error("Google account email is missing.");
  }

  return {
    uid: user.localId,
    email: user.email
  };
}

export async function onRequestPost({ request, env }) {
  try {
const timeParts = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Kolkata",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23"
}).formatToParts(new Date());

const hour = Number(timeParts.find(p => p.type === "hour").value);
const minute = Number(timeParts.find(p => p.type === "minute").value);
const currentMinutes = hour * 60 + minute;

if (currentMinutes < 900 || currentMinutes >= 1320) {
  return json({
    error: "THE WOK is currently closed. Online ordering opens daily at 3:00 PM and closes at 10:00 PM."
  }, 403);
}
    if (!env.DB) {
      return json({ error: "Database unavailable." }, 500);
    }

    const keyId = env.RAZORPAY_KEY_ID;
    const keySecret = env.RAZORPAY_KEY_SECRET;

    if (!keyId || !keySecret) {
      return json({ error: "Payment gateway is not configured." }, 500);
    }

    const user = await verifyFirebaseToken(request);
    const body = await request.json();

    if (!Array.isArray(body.items) || !body.items.length) {
      return json({ error: "Your cart is empty." }, 400);
    }

    if (body.items.length > 30) {
      return json({ error: "Too many cart items." }, 400);
    }

    const customer = await env.DB.prepare(`
      SELECT name, address
      FROM customers
      WHERE firebase_uid = ?
    `).bind(user.uid).first();

    if (!customer) {
      return json({ error: "Please save your customer profile first." }, 400);
    }

    const name = String(body.name || customer.name || "").trim();
    const phone = String(body.phone || "").trim();
    const address = String(body.address ?? customer.address ?? "").trim();
    const orderType = String(body.order_type || "").trim();

    if (name.length < 2 || name.length > 80) {
      return json({ error: "Please enter a valid customer name." }, 400);
    }

    if (!/^[0-9+\-\s]{10,16}$/.test(phone)) {
      return json({ error: "Please enter a valid phone number." }, 400);
    }

    if (orderType === "Home delivery" && (!address || address.length > 300)) {
      return json({ error: "Please enter a valid delivery address." }, 400);
    }
    if (orderType === "Takeaway" && address.length > 300) {
      return json({ error: "Pickup note is too long." }, 400);
    }

    if (!["Home delivery", "Takeaway"].includes(orderType)) {
      return json({ error: "Please select a valid order type." }, 400);
    }

    let subtotalPaise = 0;
    const orderItems = [];

    for (const item of body.items) {
      const id = Number(item.id);
      const product = PRODUCTS[id];
      const quantity = Number(item.quantity);

      if (!product || !Number.isInteger(quantity) ||
          quantity < 1 || quantity > 20) {
        return json({ error: "Invalid cart item." }, 400);
      }

      const unitPricePaise = product.price * 100;
      const lineTotalPaise = unitPricePaise * quantity;

      subtotalPaise += lineTotalPaise;

      orderItems.push({
        id: String(id),
        name: product.name,
        unitPricePaise,
        quantity,
        lineTotalPaise
      });
    }

    if (subtotalPaise <= 0 || subtotalPaise > 10000000) {
      return json({ error: "Invalid order amount." }, 400);
    }

    // Automatic offers: only the highest eligible discount applies.
    let discountPaise = 0;

    if (subtotalPaise >= 49900) {
      discountPaise = 6000;
    } else if (subtotalPaise >= 29900) {
      discountPaise = 3000;
    }

    const totalPaise = subtotalPaise - discountPaise;

    const localOrderId = crypto.randomUUID();
    const auth = btoa(`${keyId}:${keySecret}`);

    const razorpayResponse = await fetch(
      "https://api.razorpay.com/v1/orders",
      {
        method: "POST",
        headers: {
          Authorization: `Basic ${auth}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          amount: totalPaise,
          currency: "INR",
          receipt: `wok_${Date.now()}`
        })
      }
    );

    const razorpayData = await razorpayResponse.json();

    if (!razorpayResponse.ok) {
      return json({
        error: razorpayData.error?.description ||
          "Unable to create payment order."
      }, 502);
    }

    if (razorpayData.amount !== totalPaise ||
        razorpayData.currency !== "INR") {
      return json({ error: "Payment amount mismatch." }, 502);
    }

    const statements = [
      env.DB.prepare(`
        INSERT INTO orders (
          id,
          razorpay_order_id,
          customer_name,
          phone,
          address,
          order_type,
          subtotal_paise,
          discount_paise,
          total_paise,
          payment_status,
          order_status,
          customer_id,
          customer_email
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 'received', ?, ?)
      `).bind(
        localOrderId,
        razorpayData.id,
        name,
        phone,
        address,
        orderType,
        subtotalPaise,
        discountPaise,
        totalPaise,
        user.uid,
        user.email
      )
    ];

    for (const item of orderItems) {
      statements.push(
        env.DB.prepare(`
          INSERT INTO order_items (
            order_id,
            menu_item_id,
            item_name,
            unit_price_paise,
            quantity,
            line_total_paise
          ) VALUES (?, ?, ?, ?, ?, ?)
        `).bind(
          localOrderId,
          item.id,
          item.name,
          item.unitPricePaise,
          item.quantity,
          item.lineTotalPaise
        )
      );
    }

    await env.DB.batch(statements);

    return json({
      success: true,
      localOrderId,
      keyId,
      orderId: razorpayData.id,
      amount: totalPaise,
      subtotal: subtotalPaise,
      discount: discountPaise,
      total: totalPaise,
      currency: "INR"
    });

  } catch (error) {
    const message = error.message || "";

    if (
      message.includes("log in") ||
      message.includes("login has expired") ||
      message.includes("email is missing")
    ) {
      return json({ error: message }, 401);
    }

    return json({
      error: message || "Unable to create your order."
    }, 400);
  }
}

export async function onRequest({ request }) {
  return json({ error: "Method not allowed." }, 405);
}
