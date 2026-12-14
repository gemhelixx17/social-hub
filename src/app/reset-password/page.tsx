"use client";

import React, { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Sparkles, LockKeyhole, ArrowLeft, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";

function ResetPasswordContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { toast } = useToast();
  const token = searchParams.get("token") || "";

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) {
      toast({
        title: "Token tidak ditemukan",
        description: "Silakan buka link reset password dari email Anda.",
        variant: "error",
      });
      return;
    }
    if (password.length < 8) {
      toast({
        title: "Password terlalu pendek",
        description: "Password baru minimal 8 karakter.",
        variant: "error",
      });
      return;
    }
    if (password !== confirmPassword) {
      toast({
        title: "Password tidak cocok",
        description: "Pastikan konfirmasi password sama persis.",
        variant: "error",
      });
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({
          title: "Reset gagal",
          description: data.error || "Link reset tidak valid atau kedaluwarsa.",
          variant: "error",
        });
        return;
      }
      toast({
        title: "Password diperbarui",
        description: data.message || "Silakan login dengan password baru Anda.",
        variant: "success",
      });
      router.push("/login?reset=success");
    } catch {
      toast({ title: "Network error", description: "Tidak dapat terhubung ke server", variant: "error" });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 py-12">
      <div className="w-full max-w-md space-y-6">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight">Sosmed Hub</h1>
            <p className="text-xs text-muted-foreground">Set New Password</p>
          </div>
        </div>

        <div className="rounded-2xl border bg-card p-6 shadow-sm">
          <h2 className="text-lg font-semibold">Buat password baru</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Masukkan password baru minimal 8 karakter untuk akun Sosmed Hub Anda.
          </p>

          {!token ? (
            <div className="mt-5 space-y-4">
              <div className="flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50/70 p-4 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
                <div className="space-y-1">
                  <p className="font-medium">Link reset tidak valid</p>
                  <p className="text-xs opacity-90">
                    Token reset tidak ditemukan di URL. Silakan minta link reset password baru.
                  </p>
                </div>
              </div>
              <Link href="/forgot-password" className="block">
                <Button className="w-full">Minta Link Reset Baru</Button>
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-foreground" htmlFor="password">
                  Password baru (min 8 karakter)
                </label>
                <Input
                  id="password"
                  type="password"
                  minLength={8}
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-foreground" htmlFor="confirmPassword">
                  Konfirmasi password baru
                </label>
                <Input
                  id="confirmPassword"
                  type="password"
                  minLength={8}
                  placeholder="••••••••"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                />
              </div>

              <Button type="submit" className="w-full" disabled={loading}>
                <LockKeyhole className="h-4 w-4" />
                {loading ? "Menyimpan password..." : "Simpan Password Baru"}
              </Button>
            </form>
          )}
        </div>

        <p className="text-center text-sm text-muted-foreground">
          <Link
            href="/login"
            className="inline-flex items-center gap-1.5 font-medium text-primary hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Kembali ke halaman Login
          </Link>
        </p>
      </div>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center text-sm text-muted-foreground">
          Loading...
        </div>
      }
    >
      <ResetPasswordContent />
    </Suspense>
  );
}
