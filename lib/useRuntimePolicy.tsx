"use client";

import { createContext, ReactNode, useContext, useEffect, useMemo, useState } from "react";

type RuntimePolicy = {
  paidAiDisabled: boolean;
  status: "loading" | "ready" | "error";
};

const FAIL_CLOSED_POLICY: RuntimePolicy = {
  paidAiDisabled: true,
  status: "loading",
};

const RuntimePolicyContext = createContext<RuntimePolicy>(FAIL_CLOSED_POLICY);

export function RuntimePolicyProvider({ children }: { children: ReactNode }) {
  const [policy, setPolicy] = useState<RuntimePolicy>(FAIL_CLOSED_POLICY);

  useEffect(() => {
    const controller = new AbortController();

    void fetch("/api/runtime-policy", {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => response.ok
        ? response.json()
        : Promise.reject(new Error("policy unavailable")))
      .then((payload) => {
        setPolicy({
          paidAiDisabled: payload?.paidAiDisabled !== false,
          status: "ready",
        });
      })
      .catch((error) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setPolicy({ paidAiDisabled: true, status: "error" });
      });

    return () => controller.abort();
  }, []);

  const value = useMemo(() => policy, [policy]);
  return <RuntimePolicyContext.Provider value={value}>{children}</RuntimePolicyContext.Provider>;
}

export function useRuntimePolicy() {
  return useContext(RuntimePolicyContext);
}
