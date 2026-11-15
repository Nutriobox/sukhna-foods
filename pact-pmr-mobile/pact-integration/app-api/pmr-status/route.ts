// GET /api/pmr-status            -> recent production submissions (submitted dashboard)
// GET /api/pmr-status?id=123     -> one submission with its voucher numbers
// GET /api/pmr-status?date=YYYY-MM-DD
// Mirrors dispatch-status. Drop at src/app/api/pmr-status/route.ts.
export const dynamic = "force-dynamic";

const SUPABASE_URL = process.env.SUPABASE_URL!;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_KEY!;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "access-control-allow-origin": "*" } });
}
export function OPTIONS() {
  return new Response(null, { status: 204, headers: { "access-control-allow-origin": "*", "access-control-allow-methods": "GET,OPTIONS", "access-control-allow-headers": "content-type" } });
}
async function sb(path: string) {
  return fetch(`${SUPABASE_URL}/rest/v1/${path}`, { headers: { apikey: SERVICE_KEY, authorization: `Bearer ${SERVICE_KEY}` }, cache: "no-store" });
}

export async function GET(req: Request) {
  try {
    const u = new URL(req.url);
    const id = u.searchParams.get("id");
    const date = u.searchParams.get("date");
    const cols = "id,production_date,group_name,status,result,note,attempts,created_at,payload";
    let q: string;
    if (id) q = `production_jobs?id=eq.${encodeURIComponent(id)}&select=${cols}`;
    else if (date) q = `production_jobs?production_date=eq.${encodeURIComponent(date)}&select=${cols}&order=created_at.desc`;
    else q = `production_jobs?select=${cols}&order=created_at.desc&limit=50`;
    const res = await sb(q);
    if (!res.ok) return json({ ok: false, error: `supabase ${res.status}` }, 502);
    const items = await res.json();
    return json({ ok: true, items });
  } catch (e) {
    return json({ ok: false, error: String((e as Error).message) }, 500);
  }
}
