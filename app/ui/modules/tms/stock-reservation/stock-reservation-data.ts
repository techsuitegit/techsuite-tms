export const STOCK_RESERVATION_COLUMNS = [
  { key: "reservationNo", label: "Reservation" },
  { key: "orderCustomer", label: "Order & customer" },
  { key: "terminal", label: "Terminal" },
  { key: "product", label: "Product" },
  { key: "quantity", label: "Quantity" },
  { key: "reserveDate", label: "Reserve date" },
  { key: "expires", label: "Expires" },
  { key: "status", label: "Status" },
] as const;

export function formatDateLabel(value: string | null | undefined): string {
  if (!value) return "—";
  const text = String(value);
  return text.length >= 10 ? text.slice(0, 10) : text;
}

export function formatDateTimeLabel(value: string | null | undefined): string {
  if (!value) return "—";
  const text = String(value);
  if (text.length >= 16) return `${text.slice(0, 10)} ${text.slice(11, 16)}`;
  return formatDateLabel(text);
}
