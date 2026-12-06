import fs from "node:fs";
import path from "node:path";

const source = (file: string) => fs.readFileSync(path.join(process.cwd(), file), "utf8");

describe("public teaching surface evidence boundaries", () => {
  it("keeps registration aligned with VietTalk teaching and removes unrelated child assessment claims", () => {
    const page = source("app/auth/register/page.tsx");
    expect(page).toContain("Tạo tài khoản VietTalk");
    expect(page).toContain("không phải biểu mẫu tuyển người tham gia nghiên cứu");
    expect(page).not.toMatch(/phát triển của trẻ|đồng hành cùng con|tư vấn từ chuyên gia|video_register|L2-BRAIN/);
  });

  it("does not link to nonexistent policy pages from the registration form", () => {
    const form = source("components/auth/register-form.tsx");
    expect(form).toContain("<motion.form");
    expect(form).not.toMatch(/href="\/(terms|privacy)"/);
  });

  it("labels the DART expert details as a fixed demo rather than an approved amendment", () => {
    const page = source("app/dashboard-new/dart-lab/page.tsx");
    expect(page).toContain("Difficulty-Adaptive Retrieval Timing");
    expect(page).not.toContain("Difficulty-Aware half-life Regression");
    expect(page).toContain("Đây không phải cấu hình nghiên cứu đã được phê duyệt");
    expect(page).not.toContain("Amendment #A-002");
  });
});
