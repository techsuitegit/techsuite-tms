const EXPIRY_DUE_DAYS = 30;
const EXPIRY_SOON_DAYS = 90;

export function daysUntil(iso: string, onDate = new Date().toISOString().slice(0, 10)) {
  if (!iso || iso.length < 10) return null;
  const start = Date.parse(`${onDate.slice(0, 10)}T00:00:00Z`);
  const end = Date.parse(`${iso.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(start) || Number.isNaN(end)) return null;
  return Math.round((end - start) / 86_400_000);
}

export function expiryTone(iso: string, onDate?: string) {
  const days = daysUntil(iso, onDate);
  if (days == null) return "neutral" as const;
  if (days < 0 || days <= EXPIRY_DUE_DAYS) return "due" as const;
  if (days <= EXPIRY_SOON_DAYS) return "soon" as const;
  return "ok" as const;
}

const TONE_CLASS = {
  due: "bg-red-100 text-red-800",
  soon: "bg-amber-100 text-amber-800",
  ok: "bg-slate-200 text-slate-700",
  neutral: "bg-slate-200 text-slate-700",
};

export function ExpiryPill({ value, empty = "—" }: { value: string; empty?: string }) {
  if (!value) {
    return <span className="text-[var(--chrome-muted)]">{empty}</span>;
  }
  const tone = expiryTone(value);
  return (
    <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold tracking-[0.04em] ${TONE_CLASS[tone]}`}>
      {value}
    </span>
  );
}
