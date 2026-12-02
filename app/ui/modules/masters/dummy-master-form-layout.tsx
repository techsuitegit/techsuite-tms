"use client";

import { ArrowLeft, Pencil } from "lucide-react";
import { FormEvent, ReactNode } from "react";

type TabItem = { id: string; label: string };

type DummyMasterFormLayoutProps = {
  listHref: string;
  crumb: string;
  title: string;
  mode: "create" | "view" | "edit";
  recordId?: string;
  tabs: readonly TabItem[];
  tab: string;
  onTab: (id: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  error?: string | null;
  busy?: boolean;
  children: ReactNode;
};

export function DummyMasterFormLayout({
  listHref,
  crumb,
  title,
  mode,
  recordId,
  tabs,
  tab,
  onTab,
  onSubmit,
  error,
  busy,
  children,
}: DummyMasterFormLayoutProps) {
  const readOnly = mode === "view";

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden">
      <section className="app-surface-card flex min-h-0 flex-1 flex-col overflow-hidden p-0">
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-[color:var(--chrome-border)]/70 bg-[color-mix(in_srgb,var(--chrome-from)_62%,white)] px-5 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <a href={listHref} className="app-btn-secondary py-1.5">
              <ArrowLeft size={14} />
              Back
            </a>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[var(--chrome-muted)]">
                Masters · {crumb}
              </p>
              <h1 className="mt-0.5 font-[family-name:var(--font-cormorant)] text-xl font-bold tracking-tight text-[var(--sidebar-text)]">
                {title}
              </h1>
            </div>
          </div>
          {mode === "view" && recordId ? (
            <a href={`${listHref}/${recordId}/edit`} className="app-btn-secondary py-1 text-xs">
              <Pencil size={12} />
              Edit
            </a>
          ) : null}
        </header>

        <div className="flex shrink-0 gap-1 overflow-x-auto border-b border-[color:var(--enterprise-border)] bg-[color-mix(in_srgb,var(--chrome-from)_40%,white)] px-3 py-2 sm:px-5">
          {tabs.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onTab(item.id)}
                className={`shrink-0 rounded-xl px-3 py-2 text-[13px] font-semibold transition-all ${
                  active
                    ? "bg-white text-[var(--sidebar-text)] shadow-sm ring-1 ring-[color:var(--chrome-border)]/80"
                    : "text-[var(--chrome-muted)] hover:bg-white/50 hover:text-[var(--sidebar-text)]"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        <form className="flex min-h-0 flex-1 flex-col" onSubmit={onSubmit}>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-6">
            {error ? (
              <p className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
            ) : null}
            {children}
          </div>
          <footer className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-[color:var(--enterprise-border)] bg-[color-mix(in_srgb,var(--chrome-from)_42%,white)] px-5 py-3 sm:px-6">
            <a href={listHref} className="app-btn-secondary">
              Back
            </a>
            {readOnly ? null : (
              <button type="submit" className="app-btn-primary" disabled={busy}>
                {busy ? "Saving…" : mode === "create" ? "Create" : "Save"}
              </button>
            )}
          </footer>
        </form>
      </section>
    </div>
  );
}
