const INTERNAL_PATH_REGEX = /^\/[A-Za-z0-9\-_/?=&%.#]*$/;

function isPrivateOrUnsafeHostname(rawHostname: string): boolean {
  const host = rawHostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!host || host.includes(' ') || host.startsWith('.')) {
    return true;
  }

  // Block localhost and internal suffixes
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.arpa')
  ) {
    return true;
  }

  // Block obfuscated single-label numeric / hex / octal IP representations (e.g. 2130706433, 0x7f000001)
  if (!host.includes('.') && !host.includes(':')) {
    return true;
  }
  if (/^(0x[0-9a-f]+|0[0-7]+|\d+)$/i.test(host)) {
    return true;
  }

  // IPv6 checks (SEC-10: blocks loopback, link-local fe80::/10, ULA fc00::/7, multicast ff00::/8, NAT64, and hex/dotted IPv4-mapped)
  if (host.includes(':')) {
    const cleanV6 = host.split('%')[0];
    if (
      cleanV6 === '::' ||
      cleanV6 === '::1' ||
      /^0*:0*:0*:0*:0*:0*:0*:[01]$/.test(cleanV6) ||
      /^fe[89ab][0-9a-f]:/i.test(cleanV6) ||
      cleanV6.startsWith('fc') ||
      cleanV6.startsWith('fd') ||
      cleanV6.startsWith('ff') ||
      cleanV6.startsWith('64:ff9b:')
    ) {
      return true;
    }
    // Dotted IPv4-mapped IPv6 (e.g. ::ffff:127.0.0.1)
    const v4MappedDotted = cleanV6.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
    if (v4MappedDotted) {
      return isPrivateOrUnsafeIpv4(v4MappedDotted[1]);
    }
    // Hex-normalized IPv4-mapped IPv6 from new URL() (e.g. ::ffff:7f00:1 or ::ffff:a9fe:a9fe)
    const v4MappedHex = cleanV6.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i);
    if (v4MappedHex) {
      const hi = parseInt(v4MappedHex[1], 16);
      const lo = parseInt(v4MappedHex[2], 16);
      const ipv4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
      return isPrivateOrUnsafeIpv4(ipv4);
    }
    // Reject any other ::ffff: representation fail-closed
    if (cleanV6.startsWith('::ffff:')) {
      return true;
    }
    return false;
  }

  // IPv4 literal check
  if (/^[\d.]+$/.test(host)) {
    return isPrivateOrUnsafeIpv4(host);
  }

  return false;
}

function isPrivateOrUnsafeIpv4(ip: string): boolean {
  const parts = ip.split('.');
  if (parts.length !== 4) return true;
  const nums = parts.map((p) => {
    if (/^0\d+/.test(p) || !/^\d+$/.test(p)) return NaN; // block octal
    return Number(p);
  });
  if (nums.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return true;

  const [a, b] = nums;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true; // cloud metadata / link-local
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  if (a >= 224) return true; // multicast / reserved
  return false;
}

export function safeInternalPath(u: unknown, fallback = '/courses'): string {
  if (
    typeof u === 'string' &&
    !u.includes('//') &&
    !u.includes('\\') &&
    !/[\r\n\t\0]/.test(u) &&
    INTERNAL_PATH_REGEX.test(u)
  ) {
    return u;
  }
  return fallback;
}

/**
 * Validates external public HTTPS URLs (for instructor-provided video/reference links).
 * Rejects http://, javascript:, data:, internal paths, userinfo, and SSRF loopback/private/metadata targets.
 */
export function isSafePublicHttpsUrl(u: unknown): u is string {
  if (typeof u !== 'string' || !u) {
    return false;
  }
  const trimmed = u.trim();
  if (trimmed.length > 2000 || trimmed.includes('\\') || /[\r\n\t\0]/.test(trimmed)) {
    return false;
  }
  if (!trimmed.toLowerCase().startsWith('https://')) {
    return false;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') {
      return false;
    }
    if (parsed.username || parsed.password) {
      return false;
    }
    if (isPrivateOrUnsafeHostname(parsed.hostname)) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function isSafeExternalUrl(u: unknown): u is string {
  if (typeof u !== 'string' || !u) {
    return false;
  }
  // Block protocol-relative slashes, backslashes, and control chars
  if (u.includes('//') && !u.startsWith('https://')) {
    return false;
  }
  if (u.includes('\\') || /[\r\n\t\0]/.test(u)) {
    return false;
  }

  // Allow internal API routes and internal paths
  if (u.startsWith('/api/')) {
    return INTERNAL_PATH_REGEX.test(u);
  }
  if (u.startsWith('/') && INTERNAL_PATH_REGEX.test(u)) {
    return true;
  }
  return isSafePublicHttpsUrl(u);
}
