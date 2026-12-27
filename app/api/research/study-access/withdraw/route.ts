import { NextRequest, NextResponse } from "next/server";
import { verifyRequest } from "@/lib/participantAuth";
import { lockStudyContext, studyDependencies, studyTransaction, changeStudyAccess } from "@/lib/studyAllocation";
import { requireLongitudinalIsolation } from "@/lib/studyStore";
export async function POST(req: NextRequest) {
  try { requireLongitudinalIsolation(); } catch { return noStoreJson({ message: "Not found" }, { status: 404 }); }
  const code = verifyRequest(req.headers.get("authorization")); if (!code) return noStoreJson({ message: "Unauthorized" }, { status: 401 });
  try { const m = await studyDependencies();
    // Credential is checked before delegating the compare-and-set closure;
    // revision protects withdrawal if an invitation is reissued concurrently.
    const allocation = await studyTransaction(m, async session => {
      const p = await m.Participant.findOne({ participantCode: code }).session(session).lean();
      const c = p ? await lockStudyContext(p, req.headers.get("authorization"), session) : null;
      if (!c) throw new Error("Unavailable"); return c.allocation;
    });
    return noStoreJson(await changeStudyAccess({ action: "withdraw", allocationId: allocation.allocationId, revision: allocation.revision }, code, m));
  } catch { return noStoreJson({ message: "Study unavailable" }, { status: 403 }); }
}

function noStoreJson(body: unknown, init: ResponseInit = {}) { return NextResponse.json(body, { ...init, headers: { ...Object.fromEntries(new Headers(init.headers).entries()), "Cache-Control": "no-store, max-age=0", "Pragma": "no-cache" } }); }
