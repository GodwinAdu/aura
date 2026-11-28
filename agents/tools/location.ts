/**
 * Location Tool
 * 
 * Get location information — user's location (from settings or IP), timezone, 
 * nearby places, distance calculations, and geocoding.
 */

import { defineTool } from '@kernova/framework';
import { storageGet } from '../../lib/storage';
import { getSettingsChecked } from '../../lib/settings';

interface LocationData {
  latitude: number;
  longitude: number;
  city?: string;
  region?: string;
  country?: string;
  timezone?: string;
  lastUpdated?: string;
}

export default defineTool({
  name: 'location',
  description: `Get location information — user's current location, geocoding (address to coordinates), reverse geocoding, nearby places, distance calculations, and timezone info.`,
  parameters: {
    action: {
      type: 'string',
      description: 'Action: "current", "geocode", "reverse", "nearby", "distance", "timezone"',
      required: true,
    },
    address: {
      type: 'string',
      description: 'Address for geocoding (address to coordinates)',
      required: false,
    },
    latitude: {
      type: 'number',
      description: 'Latitude for reverse geocoding or distance calculation',
      required: false,
    },
    longitude: {
      type: 'number',
      description: 'Longitude for reverse geocoding or distance calculation',
      required: false,
    },
    toLatitude: {
      type: 'number',
      description: 'Destination latitude for distance calculation',
      required: false,
    },
    toLongitude: {
      type: 'number',
      description: 'Destination longitude for distance calculation',
      required: false,
    },
    placeType: {
      type: 'string',
      description: 'Type of nearby places: "restaurant", "cafe", "gym", "hospital", "pharmacy", "bank", "gas_station", "supermarket"',
      required: false,
    },
    radius: {
      type: 'number',
      description: 'Search radius in meters (default: 1000)',
      required: false,
    },
  },
  execute: async ({ action, address, latitude, longitude, toLatitude, toLongitude, placeType, radius }, ctx) => {
    ctx.log(`📍 Location: ${action} ${address || placeType || ''}`);

    // Get settings for user's configured location
    const settings = await getSettingsChecked();
    const userLocation = await storageGet<LocationData>('user-location');

    // Helper: Calculate distance between two points (Haversine formula)
    const calculateDistance = (lat1: number, lon1: number, lat2: number, lon2: number): number => {
      const R = 6371; // Earth's radius in km
      const dLat = (lat2 - lat1) * Math.PI / 180;
      const dLon = (lon2 - lon1) * Math.PI / 180;
      const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
                Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
                Math.sin(dLon / 2) * Math.sin(dLon / 2);
      const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
      return R * c;
    };

    switch (action) {
      case 'current': {
        // Try to get from stored location first
        if (userLocation?.latitude && userLocation?.longitude) {
          return {
            latitude: userLocation.latitude,
            longitude: userLocation.longitude,
            city: userLocation.city,
            region: userLocation.region,
            country: userLocation.country,
            timezone: userLocation.timezone || settings?.timezone,
            source: 'stored',
            lastUpdated: userLocation.lastUpdated,
          };
        }

        // Try IP-based geolocation (free service)
        try {
          const res = await fetch('http://ip-api.com/json/?fields=status,city,regionName,country,lat,lon,timezone');
          if (res.ok) {
            const data = await res.json() as any;
            if (data.status === 'success') {
              return {
                latitude: data.lat,
                longitude: data.lon,
                city: data.city,
                region: data.regionName,
                country: data.country,
                timezone: data.timezone,
                source: 'ip-geolocation',
                note: 'Location based on IP address (approximate). For precise location, update in Settings.',
              };
            }
          }
        } catch {
          // IP geolocation failed
        }

        // Fall back to settings
        if (settings?.timezone) {
          return {
            timezone: settings.timezone,
            source: 'settings',
            note: 'Only timezone available. Set your location in Settings for full location features.',
          };
        }

        return {
          error: 'Location not available',
          note: 'Set your location in Settings → Profile, or enable location sharing.',
        };
      }

      case 'geocode': {
        if (!address) return { error: 'address is required for geocode action' };

        // Use Nominatim (OpenStreetMap) - free, no API key needed
        const res = await fetch(`https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(address as string)}&format=json&limit=1`, {
          headers: { 'User-Agent': 'Aura Personal Assistant' },
        });

        if (!res.ok) return { error: `Geocoding failed: ${res.status}` };
        const results = await res.json() as any[];

        if (results.length === 0) {
          return { error: 'Address not found', query: address };
        }

        const result = results[0];
        return {
          latitude: parseFloat(result.lat),
          longitude: parseFloat(result.lon),
          displayName: result.display_name,
          type: result.type,
          importance: result.importance,
        };
      }

      case 'reverse': {
        const lat = latitude ?? userLocation?.latitude;
        const lon = longitude ?? userLocation?.longitude;

        if (!lat || !lon) return { error: 'latitude and longitude are required for reverse geocoding' };

        const res = await fetch(`https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lon}&format=json`, {
          headers: { 'User-Agent': 'Aura Personal Assistant' },
        });

        if (!res.ok) return { error: `Reverse geocoding failed: ${res.status}` };
        const result = await res.json() as any;

        return {
          address: result.display_name,
          road: result.address?.road,
          neighbourhood: result.address?.neighbourhood || result.address?.suburb,
          city: result.address?.city || result.address?.town || result.address?.village,
          state: result.address?.state,
          country: result.address?.country,
          postcode: result.address?.postcode,
          latitude: lat,
          longitude: lon,
        };
      }

      case 'nearby': {
        const lat = latitude ?? userLocation?.latitude;
        const lon = longitude ?? userLocation?.longitude;

        if (!lat || !lon) return { error: 'Location required. Set your location first or provide coordinates.' };

        const searchRadius = (radius as number) || 1000;
        const type = (placeType as string) || 'restaurant';

        // Overpass API query for nearby places
        const overpassQuery = `
          [out:json][timeout:10];
          (
            node["amenity"="${type}"](around:${searchRadius},${lat},${lon});
            way["amenity"="${type}"](around:${searchRadius},${lat},${lon});
          );
          out center 10;
        `;

        try {
          const res = await fetch('https://overpass-api.de/api/interpreter', {
            method: 'POST',
            body: overpassQuery,
          });

          if (!res.ok) return { error: `Nearby search failed: ${res.status}` };
          const data = await res.json() as any;

          const places = (data.elements || []).map((place: any) => {
            const placeLat = place.lat || place.center?.lat;
            const placeLon = place.lon || place.center?.lon;
            const distance = calculateDistance(lat as number, lon as number, placeLat, placeLon);

            return {
              name: place.tags?.name || 'Unnamed',
              type: place.tags?.amenity,
              cuisine: place.tags?.cuisine,
              phone: place.tags?.phone,
              website: place.tags?.website,
              openingHours: place.tags?.opening_hours,
              latitude: placeLat,
              longitude: placeLon,
              distance: `${distance.toFixed(2)} km`,
            };
          }).filter((p: any) => p.name !== 'Unnamed').slice(0, 10);

          return {
            places,
            count: places.length,
            searchType: type,
            searchRadius: `${searchRadius}m`,
            searchCenter: { latitude: lat, longitude: lon },
          };
        } catch (err) {
          return { error: 'Nearby search failed. Try again later.' };
        }
      }

      case 'distance': {
        const fromLat = (typeof latitude === 'number' ? latitude : undefined) ?? userLocation?.latitude;
        const fromLon = (typeof longitude === 'number' ? longitude : undefined) ?? userLocation?.longitude;

        if (fromLat === undefined || fromLon === undefined) return { error: 'Origin coordinates required (latitude/longitude or set your location)' };
        if (typeof toLatitude !== 'number' || typeof toLongitude !== 'number') return { error: 'Destination coordinates required (toLatitude/toLongitude)' };

        const distanceKm = calculateDistance(fromLat, fromLon, toLatitude, toLongitude);
        const distanceMiles = distanceKm * 0.621371;

        // Estimate travel times (rough estimates)
        const walkingTime = distanceKm / 5; // ~5 km/h walking
        const drivingTime = distanceKm / 50; // ~50 km/h average city driving
        const cyclingTime = distanceKm / 15; // ~15 km/h cycling

        return {
          distance: {
            kilometers: parseFloat(distanceKm.toFixed(2)),
            miles: parseFloat(distanceMiles.toFixed(2)),
          },
          from: { latitude: fromLat, longitude: fromLon },
          to: { latitude: toLatitude, longitude: toLongitude },
          estimatedTime: {
            walking: `${Math.round(walkingTime * 60)} min`,
            cycling: `${Math.round(cyclingTime * 60)} min`,
            driving: `${Math.round(drivingTime * 60)} min`,
          },
          note: 'Straight-line distance. Actual travel may vary based on routes.',
        };
      }

      case 'timezone': {
        const lat = latitude ?? userLocation?.latitude;
        const lon = longitude ?? userLocation?.longitude;

        if (!lat || !lon) {
          // Return from settings if available
          if (settings?.timezone) {
            const now = new Date();
            try {
              const localTime = now.toLocaleString('en-US', { timeZone: settings.timezone });
              return {
                timezone: settings.timezone,
                localTime,
                source: 'settings',
              };
            } catch {
              return { timezone: settings.timezone, source: 'settings' };
            }
          }
          return { error: 'Location or timezone required' };
        }

        // Use a timezone API
        try {
          const res = await fetch(`https://timeapi.io/api/timezone/coordinate?latitude=${lat}&longitude=${lon}`);
          if (res.ok) {
            const data = await res.json() as any;
            return {
              timezone: data.timeZone,
              localTime: data.dateTime,
              utcOffset: data.utcOffset,
              dst: data.dstActive,
              coordinates: { latitude: lat, longitude: lon },
            };
          }
        } catch {
          // API failed
        }

        return { error: 'Could not determine timezone for coordinates' };
      }

      default:
        return { error: `Unknown action: "${action}". Available: current, geocode, reverse, nearby, distance, timezone` };
    }
  },
});
