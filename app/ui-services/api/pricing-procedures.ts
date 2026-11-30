import {
  asRecord,
  changeReason,
  dateValue,
  listItems,
  MdmClientError,
  oneItem,
  readCreatedId,
  requestMdm,
  textValue,
} from "@/app/ui-services/api/mdm-http";

const API = "http://localhost:3001";
const URL = `${API}/api/v1/mdm/pricing-procedures`;
const MATERIAL_LOOKUPS_URL = `${API}/api/v1/mdm/lookups/materials`;

export const PRICING_VARIABLES = [
  "CUSTOMER_CLASS",
  "CUSTOMER_NAME",
  "KILOMETRES",
  "TRUCK_TYPE",
  "VOLUME",
  "MATERIAL",
] as const;
export const PRICING_OPERATORS = ["EQ", "NE", "GT", "LT", "NULL"] as const;
export const PRICING_JOINS = ["AND", "OR"] as const;
export const PRICING_REASONS = ["Correction", "New record", "Regulatory update", "Commercial change"] as const;
export const PRICING_STATUSES = ["DRAFT", "PENDING", "PUBLISHED", "REJECTED", "ARCHIVED"] as const;
export const TRUCK_TYPES = [
  "BOBTAIL_LPG",
  "BOBTAIL_REFINED",
  "TRANSPORT_TRACTOR",
  "TANK_TRAILER",
  "CYLINDER_TRUCK",
] as const;
export const DEFAULT_ACCESS_SEQUENCE =
  "CUSTOMER_CLASS>CUSTOMER_NAME>KILOMETRES>TRUCK_TYPE>VOLUME>MATERIAL";

export type PricingConditionForm = {
  variable: string;
  operator: string;
  value: string;
};

export type PricingRuleForm = {
  code: string;
  priority: string;
  join: string;
  amount: string;
  conditions: PricingConditionForm[];
};

export type PricingProcedureRecord = {
  id: string;
  code: string;
  name: string;
  accessSequence: string;
  active: boolean;
  validFrom: string;
  validTo: string;
  reason: string;
  changeNote: string;
  status: string;
  versionNo: string;
  externalId: string;
  rules: PricingRuleForm[];
};

export type MaterialLookup = { id: string; code: string; name: string };

export const EMPTY_CONDITION: PricingConditionForm = {
  variable: "TRUCK_TYPE",
  operator: "EQ",
  value: "BOBTAIL_LPG",
};

export const EMPTY_PRICING_RULE: PricingRuleForm = {
  code: "R1",
  priority: "10",
  join: "AND",
  amount: "",
  conditions: [{ ...EMPTY_CONDITION }],
};

export const EMPTY_PRICING_PROCEDURE: Omit<PricingProcedureRecord, "id"> = {
  code: "",
  name: "",
  accessSequence: DEFAULT_ACCESS_SEQUENCE,
  active: true,
  validFrom: new Date().toISOString().slice(0, 10),
  validTo: "",
  reason: "New record",
  changeNote: "",
  status: "DRAFT",
  versionNo: "1",
  externalId: "",
  rules: [{ ...EMPTY_PRICING_RULE, conditions: [{ ...EMPTY_CONDITION }] }],
};

function mapCondition(item: Record<string, unknown>): PricingConditionForm {
  return {
    variable: textValue(item.variable) || "TRUCK_TYPE",
    operator: textValue(item.operator) || "EQ",
    value: item.value == null ? "" : textValue(item.value),
  };
}

function mapRule(item: Record<string, unknown>, index: number): PricingRuleForm {
  const conditions = Array.isArray(item.conditions)
    ? item.conditions
        .map((entry) => asRecord(entry))
        .filter((entry): entry is Record<string, unknown> => Boolean(entry))
        .map(mapCondition)
    : [];
  return {
    code: textValue(item.code) || `R${index + 1}`,
    priority: textValue(item.priority) || String((index + 1) * 10),
    join: textValue(item.join) === "OR" ? "OR" : "AND",
    amount: item.amount == null ? "" : textValue(item.amount),
    conditions: conditions.length ? conditions : [{ ...EMPTY_CONDITION }],
  };
}

export function mapPricingProcedure(item: Record<string, unknown>): PricingProcedureRecord {
  const rules = Array.isArray(item.rules)
    ? item.rules
        .map((entry) => asRecord(entry))
        .filter((entry): entry is Record<string, unknown> => Boolean(entry))
        .map(mapRule)
    : [];
  return {
    id: textValue(item.id),
    code: textValue(item.code),
    name: textValue(item.name),
    accessSequence: textValue(item.accessSequence) || DEFAULT_ACCESS_SEQUENCE,
    active: item.active !== false && textValue(item.active) !== "No",
    validFrom: dateValue(item.validFrom),
    validTo: dateValue(item.validTo),
    reason: textValue(item.reason) || "New record",
    changeNote: textValue(item.changeNote),
    status: textValue(item.status) || "DRAFT",
    versionNo: textValue(item.versionNo),
    externalId: textValue(item.externalId),
    rules: rules.length ? rules : [{ ...EMPTY_PRICING_RULE, conditions: [{ ...EMPTY_CONDITION }] }],
  };
}

export type PricingFieldErrors = Partial<Record<string, string>>;

export function validatePricingProcedureForm(values: Omit<PricingProcedureRecord, "id">): PricingFieldErrors {
  const errors: PricingFieldErrors = {};
  if (!values.code.trim()) errors.code = "Procedure Code is required.";
  if (!values.name.trim()) errors.name = "Procedure Name is required.";
  if (!values.accessSequence.trim()) errors.accessSequence = "Access Sequence is required.";
  if (!values.validFrom.trim()) errors.validFrom = "Valid From is required.";
  if (values.validFrom && values.validTo && values.validTo < values.validFrom) {
    errors.validTo = "Valid To must be on or after Valid From.";
  }
  if (!values.reason.trim()) errors.reason = "Reason for Change is required.";
  if (!values.status.trim()) errors.status = "Status is required.";
  if (!values.versionNo.trim()) errors.versionNo = "Version No. is required.";
  if (!values.rules.length) errors.rules = "Add at least one rule.";

  const codes = new Set<string>();
  values.rules.forEach((rule, ruleIndex) => {
    const prefix = `rules.${ruleIndex}`;
    const code = rule.code.trim().toUpperCase();
    if (!code) errors[`${prefix}.code`] = "Rule code is required.";
    else if (codes.has(code)) errors[`${prefix}.code`] = "Rule code must be unique per procedure.";
    else codes.add(code);
    const priority = Number.parseInt(rule.priority, 10);
    if (!Number.isInteger(priority)) errors[`${prefix}.priority`] = "Priority is required.";
    if (rule.join !== "AND" && rule.join !== "OR") errors[`${prefix}.join`] = "Join is required.";
    const amount = Number(rule.amount);
    if (!rule.amount.trim() || !Number.isFinite(amount) || amount <= 0) {
      errors[`${prefix}.amount`] = "Result amount must be greater than 0.";
    }
    if (!rule.conditions.length) errors[`${prefix}.conditions`] = "Add at least one condition.";
    rule.conditions.forEach((condition, conditionIndex) => {
      const path = `${prefix}.conditions.${conditionIndex}`;
      if (!PRICING_VARIABLES.includes(condition.variable as (typeof PRICING_VARIABLES)[number])) {
        errors[`${path}.variable`] = "Condition variable is required.";
      }
      if (!PRICING_OPERATORS.includes(condition.operator as (typeof PRICING_OPERATORS)[number])) {
        errors[`${path}.operator`] = "Condition operator is required.";
      }
      if (condition.operator !== "NULL" && !condition.value.trim()) {
        errors[`${path}.value`] = "Condition value is required unless operator is NULL.";
      }
    });
  });
  return errors;
}

function toApiRules(rules: PricingRuleForm[]) {
  return rules.map((rule, index) => {
    const amount = Math.round(Number(rule.amount) * 100) / 100;
    return {
      code: (rule.code.trim().toUpperCase() || `R${index + 1}`).slice(0, 40),
      priority: Number.parseInt(rule.priority, 10) || (index + 1) * 10,
      join: rule.join === "OR" ? "OR" : "AND",
      amount: Number.isFinite(amount) && amount > 0 ? amount : 1,
      conditions: rule.conditions.map((condition) => {
        const operator = PRICING_OPERATORS.includes(condition.operator as (typeof PRICING_OPERATORS)[number])
          ? condition.operator
          : "EQ";
        return {
          variable: PRICING_VARIABLES.includes(condition.variable as (typeof PRICING_VARIABLES)[number])
            ? condition.variable
            : "TRUCK_TYPE",
          operator,
          value: operator === "NULL" ? null : condition.value.trim(),
        };
      }),
    };
  });
}

function toBody(values: Omit<PricingProcedureRecord, "id">, versionNo?: number) {
  const body: Record<string, unknown> = {
    code: values.code.trim().toUpperCase(),
    name: values.name.trim(),
    accessSequence: values.accessSequence.trim(),
    active: values.active,
    rules: toApiRules(values.rules),
    validFrom: values.validFrom.trim(),
    validTo: values.validTo.trim() || null,
    reason: changeReason(values.reason),
    changeNote: values.changeNote.trim() || null,
    externalId: values.externalId.trim() || null,
  };
  if (versionNo) body.versionNo = versionNo;
  return body;
}

export async function listPublishedMaterials(token: string): Promise<MaterialLookup[]> {
  const parsed = await requestMdm(
    token,
    MATERIAL_LOOKUPS_URL,
    { method: "GET" },
    "Unable to load published materials.",
    "Unable to reach the material service.",
  );
  const items = Array.isArray(parsed) ? parsed : listItems(parsed);
  return items
    .map((item) => asRecord(item))
    .filter((item): item is Record<string, unknown> => Boolean(item))
    .map((item) => ({
      id: textValue(item.id),
      code: textValue(item.code),
      name: textValue(item.name),
    }))
    .filter((item) => item.id);
}

export async function listPricingProcedures(token: string): Promise<PricingProcedureRecord[]> {
  const parsed = await requestMdm(
    token,
    `${URL}?page=1&pageSize=100&sort=code`,
    { method: "GET" },
    "Unable to load pricing procedures.",
    "Unable to reach the pricing procedure service.",
  );
  return listItems(parsed).map(mapPricingProcedure).filter((item) => item.id);
}

export async function getPricingProcedure(token: string, id: string): Promise<PricingProcedureRecord> {
  const parsed = await requestMdm(
    token,
    `${URL}/${encodeURIComponent(id)}`,
    { method: "GET" },
    "Unable to load this pricing procedure.",
    "Unable to reach the pricing procedure service.",
  );
  const item = oneItem(parsed);
  if (!item) throw new Error("Pricing procedure was not found.");
  const record = mapPricingProcedure(item);
  if (!record.id) throw new Error("Pricing procedure was not found.");
  return record;
}

export async function createPricingProcedure(token: string, values: Omit<PricingProcedureRecord, "id">) {
  const parsed = await requestMdm(
    token,
    URL,
    { method: "POST", body: JSON.stringify(toBody(values)) },
    "Unable to create the pricing procedure.",
    "Unable to reach the pricing procedure service.",
  );
  return readCreatedId(parsed);
}

export async function updatePricingProcedure(token: string, id: string, values: Omit<PricingProcedureRecord, "id">) {
  const versionNo = Number(values.versionNo);
  await requestMdm(
    token,
    `${URL}/${encodeURIComponent(id)}`,
    {
      method: "PATCH",
      body: JSON.stringify(toBody(values, Number.isInteger(versionNo) && versionNo > 0 ? versionNo : 1)),
    },
    "Unable to update the pricing procedure.",
    "Unable to reach the pricing procedure service.",
  );
}

export async function submitPricingProcedure(token: string, id: string, reason: string) {
  await requestMdm(
    token,
    `${URL}/${encodeURIComponent(id)}/submit`,
    { method: "POST", body: JSON.stringify({ reason }) },
    "Unable to submit the pricing procedure.",
    "Unable to reach the pricing procedure service.",
  );
}

export function isForbiddenError(error: unknown) {
  return error instanceof MdmClientError && error.status === 403;
}

export function isStaleVersionError(error: unknown) {
  return (
    error instanceof MdmClientError &&
    (error.code === "STALE_VERSION" || /record changed by another user/i.test(error.message))
  );
}
