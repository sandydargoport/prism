'use client';

/**
 * WiFi: the guest network's QR code on a dashboard. It uses the network set
 * up under Settings > Babysitter Info, so there is nothing to type in again,
 * and shows the network name but never the password in words (the QR code
 * carries it).
 */
import * as React from 'react';
import QRCode from 'react-qr-code';
import { Wifi } from 'lucide-react';
import { useWifiConfig } from '@/lib/hooks/useWifiConfig';
import { WidgetContainer, WidgetEmpty } from './WidgetContainer';

export type WifiWidgetProps = {
  className?: string;
};

export const WifiWidget = React.memo(function WifiWidget({ className }: WifiWidgetProps) {
  const { config, qrString, hasConfig, loading } = useWifiConfig();

  return (
    <WidgetContainer
      title="WiFi"
      widgetType="wifi"
      icon={<Wifi className="h-4 w-4" />}
      size="medium"
      loading={loading}
      className={className}
    >
      {hasConfig && qrString ? (
        <div className="flex h-full min-h-0 flex-col items-center justify-center gap-2" data-wifi-widget>
          <div className="min-h-0 flex-1 aspect-square max-w-full rounded-lg bg-white p-2">
            <QRCode value={qrString} className="h-full w-full" />
          </div>
          <p className="max-w-full truncate text-sm text-muted-foreground" data-wifi-ssid>
            Scan to join <strong>{config.ssid}</strong>
          </p>
        </div>
      ) : (
        <WidgetEmpty
          icon={<Wifi className="h-8 w-8" />}
          message="No WiFi network set up. Add one in Settings > Babysitter Info."
        />
      )}
    </WidgetContainer>
  );
});
