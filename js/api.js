/* ==========================================================================
   Tripfare — free public APIs (no keys required), all called with fetch()
   - Photon (Komoot):  place search + reverse geocoding   https://photon.komoot.io
   - OSRM:             driving routes                     https://project-osrm.org
   - Open-Meteo:       daily weather forecasts            https://open-meteo.com
   ========================================================================== */
'use strict';

const Api = {
  /** Search places by text. Returns [{label, name, sub, lat, lon}] */
  async geocode(query, limit = 5, signal) {
    const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(query)}&limit=${limit + 4}&lang=en`;
    const res = await fetch(url, { signal });
    if (!res.ok) throw new Error('Place search is unavailable right now. Please try again.');
    const data = await res.json();
    return data.features.map((f) => {
      const p = f.properties;
      const [lon, lat] = f.geometry.coordinates;
      const name = p.name || p.city || p.street || p.county || 'Unnamed place';
      const sub = [p.city !== name ? p.city : null, p.state, p.country].filter(Boolean).join(', ');
      return { name, sub, label: sub ? `${name}, ${sub}` : name, lat, lon };
    }).filter((p, i, all) => all.findIndex((q) => q.label === p.label) === i)   // drop duplicates
      .slice(0, limit);
  },

  /** Coordinates -> short place name ("Paducah, Kentucky") */
  async reverse(lat, lon) {
    try {
      const res = await fetch(`https://photon.komoot.io/reverse?lat=${lat}&lon=${lon}&limit=1&lang=en`);
      if (!res.ok) return null;
      const p = (await res.json()).features[0]?.properties;
      if (!p) return null;
      // Prefer a town; fall back to "near <county>" rather than a road name
      const isPlace = ['city', 'town', 'village', 'hamlet'].includes(p.osm_value);
      const town = p.city || p.town || p.village || (isPlace ? p.name : null);
      const county = p.county && !/county|parish|borough/i.test(p.county) ? `${p.county} County` : p.county;
      const label = town || (county ? `Near ${county}` : null);
      return label ? [label, p.state].filter(Boolean).join(', ') : null;
    } catch { return null; }
  },

  /** Driving route through [{lat, lon}, ...]. Returns OSRM route (distance m, duration s, geometry, legs). */
  async route(points) {
    const coords = points.map((p) => `${p.lon},${p.lat}`).join(';');
    const res = await fetch(`https://router.project-osrm.org/route/v1/driving/${coords}?overview=full&geometries=geojson`);
    if (!res.ok) throw new Error('The routing service is busy. Please try again in a moment.');
    const data = await res.json();
    if (data.code !== 'Ok' || !data.routes?.length) {
      throw new Error("We couldn't find a drivable route between those places. (Oceans are hard to drive across!)");
    }
    return data.routes[0];
  },

  /** Daily forecast for several locations over a date range. Returns one result per location. */
  async weather(locations, startDate, endDate, units) {
    const params = new URLSearchParams({
      latitude: locations.map((l) => l.lat.toFixed(3)).join(','),
      longitude: locations.map((l) => l.lon.toFixed(3)).join(','),
      daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',
      temperature_unit: units === 'metric' ? 'celsius' : 'fahrenheit',
      timezone: 'auto',
      start_date: startDate,
      end_date: endDate,
    });
    const res = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`);
    if (!res.ok) throw new Error('Weather is unavailable right now.');
    const data = await res.json();
    return Array.isArray(data) ? data : [data];
  },
};

/** WMO weather codes -> label + Lucide icon + whether it deserves a warning */
function describeWeather(code) {
  if (code === 0) return { label: 'Clear sky', icon: 'sun' };
  if (code <= 2) return { label: 'Partly cloudy', icon: 'cloud-sun' };
  if (code === 3) return { label: 'Overcast', icon: 'cloud' };
  if (code <= 48) return { label: 'Fog', icon: 'cloud-fog', warn: true };
  if (code <= 57) return { label: 'Drizzle', icon: 'cloud-drizzle' };
  if (code <= 67) return { label: 'Rain', icon: 'cloud-rain', warn: true };
  if (code <= 77) return { label: 'Snow', icon: 'snowflake', warn: true };
  if (code <= 82) return { label: 'Rain showers', icon: 'cloud-rain' };
  if (code <= 86) return { label: 'Snow showers', icon: 'cloud-snow', warn: true };
  return { label: 'Thunderstorms', icon: 'cloud-lightning', warn: true };
}
