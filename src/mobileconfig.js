/**
 * Generates an Apple Configuration Profile (.mobileconfig) for iOS, iPadOS, and macOS.
 * Configures system-wide & Safari DNS-over-HTTPS (DoH) pointing to this Cloudflare Worker.
 *
 * NOTE: ServerAddresses is intentionally omitted. For a DoH profile it must
 * list the IPs OF THE DoH SERVER; the original code shipped Cloudflare's
 * public resolver IPs (1.1.1.1 …), which are not the Worker's addresses and
 * can make iOS fail to reach a workers.dev hostname. Without the key, iOS
 * resolves the ServerURL hostname normally and then uses DoH.
 */

function escapeXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Deterministic UUID v4-like string derived from a seed so reinstalling updates the profile cleanly.
 */
function deterministicUuid(seed) {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < seed.length; i++) {
    const ch = seed.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  const hex = (n) => (n >>> 0).toString(16).padStart(8, '0');
  const part = (hex(h1) + hex(h2) + hex(h1 ^ 0x12345678) + hex(h2 ^ 0x87654321)).slice(0, 32);
  return `${part.slice(0, 8)}-${part.slice(8, 12)}-4${part.slice(13, 16)}-a${part.slice(17, 20)}-${part.slice(20, 32)}`.toUpperCase();
}

export function generateMobileConfig({ hostname, profileName = 'AI AdBlocker DoH', dohPath = '/dns-query' }) {
  const safeHost = escapeXml(hostname);
  const safeName = escapeXml(profileName);
  const dohUrl = escapeXml(`https://${hostname}${dohPath}`);
  const topUuid = deterministicUuid(`top:${hostname}`);
  const dnsUuid = deterministicUuid(`dns:${hostname}`);
  const reverseId = escapeXml(
    hostname
      .split('.')
      .reverse()
      .join('.')
      .replace(/[^a-zA-Z0-9.-]/g, '')
  );

  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>PayloadContent</key>
  <array>
    <dict>
      <key>DNSSettings</key>
      <dict>
        <key>DNSProtocol</key>
        <string>HTTPS</string>
        <key>ServerURL</key>
        <string>${dohUrl}</string>
      </dict>
      <key>PayloadDescription</key>
      <string>مسدودسازی هوشمند تبلیغات و ردیاب‌ها در سافاری با Cloudflare Workers AI</string>
      <key>PayloadDisplayName</key>
      <string>${safeName}</string>
      <key>PayloadIdentifier</key>
      <string>${reverseId}.dnsSettings</string>
      <key>PayloadType</key>
      <string>com.apple.dnsSettings.managed</string>
      <key>PayloadUUID</key>
      <string>${dnsUuid}</string>
      <key>PayloadVersion</key>
      <integer>1</integer>
    </dict>
  </array>
  <key>PayloadDescription</key>
  <string>تنظیم خودکار DNS-over-HTTPS اختصاصی روی ${safeHost} برای مسدود کردن تبلیغات و ردیاب‌ها در سافاری و iOS/macOS.</string>
  <key>PayloadDisplayName</key>
  <string>${safeName}</string>
  <key>PayloadIdentifier</key>
  <string>${reverseId}.profile</string>
  <key>PayloadOrganization</key>
  <string>${safeHost}</string>
  <key>PayloadRemovalDisallowed</key>
  <false/>
  <key>PayloadType</key>
  <string>Configuration</string>
  <key>PayloadUUID</key>
  <string>${topUuid}</string>
  <key>PayloadVersion</key>
  <integer>1</integer>
</dict>
</plist>
`;
}
