export type FieldError = { code: string; field: string; message: string };

export function registryMismatch(published: string[], known: string[]): string[] {
  const publishedSet = new Set(published);
  const knownSet = new Set(known);
  return [
    ...known.filter((code) => !publishedSet.has(code)).map((code) => `enum without row: ${code}`),
    ...published.filter((code) => !knownSet.has(code)).map((code) => `row without enum: ${code}`),
  ];
}

export function needsCountersign(hasApprove: boolean, requiresAlways: boolean): boolean {
  return !hasApprove || requiresAlways;
}

export function reviewDate(today: string, requested: string | null, windowDays: number): { date: string } | { error: FieldError } {
  const limit = addDays(today, windowDays);
  const chosen = requested ?? limit;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(chosen)) {
    return { error: { code: "VALIDATION", field: "reviewBy", message: "reviewBy must be YYYY-MM-DD" } };
  }
  if (chosen > limit) {
    return { error: { code: "REVIEW_TOO_LATE", field: "reviewBy", message: "reviewBy cannot be later than the block review window" } };
  }
  return { date: chosen };
}

export function validateRaiseText(input: { grounds: string; reference: string; what: string; pattern: string | null }): FieldError[] {
  const errors: FieldError[] = [];
  if (input.grounds.trim().length < 8) {
    errors.push({ code: "GROUNDS_TOO_SHORT", field: "grounds", message: "grounds must be at least 8 characters" });
  }
  if (input.reference.trim().length < 3) {
    errors.push({ code: "REFERENCE_REQUIRED", field: "reference", message: "reference must be at least 3 characters" });
  } else if (input.pattern && !safeTest(input.pattern, input.reference.trim())) {
    errors.push({ code: "REFERENCE_PATTERN", field: "reference", message: "reference does not match the reason-code pattern" });
  }
  if (input.what.trim().length < 10) {
    errors.push({ code: "WHAT_TOO_SHORT", field: "whatWasOverridden", message: "whatWasOverridden must be at least 10 characters" });
  }
  return errors;
}

export function bandFor(daysRemaining: number, warningDays: number, escalationDays: number | null): "EXPIRED" | "ESCALATION" | "WARNING" | "CLEAR" {
  if (daysRemaining < 0) return "EXPIRED";
  if (escalationDays != null && daysRemaining <= escalationDays) return "ESCALATION";
  if (daysRemaining <= warningDays) return "WARNING";
  return "CLEAR";
}

export function addDays(isoDate: string, days: number): string {
  const [year, month, day] = isoDate.slice(0, 10).split("-").map(Number);
  const date = new Date(Date.UTC(year!, (month ?? 1) - 1, day ?? 1));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function daysBetween(asOf: string, expiresOn: string): number {
  const start = Date.parse(`${asOf.slice(0, 10)}T00:00:00Z`);
  const end = Date.parse(`${expiresOn.slice(0, 10)}T00:00:00Z`);
  return Math.round((end - start) / 86_400_000);
}

function safeTest(pattern: string, value: string): boolean {
  try {
    return new RegExp(pattern).test(value);
  } catch {
    return false;
  }
}
