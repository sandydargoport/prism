/** Made-up weather that suits the visitor's date: the demo asks no weather service. */
import { freezeWeather } from '../scripts/frozen-weather';

export function demoWeather() {
  const now = new Date();
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const raw = freezeWeather({ timezone: zone, lat: 39.78, lon: -89.65, units: { temperature: 'F', windSpeed: 'mph' }, location: 'Springfield, IL' }, now.toISOString()) as Record<string, any>;
  // The fixture is a June day; move it to this month.
  const shift = [-46, -43, -33, -22, -11, -2, 0, -1, -9, -21, -32, -42][now.getMonth()]!;
  const cold = shift < -38;
  const sky = (c: string) => (cold && c === 'rainy' ? 'snowy' : c);
  const move = (o: Record<string, any>, keys: string[]) => { for (const k of keys) o[k] += shift; o.condition = sky(o.condition); };
  move(raw.current, ['temperature', 'feelsLike']);
  for (const h of raw.hourly) move(h, ['temp']);
  for (const d of raw.forecast) move(d, ['high', 'low']);
  return raw;
}
