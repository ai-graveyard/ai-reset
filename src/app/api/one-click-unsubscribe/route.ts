import { verifySubscriptionToken } from "@/lib/subscription-token";
import { unsubscribeContact } from "@/lib/resend";
import { unsubscribeSubscriber } from "@/lib/db/repository";

// RFC 8058 one-click unsubscribe target: mail clients POST here directly when
// the user clicks "unsubscribe" in their mail UI. Must succeed without any
// confirmation step and must not be triggered by GET link scanners.
export async function POST(request: Request) {
  const token = new URL(request.url).searchParams.get("token") ?? "";

  let payload = null;
  try {
    payload = verifySubscriptionToken(token, "unsubscribe");
  } catch (error) {
    console.error("Unable to verify one-click unsubscribe token", error);
    return new Response("Unable to process unsubscribe request", { status: 500 });
  }

  if (!payload) {
    return new Response("Invalid unsubscribe token", { status: 400 });
  }

  try {
    unsubscribeSubscriber(payload.email);

    try {
      await unsubscribeContact(payload.email);
    } catch (error) {
      console.error("Unable to sync one-click unsubscribe to Resend", error);
    }

    return new Response(null, { status: 200 });
  } catch (error) {
    console.error("Unable to process one-click unsubscribe", error);
    return new Response("Unable to process unsubscribe request", { status: 500 });
  }
}
