
const FIREBASE_API_KEY = "AIzaSyBUvCTXhhZCkPWgKe5EsOwYtIzXRbRHpQE";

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
    throw new Error("Your login has expired. Please sign in again.");
  }

  return data.users[0].localId;
}

async function createSignature(secret, message) {
  const encoder = new TextEncoder();

  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );

  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(message)
  );

  return Array.from(new Uint8Array(signature))
    .map(byte => byte.toString(16).padStart(2, "0"))
    .join("");
}

export async function onRequestPost({ request, env }) {
  try {
    if (!env.DB) {
      return json({ error: "Database unavailable." }, 500);
    }

    const keyId = env.RAZORPAY_KEY_ID;
    const keySecret = env.RAZORPAY_KEY_SECRET;

    if (!keyId || !keySecret) {
      return json({ error: "Payment gateway is not configured." }, 500);
    }

    const uid = await verifyFirebaseToken(request);
    const body = await request.json();

    const orderId = body.orderId || body.razorpay_order_id;
    const paymentId = body.paymentId || body.razorpay_payment_id;
    const signature = body.signature || body.razorpay_signature;

    if (!orderId || !paymentId || !signature) {
      return json({ error: "Payment details are incomplete." }, 400);
    }

    // Find this customer's saved order.
    const order = await env.DB.prepare(`
      SELECT id, razorpay_order_id, razorpay_payment_id,
             total_paise, payment_status, customer_id
      FROM orders
      WHERE razorpay_order_id = ? AND customer_id = ?
    `).bind(orderId, uid).first();

    if (!order) {
      return json({ error: "Order not found for this account." }, 404);
    }

    // Verify Razorpay's cryptographic signature.
    const expectedSignature = await createSignature(
      keySecret,
      `${orderId}|${paymentId}`
    );

    if (signature !== expectedSignature) {
      return json({ error: "Invalid payment signature." }, 400);
    }

    // Check Razorpay's actual payment record.
    const auth = btoa(`${keyId}:${keySecret}`);

    const paymentResponse = await fetch(
      `https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`,
      {
        headers: {
          Authorization: `Basic ${auth}`
        }
      }
    );

    const payment = await paymentResponse.json();

    if (!paymentResponse.ok) {
      return json({ error: "Unable to confirm payment with Razorpay." }, 502);
    }

    if (
      payment.order_id !== orderId ||
      payment.status !== "captured" ||
      payment.amount !== order.total_paise ||
      payment.currency !== "INR"
    ) {
      return json({
        verified: false,
        error: "Payment is not captured or the amount does not match."
      }, 400);
    }

    // Safe repeat: same payment already verified.
    if (order.payment_status === "paid") {
      if (order.razorpay_payment_id === paymentId) {
        return json({
          verified: true,
          paymentId,
          orderId: order.id,
          message: "Payment already verified."
        });
      }

      return json({ error: "This order is already paid." }, 409);
    }

    if (order.payment_status !== "pending") {
      return json({ error: "This order cannot be paid." }, 409);
    }

    // Mark paid only after all checks pass.
    const result = await env.DB.prepare(`
      UPDATE orders
      SET payment_status = 'paid',
          razorpay_payment_id = ?,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
        AND customer_id = ?
        AND payment_status = 'pending'
    `).bind(paymentId, order.id, uid).run();

    if (!result.meta || result.meta.changes !== 1) {
      const latest = await env.DB.prepare(`
        SELECT payment_status, razorpay_payment_id
        FROM orders
        WHERE id = ? AND customer_id = ?
      `).bind(order.id, uid).first();

      if (
        latest?.payment_status === "paid" &&
        latest.razorpay_payment_id === paymentId
      ) {
        return json({
          verified: true,
          paymentId,
          orderId: order.id
        });
      }

      return json({ error: "Could not update payment status." }, 409);
    }

    return json({
      verified: true,
      paymentId,
      orderId: order.id,
      message: "Payment verified successfully."
    });

  } catch (error) {
    const message = error.message || "";

    if (
      message.includes("log in") ||
      message.includes("login has expired")
    ) {
      return json({ error: message }, 401);
    }

    return json({
      error: message || "Payment verification failed."
    }, 500);
  }
}

export async function onRequest({ request }) {
  return json({ error: "Method not allowed." }, 405);
}
