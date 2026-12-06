"use client";

import { useEffect, useState } from "react";

export function useRuntimePolicy() {
  // Fail closed: paid UI stays hidden until the server policy is known.
  const [paidAiDisabled, setPaidAiDisabled] = useState(true);

  useEffect(() => {
    let active = true;
    void fetch("/api/runtime-policy", { cache: "no-store" })
      .then(async (response) => response.ok ? response.json() : Promise.reject(new Error("policy unavailable")))
      .then((policy) => { if (active) setPaidAiDisabled(policy?.paidAiDisabled !== false); })
      .catch(() => { if (active) setPaidAiDisabled(true); });
    return () => { active = false; };
  }, []);

  return { paidAiDisabled };
}
