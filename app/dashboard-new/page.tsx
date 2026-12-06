"use client";

import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import Link from "next/link";
import { ArrowRight, BookOpen, Mic } from "lucide-react";
import DashboardLayout from "@/components/DashboardLayout";
import DashboardHome from "@/components/DashboardHome";
import { useRuntimePolicy } from "@/lib/useRuntimePolicy";

export default function DashboardNewPage() {
  const { status } = useSession();
  const router = useRouter();
  const { paidAiDisabled } = useRuntimePolicy();

  useEffect(() => {
    if (status === "unauthenticated") {
      router.push("/auth/login");
    }
  }, [status, router]);

  if (status !== "authenticated") {
    return (
      <div role="status" className="vt-page flex min-h-screen items-center justify-center px-4 text-[#52647b]">
        {status === "loading" ? "Đang mở không gian học…" : "Đang chuyển đến trang đăng nhập…"}
      </div>
    );
  }

  return (
    <DashboardLayout>
      <div className="vt-shell min-h-full px-4 py-6 sm:px-8 sm:py-8">
        <section className="vt-card mx-auto max-w-6xl bg-[linear-gradient(135deg,#ffffff,#e9f3f8)] p-6 sm:p-8">
          <p className="vt-kicker">Không gian của bạn</p>
          <h1 className="vt-title mt-2 text-3xl sm:text-4xl">Hôm nay bạn muốn học gì?</h1>
          <p className="vt-subtitle mt-3 max-w-2xl">Chọn một hoạt động để bắt đầu. Bạn có thể quay lại từ cần ôn bất cứ lúc nào.</p>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <Link href="/dashboard-new/teaching-review" className="vt-button vt-button-primary gap-2"><BookOpen aria-hidden="true" size={18} /> Ôn từ vựng <ArrowRight aria-hidden="true" size={17} /></Link>
            {!paidAiDisabled && <Link href="/dashboard-new/chat" className="vt-button vt-button-secondary gap-2"><Mic aria-hidden="true" size={18} /> Luyện nói</Link>}
          </div>
        </section>
        <div className="mx-auto mt-6 max-w-6xl"><DashboardHome /></div>
      </div>
    </DashboardLayout>
  );
}
