"use client";
import React, { useState } from "react";
import { signIn } from "next-auth/react";

export function LoginForm() {
  const [formData, setFormData] = useState({ email: "", password: "" });
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setIsLoading(true);

    try {
      // Add 15s timeout
      const timeoutPromise = new Promise((_, reject) => 
        setTimeout(() => reject(new Error("Timeout")), 15000)
      );

      const signInPromise = signIn("credentials", {
        email: formData.email,
        password: formData.password,
        redirect: false,
      });

      const result = await Promise.race([signInPromise, timeoutPromise]) as any;

      if (result?.error) {
        setError("Email hoặc mật khẩu không đúng");
        return;
      }

      if (!result?.ok) {
        setError("Đăng nhập thất bại");
        return;
      }

      // Get session
      const { getSession } = await import("next-auth/react");
      const session = await getSession();
      
      if (session?.user) {
        const userRole = (session.user as any).role;
        
        // Use window.location for hard redirect
        if (userRole === "admin") {
          window.location.href = "/admin";
        } else {
          window.location.href = "/dashboard-new";
        }
      } else {
        window.location.href = "/dashboard-new";
      }
    } catch (err: any) {
      if (err.message === "Timeout") {
        setError("Kết nối chậm. Vui lòng thử lại.");
      } else {
        setError("Lỗi kết nối");
      }
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      aria-busy={isLoading}
      className="space-y-5"
    >
      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          {error}
        </div>
      )}

      <div>
        <label htmlFor="login-email" className="mb-2 block text-sm font-semibold text-[#14243f]">Email</label>
        <input
          id="login-email"
          required
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          className="vt-field w-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-700"
          value={formData.email}
          onChange={(e) => setFormData({ ...formData, email: e.target.value })}
        />
      </div>

      <div>
        <label htmlFor="login-password" className="mb-2 block text-sm font-semibold text-[#14243f]">Mật khẩu</label>
        <input
          id="login-password"
          required
          type="password"
          autoComplete="current-password"
          placeholder="••••••••"
          className="vt-field w-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-700"
          value={formData.password}
          onChange={(e) => setFormData({ ...formData, password: e.target.value })}
        />
      </div>

      <button
        type="submit"
        disabled={isLoading}
        className="vt-button vt-button-primary w-full disabled:opacity-50"
      >
        {isLoading ? "Đang đăng nhập..." : "Đăng nhập"}
      </button>
    </form>
  );
}
