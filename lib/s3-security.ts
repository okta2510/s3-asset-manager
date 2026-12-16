export interface ValidationResult {
  valid: boolean;
  error?: string;
}

const PRIVATE_OR_METADATA_IPV4_PATTERNS = [
  /^169\.254\./, // Link-local / cloud metadata (169.254.169.254)
  /^127\./, // Loopback
  /^10\./, // Class A private
  /^192\.168\./, // Class C private
  /^172\.(1[6-9]|2\d|3[01])\./, // Class B private (172.16.0.0 - 172.31.255.255)
  /^0\.0\.0\.0$/,
];

const ALWAYS_BLOCKED_HOSTS = new Set(["metadata.google.internal"]);

function isMetadataHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return ALWAYS_BLOCKED_HOSTS.has(lower) || /^169\.254\./.test(lower);
}

function isLocalhostOrPrivateIp(hostname: string): boolean {
  const lower = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (lower === "localhost" || lower === "::1" || lower === "0:0:0:0:0:0:0:1") {
    return true;
  }
  if (/^(fc|fd)[0-9a-f]{2}:/i.test(lower) || /^fe80:/i.test(lower)) {
    return true;
  }
  return PRIVATE_OR_METADATA_IPV4_PATTERNS.some((re) => re.test(lower));
}

/**
 * Validates an S3-compatible endpoint URL to mitigate SSRF attacks.
 * Blocks non-HTTP(S) schemes, cloud metadata endpoints, and private IPs in production.
 */
export function validateEndpointUrl(
  endpoint: string,
  isProd = process.env.NODE_ENV === "production"
): ValidationResult {
  if (!endpoint || typeof endpoint !== "string") {
    return { valid: false, error: "Endpoint URL is required" };
  }

  let parsed: URL;
  try {
    parsed = new URL(endpoint.trim());
  } catch {
    return { valid: false, error: "Invalid endpoint URL" };
  }

  const { protocol, hostname } = parsed;

  if (isMetadataHostname(hostname)) {
    return { valid: false, error: "Blocked metadata endpoint URL" };
  }

  if (protocol === "https:") {
    if (isProd && isLocalhostOrPrivateIp(hostname)) {
      return { valid: false, error: "Private or loopback endpoints are not allowed in production" };
    }
    return { valid: true };
  }

  if (protocol === "http:") {
    const bareHost = hostname.toLowerCase().replace(/^\[|\]$/g, "");
    if (!isProd && (bareHost === "localhost" || bareHost === "127.0.0.1" || bareHost === "::1")) {
      return { valid: true };
    }
    return { valid: false, error: "Only HTTPS endpoints are allowed" };
  }

  return { valid: false, error: "Unsupported endpoint URL protocol" };
}

/**
 * Validates an S3 object key or prefix against null bytes and path traversal segments.
 */
export function validateObjectKey(
  key: string,
  options: { allowEmpty?: boolean } = {}
): ValidationResult {
  if (typeof key !== "string") {
    return { valid: false, error: "Object key must be a string" };
  }

  if (!key) {
    return options.allowEmpty
      ? { valid: true }
      : { valid: false, error: "Object key is required" };
  }

  if (key.includes("\0")) {
    return { valid: false, error: "Object key contains invalid null byte" };
  }

  const segments = key.split("/");
  if (segments.includes("..")) {
    return { valid: false, error: "Object key cannot contain path traversal segments (..)" };
  }

  return { valid: true };
}

/**
 * Validates an S3 bucket name according to S3 naming rules.
 */
export function validateBucketName(name: string): ValidationResult {
  if (!name || typeof name !== "string") {
    return { valid: false, error: "Bucket name is required" };
  }
  if (name.length < 3 || name.length > 63) {
    return { valid: false, error: "Bucket name must be between 3 and 63 characters" };
  }
  if (!/^[a-z0-9][a-z0-9.-]*[a-z0-9]$/.test(name)) {
    return { valid: false, error: "Bucket name must start and end with a lowercase letter or number" };
  }
  if (/\.\./.test(name)) {
    return { valid: false, error: "Bucket name must not contain consecutive periods" };
  }
  if (/^\d+\.\d+\.\d+\.\d+$/.test(name)) {
    return { valid: false, error: "Bucket name must not be formatted as an IP address" };
  }
  return { valid: true };
}

/**
 * Extracts S3 credentials from custom request headers (preferred) with query-string fallback.
 */
export function extractCredentialsFromRequest(request: Request): {
  endpoint: string | null;
  region: string | null;
  accessKeyId: string | null;
  secretAccessKey: string | null;
} {
  const { searchParams } = new URL(request.url);
  return {
    endpoint: request.headers.get("x-s3-endpoint") || searchParams.get("endpoint"),
    region: request.headers.get("x-s3-region") || searchParams.get("region"),
    accessKeyId:
      request.headers.get("x-s3-access-key-id") || searchParams.get("accessKeyId"),
    secretAccessKey:
      request.headers.get("x-s3-secret-access-key") ||
      searchParams.get("secretAccessKey"),
  };
}
