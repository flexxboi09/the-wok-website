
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

export async function onRequestGet({ env }) {
  try {
    const reviews = await env.DB.prepare(`
      SELECT customer_name, rating, review_text, created_at
      FROM reviews
      ORDER BY created_at DESC
      LIMIT 100
    `).all();

    const summary = await env.DB.prepare(`
      SELECT COUNT(*) AS total, ROUND(AVG(rating), 1) AS average
      FROM reviews
    `).first();

    return json({
      success: true,
      reviews: reviews.results || [],
      total: summary?.total || 0,
      average: summary?.average || 0
    });
  } catch (error) {
    return json({ error: "Unable to load reviews." }, 500);
  }
}

export async function onRequestPost({ request, env }) {
  try {
    const uid = await verifyUser(request);
    const body = await request.json();

    const orderId = String(body.order_id || "").trim();
    const rating = Number(body.rating);
    const reviewText = String(body.review_text || "").trim();

    if (!orderId || !Number.isInteger(rating) || rating < 1 || rating > 5) {
      return json({ error: "Please select an order and rating." }, 400);
    }

    if (reviewText.length > 500) {
      return json({ error: "Review must be under 500 characters." }, 400);
    }

    const order = await env.DB.prepare(`
      SELECT id, customer_name
      FROM orders
      WHERE id = ?
        AND customer_id = ?
        AND payment_status = 'paid'
    `).bind(orderId, uid).first();

    if (!order) {
      return json({ error: "Only your successfully paid orders can be reviewed." }, 403);
    }

    const id = crypto.randomUUID();

    await env.DB.prepare(`
      INSERT INTO reviews
        (id, order_id, customer_id, customer_name, rating, review_text)
      VALUES (?, ?, ?, ?, ?, ?)
    `).bind(
      id,
      orderId,
      uid,
      order.customer_name,
      rating,
      reviewText
    ).run();

    return json({ success: true, message: "Thank you for your review!" });

  } catch (error) {
    if (error.message?.includes("log in") || error.message?.includes("Login expired")) {
      return json({ error: error.message }, 401);
    }

    if (error.message?.includes("UNIQUE constraint failed")) {
      return json({ error: "You have already reviewed this order." }, 409);
    }

    return json({ error: "Unable to submit review." }, 500);
  }
}
