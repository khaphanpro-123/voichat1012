import { type NextRequest, NextResponse } from "next/server"
import { getToken } from "next-auth/jwt"
import { isPaidAiApi, isPaidAiDisabled } from "@/lib/paidAiPolicy"

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl
  const isClassroom = pathname === "/classroom" || pathname.startsWith("/classroom/") ||
    pathname === "/api/classroom" || pathname.startsWith("/api/classroom/")
  if (process.env.VERCEL_ENV === "preview" && process.env.CLASSROOM_PILOT_ENABLED === "true" &&
      process.env.CLASSROOM_SYNTHETIC_PREVIEW !== "true" && process.env.CLASSROOM_REAL_PREVIEW !== "true") {
    return NextResponse.json({ success: false, message: "Not found" }, { status: 404 })
  }
  if (process.env.VERCEL_ENV === "preview" && process.env.CLASSROOM_SYNTHETIC_PREVIEW === "true") {
    if (pathname === "/" && request.method === "GET") return NextResponse.redirect(new URL("/classroom/demo", request.url))
    if ((request.method === "GET" || request.method === "HEAD") && pathname === "/classroom/demo") return NextResponse.next()
    return NextResponse.json({ success: false, message: "Not found" }, { status: 404 })
  }
  if (process.env.VERCEL_ENV === "preview" && process.env.CLASSROOM_REAL_PREVIEW === "true") {
    if (pathname === "/" && request.method === "GET") return NextResponse.redirect(new URL("/classroom/login", request.url))
    const classroomAuthPath = ["/api/auth/session", "/api/auth/csrf", "/api/auth/providers",
      "/api/auth/signout", "/api/auth/error", "/api/auth/signin/classroom",
      "/api/auth/callback/classroom"].includes(pathname)
    if (!isClassroom && !classroomAuthPath) return NextResponse.json({ success: false, message: "Not found" }, { status: 404 })
  }
  if (isClassroom && process.env.CLASSROOM_PILOT_ENABLED !== "true") {
    return NextResponse.json({ success: false, message: "Not found" }, { status: 404 })
  }
  const isAdminResearchApi = pathname === "/api/admin/research" || pathname.startsWith("/api/admin/research/")

  // Research and experimental scheduler endpoints are not part of the public
  // teaching product. They contain participant-level operations and model
  // administration, so production must fail closed unless an explicitly
  // approved, isolated research deployment enables them.
  const isResearchApi =
    isAdminResearchApi ||
    pathname === "/api/research" || pathname.startsWith("/api/research/") ||
    pathname === "/api/context-transfer" || pathname.startsWith("/api/context-transfer/") ||
    pathname === "/api/retrieval-task" || pathname.startsWith("/api/retrieval-task/") ||
    pathname === "/api/experiment" || pathname.startsWith("/api/experiment/") ||
    pathname === "/api/learner-survey" || pathname.startsWith("/api/learner-survey/")
  const isExperimentalSchedulerApi =
    pathname === "/api/dart" || pathname.startsWith("/api/dart/") ||
    pathname === "/api/carts" || pathname.startsWith("/api/carts/")
  const isResearchPage =
    pathname === "/research" || pathname.startsWith("/research/") ||
    pathname === "/dashboard-new/study" || pathname.startsWith("/dashboard-new/study/")

  if (
    (isResearchApi || isExperimentalSchedulerApi || isResearchPage) &&
    process.env.DART_RESEARCH_ENABLED !== "true"
  ) {
    return NextResponse.json({ success: false, message: "Not found" }, { status: 404 })
  }

  if (isPaidAiDisabled() && isPaidAiApi(pathname)) {
    return NextResponse.json({ success: false, message: "This API is unavailable in no-paid teaching mode" }, { status: 503 })
  }

  const token = await getToken({ req: request, secret: process.env.NEXTAUTH_SECRET })
  if (token?.teachingAccountId) {
    const sessionEndpoint = ["/api/auth/session", "/api/auth/csrf", "/api/auth/providers",
      "/api/auth/signout", "/api/auth/error", "/api/auth/signin/classroom",
      "/api/auth/callback/classroom"].includes(pathname)
    if (!sessionEndpoint && !isClassroom) return NextResponse.json({ success: false, message: "Not found" }, { status: 404 })
  }

  if (isAdminResearchApi) {
    if (!token) return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 })
    if (token.role !== "admin") return NextResponse.json({ success: false, message: "Forbidden" }, { status: 403 })
    return NextResponse.next()
  }

  // Paid AI route checks apply to every API route. Other API routes retain
  // their existing handler behavior and need no page-token redirect logic.
  if (pathname.startsWith("/api/") && !isResearchApi && !isExperimentalSchedulerApi) {
    return NextResponse.next()
  }

  // Get NextAuth token
  const protectedRoutes = ["/dashboard-new", "/dashboard", "/assessment", "/profile", "/admin"]
  const isProtectedRoute = protectedRoutes.some((route) =>
    pathname.startsWith(route)
  )

  const authRoutes = ["/auth/login", "/auth/register"]
  const isAuthRoute = authRoutes.some(route => pathname.startsWith(route))

  // Protect routes - redirect to login if not authenticated
  if (isProtectedRoute) {
    if (!token) {
      console.log("❌ No token found, redirecting to login")
      return NextResponse.redirect(new URL("/auth/login", request.url))
    }

    // Check if admin route and user is not admin
    if (pathname.startsWith("/admin") && token.role !== "admin") {
      console.log("❌ User is not admin, redirecting to user dashboard")
      return NextResponse.redirect(new URL("/dashboard-new", request.url))
    }
  }

  // Redirect authenticated users away from auth pages
  if (isAuthRoute && token) {
    console.log("✅ User already authenticated, redirecting to dashboard")
    // Redirect based on role
    if (token.role === "admin") {
      return NextResponse.redirect(new URL("/admin", request.url))
    } else {
      return NextResponse.redirect(new URL("/dashboard-new", request.url))
    }
  }

  return NextResponse.next()
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico).*)",
    "/",
    "/classroom/:path*",
    "/api/:path*",
    "/api/research/:path*",
    "/api/dart/:path*",
    "/api/carts/:path*",
    "/research/:path*",
    "/dashboard-new/:path*",
    "/dashboard/:path*",
    "/assessment/:path*",
    "/profile/:path*",
    "/admin/:path*",
    "/auth/login",
    "/auth/register",
  ],
}
