import type { Metadata } from "next";
import LoginForm from "@/components/LoginForm";
import LockoutNote from "@/components/LockoutNote";

export const metadata: Metadata = {
  title: "Sign in — Vantora",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const sp = await searchParams;
  const raw = typeof sp.next === "string" ? sp.next : "/";
  const next =
    raw.startsWith("/") && !raw.startsWith("//") && !raw.startsWith("/api/") && !raw.startsWith("/login")
      ? raw.slice(0, 512)
      : "/";
  return (
    <main className="login-main">
      <section className="panel login-panel" aria-labelledby="login-title">
        <p className="eyebrow">Private demo</p>
        <h1 id="login-title">Sign in</h1>
        <p className="lede">This demo is locked. Sign in with the credentials the owner gave you.</p>
        <LoginForm next={next} />
        <LockoutNote />
      </section>
    </main>
  );
}
