/**
 * Pure JavaScript RFC 1035 / RFC 8484 DNS wire-format parser & blocker response builder.
 * Zero external dependencies — optimized for Cloudflare Workers free-tier CPU limits.
 */

export const DNS_TYPES = {
  A: 1,
  CNAME: 5,
  AAAA: 28,
  HTTPS: 65,
};

/**
 * Decodes a base64url-encoded DNS query parameter (used in DoH GET requests).
 */
export function base64UrlToUint8Array(base64url) {
  const padded = base64url.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const binary = atob(padded + '='.repeat(padLen));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Parses a raw DNS wire-format query packet to extract transaction ID, domain name, QTYPE, and QCLASS.
 * Returns null if the packet is malformed.
 */
export function parseDnsQuery(buffer) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  if (bytes.length < 12) return null;

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const id = view.getUint16(0, false);
  const flags = view.getUint16(2, false);
  const qdcount = view.getUint16(4, false);

  if (qdcount < 1) return null;

  const labels = [];
  let offset = 12;
  let jumped = false;
  let terminated = false;
  let questionNameEnd = offset;
  let guard = 0;

  while (offset < bytes.length && guard < 128) {
    guard++;
    const len = bytes[offset];

    if (len === 0) {
      if (!jumped) questionNameEnd = offset + 1;
      terminated = true;
      break;
    }

    // Compression pointer (top two bits = 11)
    if ((len & 0xc0) === 0xc0) {
      if (offset + 1 >= bytes.length) return null;
      if (!jumped) questionNameEnd = offset + 2;
      offset = ((len & 0x3f) << 8) | bytes[offset + 1];
      jumped = true;
      continue;
    }

    offset += 1;
    if (offset + len > bytes.length) return null;

    let label = '';
    for (let i = 0; i < len; i++) {
      label += String.fromCharCode(bytes[offset + i]);
    }
    labels.push(label);
    offset += len;
  }

  // A name that never terminated (and never jumped via a pointer) is malformed:
  // questionNameEnd would still point at the name bytes and QTYPE/QCLASS would
  // be read out of the name itself. Reject instead of guessing.
  if (!jumped && !terminated) return null;

  if (questionNameEnd + 4 > bytes.length) return null;

  const qtype = view.getUint16(questionNameEnd, false);
  const qclass = view.getUint16(questionNameEnd + 2, false);
  const questionEndOffset = questionNameEnd + 4;
  const domain = labels.join('.').toLowerCase().replace(/\.+$/, '');

  if (!domain) return null;

  return {
    id,
    flags,
    domain,
    qtype,
    qclass,
    questionEndOffset,
  };
}

/**
 * Builds a valid RFC 1035 DNS wire-format blocked response:
 * - For A (1): returns 0.0.0.0 (TTL 300s)
 * - For AAAA (28): returns :: (TTL 300s)
 * - For HTTPS (65) and other types: returns NXDOMAIN (RCODE 3) so Safari drops the ad immediately.
 */
export function buildBlockedResponse(queryBuffer, parsed) {
  const queryBytes = queryBuffer instanceof Uint8Array ? queryBuffer : new Uint8Array(queryBuffer);
  const questionSection = queryBytes.subarray(12, parsed.questionEndOffset);

  const rdBit = parsed.flags & 0x0100; // Preserve RD (Recursion Desired)
  const isA = parsed.qtype === DNS_TYPES.A;
  const isAAAA = parsed.qtype === DNS_TYPES.AAAA;

  if (isA || isAAAA) {
    const rdataLen = isA ? 4 : 16;
    // Header (12) + Question + Answer (2 pointer + 2 type + 2 class + 4 ttl + 2 rdlength + rdataLen)
    const totalLen = 12 + questionSection.length + 12 + rdataLen;
    const resp = new Uint8Array(totalLen);
    const view = new DataView(resp.buffer);

    view.setUint16(0, parsed.id, false);
    // QR=1 (0x8000), RA=1 (0x0080), RCODE=0 (NOERROR)
    view.setUint16(2, 0x8080 | rdBit, false);
    view.setUint16(4, 1, false); // QDCOUNT = 1
    view.setUint16(6, 1, false); // ANCOUNT = 1
    view.setUint16(8, 0, false); // NSCOUNT = 0
    view.setUint16(10, 0, false); // ARCOUNT = 0

    resp.set(questionSection, 12);

    let pos = 12 + questionSection.length;
    view.setUint16(pos, 0xc00c, false); // Pointer to QNAME at offset 12
    pos += 2;
    view.setUint16(pos, parsed.qtype, false);
    pos += 2;
    view.setUint16(pos, parsed.qclass, false);
    pos += 2;
    view.setUint32(pos, 300, false); // TTL = 300 seconds
    pos += 4;
    view.setUint16(pos, rdataLen, false);
    // Remaining rdataLen bytes are already 0 (0.0.0.0 or ::)

    return resp;
  }

  // For HTTPS / SVCB / TXT / other query types -> NXDOMAIN (RCODE = 3)
  const resp = new Uint8Array(12 + questionSection.length);
  const view = new DataView(resp.buffer);
  view.setUint16(0, parsed.id, false);
  // QR=1 (0x8000), RA=1 (0x0080), RCODE=3 (NXDOMAIN)
  view.setUint16(2, 0x8083 | rdBit, false);
  view.setUint16(4, 1, false); // QDCOUNT = 1
  view.setUint16(6, 0, false); // ANCOUNT = 0
  view.setUint16(8, 0, false); // NSCOUNT = 0
  view.setUint16(10, 0, false); // ARCOUNT = 0
  resp.set(questionSection, 12);

  return resp;
}
