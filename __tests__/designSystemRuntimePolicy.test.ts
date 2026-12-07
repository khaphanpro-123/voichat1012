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

  it("shares one fail-closed policy provider across dashboard surfaces", () => {
    const layout = source("components/DashboardLayout.tsx");
    const dashboardLayout = source("app/dashboard-new/layout.tsx");
    const hook = source("lib/useRuntimePolicy.tsx");
    const dashboard = source("app/dashboard-new/page.tsx");
    const chat = source("app/dashboard-new/chat/page.tsx");
    expect(hook).toContain("paidAiDisabled: true");
    expect(hook.match(/fetch\("\/api\/runtime-policy"/g)).toHaveLength(1);
    expect(dashboardLayout).toContain("<RuntimePolicyProvider>{children}</RuntimePolicyProvider>");
    expect(dashboard).toContain("useRuntimePolicy()");
    expect(chat).toContain("useRuntimePolicy()");
    expect(layout).toContain("paidAiDisabled ? navItems.filter");
    expect(layout).toContain('"/dashboard-new/teaching-review"');
    expect(layout).toContain("!paidAiDisabled && !isTeachingRealm");
  });

  it("aligns chat and DART Lab with shared UI primitives and evidence labels", () => {
    const chat = source("components/VoiceChatEnhanced.tsx");
    const dartLab = source("app/dashboard-new/dart-lab/page.tsx");
    expect(chat).toContain('className="vt-shell');
    expect(chat).toContain("vt-status-danger");
    expect(chat).toContain("vt-button vt-button-primary");
    expect(chat).toContain('role="dialog"');
    expect(chat).toContain('aria-modal="true"');
    expect(chat).toContain("savedPanelCloseRef.current?.focus()");
    expect(chat).toContain('event.key === "Escape"');
    expect(chat).toContain("inert={showSavedPanel}");
    expect(chat).toContain('aria-label={isListening ? "Dừng ghi âm" : "Bắt đầu ghi âm"}');
    expect(dartLab).toContain("vt-status-warning");
    expect(dartLab).toContain("vt-card");
    expect(dartLab).toContain('aria-hidden="true"');
    expect(dartLab).toContain("không phải dữ liệu học sinh");
    expect(dartLab).toContain("DART / CARTS Workbench");
    expect(dartLab).toContain("Hồ sơ đặt sẵn từ mẫu");
    expect(dartLab).toContain("chọn ngữ cảnh nào và gợi ý dạng bài gì");
    expect(dartLab).toContain("từ cố định theo hồ sơ");
    expect(dartLab).not.toContain("Ôn nội dung nào?");
    expect(dartLab).toContain("CARTS-Lite: chọn ngữ cảnh mẫu");
    expect(dartLab).toContain("Full CARTS với state encoder/PPO chưa bật");
    expect(dartLab.toLowerCase()).toContain("không gọi llm");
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
