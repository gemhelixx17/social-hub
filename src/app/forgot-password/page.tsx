"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Sparkles, Mail, ArrowLeft, CheckCircle2, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";

export default function ForgotPasswordPage() {
  const { toast } = useToast();
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [message, setMessage] = useState("");
  const [devResetUrl, setDevResetUrl] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setDevResetUrl(null);
    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({
          title: "Gagal mengirim permintaan",
          description: data.error || "Periksa alamat email Anda",
          variant: "error",
        });
        return;
      }
      setSubmitted(true);
      setMessage(data.message || "Link reset password telah dikirim.");
      if (data.devResetUrl) {
        setDevResetUrl(data.devResetUrl);
      }
      toast({ title: "Permintaan terkirim", description: data.message, variant: "success" });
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
            <p className="text-xs text-muted-foreground">Account Recovery</p>
          </div>
        </div>

        <div className="rounded-2xl border bg-card p-6 shadow-sm">
          <h2 className="text-lg font-semibold">Lupa password?</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Masukkan email akun Anda. Kami akan mengirimkan tautan untuk membuat password baru.
          </p>

          {submitted ? (
            <div className="mt-5 space-y-4">
              <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-sm text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <div className="space-y-1">
                  <p className="font-medium">Cek inbox email Anda</p>
                  <p className="text-xs opacity-90">{message}</p>
                </div>
              </div>

              {devResetUrl && (
                <div className="space-y-2 rounded-xl border border-amber-300 bg-amber-50/80 p-4 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                  <p className="font-semibold">
                    Mode Development (RESEND_API_KEY belum diisi di .env)
                  </p>
                  <p className="opacity-90">
                    Klik tombol di bawah untuk langsung membuka halaman reset password:
                  </p>
                  <Link
                    href={devResetUrl}
                    className="inline-flex items-center gap-1.5 font-semibold text-primary underline"
                  >
                    Buka Link Reset Password
                    <ExternalLink className="h-3.5 w-3.5" />
                  </Link>
                </div>
              )}

              <Button
                type="button"
                variant="outline"
                className="w-full"
                onClick={() => {
                  setSubmitted(false);
                  setDevResetUrl(null);
                }}
              >
                Kirim ulang ke email lain
              </Button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-foreground" htmlFor="email">
                  Email address
                </label>
                <Input
                  id="email"
                  type="email"
                  placeholder="you@studio.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>

              <Button type="submit" className="w-full" disabled={loading}>
                <Mail className="h-4 w-4" />
                {loading ? "Mengirim link..." : "Kirim Link Reset Password"}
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
