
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

export async function onRequestPost({ request, env }) {
  const json = (data, status = 200) =>
    new Response(JSON.stringify(data), {
      status,
      headers: { "Content-Type": "application/json" }
    });

  const keyId = env.RAZORPAY_KEY_ID;
  const keySecret = env.RAZORPAY_KEY_SECRET;

  if (!keyId || !keySecret) {
    return json({ error: "Payment gateway is not configured yet." }, 500);
  }

  try {
    const body = await request.json();

    if (!Array.isArray(body.items) || !body.items.length) {
      return json({ error: "Your cart is empty." }, 400);
    }

    let amountRupees = 0;

    for (const item of body.items) {
      const product = PRODUCTS[Number(item.id)];
      const qty = Number(item.quantity);

      if (!product || !Number.isInteger(qty) || qty < 1 || qty > 20) {
        return json({ error: "Invalid cart item." }, 400);
      }

      amountRupees += product.price * qty;
    }

    const auth = btoa(`${keyId}:${keySecret}`);

    const response = await fetch(
      "https://api.razorpay.com/v1/orders",
      {
        method: "POST",
        headers: {
          "Authorization": `Basic ${auth}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          amount: amountRupees * 100,
          currency: "INR",
          receipt: `wok_${Date.now()}`
        })
      }
    );

    const data = await response.json();

    if (!response.ok) {
      return json({
        error: data.error?.description ||
          "Razorpay could not create the order."
      }, 502);
    }

    return json({
      keyId,
      orderId: data.id,
      amount: data.amount,
      currency: data.currency
    });

  } catch (error) {
    return json({ error: "Invalid request." }, 400);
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
