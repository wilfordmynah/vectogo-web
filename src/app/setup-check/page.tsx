import { notFound } from "next/navigation";
import { createClient } from "@supabase/supabase-js";
import Stripe from "stripe";
import { Resend } from "resend";
import { clean } from "@/lib/env";
import { sendTestEmail } from "./actions";

// A local-only page that checks your .env.local settings and connections.
// It never shows the keys themselves. Open http://localhost:3000/setup-check
// while `npm run dev` is running. It doesn't exist on the live site.

export const dynamic = "force-dynamic";

type Check = { name: string; ok: boolean; note: string };

const VARS = [
  "NEXT_PUBLIC_SITE_URL",
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
  "STRIPE_SECRET_KEY",
  "STRIPE_WEBHOOK_SECRET",
  "ADMIN_EMAILS",
];

/** Which kind of Supabase key this is, without revealing it. */
function keyRole(key: string): string {
  if (key.startsWith("sb_secret_")) return "service_role";
  if (key.startsWith("sb_publishable_")) return "anon";
  try {
    const payload = key.split(".")[1];
    const json = JSON.parse(Buffer.from(payload.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8"));
    return typeof json.role === "string" ? json.role : "unknown";
  } catch {
    return "unknown";
  }
}

async function run(): Promise<Check[]> {
  const checks: Check[] = [];
  for (const name of VARS) {
    const raw = process.env[name];
    const v = clean(raw);
    let note = v ? "set" : "missing: add it to .env.local, then restart npm run dev";
    if (v && raw !== v) note = "set (had extra spaces or quotes, which the site now ignores)";
    if (v && /\s/.test(v)) note = "has a space or line break inside it: paste it again on one line";
    checks.push({ name, ok: !!v && !/\s/.test(v), note });
  }

  const url = clean(process.env.NEXT_PUBLIC_SUPABASE_URL);
  if (url && !/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url.replace(/\/$/, ""))) {
    checks.push({ name: "Supabase URL format", ok: false, note: "should look like https://abcdefgh.supabase.co (the Project URL, nothing after it)" });
  }

  const service = clean(process.env.SUPABASE_SERVICE_ROLE_KEY);
  const anon = clean(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  if (service && anon && service === anon) {
    checks.push({ name: "Supabase keys", ok: false, note: "the anon key and service_role key are the same: the service_role one is the secret key" });
  }
  const serviceRole = service ? keyRole(service) : "";
  if (service) {
    const right = serviceRole === "service_role";
    checks.push({
      name: "Service role key",
      ok: right,
      note: right
        ? "it's the secret service_role key"
        : serviceRole === "anon"
          ? "this is the public anon key. In Supabase → Project Settings → API Keys, copy the service_role (secret) key instead."
          : "can't tell what kind of key this is. Copy the service_role (secret) key from Supabase → Project Settings → API Keys.",
    });
  }
  if (url && service) {
    try {
      const db = createClient(url, service, { auth: { persistSession: false } });
      const { error: tableErr } = await db.from("orders").select("id").limit(1);
      checks.push({
        name: "Supabase tables",
        ok: !tableErr,
        note: !tableErr
          ? "orders table found, and the site can reach it"
          : /permission denied/i.test(tableErr.message) && serviceRole === "service_role"
            ? "the tables exist but the site isn't allowed to use them yet. Run supabase/migrations/0002_grants.sql in the SQL Editor."
            : /permission denied/i.test(tableErr.message)
              ? `${tableErr.message}. Fix the service role key above first.`
              : /does not exist|schema cache/i.test(tableErr.message)
                ? "the orders table isn't there. Run supabase/migrations/0001_orders.sql, then 0002_grants.sql, in the SQL Editor."
                : `can't read orders: ${tableErr.message}`,
      });
      if (!tableErr) {
        const { error: colErr } = await db.from("messages").select("attachments").limit(1);
        checks.push({
          name: "Message attachments",
          ok: !colErr,
          note: colErr ? "run supabase/migrations/0003_message_files.sql in the SQL Editor" : "ready",
        });
      }
      const { data: buckets, error: bucketErr } = await db.storage.listBuckets();
      const have = new Set((buckets ?? []).map((b) => b.id));
      const missing = ["uploads", "proofs", "finals"].filter((b) => !have.has(b));
      checks.push({
        name: "Supabase file storage",
        ok: !bucketErr && missing.length === 0,
        note: bucketErr
          ? `can't list storage: ${bucketErr.message}`
          : missing.length
            ? `missing storage buckets: ${missing.join(", ")}. Re-run the last part of 0001_orders.sql.`
            : "uploads, proofs and finals buckets found",
      });
    } catch (e) {
      checks.push({ name: "Supabase connection", ok: false, note: e instanceof Error ? e.message : "failed" });
    }
  }

  const sk = clean(process.env.STRIPE_SECRET_KEY);
  if (sk) {
    if (!sk.startsWith("sk_test_") && !sk.startsWith("rk_test_")) {
      checks.push({ name: "Stripe key", ok: false, note: "use the test secret key (starts with sk_test_) while testing" });
    } else {
      try {
        await new Stripe(sk, { httpClient: Stripe.createFetchHttpClient() }).balance.retrieve();
        checks.push({ name: "Stripe connection", ok: true, note: "test key works" });
      } catch (e) {
        checks.push({ name: "Stripe connection", ok: false, note: e instanceof Error ? e.message : "failed" });
      }
    }
  }
  const wh = clean(process.env.STRIPE_WEBHOOK_SECRET);
  if (wh && !wh.startsWith("whsec_")) {
    checks.push({ name: "Stripe webhook secret", ok: false, note: "should start with whsec_ (from the stripe listen window)" });
  }

  const rk = clean(process.env.RESEND_API_KEY);
  const from = clean(process.env.EMAIL_FROM) || "Vectogo <hello@vectogo.com>";
  const fromResendDev = /@resend\.dev>?$/i.test(from);
  if (!rk) {
    checks.push({ name: "Resend (emails)", ok: true, note: "no RESEND_API_KEY yet, so emails are printed in the terminal instead of sent. Fine for now." });
  } else if (!rk.startsWith("re_")) {
    checks.push({ name: "Resend key", ok: false, note: "should start with re_. Copy it again from Resend → API Keys." });
  } else {
    const { data, error } = await new Resend(rk).domains.list();
    if (error && /restricted/i.test(error.message)) {
      checks.push({
        name: "Resend key",
        ok: true,
        note: "set (a sending-only key, so this page can't see the domain status). Use the test email button below.",
      });
    } else if (error) {
      checks.push({ name: "Resend key", ok: false, note: error.message });
    } else {
      const domain = data?.data.find((d) => d.name === "vectogo.com");
      const verified = domain?.status === "verified";
      checks.push({
        name: "Resend domain",
        ok: true,
        note: verified
          ? "vectogo.com is verified: emails can go to anyone."
          : "test mode: vectogo.com isn't verified yet, so emails only reach the address you signed up to Resend with. That's expected until the Cloudflare move.",
      });
      if (!verified && !fromResendDev) {
        checks.push({
          name: "EMAIL_FROM",
          ok: false,
          note: "until vectogo.com is verified, set EMAIL_FROM=Vectogo <onboarding@resend.dev> in .env.local, then restart npm run dev.",
        });
      }
      if (verified && fromResendDev) {
        checks.push({ name: "EMAIL_FROM", ok: false, note: "the domain is verified now: set EMAIL_FROM=Vectogo <hello@vectogo.com>." });
      }
    }
  }
  return checks;
}

export default async function SetupCheck({ searchParams }: { searchParams: Promise<{ email?: string; to?: string; why?: string }> }) {
  if (process.env.NODE_ENV === "production") notFound();
  const checks = await run();
  const q = await searchParams;
  const bad = checks.filter((c) => !c.ok).length;
  return (
    <main className="mx-auto max-w-2xl px-5 py-16">
      <h1 className="font-display text-4xl font-black">Setup check</h1>
      <p className="mt-2">{bad ? `${bad} thing${bad > 1 ? "s" : ""} to fix.` : "Everything looks good."} Keys are never shown here.</p>
      <ul className="mt-8 space-y-3">
        {checks.map((c) => (
          <li key={c.name} className="vg-card flex gap-3 p-4">
            <span className="text-xl">{c.ok ? "✅" : "❌"}</span>
            <span>
              <strong className="font-display">{c.name}</strong>
              <br />
              <span className="text-sm">{c.note}</span>
            </span>
          </li>
        ))}
      </ul>

      <section className="vg-card mt-10 p-5">
        <h2 className="font-display text-2xl font-black">Test email</h2>
        <p className="mt-1 text-sm">Sends one email to the first address in ADMIN_EMAILS.</p>
        <form action={sendTestEmail} className="mt-4">
          <button className="vg-pill vg-pill--solid" type="submit">Send me a test email</button>
        </form>
        {q.email === "sent" && <p className="mt-4">✅ Sent to {q.to}. Check that inbox (and spam).</p>}
        {q.email === "failed" && <p className="mt-4">❌ Not sent: {q.why}</p>}
      </section>
    </main>
  );
}
