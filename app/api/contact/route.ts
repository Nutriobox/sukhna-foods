import { NextResponse } from "next/server";

// Contact enquiries. Validates server-side, drops honeypot hits, applies a
// light per-IP rate limit, then delivers through Resend's REST API when
// RESEND_API_KEY and CONTACT_TO_EMAIL are set. Without them the route answers
// 503 so the form can show the direct email/phone instead of pretending.

export const runtime = "nodejs";

type Body = {
  name?: string;
  company?: string;
  email?: string;
  phone?: string;
  business?: string;
  topic?: string;
  message?: string;
  website?: string; // honeypot
};

const hits = new Map<string, number[]>();
function limited(ip: string) {
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter((t) => now - t < 10 * 60 * 1000);
  recent.push(now);
  hits.set(ip, recent);
  return recent.length > 5;
}

const clean = (v: unknown, max = 200) => String(v ?? "").replace(/[\r\n]+/g, " ").trim().slice(0, max);
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export async function POST(req: Request) {
  let body: Body;
  try {
    body = (await req.json()) as Body;
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid request body." }, { status: 400 });
  }

  // Bots fill the hidden field; pretend it worked and drop it.
  if (body.website) return NextResponse.json({ ok: true });

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  if (limited(ip)) {
    return NextResponse.json({ ok: false, error: "Too many messages. Please try again later." }, { status: 429 });
  }

  const name = clean(body.name, 120);
  const email = clean(body.email, 200);
  const phone = clean(body.phone, 40);
  const company = clean(body.company, 160);
  const business = clean(body.business, 60);
  const topic = clean(body.topic, 40);
  const message = String(body.message ?? "").trim().slice(0, 4000);

  if (name.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || message.length < 10) {
    return NextResponse.json({ ok: false, error: "Please check the name, email and message fields." }, { status: 422 });
  }

  const key = process.env.RESEND_API_KEY;
  const to = process.env.CONTACT_TO_EMAIL;
  const from = process.env.CONTACT_FROM_EMAIL || "Sukhna Foods Website <onboarding@resend.dev>";
  if (!key || !to) {
    console.warn("[contact] RESEND_API_KEY / CONTACT_TO_EMAIL not set; enquiry not delivered:", { name, email, topic });
    return NextResponse.json({ ok: false, error: "Enquiry inbox not configured." }, { status: 503 });
  }

  const subject = `Website enquiry (${topic || "general"}): ${name}${company ? ", " + company : ""}`;
  const text = [
    `Name: ${name}`,
    `Company: ${company || "-"}`,
    `Email: ${email}`,
    `Phone: ${phone || "-"}`,
    `Business: ${business || "-"}`,
    `Topic: ${topic || "general"}`,
    "",
    message,
  ].join("\n");

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from,
      to: to.split(",").map((s) => s.trim()),
      reply_to: email,
      subject,
      text,
      html: `<pre style="font: 14px/1.5 system-ui, sans-serif; white-space: pre-wrap">${esc(text)}</pre>`,
    }),
  });

  if (!res.ok) {
    console.error("[contact] Resend error", res.status, await res.text().catch(() => ""));
    return NextResponse.json({ ok: false, error: "Delivery failed." }, { status: 502 });
  }
  return NextResponse.json({ ok: true });
}
