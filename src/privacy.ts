import path from "node:path";
import { t, type Locale } from "./i18n.ts";
import type { PrivacyAudit, RadarConfig } from "./types.ts";

export const EXCLUDED_SENSITIVE_PATTERNS = [
  ".env",
  ".env.*",
  "secrets.json",
  "credentials*.json",
  "google-tokens.json",
  "*.pem",
  "*.key",
  "*.p12",
  "id_rsa*",
  "id_ed25519*",
];

const SENSITIVE_NAME_RX =
  /(^\.env($|\.))|(secrets?\.json$)|(credentials.*\.json$)|(google-tokens\.json$)|(\.(pem|key|p12|pfx|jks)$)|(^id_(rsa|ed25519|ecdsa))/i;

const SECRET_RULES: { label: string; rx: RegExp }[] = [
  { label: "PEM_PRIVATE_KEY", rx: /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g },
  { label: "GITHUB_TOKEN", rx: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/g },
  { label: "GITHUB_PAT", rx: /\bgithub_pat_[A-Za-z0-9_]{24,}\b/g },
  { label: "OPENAI_ANTHROPIC_KEY", rx: /\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{20,}\b/g },
  { label: "GOOGLE_API_KEY", rx: /\bAIza[0-9A-Za-z_-]{30,}\b/g },
  { label: "SLACK_TOKEN", rx: /\bxox[baprs]-[0-9A-Za-z-]{16,}\b/g },
  { label: "FEISHU_WEBHOOK", rx: /https:\/\/open\.(?:feishu\.cn|larksuite\.com)\/open-apis\/bot\/v2\/hook\/[A-Za-z0-9_-]+/gi },
  { label: "BEARER_TOKEN", rx: /\bBearer\s+[A-Za-z0-9._~+/=-]{20,}\b/gi },
  { label: "JWT", rx: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g },
  {
    label: "INLINE_SECRET",
    rx: /((?:api[_-]?key|client[_-]?secret|access[_-]?token|refresh[_-]?token|app[_-]?secret|password|passwd)\s*[:=]\s*["']?)([^\s"',;}{]{8,})(["']?)/gi,
  },
];

let sessionRedactedTotal = 0;

export function isSensitivePath(filePath: string): boolean {
  if (!filePath) return false;
  const base = path.basename(filePath);
  if (SENSITIVE_NAME_RX.test(base)) return true;
  const lower = filePath.toLowerCase().replace(/\\/g, "/");
  return lower.includes("/.ssh/") || lower.includes("/.aws/") || lower.includes("/.gnupg/");
}

export function redactSecrets(text: string): { text: string; redactedCount: number } {
  if (!text) return { text: "", redactedCount: 0 };
  let out = text;
  let count = 0;

  for (const rule of SECRET_RULES) {
    if (rule.label === "INLINE_SECRET") {
      out = out.replace(rule.rx, (_m, prefix: string, _secret: string, suffix: string) => {
        count += 1;
        return `${prefix}[REDACTED]${suffix}`;
      });
    } else {
      out = out.replace(rule.rx, () => {
        count += 1;
        return `[REDACTED:${rule.label}]`;
      });
    }
  }
  if (count > 0) sessionRedactedTotal += count;
  return { text: out, redactedCount: count };
}

export function sanitizeForStorage(text: string): string {
  return redactSecrets(text).text;
}

export function assertOutboundAllowed(
  config: RadarConfig,
  explicitUserApproval: boolean,
  actionName: string,
  lang: Locale = "zh",
): { allowed: boolean; reason?: string } {
  if (!explicitUserApproval) {
    return {
      allowed: false,
      reason: t(
        lang,
        `隐私与外部边界守护已拦截「${actionName}」：所有对外产生影响的操作（提交 PR、发送飞书/邮件、发布上传、下单等）必须经你显式确认后才可执行。`,
        `Privacy & External-Action Gate blocked "${actionName}": all external side effects (submitting PRs, sending Feishu/emails, publishing, ordering) require explicit user approval.`,
      ),
    };
  }
  if (config.strictPrivacyMode && !explicitUserApproval) {
    return {
      allowed: false,
      reason: t(
        lang,
        "严格本地隐私模式已开启，禁止自动向任何外部端点上传隐私上下文。",
        "Strict Local Privacy Mode is active: automatic external uploads are blocked.",
      ),
    };
  }
  return { allowed: true };
}

export function buildPrivacyAudit(config: RadarConfig, dataDir: string, dbRedactedCount = 0): PrivacyAudit {
  return {
    strictPrivacyMode: config.strictPrivacyMode,
    localDataDir: dataDir,
    outboundUploadBlocked: config.strictPrivacyMode,
    secretRedactionEnabled: true,
    externalTelemetryEndpoints: 0,
    excludedSensitivePatterns: EXCLUDED_SENSITIVE_PATTERNS,
    totalSecretsRedacted: Math.max(sessionRedactedTotal, dbRedactedCount),
  };
}
