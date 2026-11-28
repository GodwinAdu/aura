/**
 * YouTube Music Tool
 * 
 * Alternative music streaming via YouTube Music API.
 * Uses youtube-dl/yt-dlp for metadata. For playback, integrates with YouTube.
 */

import { defineTool } from '@kernova/framework';
import { checkPermission } from '../../lib/permissions';
import { getValidGoogleToken, loadGoogleTokens } from '../../lib/google';

export default defineTool({
  name: 'youtube-music',
  description: `YouTube Music integration — search music, get playlists, liked songs. Requires Google to be connected with YouTube scope.`,
  parameters: {
    action: {
      type: 'string',
      description: 'Action: "search", "playlists", "playlist", "likedSongs", "channel"',
      required: true,
    },
    query: {
      type: 'string',
      description: 'Search query for music',
      required: false,
    },
    playlistId: {
      type: 'string',
      description: 'Playlist ID for getting playlist details',
      required: false,
    },
    maxResults: {
      type: 'number',
      description: 'Max results to return (default: 10)',
      required: false,
    },
  },
  execute: async ({ action, query, playlistId, maxResults }, ctx) => {
    ctx.log(`🎵 YouTube Music: ${action} ${query || playlistId || ''}`);

    // Permission check
    const permission = await checkPermission('youtube', String(action), ctx);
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

    const headers = { Authorization: `Bearer ${accessToken}` };
    const limit = (maxResults as number) || 10;

    switch (action) {
      case 'search': {
        if (!query) return { error: 'query is required for search action' };

        const url = `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&videoCategoryId=10&q=${encodeURIComponent(query as string)}&maxResults=${limit}&key=${process.env.GOOGLE_API_KEY || ''}`;
        
        const res = await fetch(url, { headers });
        if (!res.ok) return { error: `YouTube API error: ${res.status}` };
        const data = await res.json() as any;

        return {
          results: (data.items || []).map((item: any) => ({
            videoId: item.id?.videoId,
            title: item.snippet?.title,
            channel: item.snippet?.channelTitle,
            description: item.snippet?.description?.slice(0, 150),
            thumbnail: item.snippet?.thumbnails?.default?.url,
            publishedAt: item.snippet?.publishedAt,
            url: `https://www.youtube.com/watch?v=${item.id?.videoId}`,
            musicUrl: `https://music.youtube.com/watch?v=${item.id?.videoId}`,
          })),
          query,
          count: data.items?.length || 0,
        };
      }

      case 'playlists': {
        const url = `https://www.googleapis.com/youtube/v3/playlists?part=snippet,contentDetails&mine=true&maxResults=${limit}`;
        
        const res = await fetch(url, { headers });
        if (!res.ok) return { error: `YouTube API error: ${res.status}` };
        const data = await res.json() as any;

        return {
          playlists: (data.items || []).map((item: any) => ({
            id: item.id,
            title: item.snippet?.title,
            description: item.snippet?.description?.slice(0, 150),
            itemCount: item.contentDetails?.itemCount,
            thumbnail: item.snippet?.thumbnails?.default?.url,
            url: `https://www.youtube.com/playlist?list=${item.id}`,
            musicUrl: `https://music.youtube.com/playlist?list=${item.id}`,
          })),
          count: data.items?.length || 0,
        };
      }

      case 'playlist': {
        if (!playlistId) return { error: 'playlistId is required for playlist action' };

        const url = `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet&playlistId=${playlistId}&maxResults=${limit}`;
        
        const res = await fetch(url, { headers });
        if (!res.ok) return { error: `Failed to get playlist: ${res.status}` };
        const data = await res.json() as any;

        return {
          playlistId,
          items: (data.items || []).map((item: any) => ({
            videoId: item.snippet?.resourceId?.videoId,
            title: item.snippet?.title,
            channel: item.snippet?.videoOwnerChannelTitle,
            position: item.snippet?.position,
            thumbnail: item.snippet?.thumbnails?.default?.url,
            url: `https://www.youtube.com/watch?v=${item.snippet?.resourceId?.videoId}`,
          })),
          count: data.items?.length || 0,
          totalResults: data.pageInfo?.totalResults,
        };
      }

      case 'likedSongs': {
        // Liked videos playlist ID is special: "LL"
        const url = `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet&playlistId=LL&maxResults=${limit}`;
        
        const res = await fetch(url, { headers });
        if (!res.ok) {
          if (res.status === 404) {
            return { likedSongs: [], count: 0, note: 'No liked videos found or playlist is private.' };
          }
          return { error: `Failed to get liked songs: ${res.status}` };
        }
        const data = await res.json() as any;

        return {
          likedSongs: (data.items || []).map((item: any) => ({
            videoId: item.snippet?.resourceId?.videoId,
            title: item.snippet?.title,
            channel: item.snippet?.videoOwnerChannelTitle,
            thumbnail: item.snippet?.thumbnails?.default?.url,
            url: `https://music.youtube.com/watch?v=${item.snippet?.resourceId?.videoId}`,
          })),
          count: data.items?.length || 0,
          totalResults: data.pageInfo?.totalResults,
        };
      }

      case 'channel': {
        const url = `https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics&mine=true`;
        
        const res = await fetch(url, { headers });
        if (!res.ok) return { error: `Failed to get channel: ${res.status}` };
        const data = await res.json() as any;

        if (!data.items?.length) {
          return { error: 'No YouTube channel found for this account.' };
        }

        const channel = data.items[0];
        return {
          id: channel.id,
          title: channel.snippet?.title,
          description: channel.snippet?.description?.slice(0, 200),
          thumbnail: channel.snippet?.thumbnails?.default?.url,
          subscriberCount: channel.statistics?.subscriberCount,
          videoCount: channel.statistics?.videoCount,
          viewCount: channel.statistics?.viewCount,
          url: `https://www.youtube.com/channel/${channel.id}`,
        };
      }

      default:
        return { error: `Unknown action: "${action}". Available: search, playlists, playlist, likedSongs, channel` };
    }
  },
});
