import { NextRequest } from "next/server";
import { getToken } from "next-auth/jwt";
export async function assessmentTeacher(req: NextRequest) {
  if (process.env.DART_RESEARCH_ENABLED !== "true" || !process.env.NEXTAUTH_SECRET) return null;
  const t = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });
  return t?.sub && ["teacher", "admin"].includes(String(t.role)) ? t : null;
}
