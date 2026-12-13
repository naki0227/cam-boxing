import { describe, it, expect, vi } from "vitest";
import { goldShop, paid } from "./shop";
const id = "cs_test_abcdefgh123456";
const config = { STRIPE_SECRET_KEY: "sk_test_fixture", GOLD_SALES: "test" };
const session = {
  id,
  status: "complete",
  mode: "payment",
  payment_status: "paid",
  livemode: false,
  currency: "jpy",
  amount_total: 480,
  metadata: { sku: "cam-boxing-gold-v1", amount: "480" },
  url: null,
  payment_intent: {
    status: "succeeded",
    latest_charge: { amount_refunded: 0, disputed: false },
  },
};
const origin = "https://boxing.enludus.com";
function req(action: string, headers: Record<string, string> = {}) {
  return new Request(origin + "/api/gold/" + action, {
    method: "POST",
    headers: { Origin: origin, "X-Cam-Boxing": "1", ...headers },
  });
}
describe("GOLD EDITION", () => {
  it("fails closed without configuration or same-origin intent", async () => {
    expect((await goldShop(req("checkout"), {})).status).toBe(503);
    expect(
      (
        await goldShop(
          req("checkout", { Origin: "https://example.org" }),
          config,
        )
      ).status,
    ).toBe(403);
    expect(
      (await goldShop(req("checkout"), { ...config, GOLD_SALES: "live" }))
        .status,
    ).toBe(503);
    expect((await goldShop(req("checkout"), config)).status).toBe(400);
  });
  it("checks amount, product, payment, refund, dispute and environment", () => {
    expect(paid(session, false)).toBe(true);
    expect(paid(session, true)).toBe(false);
    for (const changes of [
      { payment_status: "unpaid" },
      { amount_total: 50 },
      { currency: "usd" },
      { metadata: { sku: "wrong", amount: "480" } },
      ...[
        [1, false],
        [0, true],
      ].map(([amount_refunded, disputed]) => ({
        payment_intent: {
          status: "succeeded",
          latest_charge: { amount_refunded, disputed },
        },
      })),
    ])
      expect(paid({ ...session, ...changes } as typeof session, false)).toBe(
        false,
      );
  });
  it("creates one inclusive JPY payment, reuses pending session and protects the cookie", async () => {
    const open = {
      ...session,
      status: "open",
      payment_status: "unpaid",
      url: "https://checkout.stripe.com/c/pay/test",
    };
    const send = vi.fn<typeof fetch>(async () => Response.json(open));
    const nonce = crypto.randomUUID();
    const headers = { "Idempotency-Key": nonce };
    const res = await goldShop(req("checkout", headers), config, send);
    expect(await res.json()).toMatchObject({ url: open.url, owned: false });
    expect(res.headers.get("Set-Cookie")).toContain(
      "HttpOnly; SameSite=Lax; Max-Age=31536000; Secure",
    );
    const init = send.mock.calls[0][1]!;
    expect(new Headers(init.headers).get("Idempotency-Key")).toBe(
      "boxing-" + nonce,
    );
    const params = init.body as URLSearchParams;
    expect(params.get("line_items[0][price_data][unit_amount]")).toBe("480");
    expect(params.get("line_items[0][price_data][tax_behavior]")).toBe(
      "inclusive",
    );
    const again = await goldShop(
      req("checkout", { ...headers, Cookie: "boxing_gold=" + id }),
      config,
      send,
    );
    expect(again.status).toBe(200);
    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[1][1]?.method).toBeUndefined();
  });
  it("restores and backs up verified purchases with new sales paused", async () => {
    const send = async () => Response.json(session);
    const restore = await goldShop(
      req("restore", { "X-Restore-Code": id }),
      { ...config, GOLD_SALES: "off" },
      send,
    );
    expect(await restore.json()).toMatchObject({ owned: true, sales: false });
    const Cookie = restore.headers.get("set-cookie")!.split(";")[0];
    expect(
      await (await goldShop(req("backup", { Cookie }), config, send)).json(),
    ).toMatchObject({ code: id });
    expect(
      await (await goldShop(req("checkout", { Cookie }), config, send)).json(),
    ).toMatchObject({ owned: true });
    expect(
      (
        await goldShop(
          req("restore", { "X-Restore-Code": "invalid" }),
          config,
          send,
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await goldShop(req("status", { Cookie }), config, async () => {
          throw Error();
        })
      ).status,
    ).toBe(502);
  });
});
