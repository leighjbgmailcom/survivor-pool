// Emails a sign-in link for the step tracker. Uses its own sender (WALK_GMAIL_USER and
// WALK_GMAIL_APP_PASSWORD secrets), never the auction committee's Gmail.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import nodemailer from "npm:nodemailer@6.9.14";

const SITE = "https://leighjbgmailcom.github.io/survivor-pool/walk/";
const cors = {
  "Access-Control-Allow-Origin": "https://leighjbgmailcom.github.io",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const user = Deno.env.get("WALK_GMAIL_USER"), pass = Deno.env.get("WALK_GMAIL_APP_PASSWORD");
    const body = await req.json();
    if (!user || !pass) return json({ ok: false, closed: true, message: "Sign-ups aren't open yet. Please check back soon." });
    if (body.check) return json({ ok: true });
    const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
    const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
    const { data, error } = await db.rpc("walk_link_create", { p_email: String(body.email ?? ""), p_name: String(body.name ?? ""), p_ip: ip });
    if (error) throw error;
    if (!data.ok) return json(data);
    const join = /^[0-9a-f]{10}$/.test(body.join ?? "") ? "&join=" + body.join : "";
    const url = `${SITE}#t=${data.token}${join}`;
    await nodemailer.createTransport({ host: "smtp.gmail.com", port: 465, secure: true, auth: { user, pass } }).sendMail({
      from: `"Walk to Princess Margaret" <${user}>`, to: data.email, subject: "Your sign-in link for the walk",
      text: `Open this link to sign in and log your steps:\n\n${url}\n\nIt works for one hour. If you didn't ask for it, you can ignore this email.`,
      html: `<div style="font-family:Arial,sans-serif;font-size:16px;line-height:1.5;color:#14242b;max-width:520px"><p>Open this link to sign in and log your steps.</p><p style="margin:24px 0"><a href="${url}" style="background:#c8201f;color:#fff;padding:13px 24px;border-radius:6px;text-decoration:none;font-weight:bold">Sign in to the walk</a></p><p>It works for one hour. If you didn't ask for it, you can ignore this email.</p></div>`,
    });
    return json({ ok: true });
  } catch (e) {
    console.error(e);
    return json({ ok: false, message: "The email couldn't be sent. Please try again in a few minutes." }, 500);
  }
});
