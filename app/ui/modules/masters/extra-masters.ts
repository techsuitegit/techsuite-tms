export type ExtraRecord = {
  id: string;
  code: string;
  status: string;
  [key: string]: string;
};

export type ExtraField = {
  key: string;
  label: string;
  type?: "text" | "date" | "textarea" | "select";
  options?: readonly string[];
  required?: boolean;
  readOnly?: boolean;
  wide?: boolean;
};

export type ExtraMasterConfig = {
  slug: string;
  href: string;
  title: string;
  columns: { key: string; label: string }[];
  empty: Omit<ExtraRecord, "id">;
  fields: ExtraField[];
  list: (token: string) => Promise<ExtraRecord[]>;
  get: (token: string, id: string) => Promise<ExtraRecord>;
  create: (token: string, values: Omit<ExtraRecord, "id">) => Promise<void>;
  update: (token: string, id: string, values: Omit<ExtraRecord, "id">) => Promise<void>;
};

/** Dedicated Part C masters no longer live here. */
export const EXTRA_MASTERS: ExtraMasterConfig[] = [];

export function extraMasterBySlug(slug: string) {
  return EXTRA_MASTERS.find((item) => item.slug === slug) ?? null;
}
