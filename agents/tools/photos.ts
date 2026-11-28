/**
 * Google Photos Tool
 * 
 * Access and search Google Photos library.
 * Requires Google OAuth with Photos Library scope.
 */

import { defineTool } from '@kernova/framework';
import { checkPermission } from '../../lib/permissions';
import { getValidGoogleToken, loadGoogleTokens } from '../../lib/google';

export default defineTool({
  name: 'photos',
  description: `Google Photos access — list, search, view photos and albums. Requires Google to be connected with Photos scope.`,
  parameters: {
    action: {
      type: 'string',
      description: 'Action: "list", "search", "albums", "album", "get", "memories"',
      required: true,
    },
    query: {
      type: 'string',
      description: 'Search query (people, places, things, dates)',
      required: false,
    },
    albumId: {
      type: 'string',
      description: 'Album ID for getting album contents',
      required: false,
    },
    mediaItemId: {
      type: 'string',
      description: 'Media item ID for getting specific photo',
      required: false,
    },
    dateFilter: {
      type: 'string',
      description: 'Date filter: "today", "yesterday", "this week", "this month", "YYYY-MM-DD"',
      required: false,
    },
    category: {
      type: 'string',
      description: 'Content category: "LANDSCAPES", "RECEIPTS", "CITYSCAPES", "LANDMARKS", "SELFIES", "PEOPLE", "PETS", "WEDDINGS", "BIRTHDAYS", "TRAVEL", "SPORT", "FOOD", "PERFORMANCES", "WHITEBOARDS", "SCREENSHOTS", "UTILITY"',
      required: false,
    },
    maxResults: {
      type: 'number',
      description: 'Max results to return (default: 20)',
      required: false,
    },
  },
  execute: async ({ action, query, albumId, mediaItemId, dateFilter, category, maxResults }, ctx) => {
    ctx.log(`📷 Photos: ${action} ${query || albumId || ''}`);

    // Permission check
    // Since 31 March 2025 the Photos Library API only returns photos an app created itself, so
    // it can't read the user's library (Google's Picker API, which needs the user to pick photos in
    // a Google window, is the replacement). Kept so the code is ready if that flow is added.
    if (action) {
      return {
        available: false,
        error: "Google Photos doesn't let apps read your photo library any more (Google changed this on 31 March 2025). You can browse them at photos.google.com.",
      };
    }
    const permission = await checkPermission('photos', String(action), ctx);
    if (!permission.allowed) return permission;

    // Load tokens
    const tokens = await loadGoogleTokens();
    if (!tokens) {
      return { error: 'Google not connected. Ask user to connect in Settings → Integrations.', action_needed: 'connect_google' };
    }

    const accessToken = await getValidGoogleToken(tokens);
    if (!accessToken) {
      return { error: 'Google token expired. User needs to reconnect.' };
    }

    const headers = { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' };
    const limit = (maxResults as number) || 20;

    // Parse date filter
    const parseDateFilter = (filter: string) => {
      const now = new Date();
      const filters: any = { dateFilter: { ranges: [] } };
      
      switch (filter.toLowerCase()) {
        case 'today':
          filters.dateFilter.dates = [{
            year: now.getFullYear(),
            month: now.getMonth() + 1,
            day: now.getDate(),
          }];
          break;
        case 'yesterday':
          const yesterday = new Date(now);
          yesterday.setDate(yesterday.getDate() - 1);
          filters.dateFilter.dates = [{
            year: yesterday.getFullYear(),
            month: yesterday.getMonth() + 1,
            day: yesterday.getDate(),
          }];
          break;
        case 'this week':
          const weekStart = new Date(now);
          weekStart.setDate(weekStart.getDate() - 7);
          filters.dateFilter.ranges = [{
            startDate: { year: weekStart.getFullYear(), month: weekStart.getMonth() + 1, day: weekStart.getDate() },
            endDate: { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() },
          }];
          break;
        case 'this month':
          filters.dateFilter.ranges = [{
            startDate: { year: now.getFullYear(), month: now.getMonth() + 1, day: 1 },
            endDate: { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() },
          }];
          break;
        default:
          // Try parsing as date
          const date = new Date(filter);
          if (!isNaN(date.getTime())) {
            filters.dateFilter.dates = [{
              year: date.getFullYear(),
              month: date.getMonth() + 1,
              day: date.getDate(),
            }];
          }
      }
      
      return filters;
    };

    // Parse photo for response
    const parsePhoto = (item: any) => ({
      id: item.id,
      filename: item.filename,
      mimeType: item.mimeType,
      description: item.description,
      creationTime: item.mediaMetadata?.creationTime,
      width: item.mediaMetadata?.width,
      height: item.mediaMetadata?.height,
      baseUrl: item.baseUrl,
      productUrl: item.productUrl,
      // Thumbnail URL (append =w200-h200 for smaller)
      thumbnail: `${item.baseUrl}=w200-h200`,
      // Photo details
      camera: item.mediaMetadata?.photo?.cameraMake 
        ? `${item.mediaMetadata.photo.cameraMake} ${item.mediaMetadata.photo.cameraModel || ''}`
        : null,
      location: item.mediaMetadata?.photo?.latitude
        ? { lat: item.mediaMetadata.photo.latitude, lng: item.mediaMetadata.photo.longitude }
        : null,
    });

    switch (action) {
      case 'list': {
        const body: any = { pageSize: limit };
        
        if (dateFilter) {
          Object.assign(body, { filters: parseDateFilter(dateFilter as string) });
        }
        
        if (category) {
          body.filters = body.filters || {};
          body.filters.contentFilter = { includedContentCategories: [(category as string).toUpperCase()] };
        }

        const res = await fetch('https://photoslibrary.googleapis.com/v1/mediaItems:search', {
          method: 'POST',
          headers,
          body: JSON.stringify(body),
        });
        if (!res.ok) return { error: `Photos API error: ${res.status}` };
        const data = await res.json() as any;

        return {
          photos: (data.mediaItems || []).map(parsePhoto),
          count: data.mediaItems?.length || 0,
          nextPageToken: data.nextPageToken,
        };
      }

      case 'search': {
        if (!query) return { error: 'query is required for search action' };

        // Note: Google Photos API doesn't have text search directly
        // We can search by content categories, dates, or use face/place detection
        // For now, use content filter if query matches a category
        const categories = ['LANDSCAPES', 'RECEIPTS', 'CITYSCAPES', 'LANDMARKS', 'SELFIES', 'PEOPLE', 'PETS', 'WEDDINGS', 'BIRTHDAYS', 'TRAVEL', 'SPORT', 'FOOD', 'PERFORMANCES', 'WHITEBOARDS', 'SCREENSHOTS', 'UTILITY'];
        const matchedCategory = categories.find(c => c.toLowerCase().includes((query as string).toLowerCase()));

        const body: any = { pageSize: limit };
        if (matchedCategory) {
          body.filters = { contentFilter: { includedContentCategories: [matchedCategory] } };
        }

        const res = await fetch('https://photoslibrary.googleapis.com/v1/mediaItems:search', {
          method: 'POST',
          headers,
          body: JSON.stringify(body),
        });
        if (!res.ok) return { error: `Photos search failed: ${res.status}` };
        const data = await res.json() as any;

        return {
          photos: (data.mediaItems || []).map(parsePhoto),
          query,
          matchedCategory: matchedCategory || null,
          count: data.mediaItems?.length || 0,
          note: matchedCategory 
            ? `Found photos in "${matchedCategory}" category`
            : 'Google Photos API has limited text search. Try category names: landscapes, selfies, people, pets, travel, food, receipts, etc.',
        };
      }

      case 'albums': {
        const res = await fetch(`https://photoslibrary.googleapis.com/v1/albums?pageSize=${limit}`, { headers });
        if (!res.ok) return { error: `Failed to get albums: ${res.status}` };
        const data = await res.json() as any;

        return {
          albums: (data.albums || []).map((album: any) => ({
            id: album.id,
            title: album.title,
            itemCount: album.mediaItemsCount,
            coverPhoto: album.coverPhotoBaseUrl ? `${album.coverPhotoBaseUrl}=w200-h200` : null,
            productUrl: album.productUrl,
          })),
          count: data.albums?.length || 0,
        };
      }

      case 'album': {
        if (!albumId) return { error: 'albumId is required for album action' };

        // Get album info
        const albumRes = await fetch(`https://photoslibrary.googleapis.com/v1/albums/${albumId}`, { headers });
        if (!albumRes.ok) return { error: `Album not found: ${albumRes.status}` };
        const album = await albumRes.json() as any;

        // Get album contents
        const contentsRes = await fetch('https://photoslibrary.googleapis.com/v1/mediaItems:search', {
          method: 'POST',
          headers,
          body: JSON.stringify({ albumId, pageSize: limit }),
        });
        const contents = contentsRes.ok ? await contentsRes.json() as any : { mediaItems: [] };

        return {
          album: {
            id: album.id,
            title: album.title,
            itemCount: album.mediaItemsCount,
            productUrl: album.productUrl,
          },
          photos: (contents.mediaItems || []).map(parsePhoto),
          count: contents.mediaItems?.length || 0,
        };
      }

      case 'get': {
        if (!mediaItemId) return { error: 'mediaItemId is required for get action' };

        const res = await fetch(`https://photoslibrary.googleapis.com/v1/mediaItems/${mediaItemId}`, { headers });
        if (!res.ok) return { error: `Photo not found: ${res.status}` };
        const item = await res.json() as any;

        return parsePhoto(item);
      }

      case 'memories': {
        // Get photos from "this day" in previous years
        const now = new Date();
        const month = now.getMonth() + 1;
        const day = now.getDate();

        // Search for this day across years
        const dates: any[] = [];
        for (let year = now.getFullYear() - 1; year >= now.getFullYear() - 10; year--) {
          dates.push({ year, month, day });
        }

        const res = await fetch('https://photoslibrary.googleapis.com/v1/mediaItems:search', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            pageSize: limit,
            filters: { dateFilter: { dates } },
          }),
        });
        if (!res.ok) return { error: `Failed to get memories: ${res.status}` };
        const data = await res.json() as any;

        // Group by year
        const photosByYear: Record<number, any[]> = {};
        (data.mediaItems || []).forEach((item: any) => {
          const year = new Date(item.mediaMetadata?.creationTime).getFullYear();
          if (!photosByYear[year]) photosByYear[year] = [];
          photosByYear[year].push(parsePhoto(item));
        });

        return {
          memories: photosByYear,
          date: `${month}/${day}`,
          yearsWithPhotos: Object.keys(photosByYear).map(Number).sort((a, b) => b - a),
          totalPhotos: data.mediaItems?.length || 0,
          message: data.mediaItems?.length 
            ? `📸 Found ${data.mediaItems.length} memories from this day in previous years!`
            : 'No memories found for this day.',
        };
      }

      default:
        return { error: `Unknown action: "${action}". Available: list, search, albums, album, get, memories` };
    }
  },
});
