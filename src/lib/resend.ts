import "server-only";

import { createHash } from "node:crypto";

const RESEND_API_URL = "https://api.resend.com";

type ResendRequestOptions = {
  method?: "POST" | "PATCH";
  body: Record<string, unknown>;
  idempotencyKey?: string;
};

export type EmailContent = {
  subject: string;
  html: string;
  text: string;
};

export type EmailSendResult = {
  providerMessageId: string | null;
};

function resendConfig() {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.AI_RESET_FROM_EMAIL;

  if (!apiKey || !from) {
    throw new Error("RESEND_API_KEY and AI_RESET_FROM_EMAIL are required");
  }

  return {
    apiKey,
    from,
    segmentId: process.env.RESEND_SEGMENT_ID,
  };
}

async function resendRequest(path: string, options: ResendRequestOptions) {
  const { apiKey } = resendConfig();
  const response = await fetch(`${RESEND_API_URL}${path}`, {
    method: options.method ?? "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      "User-Agent": "ai-reset/0.1",
      ...(options.idempotencyKey
        ? { "Idempotency-Key": options.idempotencyKey }
        : {}),
    },
    body: JSON.stringify(options.body),
    cache: "no-store",
  });

  if (!response.ok) {
    const detail = await response.text();
    const error = new Error(`Resend request failed (${response.status}): ${detail}`);
    Object.assign(error, { status: response.status });
    throw error;
  }

  return response.json() as Promise<Record<string, unknown>>;
}

function emailFrame(content: string) {
  return `<!doctype html>
<html lang="en">
  <body style="margin:0;background:#f4f2ec;color:#181916;font-family:Arial,Helvetica,sans-serif">
    <div style="display:none;max-height:0;overflow:hidden">Verified AI quota alerts for Codex and Claude Code.</div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f2ec;padding:32px 16px">
      <tr><td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#fff;border:1px solid #d9d7cf">
          <tr><td style="padding:22px 28px;border-bottom:1px solid #d9d7cf;font-size:13px;font-weight:700;letter-spacing:2px">AI RESET</td></tr>
          <tr><td style="padding:36px 28px">${content}</td></tr>
          <tr><td style="padding:18px 28px;border-top:1px solid #d9d7cf;color:#6b6c66;font-size:12px">Precision before volume · Codex &amp; Claude Code</td></tr>
        </table>
      </td></tr>
    </table>
  </body>
</html>`;
}

export function emailIdempotencyKey(prefix: string, value: string) {
  const digest = createHash("sha256").update(value).digest("hex").slice(0, 32);
  return `${prefix}-${digest}`;
}

export function confirmationEmailContent(confirmationUrl: string): EmailContent {
  return {
    subject: "Confirm your AI Reset alerts / 确认订阅",
    html: emailFrame(`
      <p style="margin:0 0 12px;color:#e65332;font-size:12px;font-weight:700;letter-spacing:1.6px">ONE LAST STEP</p>
      <h1 style="margin:0 0 16px;font-size:30px;line-height:1.2">Confirm your AI Reset alerts</h1>
      <p style="margin:0 0 10px;color:#555750;font-size:16px;line-height:1.65">Click below to receive verified alerts when Codex or Claude Code resets or temporarily increases usage limits.</p>
      <p style="margin:0 0 26px;color:#777970;font-size:14px;line-height:1.6">点击下方按钮确认订阅。我们只会发送经过核实的额度重置、临时加量和重要规则变更提醒。</p>
      <a href="${confirmationUrl}" style="display:inline-block;background:#181916;color:#fff;text-decoration:none;padding:14px 20px;font-size:14px;font-weight:700">Confirm alerts →</a>
      <p style="margin:26px 0 0;color:#8a8b84;font-size:12px;line-height:1.6">This link expires in 24 hours. If you didn’t request this, you can ignore this email.</p>
    `),
    text: `Confirm your AI Reset alerts: ${confirmationUrl}\n\n点击链接确认订阅。链接 24 小时内有效。`,
  };
}

export function welcomeEmailContent(unsubscribeUrl: string): EmailContent {
  return {
    subject: "AI Reset alerts are active / 订阅已生效",
    html: emailFrame(`
      <p style="margin:0 0 12px;color:#2a7654;font-size:12px;font-weight:700;letter-spacing:1.6px">SUBSCRIPTION ACTIVE</p>
      <h1 style="margin:0 0 16px;font-size:30px;line-height:1.2">You’re on the AI Reset list.</h1>
      <p style="margin:0 0 10px;color:#555750;font-size:16px;line-height:1.65">We’ll email you when a useful Codex or Claude Code quota event is confirmed. Every alert includes scope, timing, confidence, and the original source.</p>
      <p style="margin:0;color:#777970;font-size:14px;line-height:1.6">订阅已生效。出现经过核实的额度重置、临时加量或重要规则变化时，我们会及时通知你。</p>
      <p style="margin:30px 0 0;font-size:12px"><a href="${unsubscribeUrl}" style="color:#777970">Unsubscribe / 退订</a></p>
    `),
    text: `Your AI Reset alerts are active. We’ll notify you about verified Codex and Claude Code quota events.\n\nUnsubscribe: ${unsubscribeUrl}`,
  };
}

export async function sendConfirmationEmail(
  email: string,
  confirmationUrl: string,
  token: string,
) : Promise<EmailSendResult> {
  const { from } = resendConfig();
  const content = confirmationEmailContent(confirmationUrl);

  const result = await resendRequest("/emails", {
    body: {
      from,
      to: [email],
      subject: content.subject,
      html: content.html,
      text: content.text,
    },
    idempotencyKey: emailIdempotencyKey("confirm", token),
  });

  return {
    providerMessageId: typeof result.id === "string" ? result.id : null,
  };
}

export async function ensureSubscribedContact(email: string) {
  const { segmentId } = resendConfig();

  try {
    await resendRequest("/contacts", {
      body: {
        email,
        unsubscribed: false,
        ...(segmentId ? { segments: [{ id: segmentId }] } : {}),
      },
    });
    return;
  } catch (error) {
    if (!(error instanceof Error) || !("status" in error) || error.status !== 409) {
      throw error;
    }
  }

  const encodedEmail = encodeURIComponent(email);
  await resendRequest(`/contacts/${encodedEmail}`, {
    method: "PATCH",
    body: { unsubscribed: false },
  });

  if (segmentId) {
    try {
      await resendRequest(
        `/contacts/${encodedEmail}/segments/${encodeURIComponent(segmentId)}`,
        { body: {} },
      );
    } catch (error) {
      if (!(error instanceof Error) || !("status" in error) || error.status !== 409) {
        throw error;
      }
    }
  }
}

export type UnsubscribeUrls = {
  unsubscribeUrl: string;
  oneClickUnsubscribeUrl: string;
};

export async function sendWelcomeEmail(
  email: string,
  urls: UnsubscribeUrls,
  confirmationToken: string,
) : Promise<EmailSendResult> {
  const { from } = resendConfig();
  const content = welcomeEmailContent(urls.unsubscribeUrl);

  const result = await resendRequest("/emails", {
    body: {
      from,
      to: [email],
      subject: content.subject,
      html: content.html,
      text: content.text,
      // RFC 8058 one-click unsubscribe; required by Gmail/Yahoo for bulk senders.
      headers: {
        "List-Unsubscribe": `<${urls.oneClickUnsubscribeUrl}>`,
        "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
      },
    },
    idempotencyKey: emailIdempotencyKey("welcome", confirmationToken),
  });

  return {
    providerMessageId: typeof result.id === "string" ? result.id : null,
  };
}

export async function unsubscribeContact(email: string) {
  await resendRequest(`/contacts/${encodeURIComponent(email)}`, {
    method: "PATCH",
    body: { unsubscribed: true },
  });
}
