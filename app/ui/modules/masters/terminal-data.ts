export type TerminalRecord = {
  id: string;
  code: string;
  name: string;
  ownership: string;
  shippingPointCode: string;
  vendorCode: string;
  isParent: "Yes" | "No";
  address: string;
  countryName: string;
  stateName: string;
  cityName: string;
  pincode: string;
  latitude: string;
  longitude: string;
  productsAvailable: string;
  rackPriceRef: string;
  freightToSp: string;
  hazmatClass: string;
  validFrom: string;
  validTo: string;
  reason: string;
  changeNote: string;
  status: string;
  versionNo: string;
  externalId: string;
};

export const EMPTY_TERMINAL: Omit<TerminalRecord, "id"> = {
  code: "",
  name: "",
  ownership: "OWN",
  shippingPointCode: "",
  vendorCode: "",
  isParent: "No",
  address: "",
  countryName: "",
  stateName: "",
  cityName: "",
  pincode: "",
  latitude: "",
  longitude: "",
  productsAvailable: "",
  rackPriceRef: "",
  freightToSp: "",
  hazmatClass: "",
  validFrom: new Date().toISOString().slice(0, 10),
  validTo: "",
  reason: "New record",
  changeNote: "",
  status: "DRAFT",
  versionNo: "1",
  externalId: "",
};

export const TERMINAL_COLUMNS = [
  { key: "code", label: "Code" },
  { key: "name", label: "Name" },
  { key: "ownership", label: "Ownership" },
  { key: "shippingPointCode", label: "Shipping_point" },
  { key: "vendorCode", label: "Vendor" },
  { key: "isParent", label: "Is_parent" },
  { key: "address", label: "Address" },
  { key: "countryName", label: "Country" },
  { key: "stateName", label: "State" },
  { key: "cityName", label: "City" },
  { key: "pincode", label: "Pincode" },
  { key: "latitude", label: "Latitude" },
  { key: "longitude", label: "Longitude" },
  { key: "productsAvailable", label: "Products_available" },
  { key: "rackPriceRef", label: "Rack_price_ref" },
  { key: "freightToSp", label: "Freight_to_sp" },
  { key: "hazmatClass", label: "Hazmat_class" },
  { key: "validFrom", label: "Valid-from" },
  { key: "validTo", label: "Valid_to" },
  { key: "reason", label: "Reason" },
  { key: "changeNote", label: "Change-note" },
  { key: "status", label: "Status" },
  { key: "versionNo", label: "Version-no" },
  { key: "externalId", label: "External_Id" },
] as const;

export const DUMMY_TERMINALS: TerminalRecord[] = [
  {
    id: "terminal-che-01",
    code: "TRM-00001",
    name: "Ennore Marine Terminal",
    ownership: "OWN",
    shippingPointCode: "SP-CHE-01",
    vendorCode: "VND-00001",
    isParent: "Yes",
    address: "Ennore Port Road, Chennai",
    countryName: "India",
    stateName: "Tamil Nadu",
    cityName: "Chennai",
    pincode: "600057",
    latitude: "13.2333",
    longitude: "80.3333",
    productsAvailable: "MS, HSD",
    rackPriceRef: "RACK-CHE-01",
    freightToSp: "1250",
    hazmatClass: "3",
    validFrom: "2026-04-01",
    validTo: "",
    reason: "New record",
    changeNote: "Initial create",
    status: "PUBLISHED",
    versionNo: "1",
    externalId: "EXT-TRM-01",
  },
  {
    id: "terminal-blr-01",
    code: "TRM-00002",
    name: "Devanagonthi Rack Terminal",
    ownership: "SUPPLIER",
    shippingPointCode: "SP-BLR-01",
    vendorCode: "VND-00002",
    isParent: "No",
    address: "Hoskote Industrial Area, Bengaluru",
    countryName: "India",
    stateName: "Karnataka",
    cityName: "Bengaluru",
    pincode: "562114",
    latitude: "13.0700",
    longitude: "77.7900",
    productsAvailable: "HSD",
    rackPriceRef: "RACK-BLR-01",
    freightToSp: "980",
    hazmatClass: "3",
    validFrom: "2026-04-01",
    validTo: "",
    reason: "New record",
    changeNote: "",
    status: "DRAFT",
    versionNo: "1",
    externalId: "EXT-TRM-02",
  },
];
