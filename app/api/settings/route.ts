import { NextResponse } from "next/server"
import { connectDB } from "@/lib/db"
import User from "../../models/User"
import { getServerSession } from "next-auth"
import { authOptions } from "@/lib/authOptions"

export async function PUT(req: Request) {
  try {
    const session = await getServerSession(authOptions)
    const ownerId = (session?.user as { id?: unknown } | undefined)?.id
    if (typeof ownerId !== "string" || !/^[a-fA-F0-9]{24}$/.test(ownerId)) {
      return NextResponse.json({ success: false, message: "Please sign in" }, { status: 401 })
    }
    const { userId, name, email } = await req.json()
    if (userId && userId !== ownerId) return NextResponse.json({ success: false, message: "Forbidden" }, { status: 403 })
    if (name !== undefined && (typeof name !== "string" || name.length > 120)) return NextResponse.json({ success: false, message: "Invalid name" }, { status: 400 })
    if (email !== undefined && (typeof email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) return NextResponse.json({ success: false, message: "Invalid email" }, { status: 400 })
    await connectDB()

    const update = { ...(name !== undefined ? { fullName: name } : {}), ...(email !== undefined ? { email } : {}) }
    const user = await User.findByIdAndUpdate(ownerId, update, { new: true, runValidators: true })
    if (!user) {
      return NextResponse.json({ success: false, message: "User not found" }, { status: 404 })
    }

    return NextResponse.json({ success: true, data: { id: String(user._id), fullName: user.fullName, email: user.email } })
  } catch (error) {
    return NextResponse.json({ success: false, message: "Error updating settings" }, { status: 500 })
  }
}
