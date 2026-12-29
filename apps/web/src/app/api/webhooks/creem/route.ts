import { createHmac } from "node:crypto";
import { secretsMatch } from "@zeno/core";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getZenoStore } from "@/lib/runtime";

const creemEventSchema = z.object({
  eventType: z.string(),
  object: z.object({
    id: z.string().optional(),
    customer: z.union([z.string(), z.object({ id: z.string() })]).optional(),
    metadata: z
      .object({
        owner_user_id: z.string().uuid().optional(),
        plan_tier: z.enum(["free", "team", "studio"]).optional(),
      })
      .optional(),
  }),
});

/**
 * Creem Merchant-of-Record webhook handler updating account-level `subscriptions`.
 * Verified via constant-time HMAC-SHA256 using `CREEM_WEBHOOK_SECRET`.
 */
export async function POST(request: Request) {
  const rawBody = await request.text();
  const secret = process.env.CREEM_WEBHOOK_SECRET;

  if (secret) {
    const signature = request.headers.get("creem-signature") ?? "";
    const expected = createHmac("sha256", secret).update(rawBody).digest("hex");
    if (!signature || !secretsMatch(signature, expected)) {
      return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
    }
  }

  let json: unknown;
  try {
    json = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = creemEventSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "Unrecognized payload" }, { status: 400 });
  }

  const { eventType, object } = parsed.data;
  const ownerUserId = object.metadata?.owner_user_id;
  if (!ownerUserId) {
    return NextResponse.json({ ok: true, ignored: "missing_owner_user_id" });
  }

  const customerId =
    typeof object.customer === "string"
      ? object.customer
      : object.customer?.id;

  const isCanceled =
    eventType.includes("canceled") ||
    eventType.includes("expired") ||
    eventType.includes("revoked");

  const updated = await getZenoStore().updateSubscriptionFromCreem({
    ownerUserId,
    planTier: isCanceled ? "free" : (object.metadata?.plan_tier ?? "team"),
    status: isCanceled ? "canceled" : "active",
    creemCustomerId: customerId,
    creemSubscriptionId: object.id,
  });

  return NextResponse.json({ ok: true, subscription: updated });
}
