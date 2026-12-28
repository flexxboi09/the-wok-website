
export async function onRequestPost({ request, env }) {
  try {
    if (!env.DB || !env.ADMIN_SETUP_SECRET) {
      return Response.json(
        { error: "Admin setup is not configured." },
        { status: 503 }
      );
    }

    const origin = request.headers.get("Origin");
    const url = new URL(request.url);

    if (origin && origin !== url.origin) {
      return Response.json({ error: "Forbidden." }, { status: 403 });
    }

    const body = await request.json();
    const { setupSecret, username, password } = body;

    if (
      typeof setupSecret !== "string" ||
      setupSecret !== env.ADMIN_SETUP_SECRET
    ) {
      return Response.json({ error: "Invalid setup secret." }, { status: 403 });
    }

    if (
      typeof username !== "string" ||
      !/^[a-zA-Z0-9_]{3,30}$/.test(username) ||
      typeof password !== "string" ||
      password.length < 12 ||
      password.length > 128
    ) {
      return Response.json(
        { error: "Use a valid username and a password of 12–128 characters." },
        { status: 400 }
      );
    }

    const existing = await env.DB
      .prepare("SELECT COUNT(*) AS total FROM admin_users")
      .first();

    if (Number(existing?.total || 0) > 0) {
      return Response.json(
        { error: "Admin account already exists. Setup is closed." },
        { status: 409 }
      );
    }

    const salt = crypto.getRandomValues(new Uint8Array(16));

    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(password),
      "PBKDF2",
      false,
      ["deriveBits"]
    );

    const bits = await crypto.subtle.deriveBits(
      {
        name: "PBKDF2",
        salt,
        iterations: 210000,
        hash: "SHA-256"
      },
      key,
      256
    );

    const toHex = bytes =>
      Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");

    const passwordHash =
      `pbkdf2$210000$${toHex(salt)}$${toHex(new Uint8Array(bits))}`;

    const id = crypto.randomUUID();

    await env.DB.prepare(`
      INSERT INTO admin_users
      (id, username, password_hash, role, active)
      VALUES (?, ?, ?, 'admin', 1)
    `).bind(id, username, passwordHash).run();

    return Response.json(
      { success: true, message: "Admin account created." },
      { status: 201 }
    );
  } catch (error) {
  console.error("THE WOK ADMIN SETUP ERROR:", error);
  return Response.json(
    { error: "Setup failed. Check Cloudflare function logs." },
    { status: 500 }
  );
}