import { NextRequest, NextResponse } from "next/server";
import { getToken } from "next-auth/jwt";

/** Route-level fail-closed guard: middleware alone does not protect API handlers. */
export async function requireResearchAdmin(req: NextRequest): Promise<NextResponse | null> {
  if (process.env.DART_RESEARCH_ENABLED !== "true") {
    return NextResponse.json({ success: false, message: "Not found" }, { status: 404 });
  }
  if (!process.env.NEXTAUTH_SECRET) {
    return NextResponse.json({ success: false, message: "Not found" }, { status: 404 });
  }
  const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });
  if (!token || token.role !== "admin") {
    return NextResponse.json({ success: false, message: "Forbidden" }, { status: 403 });
  }
  return null;
}
