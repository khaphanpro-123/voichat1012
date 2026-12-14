"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";

export default function ClassroomLoginForm() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const errorRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (error) errorRef.current?.focus(); }, [error]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);
    const fields = new FormData(event.currentTarget);
    try {
      const result = await signIn("classroom", {
        classCode: fields.get("classCode"), accountCode: fields.get("accountCode"),
        secret: fields.get("secret"), redirect: false,
      });
      if (!result || result.error) setError("Không đăng nhập được. Kiểm tra mã và khóa riêng, hoặc nhờ giáo viên hỗ trợ.");
      else { router.push("/classroom"); router.refresh(); }
    } catch { setError("Không đăng nhập được. Vui lòng thử lại sau."); }
    finally { setBusy(false); }
  }
  return <form onSubmit={submit} className="classroom-stack" aria-busy={busy}>
    <label className="classroom-field">Mã lớp<input name="classCode" required minLength={8} maxLength={24}
      autoComplete="off" autoCapitalize="characters" className="classroom-input" aria-describedby="classroom-code-help" /></label>
    <p id="classroom-code-help" className="classroom-subtitle">Mã chung giáo viên gửi cho lớp.</p>
    <label className="classroom-field">Mã học sinh / giáo viên<input name="accountCode" required minLength={2} maxLength={16}
      autoComplete="username" autoCapitalize="characters" className="classroom-input" /></label>
    <label className="classroom-field">Khóa riêng được giáo viên cấp<input name="secret" type="password" required minLength={16} maxLength={128}
      autoComplete="current-password" className="classroom-input" /></label>
    {error && <p ref={errorRef} tabIndex={-1} role="alert" className="classroom-message classroom-message-error">{error}</p>}
    <button type="submit" disabled={busy} className="classroom-button classroom-button-primary">
      {busy ? "Đang đăng nhập…" : "Vào lớp"}
    </button>
    <p className="classroom-subtitle">Giữ khóa riêng của em. Không chia sẻ khóa với bạn khác.</p>
  </form>;
}
