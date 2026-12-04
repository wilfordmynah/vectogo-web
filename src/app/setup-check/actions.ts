"use server";

import { redirect } from "next/navigation";
import { env } from "@/lib/env";
import { sendMail } from "@/lib/email";

/** Local-only: sends one test email to the first admin address. */
export async function sendTestEmail() {
  if (process.env.NODE_ENV === "production") return;
  const to = env.adminEmails()[0];
  let result: { ok: boolean; error?: string };
  if (!to) {
    result = { ok: false, error: "ADMIN_EMAILS is empty in .env.local." };
  } else {
    result = await sendMail({
      to,
      subject: "Vectogo test email",
      lines: ["Beep boop, emails work!", "This is what your order emails will look like."],
      link: { href: `${env.siteUrl()}/account`, label: "Open your account" },
    });
  }
  const q = result.ok
    ? new URLSearchParams({ email: "sent", to: to! })
    : new URLSearchParams({ email: "failed", why: result.error ?? "unknown error" });
  redirect(`/setup-check?${q}`);
}
