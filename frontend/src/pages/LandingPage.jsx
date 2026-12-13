import {
  ArrowRight,
  BookOpenCheck,
  FileSearch,
  Lock,
  ShieldCheck,
  Sparkles,
  Zap,
} from "lucide-react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

const FEATURES = [
  {
    icon: FileSearch,
    title: "Text & Scanned PDFs",
    description:
      "Extracts embedded text page by page with PyMuPDF and falls back to local Tesseract OCR for scanned pages.",
  },
  {
    icon: BookOpenCheck,
    title: "Verifiable Page Citations",
    description:
      "Every answer links directly to retrieved passages with document name, page number, and excerpt—click any citation to inspect the PDF.",
  },
  {
    icon: Zap,
    title: "Real-Time SSE Streaming",
    description:
      "Tokens stream progressively through Express from FastAPI, with instant stop-generation control and durable history.",
  },
  {
    icon: Lock,
    title: "Per-User Data Isolation",
    description:
      "HttpOnly cookie JWT sessions, CSRF verification, and vector search pre-filtered by user ID and selected documents.",
  },
];

export function LandingPage() {
  const { user } = useAuth();

  return (
    <div className="min-h-screen bg-[#111214] text-[#F5F5F5]">
      <header className="border-b border-[#393A40]/80 bg-[#1B1C1F]/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white">
              <Sparkles className="h-4 w-4" />
            </div>
            <span className="text-base font-semibold tracking-tight text-[#F5F5F5]">
              DocuMind RAG
            </span>
          </div>

          <div className="flex items-center gap-3">
            {user ? (
              <Link
                to="/app"
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-indigo-500"
              >
                Open Workspace
                <ArrowRight className="h-4 w-4" />
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  className="rounded-xl px-4 py-2 text-sm font-medium text-[#9CA3AF] transition hover:bg-[#242529] hover:text-[#F5F5F5]"
                >
                  Sign In
                </Link>
                <Link
                  to="/register"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-indigo-500"
                >
                  Get Started
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main>
        <section className="mx-auto max-w-6xl px-6 pb-20 pt-16 sm:pt-24">
          <div className="mx-auto max-w-3xl text-center">
            <div className="inline-flex items-center gap-2 rounded-full border border-indigo-400/30 bg-indigo-500/10 px-3.5 py-1 text-xs font-medium text-indigo-300">
              <ShieldCheck className="h-3.5 w-3.5" />
              Evidence-grounded PDF chat powered by MongoDB Atlas Vector Search & Gemini
            </div>
            <h1 className="mt-6 text-4xl font-semibold tracking-tight text-[#F5F5F5] sm:text-5xl">
              Chat with your PDFs, backed by{" "}
              <span className="text-indigo-400">clickable page citations</span>
            </h1>
            <p className="mt-5 text-base leading-relaxed text-[#9CA3AF] sm:text-lg">
              Upload technical specifications, research handouts, or resumes. Ask natural
              questions and inspect the exact page and passage behind every claim—never
              unverified guesswork.
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <Link
                to={user ? "/app" : "/register"}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-6 py-3 text-sm font-semibold text-white transition hover:bg-indigo-500"
              >
                {user ? "Go to Workspace" : "Create Free Account"}
                <ArrowRight className="h-4 w-4" />
              </Link>
              {!user && (
                <Link
                  to="/login"
                  className="inline-flex items-center gap-2 rounded-xl border border-[#393A40] bg-[#242529] px-6 py-3 text-sm font-semibold text-[#F5F5F5] transition hover:bg-[#2C2D33]"
                >
                  Sign In to Existing Account
                </Link>
              )}
            </div>
          </div>

          <div className="mt-20 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {FEATURES.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="rounded-2xl border border-[#393A40] bg-[#242529] p-6 transition hover:border-indigo-400/50"
                >
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-300">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h2 className="mt-4 text-base font-semibold text-[#F5F5F5]">{item.title}</h2>
                  <p className="mt-2 text-sm leading-relaxed text-[#9CA3AF]">
                    {item.description}
                  </p>
                </div>
              );
            })}
          </div>
        </section>
      </main>
    </div>
  );
}
