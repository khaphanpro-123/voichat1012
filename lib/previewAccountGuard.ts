import { connectDB } from "./db";
import { getAppDbName } from "./mongodb";
import User from "@/app/models/User";

// Preview JWTs can outlive a deleted synthetic account. Check the account
// before cache reads, raw Mongo writes, or queued progress work.
export async function hasActivePreviewAccount(userId: string): Promise<boolean> {
  if (process.env.VERCEL_ENV !== "preview") return true;
  getAppDbName();
  await connectDB();
  return Boolean(await User.exists({ _id: userId }));
}
