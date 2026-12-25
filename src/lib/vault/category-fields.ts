import type { ItemType } from "@/lib/vault-types";

export type CategoryFieldSlot = "username" | "password";

export type CategoryFieldDef = {
  key: string;
  label: string;
  slot: CategoryFieldSlot;
  obscure?: boolean;
  multiline?: boolean;
  showGenerator?: boolean;
};

/** Mobile-v2 category field map, keyed by web item type / API category. */
export const VAULT_CATEGORY_FIELDS: Record<string, CategoryFieldDef[]> = {
  password: [
    { key: "username", label: "Username or email", slot: "username" },
    { key: "password", label: "Password", slot: "password", obscure: true, showGenerator: true },
  ],
  login: [
    { key: "username", label: "Username or email", slot: "username" },
    { key: "password", label: "Password", slot: "password", obscure: true, showGenerator: true },
  ],
  card: [
    { key: "card_number", label: "Card number", slot: "username" },
    { key: "cvv", label: "CVV", slot: "password", obscure: true },
  ],
  identity: [
    { key: "full_name", label: "Full name", slot: "username" },
    { key: "email", label: "Email", slot: "password" },
  ],
  note: [
    { key: "subject", label: "Subject", slot: "username" },
    { key: "body", label: "Note body", slot: "password", multiline: true },
  ],
  bank_account: [
    { key: "account_number", label: "Account number", slot: "username" },
    { key: "routing_number", label: "Routing number", slot: "password" },
  ],
  wifi: [
    { key: "ssid", label: "Network name (SSID)", slot: "username" },
    {
      key: "wifi_password",
      label: "Network password",
      slot: "password",
      obscure: true,
      showGenerator: true,
    },
  ],
  email_account: [
    { key: "email_username", label: "Username or email", slot: "username" },
    {
      key: "email_password",
      label: "Password",
      slot: "password",
      obscure: true,
      showGenerator: true,
    },
  ],
  ssh: [
    { key: "key_name", label: "Key name", slot: "username" },
    { key: "private_key", label: "Private key", slot: "password", obscure: true, multiline: true },
  ],
  ssh_key: [
    { key: "key_name", label: "Key name", slot: "username" },
    { key: "private_key", label: "Private key", slot: "password", obscure: true, multiline: true },
  ],
  apikey: [
    { key: "api_key_id", label: "API key ID", slot: "username" },
    { key: "api_secret", label: "API secret", slot: "password", obscure: true },
  ],
  api: [
    { key: "api_key_id", label: "API key ID", slot: "username" },
    { key: "api_secret", label: "API secret", slot: "password", obscure: true },
  ],
  passport: [
    { key: "passport_number", label: "Passport number", slot: "username" },
    { key: "full_name", label: "Full name", slot: "password" },
  ],
  document: [
    { key: "document_type", label: "Document type", slot: "username" },
    { key: "reference_number", label: "Reference number", slot: "password" },
  ],
  license: [
    { key: "license_key", label: "License key", slot: "username", obscure: true },
    { key: "registered_email", label: "Registered email", slot: "password" },
  ],
  software_license: [
    { key: "license_key", label: "License key", slot: "username", obscure: true },
    { key: "registered_email", label: "Registered email", slot: "password" },
  ],
  server: [
    { key: "username", label: "Username", slot: "username" },
    { key: "password", label: "Password", slot: "password", obscure: true, showGenerator: true },
  ],
  crypto: [
    { key: "username", label: "Wallet / account", slot: "username" },
    { key: "password", label: "Secret", slot: "password", obscure: true },
  ],
  database: [
    { key: "username", label: "Username", slot: "username" },
    { key: "password", label: "Password", slot: "password", obscure: true, showGenerator: true },
  ],
};

export function vaultCategoryFieldsFor(type: ItemType | string): CategoryFieldDef[] {
  return VAULT_CATEGORY_FIELDS[type] ?? VAULT_CATEGORY_FIELDS.password!;
}

export function categoryShowsUrl(type: ItemType | string): boolean {
  return ["password", "login", "apikey", "api", "server", "wifi", "email_account"].includes(type);
}
