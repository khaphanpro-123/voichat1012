import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/authOptions";
import { readSyntheticTeachingOperatorConfig, teachingDecisionsEnabled } from "@/lib/teachingDecisionRules";

const reply = (body: Record<string, unknown>, status: number) => NextResponse.json(body, {
  status,
  headers: { "Cache-Control": "private, no-store" },
});

export async function POST(req: NextRequest) {
  if (!teachingDecisionsEnabled()) return reply({ success: false, message: "Not found" }, 404);
  const session = await getServerSession(authOptions);
  if (!session?.user) return reply({ success: false, message: "Unauthorized" }, 401);
  if ((session.user as { role?: unknown }).role !== "admin") {
    return reply({ success: false, message: "Forbidden" }, 403);
  }

  let body: unknown;
  try { body = await req.json(); } catch { return reply({ success: false, message: "Invalid JSON" }, 400); }
  if (!body || typeof body !== "object" || Array.isArray(body) || !("config" in body)) {
    return reply({ success: false, message: "Invalid request" }, 400);
  }
  try {
    const config = readSyntheticTeachingOperatorConfig(JSON.stringify((body as { config: unknown }).config));
    return reply({ success: true, mode: "preview-synthetic-config-only",
      variableName: "TEACHING_DECISION_RULES_JSON", persisted: false,
      config, json: JSON.stringify(config) }, 200);
  } catch {
    return reply({ success: false, message: "Invalid isolated synthetic teaching config" }, 400);
  }
}
