const crypto = require("crypto");

exports.handler = async (event) => {
  if (event.httpMethod !== "POST") return { statusCode: 405, body: JSON.stringify({ error: "Method not allowed" }) };
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !keySecret) return { statusCode: 500, body: JSON.stringify({ error: "Payment gateway is not configured yet." }) };
  try {
    const { razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: signature } = JSON.parse(event.body || "{}");
    if (![orderId, paymentId, signature].every(v => typeof v === "string" && v.length > 0)) return { statusCode: 400, body: JSON.stringify({ error: "Missing payment verification details." }) };
    const expected = crypto.createHmac("sha256", keySecret).update(`${orderId}|${paymentId}`).digest("hex");
    const a = Buffer.from(expected, "hex");
    const b = Buffer.from(signature, "hex");
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return { statusCode: 400, body: JSON.stringify({ verified: false, error: "Payment signature is invalid." }) };
    const auth = Buffer.from(`${keyId}:${keySecret}`).toString("base64");
    const response = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`, { headers: { "Authorization": `Basic ${auth}` } });
    const payment = await response.json();
    if (!response.ok) return { statusCode: 502, body: JSON.stringify({ verified: false, error: "Could not confirm payment status with Razorpay." }) };
    if (payment.order_id !== orderId || payment.status !== "captured") return { statusCode: 402, body: JSON.stringify({ verified: false, error: `Payment status is ${payment.status || "unknown"}, not captured yet. Please contact The Wok before retrying.` }) };
    return { statusCode: 200, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ verified: true, paymentId, amount: payment.amount, currency: payment.currency }) };
  } catch (error) {
    return { statusCode: 400, body: JSON.stringify({ verified: false, error: "Invalid verification request." }) };
  }
};
