const sku = "cam-boxing-gold-v1";
const sid = /^cs_(test|live)_[a-zA-Z0-9]{12,180}$/;
type Settings = {
  STRIPE_SECRET_KEY?: string;
  GOLD_PRICE_JPY?: string;
  GOLD_SALES?: string;
};
type Session = {
  id: string;
  url: string | null;
  status: string;
  mode: string;
  payment_status: string;
  livemode: boolean;
  amount_total: number;
  currency: string;
  metadata?: { sku?: string; amount?: string };
  payment_intent?: {
    status: string;
    latest_charge?: { amount_refunded: number; disputed: boolean };
  };
};
export function paid(s: Session, live: boolean) {
  const charge = s.payment_intent?.latest_charge;
  return (
    s.livemode === live &&
    s.status === "complete" &&
    s.mode === "payment" &&
    s.payment_status === "paid" &&
    s.currency === "jpy" &&
    Number.isSafeInteger(s.amount_total) &&
    s.amount_total > 0 &&
    s.metadata?.sku === sku &&
    s.metadata.amount === String(s.amount_total) &&
    s.payment_intent?.status === "succeeded" &&
    charge?.amount_refunded === 0 &&
    charge.disputed === false
  );
}
const endpoint = "https://api.stripe.com/v1/checkout/sessions";
export async function goldShop(
  request: Request,
  env: Settings,
  send: typeof fetch = fetch,
) {
  const { origin, pathname } = new URL(request.url);
  const action = pathname.split("/").pop();
  const json = (data: object, status = 200, cookie = "") =>
    Response.json(data, {
      status,
      headers: {
        "Cache-Control": "private, no-store",
        ...(cookie ? { "Set-Cookie": cookie } : {}),
      },
    });
  if (
    request.method !== "POST" ||
    request.headers.get("Origin") !== origin ||
    request.headers.get("X-Cam-Boxing") !== "1"
  )
    return json({}, 403);
  const key = env.STRIPE_SECRET_KEY || "";
  const live = key.startsWith("sk_live_");
  const price = Number(env.GOLD_PRICE_JPY ?? 480);
  if (
    (live
      ? origin !== "https://boxing.enludus.com"
      : !key.startsWith("sk_test_")) ||
    !Number.isInteger(price) ||
    price < 50 ||
    price > 999999
  )
    return json({ enabled: false }, action === "status" ? 200 : 503);
  const sales = env.GOLD_SALES === (live ? "live" : "test");
  let id =
    request.headers
      .get("cookie")
      ?.match(/(?:^|;\s*)boxing_gold=([^;]+)/)?.[1] ?? "";
  if (action === "restore") {
    const code = request.headers.get("X-Restore-Code") || "";
    if (!sid.test(code)) return json({}, 400);
    id = code;
  }
  const headers = {
    Authorization: "Bearer " + key,
    "Stripe-Version": "2024-06-20",
  };
  try {
    let session: Session | undefined;
    if (sid.test(id)) {
      const res = await send(
        endpoint + "/" + id + "?expand%5B%5D=payment_intent.latest_charge",
        { headers, signal: AbortSignal.timeout(8000) },
      );
      if (res.ok) {
        session = await res.json<Session>();
        if (session.id !== id) return json({}, 502);
      } else if (res.status !== 404) return json({}, 502);
    }
    const owned = !!session && paid(session, live);
    const info = { enabled: true, price, owned, sales, test: !live };
    const cookie = (value: string) =>
      "boxing_gold=" +
      value +
      "; Path=/api/gold/; HttpOnly; SameSite=Lax; Max-Age=31536000" +
      (origin.startsWith("https:") ? "; Secure" : "");
    if (action === "status") return json(info);
    if (action === "backup")
      return owned ? json({ ...info, code: id }) : json({}, 403);
    if (action === "restore")
      return owned ? json(info, 200, cookie(id)) : json({}, 403);
    if (action !== "checkout") return json({}, 404);
    if (owned) return json(info);
    if (!sales) return json({}, 503);
    const nonce = request.headers.get("Idempotency-Key") ?? "";
    if (!/^[a-f0-9-]{36}$/.test(nonce)) return json({}, 400);
    if (
      session?.status !== "open" ||
      session.amount_total !== price ||
      session.metadata?.sku !== sku
    ) {
      const body = new URLSearchParams({
        mode: "payment",
        "payment_method_types[0]": "card",
        success_url: origin + "/?gold=return#session={CHECKOUT_SESSION_ID}",
        cancel_url: origin + "/?gold=cancel",
        "metadata[sku]": sku,
        "metadata[amount]": String(price),
        "line_items[0][quantity]": "1",
        "line_items[0][price_data][currency]": "jpy",
        "line_items[0][price_data][unit_amount]": String(price),
        "line_items[0][price_data][tax_behavior]": "inclusive",
        "line_items[0][price_data][product_data][name]":
          "Cam Boxing GOLD EDITION",
        "line_items[0][price_data][product_data][description]":
          "金色のグローブと専用リザルト画像 / 買い切り",
      });
      const res = await send(endpoint, {
        method: "POST",
        headers: { ...headers, "Idempotency-Key": "boxing-" + nonce },
        body,
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) return json({}, 502);
      session = await res.json<Session>();
    }
    if (
      !sid.test(session.id) ||
      session.status !== "open" ||
      session.livemode !== live ||
      session.amount_total !== price ||
      session.currency !== "jpy" ||
      session.metadata?.sku !== sku ||
      !session.url?.startsWith("https://checkout.stripe.com/")
    )
      return json({}, 502);
    return json({ ...info, url: session.url }, 200, cookie(session.id));
  } catch {
    return json({}, 502);
  }
}
