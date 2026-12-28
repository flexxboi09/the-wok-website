
const FIREBASE_API_KEY = "AIzaSyBUvCTXhhZCkPWgKe5EsOwYtIzXRbRHpQE";

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" }
  });

async function verifyUser(request) {
  const authorization = request.headers.get("Authorization") || "";

  if (!authorization.startsWith("Bearer ")) {
    throw new Error("Please log in with Google.");
  }

  const response = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${FIREBASE_API_KEY}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        idToken: authorization.slice(7)
      })
    }
  );

  const data = await response.json();

  if (!response.ok || !data.users?.length) {
    throw new Error("Login expired. Please sign in again.");
  }

  return data.users[0].localId;
}

export async function onRequestGet({ request, env }) {
  try {
    if (!env.DB) {
      return json({ error: "Database unavailable." }, 500);
    }

    const uid = await verifyUser(request);

    const orders = await env.DB.prepare(`
      SELECT
        id,
        customer_name,
        phone,
        address,
        order_type,
        total_paise,
        payment_status,
        order_status,
        created_at
      FROM orders
      WHERE customer_id = ?
        AND payment_status = 'paid'
      ORDER BY created_at DESC
      LIMIT 50
    `).bind(uid).all();

    const result = [];

    for (const order of orders.results || []) {
      const items = await env.DB.prepare(`
        SELECT
          item_name,
          unit_price_paise,
          quantity,
          line_total_paise
        FROM order_items
        WHERE order_id = ?
      `).bind(order.id).all();

      result.push({
        ...order,
        items: items.results || []
      });
    }

    return json({
      success: true,
      orders: result
    });

  } catch (error) {
    const message = error.message || "Unable to load order history.";

    return json({
      error: message
    }, message.includes("log in") || message.includes("Login expired") ? 401 : 500);
  }
}

export async function onRequest({ request }) {
  return json({ error: "Method not allowed." }, 405);
}
