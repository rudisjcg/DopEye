export interface RedactionReport {
  sanitized: string;
  count: number;
  types: string[];
}

interface SecretRule {
  label: string;
  regex: RegExp;
  replaceFn?: (match: string, ...groups: string[]) => string;
}

const SECRET_RULES: SecretRule[] = [
  {
    label: 'PRIVATE_KEY',
    regex: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g,
  },
  {
    label: 'ANTHROPIC_KEY',
    regex: /\bsk-ant-[A-Za-z0-9_-]{20,}\b/g,
  },
  {
    label: 'OPENAI_KEY',
    regex: /\bsk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{24,}\b/g,
  },
  {
    label: 'GOOGLE_API_KEY',
    regex: /\bAIzaSy[A-Za-z0-9_-]{28,}\b/g,
  },
  {
    label: 'TRIPO_KEY',
    regex: /\btsk_[A-Za-z0-9_-]{20,}\b/g,
  },
  {
    label: 'ELEVENLABS_KEY',
    regex: /\bsk_[a-f0-9]{32,}\b/gi,
  },
  {
    label: 'AWS_ACCESS_KEY',
    regex: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g,
  },
  {
    label: 'GITHUB_TOKEN',
    regex: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{30,}\b|\bgithub_pat_[A-Za-z0-9_]{30,}\b/g,
  },
  {
    label: 'STRIPE_KEY',
    regex: /\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{20,}\b/g,
  },
  {
    label: 'SLACK_TOKEN',
    regex: /\bxox[baprs]-[A-Za-z0-9-]{16,}\b/g,
  },
  {
    label: 'JWT_TOKEN',
    regex: /\beyJ[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{12,}\b/g,
  },
  {
    label: 'DB_URI_PASSWORD',
    regex: /\b((?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis):\/\/[^:\s/@]+:)([^@\s/]+)(@)/gi,
    replaceFn: (_m, prefix, _secret, at) => `${prefix}[REDACTED_SECRET:DB_URI_PASSWORD]${at}`,
  },
  {
    label: 'ENV_ASSIGNMENT',
    regex:
      /\b([A-Z0-9_]*(?:API_KEY|SECRET|PASSWORD|PASSWD|PRIVATE_KEY|ACCESS_TOKEN|AUTH_TOKEN|CLIENT_SECRET)[A-Z0-9_]*\s*[:=]\s*['"]?)([^'"\s\r\n]{10,})(['"]?)/gi,
    replaceFn: (_m, prefix, secret, suffix) => {
      if (/^\[REDACTED_SECRET/i.test(secret) || /^(your_|example|placeholder|xxx|process\.env)/i.test(secret)) {
        return `${prefix}${secret}${suffix}`;
      }
      return `${prefix}[REDACTED_SECRET:ENV_ASSIGNMENT]${suffix}`;
    },
  },
];

const SENSITIVE_FILENAME_PATTERNS: RegExp[] = [
  /^\.env(\..+)?$/i,
  /\.(pem|key|p12|pfx|jks|keystore|crt)$/i,
  /^id_(rsa|ed25519|ecdsa)(\.pub)?$/i,
  /^vault(\.enc)?\.json$/i,
  /(^|[._-])(secrets?|credentials?)(\.json|\.ya?ml|\.toml|\.txt|\.env)?$/i,
];

export function isSensitiveFileName(relPath: string): boolean {
  const base = relPath.split(/[/\\]/).pop() || relPath;
  return SENSITIVE_FILENAME_PATTERNS.some((rx) => rx.test(base));
}

export function redactSecrets(input: string): RedactionReport {
  if (!input) return { sanitized: input, count: 0, types: [] };

  let sanitized = input;
  let totalCount = 0;
  const hitTypes = new Set<string>();

  for (const rule of SECRET_RULES) {
    const rx = new RegExp(rule.regex.source, rule.regex.flags);
    sanitized = sanitized.replace(rx, (...args) => {
      const fullMatch = args[0] as string;
      if (rule.replaceFn) {
        const replaced = rule.replaceFn(fullMatch, ...(args.slice(1, -2) as string[]));
        if (replaced !== fullMatch) {
          totalCount += 1;
          hitTypes.add(rule.label);
        }
        return replaced;
      }
      totalCount += 1;
      hitTypes.add(rule.label);
      return `[REDACTED_SECRET:${rule.label}]`;
    });
  }

  return {
    sanitized,
    count: totalCount,
    types: Array.from(hitTypes),
  };
}
