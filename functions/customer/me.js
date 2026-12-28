
const FIREBASE_API_KEY = "AIzaSyBUvCTXhhZCkPWgKe5EsOwYtIzXRbRHpQE";

export async function onRequestPost({ request, env }) {
  const json = (data, status = 200) =>
    new Response(JSON.stringify(data), {
      status,
      headers: { "Content-Type": "application/json" }
    });

  try {
    if (!env.DB) {
      return json({ error: "Database unavailable." }, 500);
    }

    const authorization = request.headers.get("Authorization") || "";
    const idToken = authorization.startsWith("Bearer ")
      ? authorization.slice(7)
      : "";

    if (!idToken) {
      return json({ error: "Please log in first." }, 401);
    }

    // Ask Firebase to validate the ID token.
    const firebaseResponse = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${FIREBASE_API_KEY}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken })
      }
    );

    const firebaseData = await firebaseResponse.json();

    if (!firebaseResponse.ok || !firebaseData.users?.length) {
      return json({ error: "Invalid or expired login. Please log in again." }, 401);
    }

    const user = firebaseData.users[0];
    const uid = user.localId;
    const phone = user.phoneNumber;

    if (!uid || !phone || !/^\+[1-9]\d{7,14}$/.test(phone)) {
      return json({ error: "Verified mobile number is missing." }, 401);
    }

    await env.DB.prepare(`
      INSERT INTO customers (firebase_uid, phone)
      VALUES (?, ?)
      ON CONFLICT(firebase_uid)
      DO UPDATE SET phone = excluded.phone,
                    updated_at = CURRENT_TIMESTAMP
    `).bind(uid, phone).run();

    const customer = await env.DB.prepare(`
      SELECT firebase_uid, phone, name, address
      FROM customers
      WHERE firebase_uid = ?
    `).bind(uid).first();

    return json({ success: true, customer });

  } catch (error) {
    return json({ error: "Unable to load customer profile." }, 500);
  }
}
