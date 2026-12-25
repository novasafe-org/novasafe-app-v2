import type { LucideIcon } from "lucide-react";
import {
  Calendar,
  CreditCard,
  FileText,
  Fingerprint,
  Folder,
  Globe,
  Hash,
  KeyRound,
  Landmark,
  Link2,
  Lock,
  Mail,
  MapPin,
  Paperclip,
  Puzzle,
  Server,
  Shield,
  Smartphone,
  StickyNote,
  Tag,
  User,
  Wallet,
  Wifi,
} from "lucide-react";

/** One constant icon for every custom field label. */
export const CUSTOM_FIELD_LABEL_ICON: LucideIcon = Puzzle;

/** Default item-detail labels mapped to a matching icon. */
export const DEFAULT_FIELD_LABEL_ICONS: Record<string, LucideIcon> = {
  "Username or email": User,
  "Username / Email": User,
  Username: User,
  Password: KeyRound,
  "Card number": CreditCard,
  CVV: Lock,
  "Full name": User,
  Email: Mail,
  Subject: Tag,
  "Note body": StickyNote,
  "Account number": Landmark,
  "Routing number": Hash,
  "Network name (SSID)": Wifi,
  "Network password": KeyRound,
  "Key name": KeyRound,
  "Private key": Fingerprint,
  "API key ID": Server,
  "API secret": Lock,
  "Passport number": FileText,
  "Document type": FileText,
  "Reference number": Hash,
  "License key": KeyRound,
  "Registered email": Mail,
  "Wallet / account": Wallet,
  Website: Globe,
  Holder: User,
  Expiry: Calendar,
  Number: Hash,
  Country: MapPin,
  "Linked app": Smartphone,
  "2FA secret": Shield,
  "2FA": Shield,
  "2FA code": Shield,
  Folder: Folder,
  Notes: StickyNote,
  Attachments: Paperclip,
  Secret: Lock,
  URL: Link2,
  "Custom Fields": Puzzle,
};

export function iconForFieldLabel(label: string, custom = false): LucideIcon {
  if (custom) return CUSTOM_FIELD_LABEL_ICON;
  return DEFAULT_FIELD_LABEL_ICONS[label] ?? Tag;
}

/** Indent field values so they start under the label text, not the icon. */
export const FIELD_VALUE_INDENT = "pl-5";

export function FieldLabel({ label, custom = false }: { label: string; custom?: boolean }) {
  const Icon = iconForFieldLabel(label, custom);
  return (
    <span className="inline-flex items-center gap-1.5">
      <Icon className="size-3.5 shrink-0" strokeWidth={1.75} aria-hidden />
      {label}
    </span>
  );
}
