"use client";

import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import Link from "next/link";
import { BookOpen } from "lucide-react";
import DashboardLayout from "@/components/DashboardLayout";
import VoiceChatEnhanced from "@/components/VoiceChatEnhanced";
import VoiceChatLive from "@/components/VoiceChatLive";
import { useRuntimePolicy } from "@/lib/useRuntimePolicy";

export default function ChatPage() {
  const { status } = useSession();
  const router = useRouter();
  const [useEnhanced, setUseEnhanced] = useState(true);
  const { paidAiDisabled } = useRuntimePolicy();

  useEffect(() => {
    if (status === "unauthenticated") {
      router.push("/auth/login");
    }
  }, [status, router]);

  if (status === "loading") {
    return (
      <DashboardLayout>
        <div role="status" className="vt-page flex min-h-screen items-center justify-center">
          <div aria-hidden="true" className="h-8 w-8 animate-spin rounded-full border-4 border-[#304a84] border-t-transparent motion-reduce:animate-none"></div>
          <span className="sr-only">Đang mở trang luyện nói…</span>
        </div>
      </DashboardLayout>
    );
  }

  if (paidAiDisabled) {
    return <DashboardLayout><div className="vt-page flex min-h-full items-center justify-center px-4 py-10">
      <section className="vt-card max-w-xl space-y-4 p-6 text-center sm:p-8">
        <BookOpen aria-hidden="true" className="mx-auto text-[#0e7490]" size={36} />
        <h1 className="text-2xl font-bold text-[#14243f]">Luyện nói đang tạm tắt</h1>
        <p className="vt-muted">Chế độ không phát sinh chi phí đang bật. Bạn vẫn có thể học với kho từ vựng và bài ôn dạy học.</p>
        <Link href="/dashboard-new/teaching-review" className="vt-button vt-button-primary">Mở bài ôn từ vựng</Link>
      </section>
    </div></DashboardLayout>;
  }

  // Use enhanced version by default
  return useEnhanced ? <VoiceChatEnhanced /> : <VoiceChatLive />;
}
