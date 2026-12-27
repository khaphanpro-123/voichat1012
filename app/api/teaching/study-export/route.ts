import { NextRequest, NextResponse } from "next/server";
import { createHmac } from "crypto";
import { requireResearchAdmin } from "@/lib/researchAdminAuth";
import { connectResearchDB } from "@/lib/researchDb";
import { buildStudyExport } from "@/lib/studyExport";
export const dynamic = "force-dynamic";
export async function POST(req: NextRequest) {
  if (process.env.RESEARCH_LONGITUDINAL_ENABLED !== "true") return NextResponse.json({message:"Not found"},{status:404});
  const denied = await requireResearchAdmin(req); if (denied) return denied;
  if (req.headers.get("origin") !== req.nextUrl.origin) return NextResponse.json({message:"Forbidden"},{status:403});
  const dbName = process.env.RESEARCH_MONGO_DB;
  if (!process.env.RESEARCH_MONGO_URI || !dbName || dbName.toLowerCase() === (process.env.MONGO_DB ?? "viettalk").toLowerCase() || !process.env.RESEARCH_SALT || process.env.RESEARCH_SALT.length < 32) {
    return NextResponse.json({message:"Explicit isolated database and export pseudonym key required"},{status:409});
  }
  try {
    const b = await req.json();
    if (!b || !/^[a-f0-9]{64}$/.test(b.protocolHash) || Object.keys(b).some(k=>k!=="protocolHash")) return NextResponse.json({message:"One protocolHash required"},{status:400});
    const conn = await connectResearchDB();
    const session = await conn.startSession();
    try {
      const payload = await session.withTransaction(async()=>{
        const options = {session};
        const protocol = await conn.collection("studyprotocols").findOne({protocolHash:b.protocolHash},options);
        if (!protocol) throw new Error("Unknown protocol");
        const allocations = await conn.collection("studyallocations").find({protocolHash:b.protocolHash},options).limit(10001).toArray();
        if (allocations.length > 10000) throw new Error("Split authorized export into smaller protocol cohorts");
        const codes = allocations.map(x=>x.participantCode);
        const byCode = {participantCode:{$in:codes}};
        // Sequential reads in one snapshot transaction; no Promise.all on a Mongo session.
        const admissions = await conn.collection("admissions").find(byCode,options).toArray();
        const assessments = await conn.collection("assessmentreceipts").find(byCode,options).toArray();
        const plans = await conn.collection("assessmentplans").find(byCode,options).toArray();
        const scoped = {...byCode,protocolHash:b.protocolHash};
        const decisions = await conn.collection("decisionlogs").find({...byCode,policyVersion:b.protocolHash},options).toArray();
        const reviews = await conn.collection("reviewlogs").find({userId:{$in:codes},protocolHash:b.protocolHash},options).toArray();
        const receipts = await conn.collection("researchdecisionreceipts").find(scoped,options).toArray();
        const practiceResponses = await conn.collection("studypracticeresponses").find(scoped,options).toArray();
        return buildStudyExport({protocol,allocations,admissions,assessments,plans,decisions,reviews,receipts,practiceResponses},
          id=>createHmac("sha256",process.env.RESEARCH_SALT!).update(id).digest("hex"));
      },{readConcern:{level:"snapshot"}});
      return NextResponse.json(payload,{headers:{"Cache-Control":"no-store","Content-Disposition":"attachment; filename=longitudinal-restricted-export.json"}});
    } finally { await session.endSession(); }
  } catch {
    return NextResponse.json({message:"Export unavailable: check protocol, isolated database, transaction support and authorized cohort size"},{status:409,headers:{"Cache-Control":"no-store"}});
  }
}
