import type { Timeframe } from '../types/trading';
import { isIntradayTimeframe, timeframeToSeconds } from '../data/marketData';

export interface TimezoneItem {
  id: string; // IANA timezone ID, e.g. 'UTC', 'America/New_York'
  label: string; // e.g. 'New York', 'London', 'Tokyo'
  region: string; // e.g. 'Americas', 'Europe', 'Asia & Pacific'
  popular?: boolean;
}

export const TIMEZONES: TimezoneItem[] = [
  // UTC / Universal
  { id: 'UTC', label: 'UTC (Coordinated Universal Time)', region: 'Universal', popular: true },

  // Americas
  { id: 'America/New_York', label: 'New York (EST/EDT)', region: 'Americas', popular: true },
  { id: 'America/Chicago', label: 'Chicago, Dallas, Houston (CST/CDT)', region: 'Americas', popular: true },
  { id: 'America/Denver', label: 'Denver, Salt Lake City (MST/MDT)', region: 'Americas' },
  { id: 'America/Phoenix', label: 'Phoenix (MST, no DST)', region: 'Americas' },
  { id: 'America/Los_Angeles', label: 'Los Angeles, San Francisco (PST/PDT)', region: 'Americas', popular: true },
  { id: 'America/Vancouver', label: 'Vancouver (PST/PDT)', region: 'Americas' },
  { id: 'America/Toronto', label: 'Toronto, Montreal (EST/EDT)', region: 'Americas' },
  { id: 'America/Anchorage', label: 'Anchorage, Alaska (AKST/AKDT)', region: 'Americas' },
  { id: 'Pacific/Honolulu', label: 'Honolulu, Hawaii (HST)', region: 'Americas' },
  { id: 'America/Mexico_City', label: 'Mexico City (CST)', region: 'Americas' },
  { id: 'America/Bogota', label: 'Bogota, Lima, Quito (COT/PET)', region: 'Americas' },
  { id: 'America/Caracas', label: 'Caracas (VET)', region: 'Americas' },
  { id: 'America/Santiago', label: 'Santiago (CLT/CLST)', region: 'Americas' },
  { id: 'America/Sao_Paulo', label: 'São Paulo, Rio de Janeiro (BRT)', region: 'Americas', popular: true },
  { id: 'America/Buenos_Aires', label: 'Buenos Aires (ART)', region: 'Americas' },

  // Europe
  { id: 'Europe/London', label: 'London, Dublin, Lisbon (GMT/BST)', region: 'Europe', popular: true },
  { id: 'Europe/Paris', label: 'Paris, Brussels, Madrid (CET/CEST)', region: 'Europe', popular: true },
  { id: 'Europe/Berlin', label: 'Frankfurt, Berlin, Zurich, Amsterdam (CET/CEST)', region: 'Europe', popular: true },
  { id: 'Europe/Rome', label: 'Rome, Milan (CET/CEST)', region: 'Europe' },
  { id: 'Europe/Warsaw', label: 'Warsaw, Prague, Vienna (CET/CEST)', region: 'Europe' },
  { id: 'Europe/Athens', label: 'Athens, Bucharest, Helsinki (EET/EEST)', region: 'Europe' },
  { id: 'Europe/Moscow', label: 'Moscow, St. Petersburg (MSK)', region: 'Europe', popular: true },
  { id: 'Europe/Istanbul', label: 'Istanbul (TRT)', region: 'Europe' },

  // Middle East & Africa
  { id: 'Asia/Dubai', label: 'Dubai, Abu Dhabi, Muscat (GST)', region: 'Middle East & Africa', popular: true },
  { id: 'Asia/Riyadh', label: 'Riyadh, Doha, Kuwait City (AST)', region: 'Middle East & Africa' },
  { id: 'Asia/Jerusalem', label: 'Jerusalem, Tel Aviv (IST)', region: 'Middle East & Africa' },
  { id: 'Asia/Tehran', label: 'Tehran (IRST)', region: 'Middle East & Africa' },
  { id: 'Africa/Cairo', label: 'Cairo (EET)', region: 'Middle East & Africa' },
  { id: 'Africa/Johannesburg', label: 'Johannesburg, Cape Town (SAST)', region: 'Middle East & Africa' },

  // Asia & Pacific
  { id: 'Asia/Karachi', label: 'Karachi, Tashkent (PKT)', region: 'Asia & Pacific' },
  { id: 'Asia/Kolkata', label: 'Mumbai, New Delhi, Kolkata (IST)', region: 'Asia & Pacific', popular: true },
  { id: 'Asia/Kathmandu', label: 'Kathmandu (NPT)', region: 'Asia & Pacific' },
  { id: 'Asia/Dhaka', label: 'Dhaka, Almaty (BST)', region: 'Asia & Pacific' },
  { id: 'Asia/Bangkok', label: 'Bangkok, Jakarta, Hanoi (ICT)', region: 'Asia & Pacific', popular: true },
  { id: 'Asia/Singapore', label: 'Singapore (SGT)', region: 'Asia & Pacific', popular: true },
  { id: 'Asia/Hong_Kong', label: 'Hong Kong (HKT)', region: 'Asia & Pacific', popular: true },
  { id: 'Asia/Shanghai', label: 'Shanghai, Beijing, Taipei (CST)', region: 'Asia & Pacific', popular: true },
  { id: 'Asia/Tokyo', label: 'Tokyo (JST)', region: 'Asia & Pacific', popular: true },
  { id: 'Asia/Seoul', label: 'Seoul (KST)', region: 'Asia & Pacific', popular: true },
  { id: 'Australia/Perth', label: 'Perth (AWST)', region: 'Asia & Pacific' },
  { id: 'Australia/Adelaide', label: 'Adelaide (ACST/ACDT)', region: 'Asia & Pacific' },
  { id: 'Australia/Sydney', label: 'Sydney, Melbourne, Canberra (AEST/AEDT)', region: 'Asia & Pacific', popular: true },
  { id: 'Australia/Brisbane', label: 'Brisbane (AEST, no DST)', region: 'Asia & Pacific' },
  { id: 'Pacific/Auckland', label: 'Auckland, Wellington (NZST/NZDT)', region: 'Asia & Pacific', popular: true },
];

export const TIMEZONE_STORAGE_KEY = 'pinebench.timezone.v1';

export function loadSavedTimezone(): string {
  try {
    const raw = window.localStorage.getItem(TIMEZONE_STORAGE_KEY);
    if (raw && typeof raw === 'string') {
      const match = TIMEZONES.find((t) => t.id === raw);
      if (match) return match.id;
      // Validate with Intl
      new Intl.DateTimeFormat('en-US', { timeZone: raw });
      return raw;
    }
    return 'UTC';
  } catch {
    return 'UTC';
  }
}

export function saveTimezone(timezoneId: string): void {
  try {
    window.localStorage.setItem(TIMEZONE_STORAGE_KEY, timezoneId);
  } catch {
    // ignore storage quota errors
  }
}

// Caches Intl.DateTimeFormat instances to avoid recreating them every frame
const formatterCache = new Map<string, Intl.DateTimeFormat>();

function getFormatter(timeZone: string, mode: 'clock' | 'time_short' | 'date_parts'): Intl.DateTimeFormat {
  const key = `${timeZone}:${mode}`;
  let f = formatterCache.get(key);
  if (!f) {
    try {
      if (mode === 'clock') {
        f = new Intl.DateTimeFormat('en-GB', {
          timeZone,
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: false,
        });
      } else if (mode === 'time_short') {
        f = new Intl.DateTimeFormat('en-GB', {
          timeZone,
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        });
      } else {
        f = new Intl.DateTimeFormat('en-US', {
          timeZone,
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: false,
        });
      }
    } catch {
      // Fallback to UTC if timezone string is invalid in browser
      f = getFormatter('UTC', mode);
    }
    formatterCache.set(key, f);
  }
  return f;
}

export function formatTimezoneClock(date: Date = new Date(), timezone: string = 'UTC'): string {
  try {
    const f = getFormatter(timezone, 'clock');
    return f.format(date);
  } catch {
    return date.toISOString().slice(11, 19);
  }
}

export function formatTimezoneShort(date: Date = new Date(), timezone: string = 'UTC'): string {
  try {
    const f = getFormatter(timezone, 'time_short');
    return f.format(date);
  } catch {
    return date.toISOString().slice(11, 16);
  }
}

export function getTimezoneOffsetLabel(timezone: string = 'UTC', date: Date = new Date()): string {
  if (timezone === 'UTC') return 'UTC';
  try {
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      timeZoneName: 'shortOffset',
    });
    const parts = formatter.formatToParts(date);
    const tzPart = parts.find((p) => p.type === 'timeZoneName');
    if (tzPart && tzPart.value) {
      const offset = tzPart.value.replace('GMT', 'UTC');
      return offset === 'UTC+0' || offset === 'UTC-0' ? 'UTC' : offset;
    }
  } catch {
    // fallback
  }
  return 'UTC';
}

export function formatBarDateInTz(
  timestampSec: number,
  interval: Timeframe,
  timezone: string = 'UTC'
): string {
  if (!Number.isFinite(timestampSec)) return '';
  const d = new Date(timestampSec * 1000);
  try {
    const f = getFormatter(timezone, 'date_parts');
    const partsMap: Record<string, string> = {};
    for (const p of f.formatToParts(d)) {
      if (p.type !== 'literal') {
        partsMap[p.type] = p.value;
      }
    }
    const y = partsMap.year ?? String(d.getUTCFullYear());
    const m = partsMap.month ?? String(d.getUTCMonth() + 1).padStart(2, '0');
    const day = partsMap.day ?? String(d.getUTCDate()).padStart(2, '0');
    let h = partsMap.hour ?? String(d.getUTCHours()).padStart(2, '0');
    if (h === '24') h = '00';
    const min = partsMap.minute ?? String(d.getUTCMinutes()).padStart(2, '0');

    if (isIntradayTimeframe(interval)) {
      return `${m}-${day} ${h}:${min}`;
    }
    return `${y}-${m}-${day}`;
  } catch {
    // Safe UTC fallback
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, '0');
    const day = String(d.getUTCDate()).padStart(2, '0');
    if (isIntradayTimeframe(interval)) {
      const h = String(d.getUTCHours()).padStart(2, '0');
      const min = String(d.getUTCMinutes()).padStart(2, '0');
      return `${m}-${day} ${h}:${min}`;
    }
    return `${y}-${m}-${day}`;
  }
}

export function formatFullDateTimeInTz(
  timestampSec: number,
  timezone: string = 'UTC'
): string {
  if (!Number.isFinite(timestampSec)) return '';
  const d = new Date(timestampSec * 1000);
  try {
    const f = getFormatter(timezone, 'date_parts');
    const partsMap: Record<string, string> = {};
    for (const p of f.formatToParts(d)) {
      if (p.type !== 'literal') {
        partsMap[p.type] = p.value;
      }
    }
    const y = partsMap.year ?? String(d.getUTCFullYear());
    const m = partsMap.month ?? String(d.getUTCMonth() + 1).padStart(2, '0');
    const day = partsMap.day ?? String(d.getUTCDate()).padStart(2, '0');
    let h = partsMap.hour ?? String(d.getUTCHours()).padStart(2, '0');
    if (h === '24') h = '00';
    const min = partsMap.minute ?? String(d.getUTCMinutes()).padStart(2, '0');
    return `${y}-${m}-${day} ${h}:${min}`;
  } catch {
    return d.toISOString().slice(0, 16).replace('T', ' ');
  }
}
