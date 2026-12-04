// All settings come from environment variables (see .env.example).
// Each one is read lazily so the marketing pages build without them.

/** Trims stray spaces and quotes that sneak in when pasting keys into .env.local. */
export function clean(v: string | undefined) {
  return (v ?? "").trim().replace(/^["']|["']$/g, "").trim();
}

function need(name: string): string {
  const v = clean(process.env[name]);
  if (!v) throw new Error(`Missing ${name} in .env.local (see .env.example), then restart npm run dev.`);
  return v;
}

export const env = {
  siteUrl: () => (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/$/, ""),
  supabaseUrl: () => need("NEXT_PUBLIC_SUPABASE_URL"),
  supabaseAnonKey: () => need("NEXT_PUBLIC_SUPABASE_ANON_KEY"),
  supabaseServiceKey: () => need("SUPABASE_SERVICE_ROLE_KEY"),
  stripeSecretKey: () => need("STRIPE_SECRET_KEY"),
  stripeWebhookSecret: () => need("STRIPE_WEBHOOK_SECRET"),
  resendApiKey: () => clean(process.env.RESEND_API_KEY),
  emailFrom: () => clean(process.env.EMAIL_FROM) || "Vectogo <hello@vectogo.com>",
  /** Where customer replies go. Matters in test mode, when emails come from onboarding@resend.dev. */
  emailReplyTo: () => clean(process.env.EMAIL_REPLY_TO) || "hello@vectogo.com",
  adminEmails: () =>
    (process.env.ADMIN_EMAILS ?? "")
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
};
