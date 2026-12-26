// app/api/admin/research/participants/route.ts
// Participant roster for the researcher — list + CSV export.
//
// GET /api/admin/research/participants            → JSON list
// GET /api/admin/research/participants?format=csv → CSV download
// GET /api/admin/research/participants?ageGroup=g7_9&condition=dart → filters
//
// Admin-only via route-level requireResearchAdmin; middleware adds default-off defense.
// This endpoint MAY expose real condition names and ageGroup — it is for the
// researcher, never proxied to participants.
//
// guardianName/guardianRelationship are PII-adjacent (minors' guardians) and
// are deliberately NOT exported — the roster only needs the fact that a
// guardian consent exists (guardianConsentSignedAt), not who signed.

import { NextRequest, NextResponse } from "next/server";
import { requireResearchAdmin } from "@/lib/researchAdminAuth";
import { connectResearchDB } from "@/lib/researchDb";
import { getResearchModels } from "@/lib/researchDbModels";

export const dynamic = "force-dynamic";

const VALID_AGE = new Set(["g7_9", "g11_12", "g15_16", "g18_19"]);
const VALID_COND = new Set(["sm2", "hlr", "dart"]);
const VALID_CEFR = new Set(["A2", "B1", "B2"]);

function iso(v: any) {
  return v ? new Date(v).toISOString() : "";
}

export async function GET(req: NextRequest) {
  const denied = await requireResearchAdmin(req);
  if (denied) return denied;
  try {
    await connectResearchDB();
    const { Participant } = await getResearchModels();

    const sp = req.nextUrl.searchParams;
    const filter: Record<string, any> = {};
    if (sp.get("ageGroup") && VALID_AGE.has(sp.get("ageGroup")!)) filter.ageGroup = sp.get("ageGroup");
    if (sp.get("condition") && VALID_COND.has(sp.get("condition")!)) filter.condition = sp.get("condition");
    if (sp.get("cefrLevel") && VALID_CEFR.has(sp.get("cefrLevel")!)) filter.cefrLevel = sp.get("cefrLevel");
    if (sp.get("withdrawn") === "true") filter.dropoutAt = { $exists: true, $ne: null };
    if (sp.get("active") === "true") filter.dropoutAt = { $exists: false };

    const rows = await Participant.find(filter)
      .select({
        participantCode: 1, condition: 1, cefrLevel: 1, ageGroup: 1,
        stratum: 1, enrolledAt: 1, consentSignedAt: 1, pretestScore: 1,
        pretestCompletedAt: 1, dropoutAt: 1, dropoutReason: 1, finishedAt: 1,
        daysActive: 1, totalReviews: 1, lastActiveAt: 1,
        guardianConsentSignedAt: 1,
      })
      .sort({ enrolledAt: 1 })
      .limit(5000)
      .lean();

    const data = (rows as any[]).map((p) => ({
      participantCode: p.participantCode,
      condition: p.condition,
      cefrLevel: p.cefrLevel,
      ageGroup: p.ageGroup ?? "",
      stratum: p.stratum,
      enrolledAt: iso(p.enrolledAt),
      consentSignedAt: iso(p.consentSignedAt),
      pretestScore: p.pretestScore,
      pretestCompletedAt: iso(p.pretestCompletedAt),
      guardianConsentSignedAt: iso(p.guardianConsentSignedAt),
      dropoutAt: iso(p.dropoutAt),
      dropoutReason: p.dropoutReason ?? "",
      finishedAt: iso(p.finishedAt),
      daysActive: p.daysActive ?? 0,
      totalReviews: p.totalReviews ?? 0,
      lastActiveAt: iso(p.lastActiveAt),
    }));

    if (sp.get("format") === "csv") {
      const cols = [
        "participantCode", "condition", "cefrLevel", "ageGroup", "stratum",
        "enrolledAt", "consentSignedAt", "pretestScore", "pretestCompletedAt",
        "guardianConsentSignedAt", "dropoutAt", "dropoutReason", "finishedAt",
        "daysActive", "totalReviews", "lastActiveAt",
      ];
      const esc = (v: any) => {
        const s = v === null || v === undefined ? "" : String(v);
        return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
      };
      const csv = [cols.join(",")]
        .concat(data.map((r: any) => cols.map((c) => esc(r[c])).join(",")))
        .join("\n");
      return new NextResponse(csv, {
        headers: {
          "content-type": "text/csv; charset=utf-8",
          "content-disposition": `attachment; filename="research_participants_${new Date().toISOString().slice(0, 10)}.csv"`,
        },
      });
    }

    return NextResponse.json({ success: true, count: data.length, participants: data });
  } catch (err) {
    console.error("/api/admin/research/participants error:", err);
    return NextResponse.json({ success: false, message: "Server error" }, { status: 500 });
  }
}
