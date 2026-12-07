import { NextResponse } from "next/server";

// Hard stop: legacy enrol/schedule/review use product-scoped models and an
// unverified client consent assertion. No environment or client override.
// Replace only after isolated models and verified authority are implemented.
export function legacyResearchRouteUnavailable() {
  return NextResponse.json({ success: false, message: "Research workflow unavailable" }, { status: 404 });
}
