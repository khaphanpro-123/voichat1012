// app/api/admin/research/compliance/route.ts
// Daily compliance time series — the ≥70%-of-enrolled-active-per-day metric
// the preregistration uses for the compliance analysis (Bảng 7C input).
//
// GET /api/admin/research/compliance?days=30 → JSON
//   { days: [{ date, activeLearners, enrolledToDate, compliance }], ... }
//
// "Active" = ≥1 ReviewLog row that UTC day. enrolledToDate = participants
// enrolled on or before that day and not withdrawn before it — approximated
// by enrolledAt <= end of day (dropout handled per-day via dropoutAt when
// present: a participant who withdrew mid-study stops counting the day
// AFTER their dropoutAt).
//
// Admin-only via route-level requireResearchAdmin; middleware adds default-off defense.

import { NextRequest, NextResponse } from "next/server";
import { requireResearchAdmin } from "@/lib/researchAdminAuth";
import { connectResearchDB } from "@/lib/researchDb";
import { getResearchModels } from "@/lib/researchDbModels";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const denied = await requireResearchAdmin(req);
  if (denied) return denied;
  try {
    await connectResearchDB();
    const { Participant, ReviewLog } = await getResearchModels();

    const days = Math.min(90, Math.max(7, parseInt(req.nextUrl.searchParams.get("days") ?? "30", 10) || 30));
    const now = new Date();
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - (days - 1)));

    // Active learners per day from reviewlogs.
    const activeAgg = await ReviewLog.aggregate([
      { $match: { createdAt: { $gte: start } } },
      {
        $group: {
          _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt", timezone: "UTC" } },
          learners: { $addToSet: "$userId" },
          reviews: { $sum: 1 },
        },
      },
    ]);
    const activeByDay = new Map<string, { learners: number; reviews: number }>();
    for (const r of activeAgg) {
      activeByDay.set(r._id, { learners: (r.learners as any[]).length, reviews: r.reviews });
    }

    // Enrolled-to-date per day (cumulative). Approximation: enrolledAt <= day end.
    const enrolled = await Participant.find({ enrolledAt: { $lte: now } })
      .select({ participantCode: 1, enrolledAt: 1, dropoutAt: 1 })
      .lean();

    const out: Array<{ date: string; activeLearners: number; reviews: number; enrolledToDate: number; compliance: number | null }> = [];
    for (let i = 0; i < days; i++) {
      const d = new Date(start.getTime() + i * 86400000);
      const key = d.toISOString().slice(0, 10);
      const dayEnd = new Date(d.getTime() + 86400000);
      // Count participants enrolled by end of this day and (if they withdrew)
      // still enrolled at end of day — i.e. dropoutAt absent or > dayEnd.
      const enrolledToDate = (enrolled as any[]).filter((p) => {
        if (new Date(p.enrolledAt) >= dayEnd) return false;
        if (p.dropoutAt && new Date(p.dropoutAt) <= dayEnd) return false;
        return true;
      }).length;
      const act = activeByDay.get(key) ?? { learners: 0, reviews: 0 };
      out.push({
        date: key,
        activeLearners: act.learners,
        reviews: act.reviews,
        enrolledToDate,
        compliance: enrolledToDate > 0 ? Math.round((act.learners / enrolledToDate) * 1000) / 1000 : null,
      });
    }

    return NextResponse.json({
      success: true,
      generatedAt: now.toISOString(),
      windowDays: days,
      days: out,
    });
  } catch (err) {
    console.error("/api/admin/research/compliance error:", err);
    return NextResponse.json({ success: false, message: "Server error" }, { status: 500 });
  }
}
