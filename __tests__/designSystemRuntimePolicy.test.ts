import fs from "node:fs";
import path from "node:path";

jest.mock("@/lib/paidAiPolicy", () => ({ isPaidAiDisabled: jest.fn(() => true) }));

import { isPaidAiDisabled } from "@/lib/paidAiPolicy";
import { GET } from "@/app/api/runtime-policy/route";

const source = (file: string) => fs.readFileSync(path.join(process.cwd(), file), "utf8");

describe("VietTalk redesign runtime policy", () => {
  it("exposes only the non-secret paid-AI capability flag and disables caching", async () => {
    (isPaidAiDisabled as jest.Mock).mockReturnValueOnce(true);
    const disabled = await GET();
    expect(disabled.status).toBe(200);
    expect(disabled.headers.get("cache-control")).toBe("private, no-store");
    expect(await disabled.json()).toEqual({ paidAiDisabled: true });

    (isPaidAiDisabled as jest.Mock).mockReturnValueOnce(false);
    expect(await (await GET()).json()).toEqual({ paidAiDisabled: false });
  });

  it("hides paid navigation fail-closed while preserving teaching routes", () => {
    const layout = source("components/DashboardLayout.tsx");
    const hook = source("lib/useRuntimePolicy.ts");
    expect(hook).toContain("useState(true)");
    expect(layout).toContain("paidAiDisabled ? navItems.filter");
    expect(layout).toContain('"/dashboard-new/teaching-review"');
    expect(layout).toContain("!paidAiDisabled && !isTeachingRealm");
  });

  it("uses shared tokens and does not promise paid speaking in the neutral hero copy", () => {
    const css = source("app/globals.css");
    const home = source("app/page.tsx");
    for (const token of ["--vt-primary", "--vt-danger", "--vt-radius-lg", "--vt-focus", ".vt-status-danger"]) {
      expect(css).toContain(token);
    }
    expect(home).toContain("Tích lũy từ vựng, ôn lại khi cần và theo dõi tiến độ");
    expect(home).not.toContain("Luyện nói, tích lũy từ vựng");
  });
});
