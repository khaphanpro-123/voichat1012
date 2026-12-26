"use client";

/**
 * /research/progress — trang tiến độ cho người tham gia nghiên cứu.
 *
 * Hiển thị số liệu tuân thủ (ngày học, chuỗi ngày, từ đến hạn) để duy trì
 * engagement trong suốt nghiên cứu dài hạn. Dữ liệu lấy từ
 * GET /api/research/progress với participant token trong localStorage —
 * endpoint không trả về nhánh thực nghiệm (giữ blinding).
 *
 * Cũng chứa mục "Rút khỏi nghiên cứu" (withdraw) theo yêu cầu consent/IRB:
 * POST /api/research/withdraw đặt dropoutAt, sau đó mọi schedule/review đều
 * bị từ chối phía server.
 */

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";

interface ProgressStats {
  daysStudied: number;
  currentStreak: number;
  totalReviews: number;
  wordsCompleted: number;
  wordsDueNow: number;
  wordsScheduledAhead: number;
  wordsTotal: number;
  lastReviewAt: string | null;
  lastActiveAt: string | null;
}

interface ProgressData {
  success: boolean;
  participantCode: string;
  enrolledAt: string;
  cefrLevel: string;
  ageGroup: string | null;
  withdrawn: boolean;
  stats: ProgressStats;
  message?: string;
}

const AGE_GROUP_LABEL: Record<string, string> = {
  g7_9: "7–9 tuổi", g11_12: "11–12 tuổi", g15_16: "15–16 tuổi", g18_19: "18–19 tuổi",
};

export default function ResearchProgressPage() {
  const [data, setData] = useState<ProgressData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [withdrawing, setWithdrawing] = useState(false);
  const [confirmWithdraw, setConfirmWithdraw] = useState(false);

  const load = useCallback(async () => {
    const token = typeof window !== "undefined" ? localStorage.getItem("participantToken") : null;
    if (!token) {
      setError("Chưa có phiên nghiên cứu. Hãy đăng nhập và hoàn tất bài đồng ý + bài xếp lớp trước.");
      setLoading(false);
      return;
    }
    try {
      const r = await fetch("/api/research/progress", {
        headers: { Authorization: `Bearer ${token}` },
      });
      const j = await r.json();
      if (!r.ok || !j.success) throw new Error(j.message || `HTTP ${r.status}`);
      setData(j);
    } catch (e: any) {
      setError(e.message || "Không tải được tiến độ");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function doWithdraw() {
    const token = localStorage.getItem("participantToken");
    if (!token) return;
    setWithdrawing(true);
    try {
      const r = await fetch("/api/research/withdraw", {
        method: "POST",
        headers: { "content-type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ reason: "participant_request" }),
      });
      const j = await r.json();
      if (j.success) {
        localStorage.removeItem("participantToken");
        setData((d) => (d ? { ...d, withdrawn: true } : d));
      } else {
        setError(j.message || "Rút khỏi nghiên cứu thất bại");
      }
    } catch {
      setError("Lỗi kết nối — thử lại sau");
    } finally {
      setWithdrawing(false);
      setConfirmWithdraw(false);
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ background: "#f7f7f7" }}>
        <p className="text-gray-500">Đang tải tiến độ…</p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 p-6" style={{ background: "#f7f7f7" }}>
        <div className="bg-white rounded-2xl border p-6 max-w-md text-center">
          <p className="text-red-600 mb-4">{error || "Không có dữ liệu"}</p>
          <Link href="/research/consent" className="text-blue-600 underline">Đi tới trang đồng ý tham gia</Link>
        </div>
      </div>
    );
  }

  const s = data.stats;
  const pct = s.wordsTotal > 0 ? Math.round((s.wordsCompleted / s.wordsTotal) * 100) : 0;

  return (
    <div className="min-h-screen py-10 px-4" style={{ background: "#f7f7f7" }}>
      <div className="max-w-2xl mx-auto space-y-6">
        <header>
          <h1 className="text-2xl font-bold" style={{ color: "#4b4b4b" }}>Tiến độ học tập</h1>
          <p className="text-sm text-gray-500 mt-1">
            Mã người tham gia: <span className="font-mono">{data.participantCode}</span>
            {data.ageGroup && <> · {AGE_GROUP_LABEL[data.ageGroup] ?? data.ageGroup}</>}
            {" · "}Trình độ: {data.cefrLevel}
          </p>
        </header>

        {data.withdrawn ? (
          <div className="bg-yellow-50 border border-yellow-300 rounded-2xl p-5 text-center">
            <p className="font-semibold text-yellow-800">Bạn đã rút khỏi nghiên cứu</p>
            <p className="text-sm text-yellow-700 mt-1">
              Không còn dữ liệu mới nào được ghi. Liên hệ giáo viên/người hướng dẫn nếu muốn quay lại.
            </p>
          </div>
        ) : (
          <>
            {/* Stat cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                { label: "Ngày đã học", value: s.daysStudied },
                { label: "Chuỗi ngày", value: `${s.currentStreak} 🔥` },
                { label: "Lượt ôn", value: s.totalReviews },
                { label: "Từ đến hạn", value: s.wordsDueNow, highlight: s.wordsDueNow > 0 },
              ].map((c) => (
                <div key={c.label} className="bg-white rounded-2xl border p-4 text-center">
                  <div className={`text-2xl font-bold ${c.highlight ? "text-orange-500" : ""}`} style={{ color: c.highlight ? undefined : "#4b4b4b" }}>
                    {c.value}
                  </div>
                  <div className="text-xs text-gray-500 mt-1">{c.label}</div>
                </div>
              ))}
            </div>

            {/* Word bank progress */}
            <div className="bg-white rounded-2xl border p-5">
              <div className="flex justify-between text-sm mb-2">
                <span className="text-gray-600">Ngân hàng từ vựng</span>
                <span className="font-semibold">{s.wordsCompleted}/{s.wordsTotal} từ đã ôn ({pct}%)</span>
              </div>
              <div className="h-3 rounded-full bg-gray-100 overflow-hidden">
                <div className="h-full rounded-full" style={{ width: `${pct}%`, background: "#58cc02" }} />
              </div>
              <p className="text-xs text-gray-400 mt-2">
                {s.wordsScheduledAhead} từ đang được lên lịch cho các ngày tới ·{" "}
                {s.wordsDueNow} từ sẵn sàng ôn ngay.
              </p>
            </div>

            <Link href="/dashboard-new/study"
              className="block text-center font-bold uppercase tracking-wide rounded-2xl py-4 text-white"
              style={{ background: "#58cc02", boxShadow: "0 4px 0 #58a700" }}>
              Vào học ngay
            </Link>

            {/* Withdraw */}
            <div className="bg-white rounded-2xl border border-red-200 p-5">
              <h2 className="font-semibold text-red-700">Rút khỏi nghiên cứu</h2>
              <p className="text-sm text-gray-500 mt-1 mb-3">
                Bạn có thể dừng tham gia bất cứ lúc nào. Dữ liệu đã ghi được giữ ẩn danh
                theo đúng cam kết trong phiếu đồng ý; hệ thống sẽ không nhận thêm dữ liệu mới.
              </p>
              {confirmWithdraw ? (
                <div className="flex gap-3">
                  <button onClick={doWithdraw} disabled={withdrawing}
                    className="flex-1 rounded-xl py-2 font-bold text-white bg-red-500 disabled:opacity-50">
                    {withdrawing ? "Đang xử lý…" : "Xác nhận rút"}
                  </button>
                  <button onClick={() => setConfirmWithdraw(false)}
                    className="flex-1 rounded-xl py-2 font-bold border border-gray-300">
                    Huỷ
                  </button>
                </div>
              ) : (
                <button onClick={() => setConfirmWithdraw(true)}
                  className="text-sm text-red-600 underline">
                  Tôi muốn rút khỏi nghiên cứu
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
