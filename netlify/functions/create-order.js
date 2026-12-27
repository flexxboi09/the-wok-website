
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


exports.handler = async (event) => {
  if (event.httpMethod !== "POST") return { statusCode: 405, body: JSON.stringify({ error: "Method not allowed" }) };
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !keySecret) return { statusCode: 500, body: JSON.stringify({ error: "Payment gateway is not configured yet." }) };
  try {
    const body = JSON.parse(event.body || "{}");
    if (!Array.isArray(body.items) || body.items.length === 0) return { statusCode: 400, body: JSON.stringify({ error: "Your cart is empty." }) };
    let amountRupees = 0;
    for (const item of body.items) {
      const product = PRODUCTS[Number(item.id)];
      const qty = Number(item.quantity);
      if (!product || !Number.isInteger(qty) || qty < 1 || qty > 20) return { statusCode: 400, body: JSON.stringify({ error: "Invalid cart item." }) };
      amountRupees += product.price * qty;
    }
    const amount = amountRupees * 100;
    const auth = Buffer.from(`${keyId}:${keySecret}`).toString("base64");
    const response = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: { "Authorization": `Basic ${auth}`, "Content-Type": "application/json" },
      body: JSON.stringify({ amount, currency: "INR", receipt: `wok_${Date.now()}` })
    });
    const data = await response.json();
    if (!response.ok) return { statusCode: 502, body: JSON.stringify({ error: data.error?.description || "Razorpay could not create the order." }) };
    return { statusCode: 200, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ keyId, orderId: data.id, amount: data.amount, currency: data.currency }) };
  } catch (error) {
    return { statusCode: 400, body: JSON.stringify({ error: "Invalid request." }) };
  }
};
