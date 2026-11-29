/** What must never reach the client bundle nor the recorded fixtures (prompt 20). */

/** Names and hosts that only the server may know: their presence in client JS means a server module leaked. */
export const CLIENT_FORBIDDEN =
  /SISCOMEX_PFX|SISCOMEX_PASSWORD|AUTH_SECRET|AUTH_RESEND_KEY|RESEND_API_KEY|GITHUB_DISPATCH_TOKEN|TEAMS_WEBHOOK_URL|DATABASE_URL|portalunico\.siscomex|BEGIN CERTIFICATE|BEGIN (?:RSA |EC |ENCRYPTED )?PRIVATE KEY/;

/** Credential shapes (values, not names): private keys, certificates, Resend/GitHub tokens, JWTs, basic auth in URLs. */
export const SECRET_VALUES: readonly { name: string; re: RegExp }[] = [
  { name: 'chave privada', re: /-----BEGIN (?:RSA |EC |ENCRYPTED )?PRIVATE KEY-----/ },
  { name: 'certificado', re: /-----BEGIN CERTIFICATE-----/ },
  { name: 'token do Resend', re: /\bre_[A-Za-z0-9]{20,}_[A-Za-z0-9]{10,}\b/ },
  { name: 'token do GitHub', re: /\b(?:ghp|gho|ghs|ghu)_[A-Za-z0-9]{30,}\b|\bgithub_pat_[A-Za-z0-9_]{40,}\b/ },
  { name: 'JWT', re: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/ },
  { name: 'senha em URL', re: /\b[a-z][a-z0-9+.-]*:\/\/[^\s:/@]+:[^\s/@]{3,}@/i },
];
