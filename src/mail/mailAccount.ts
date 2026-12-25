/** Mail account settings and known provider servers. The Windows app stores the password in its encrypted secrets store. */
export type MailPreset = 'gmail' | 'outlook' | 'yahoo' | 'icloud' | 'custom';

export interface MailAccountConfig {
  address: string;
  name: string;
  imapHost: string;
  imapPort: number;
  imapSecure: boolean;
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
}

export interface MailPresetInfo {
  id: Exclude<MailPreset, 'custom'>;
  label: string;
  imapHost: string;
  imapPort: number;
  imapSecure: boolean;
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  /** Where the person makes an app password for this provider. */
  passwordHelp: string;
}

export const MAIL_PRESETS: MailPresetInfo[] = [
  { id: 'gmail', label: 'Gmail', imapHost: 'imap.gmail.com', imapPort: 993, imapSecure: true, smtpHost: 'smtp.gmail.com', smtpPort: 465, smtpSecure: true, passwordHelp: 'Turn on two-step verification in your Google Account, then make an app password under Security, App passwords.' },
  { id: 'outlook', label: 'Outlook or Hotmail', imapHost: 'outlook.office365.com', imapPort: 993, imapSecure: true, smtpHost: 'smtp.office365.com', smtpPort: 587, smtpSecure: false, passwordHelp: 'Outlook needs an app password when two-step verification is on: account settings, Security, App passwords.' },
  { id: 'yahoo', label: 'Yahoo Mail', imapHost: 'imap.mail.yahoo.com', imapPort: 993, imapSecure: true, smtpHost: 'smtp.mail.yahoo.com', smtpPort: 465, smtpSecure: true, passwordHelp: 'Make an app password in Yahoo Account Security, App passwords.' },
  { id: 'icloud', label: 'iCloud Mail', imapHost: 'imap.mail.me.com', imapPort: 993, imapSecure: true, smtpHost: 'smtp.mail.me.com', smtpPort: 587, smtpSecure: false, passwordHelp: 'Make an app-specific password at appleid.apple.com, Sign-in and Security.' },
];

export const presetInfo = (id: MailPreset): MailPresetInfo | undefined => MAIL_PRESETS.find((p) => p.id === id);

/** Picks the preset that matches a host, or custom. */
export function presetForHost(imapHost: string): MailPreset {
  const host = imapHost.trim().toLowerCase();
  const hit = MAIL_PRESETS.find((p) => p.imapHost === host);
  return hit ? hit.id : 'custom';
}

/** The server fields to fill in when a preset is chosen (keeps the address and name). */
export function fieldsForPreset(preset: MailPreset, current: Pick<MailAccountConfig, 'address' | 'name'>): MailAccountConfig {
  const p = presetInfo(preset);
  if (!p) return { ...current, imapHost: '', imapPort: 993, imapSecure: true, smtpHost: '', smtpPort: 465, smtpSecure: true };
  return {
    ...current, imapHost: p.imapHost, imapPort: p.imapPort, imapSecure: p.imapSecure,
    smtpHost: p.smtpHost, smtpPort: p.smtpPort, smtpSecure: p.smtpSecure,
  };
}

/** A clear check for the settings form before Save. Returns an error sentence, or null when the fields look valid. */
export function checkAccountFields(form: { address: string; imapHost: string; smtpHost: string; imapPort: string; smtpPort: string }): string | null {
  if (!/^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[^\s@<>(),;:"]+$/.test(form.address.trim())) return 'Enter your full email address, for example you@gmail.com.';
  const hostOk = (h: string) => /^[a-z0-9.-]+$/i.test(h.trim()) && !h.trim().startsWith('.') && !h.trim().endsWith('.');
  if (!hostOk(form.imapHost)) return 'Enter the IMAP server name, for example imap.gmail.com.';
  if (!hostOk(form.smtpHost)) return 'Enter the SMTP server name, for example smtp.gmail.com.';
  const portOk = (p: string) => { const n = Number(p); return Number.isInteger(n) && n > 0 && n <= 65535; };
  if (!portOk(form.imapPort)) return 'The IMAP port must be a number from 1 to 65535.';
  if (!portOk(form.smtpPort)) return 'The SMTP port must be a number from 1 to 65535.';
  return null;
}
