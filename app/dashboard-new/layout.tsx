"use client";

import { ReactNode } from "react";
import { RuntimePolicyProvider } from "@/lib/useRuntimePolicy";

export default function DashboardNewLayout({ children }: { children: ReactNode }) {
  return <RuntimePolicyProvider>{children}</RuntimePolicyProvider>;
}
