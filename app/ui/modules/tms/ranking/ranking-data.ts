export const COMPONENT_LABELS: Record<string, string> = {
  RUN_OUT_RISK: "Run-out risk",
  ORDER_VALUE: "Order value",
  DROP_SIZE: "Drop size",
  CUSTOMER_CLASS: "Customer class",
  WINDOW_PRESSURE: "Window pressure",
};

export function formatDateLabel(value: string | null | undefined): string {
  if (!value) return "—";
  const text = String(value);
  return text.length >= 10 ? text.slice(0, 10) : text;
}
