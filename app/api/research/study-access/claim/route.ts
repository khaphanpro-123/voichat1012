import { NextRequest, NextResponse } from "next/server";
import { createHash } from "crypto";
import { admissionClaimBucket } from "@/lib/admissionStore";
import { studyDependencies, claimStudyHandoff } from "@/lib/studyAllocation";
import { requireLongitudinalIsolation } from "@/lib/studyStore";
export async function POST(req: NextRequest) {
  try { requireLongitudinalIsolation(); } catch { return noStoreJson({ message: "Not found" }, { status: 404 }); }
  try { const b = await req.json();
    if (typeof b.invitation !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(b.invitation)) return noStoreJson({ message: "Handoff unavailable" }, { status: 403 });
    const Bucket = await admissionClaimBucket(); const now = new Date();
    const key = createHash("sha256").update(`study|${req.headers.get("x-real-ip") ?? "unknown"}|${Math.floor(now.getTime() / 600000)}`).digest("hex");
    const limit = await Bucket.findOneAndUpdate({ key }, { $inc: { attempts: 1 }, $setOnInsert: { expiresAt: new Date(now.getTime() + 900000) } }, { upsert: true, new: true }).lean() as any;
    if (limit.attempts > 8) return noStoreJson({ message: "Try later" }, { status: 429 });
    return noStoreJson(await claimStudyHandoff(b.invitation, await studyDependencies(), now));
  } catch { return noStoreJson({ message: "Handoff unavailable, consumed or revoked" }, { status: 409 }); }
}

function noStoreJson(body: unknown, init: ResponseInit = {}) { return NextResponse.json(body, { ...init, headers: { ...Object.fromEntries(new Headers(init.headers).entries()), "Cache-Control": "no-store, max-age=0", "Pragma": "no-cache" } }); }
