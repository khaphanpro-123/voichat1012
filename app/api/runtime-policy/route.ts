import { NextResponse } from "next/server";
import { isPaidAiDisabled } from "@/lib/paidAiPolicy";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ paidAiDisabled: isPaidAiDisabled() }, {
    headers: { "Cache-Control": "private, no-store" },
  });
}
