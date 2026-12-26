import { notFound } from "next/navigation";
import Demo from "./preview";
export default function Page() {
  if (process.env.VERCEL_ENV !== "preview" && process.env.NODE_ENV !== "development") notFound();
  return <Demo />;
}
