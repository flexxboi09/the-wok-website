
export async function onRequestPost({ request, env }) {
  const json = (data, status = 200) =>
    new Response(JSON.stringify(data), {
      status,
      headers: { "Content-Type": "application/json" }
    });

  const keyId = env.RAZORPAY_KEY_ID;
  const keySecret = env.RAZORPAY_KEY_SECRET;

  if (!keyId || !keySecret) {
    return json({
      error: "Payment gateway is not configured yet."
    }, 500);
  }

  try {
    const {
      razorpay_order_id: orderId,
      razorpay_payment_id: paymentId,
      razorpay_signature: signature
    } = await request.json();

    if (![orderId, paymentId, signature].every(
      v => typeof v === "string" && v.length > 0
    )) {
      return json({
        error: "Missing payment verification details."
      }, 400);
    }

    if (!/^[a-f0-9]{64}$/i.test(signature)) {
      return json({
        verified: false,
        error: "Payment signature is invalid."
      }, 400);
    }

    const encoder = new TextEncoder();

    const cryptoKey = await crypto.subtle.importKey(
      "raw",
      encoder.encode(keySecret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["verify"]
    );

    const signatureBytes = new Uint8Array(
      signature.match(/.{2}/g).map(byte => parseInt(byte, 16))
    );

    const valid = await crypto.subtle.verify(
      "HMAC",
      cryptoKey,
      signatureBytes,
      encoder.encode(`${orderId}|${paymentId}`)
    );

    if (!valid) {
      return json({
        verified: false,
        error: "Payment signature is invalid."
      }, 400);
    }

    const auth = btoa(`${keyId}:${keySecret}`);

    const response = await fetch(
      `https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`,
      {
        headers: {
          "Authorization": `Basic ${auth}`
        }
      }
    );

    const payment = await response.json();

    if (!response.ok) {
      return json({
        verified: false,
        error: "Could not confirm payment status with Razorpay."
      }, 502);
    }

    if (
      payment.order_id !== orderId ||
      payment.status !== "captured"
    ) {
      return json({
        verified: false,
        error: `Payment status is ${payment.status || "unknown"}, not captured yet. Please contact The Wok before retrying.`
      }, 402);
    }

    return json({
      verified: true,
      paymentId,
      amount: payment.amount,
      currency: payment.currency
    });

  } catch (error) {
    return json({
      verified: false,
      error: "Invalid verification request."
    }, 400);
  }
}

export async function onRequest({ request }) {
  return new Response(
    JSON.stringify({ error: "Method not allowed." }),
    {
      status: 405,
      headers: { "Content-Type": "application/json" }
    }
  );
}
