import { apiFetch } from "@/lib/api";
import { requestSession } from "@/lib/teams";

const cacheControl = { "cache-control": "private, no-store" };

export async function GET() {
  try {
    if (!await requestSession()) return new Response(null, { status: 401, headers: cacheControl });
    const response = await apiFetch("/me/data");
    if (response.status === 401) return new Response(null, { status: 401, headers: cacheControl });
    if (!response.ok || !response.body) return new Response(null, { status: 503, headers: cacheControl });
    return new Response(response.body, {
      headers: {
        ...cacheControl,
        "content-type": "application/json",
        "content-disposition": 'attachment; filename="specthread-personal-data.json"',
        "x-content-type-options": "nosniff",
      },
    });
  } catch {
    return new Response(null, { status: 503, headers: cacheControl });
  }
}
