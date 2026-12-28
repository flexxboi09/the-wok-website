
const FIREBASE_API_KEY = "AIzaSyBUvCTXhhZCkPWgKe5EsOwYtIzXRbRHpQE";

export async function onRequestPost({ request, env }) {
  const json = (data, status = 200) =>
    new Response(JSON.stringify(data), {
      status,
      headers: { "Content-Type": "application/json" }
    });

  try {
    if (!env.DB) return json({ error: "Database unavailable." }, 500);

    const authorization = request.headers.get("Authorization") || "";
    const idToken = authorization.startsWith("Bearer ")
      ? authorization.slice(7) : "";

    if (!idToken) return json({ error: "Please log in first." }, 401);

    const firebaseResponse = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${FIREBASE_API_KEY}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken })
      }
    );

    const firebaseData = await firebaseResponse.json();
    if (!firebaseResponse.ok || !firebaseData.users?.length)
      return json({ error: "Invalid login. Please sign in again." }, 401);

    const user = firebaseData.users[0];
    const uid = user.localId;
    const email = user.email || "";
    const googleName = user.displayName || "";

    if (!uid || !email)
      return json({ error: "Google account email is missing." }, 401);

    await env.DB.prepare(`
      INSERT INTO customers (firebase_uid, phone, name)
      VALUES (?, ?, ?)
      ON CONFLICT(firebase_uid)
      DO UPDATE SET
        phone = excluded.phone,
        updated_at = CURRENT_TIMESTAMP
    `).bind(uid, email, googleName).run();

    const body = await request.json().catch(() => ({}));

    if (body.name !== undefined || body.address !== undefined) {
      const name = String(body.name ?? "").trim();
      const address = String(body.address ?? "").trim();

      if (name.length < 2 || name.length > 80)
        return json({ error: "Name must be 2–80 characters." }, 400);

      if (address.length > 300)
        return json({ error: "Address is too long." }, 400);

      await env.DB.prepare(`
        UPDATE customers
        SET name = ?, address = ?, updated_at = CURRENT_TIMESTAMP
        WHERE firebase_uid = ?
      `).bind(name, address, uid).run();
    }

    const customer = await env.DB.prepare(`
      SELECT firebase_uid, phone, name, address
      FROM customers WHERE firebase_uid = ?
    `).bind(uid).first();

    return json({ success: true, customer });

  } catch (error) {
    return json({ error: "Unable to load customer profile." }, 500);
  }
}
