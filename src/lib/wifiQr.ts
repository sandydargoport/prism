/** The text a WiFi QR code carries: phones join the network when they scan it. */
export interface WifiNetwork {
  ssid: string;
  password: string;
  securityType: 'WPA' | 'WEP' | 'nopass';
  hidden: boolean;
}

// Escape the characters the WIFI: format reserves.
function escapeWifiString(str: string): string {
  return str.replace(/([\;,:"'])/g, '\\$1');
}

export function wifiQrString(n: WifiNetwork): string | null {
  return n.ssid
    ? `WIFI:T:${n.securityType};S:${escapeWifiString(n.ssid)};P:${escapeWifiString(n.password)};H:${n.hidden ? 'true' : 'false'};;`
    : null;
}
