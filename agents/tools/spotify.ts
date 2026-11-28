/**
 * Spotify Tool
 * 
 * Music control and discovery — play, pause, search, playlists, recommendations.
 * Requires Spotify OAuth token.
 */

import { defineTool } from '@kernova/framework';
import { checkPermission } from '../../lib/permissions';
import { storageGet, storageSet } from '../../lib/storage';

interface SpotifyTokens {
  access_token: string;
  refresh_token?: string;
  expiry_date?: number;
  token_type?: string;
}

async function loadSpotifyTokens(): Promise<SpotifyTokens | null> {
  return storageGet<SpotifyTokens>('spotify-tokens');
}

async function getValidSpotifyToken(tokens: SpotifyTokens): Promise<string | null> {
  if (tokens.expiry_date && Date.now() < tokens.expiry_date - 60_000) return tokens.access_token;
  if (!tokens.refresh_token) return null;

  try {
    const clientId = process.env.SPOTIFY_CLIENT_ID;
    const clientSecret = process.env.SPOTIFY_CLIENT_SECRET;
    if (!clientId || !clientSecret) return null;

    const res = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}`,
      },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: tokens.refresh_token,
      }),
    });
    if (!res.ok) return null;

    const data = await res.json() as any;
    const refreshed: SpotifyTokens = {
      ...tokens,
      access_token: data.access_token,
      expiry_date: Date.now() + data.expires_in * 1000,
      ...(data.refresh_token && { refresh_token: data.refresh_token }),
    };
    await storageSet('spotify-tokens', refreshed);
    return refreshed.access_token;
  } catch {
    return null;
  }
}

export default defineTool({
  name: 'spotify',
  description: `Spotify music control — play, pause, skip, search, playlists, recommendations, currently playing, and queue management. Requires Spotify to be connected.`,
  parameters: {
    action: {
      type: 'string',
      description: 'Action: "play", "pause", "next", "previous", "seek", "volume", "shuffle", "repeat", "nowPlaying", "queue", "addToQueue", "search", "playlists", "playlist", "recommendations", "recentlyPlayed", "topTracks", "topArtists", "devices", "transfer"',
      required: true,
    },
    query: {
      type: 'string',
      description: 'Search query or playlist name',
      required: false,
    },
    uri: {
      type: 'string',
      description: 'Spotify URI (track, album, playlist, artist) — e.g., spotify:track:xxx',
      required: false,
    },
    playlistId: {
      type: 'string',
      description: 'Playlist ID for playlist operations',
      required: false,
    },
    deviceId: {
      type: 'string',
      description: 'Device ID for playback control',
      required: false,
    },
    position: {
      type: 'number',
      description: 'Position in milliseconds for seek action',
      required: false,
    },
    volumePercent: {
      type: 'number',
      description: 'Volume level (0-100)',
      required: false,
    },
    shuffleState: {
      type: 'boolean',
      description: 'Shuffle state (true/false)',
      required: false,
    },
    repeatState: {
      type: 'string',
      description: 'Repeat state: "track", "context", "off"',
      required: false,
    },
    searchType: {
      type: 'string',
      description: 'Search type: "track", "album", "artist", "playlist", "all" (default: "track")',
      required: false,
    },
    seedTracks: {
      type: 'string',
      description: 'Comma-separated track IDs for recommendations',
      required: false,
    },
    seedArtists: {
      type: 'string',
      description: 'Comma-separated artist IDs for recommendations',
      required: false,
    },
    seedGenres: {
      type: 'string',
      description: 'Comma-separated genres for recommendations (e.g., "pop,rock,jazz")',
      required: false,
    },
    mood: {
      type: 'string',
      description: 'Mood for recommendations: "happy", "sad", "energetic", "calm", "focus", "party", "workout", "sleep"',
      required: false,
    },
    maxResults: {
      type: 'number',
      description: 'Max results to return (default: 10)',
      required: false,
    },
  },
  execute: async ({ action, query, uri, playlistId, deviceId, position, volumePercent, shuffleState, repeatState, searchType, seedTracks, seedArtists, seedGenres, mood, maxResults }, ctx) => {
    ctx.log(`🎵 Spotify: ${action} ${query || uri || ''}`);

    // Permission check
    const permission = await checkPermission('spotify', String(action), ctx);
    if (!permission.allowed) return permission;

    // Load tokens
    const tokens = await loadSpotifyTokens();
    if (!tokens) {
      return { error: 'Spotify not connected. Ask user to connect in Settings → Integrations.', action_needed: 'connect_spotify' };
    }

    const accessToken = await getValidSpotifyToken(tokens);
    if (!accessToken) {
      return { error: 'Spotify token expired. User needs to reconnect.' };
    }

    const headers = { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' };
    const limit = (maxResults as number) || 10;

    // Mood to audio features mapping
    const moodFeatures: Record<string, any> = {
      happy: { target_valence: 0.8, target_energy: 0.7, target_danceability: 0.7 },
      sad: { target_valence: 0.2, target_energy: 0.3, target_acousticness: 0.6 },
      energetic: { target_energy: 0.9, target_tempo: 140, target_danceability: 0.8 },
      calm: { target_energy: 0.3, target_acousticness: 0.7, target_instrumentalness: 0.5 },
      focus: { target_energy: 0.5, target_instrumentalness: 0.7, target_speechiness: 0.1 },
      party: { target_danceability: 0.9, target_energy: 0.8, target_valence: 0.8 },
      workout: { target_energy: 0.9, target_tempo: 150, target_danceability: 0.7 },
      sleep: { target_energy: 0.1, target_acousticness: 0.8, target_instrumentalness: 0.8, target_tempo: 60 },
    };

    // Helper to parse track
    const parseTrack = (t: any) => ({
      id: t.id,
      name: t.name,
      artist: t.artists?.map((a: any) => a.name).join(', '),
      album: t.album?.name,
      duration: Math.round(t.duration_ms / 1000),
      uri: t.uri,
      url: t.external_urls?.spotify,
      albumArt: t.album?.images?.[0]?.url,
    });

    switch (action) {
      case 'play': {
        const body: any = {};
        if (uri) {
          // Check if it's a track, album, or playlist
          if ((uri as string).includes(':track:')) {
            body.uris = [uri];
          } else {
            body.context_uri = uri;
          }
        }

        const url = deviceId
          ? `https://api.spotify.com/v1/me/player/play?device_id=${deviceId}`
          : 'https://api.spotify.com/v1/me/player/play';

        const res = await fetch(url, {
          method: 'PUT',
          headers,
          body: Object.keys(body).length ? JSON.stringify(body) : undefined,
        });

        if (res.status === 204) {
          ctx.log('▶️ Playback started');
          return { success: true, action: 'playing', message: '▶️ Playing' };
        }
        if (res.status === 404) {
          return { error: 'No active device found. Open Spotify on a device first.' };
        }
        return { error: `Playback failed: ${res.status}` };
      }

      case 'pause': {
        const res = await fetch('https://api.spotify.com/v1/me/player/pause', { method: 'PUT', headers });
        if (res.status === 204) return { success: true, action: 'paused', message: '⏸️ Paused' };
        return { error: `Pause failed: ${res.status}` };
      }

      case 'next': {
        const res = await fetch('https://api.spotify.com/v1/me/player/next', { method: 'POST', headers });
        if (res.status === 204) return { success: true, action: 'skipped', message: '⏭️ Skipped to next track' };
        return { error: `Skip failed: ${res.status}` };
      }

      case 'previous': {
        const res = await fetch('https://api.spotify.com/v1/me/player/previous', { method: 'POST', headers });
        if (res.status === 204) return { success: true, action: 'previous', message: '⏮️ Previous track' };
        return { error: `Previous failed: ${res.status}` };
      }

      case 'seek': {
        if (position === undefined) return { error: 'position (in milliseconds) is required for seek action' };
        const res = await fetch(`https://api.spotify.com/v1/me/player/seek?position_ms=${position}`, { method: 'PUT', headers });
        if (res.status === 204) return { success: true, position, message: `⏩ Seeked to ${Math.round((position as number) / 1000)}s` };
        return { error: `Seek failed: ${res.status}` };
      }

      case 'volume': {
        if (volumePercent === undefined) return { error: 'volumePercent (0-100) is required for volume action' };
        const res = await fetch(`https://api.spotify.com/v1/me/player/volume?volume_percent=${volumePercent}`, { method: 'PUT', headers });
        if (res.status === 204) return { success: true, volume: volumePercent, message: `🔊 Volume set to ${volumePercent}%` };
        return { error: `Volume change failed: ${res.status}` };
      }

      case 'shuffle': {
        const state = shuffleState !== undefined ? shuffleState : true;
        const res = await fetch(`https://api.spotify.com/v1/me/player/shuffle?state=${state}`, { method: 'PUT', headers });
        if (res.status === 204) return { success: true, shuffle: state, message: state ? '🔀 Shuffle on' : '🔀 Shuffle off' };
        return { error: `Shuffle toggle failed: ${res.status}` };
      }

      case 'repeat': {
        const state = (repeatState as string) || 'context';
        const res = await fetch(`https://api.spotify.com/v1/me/player/repeat?state=${state}`, { method: 'PUT', headers });
        if (res.status === 204) return { success: true, repeat: state, message: `🔁 Repeat: ${state}` };
        return { error: `Repeat toggle failed: ${res.status}` };
      }

      case 'nowPlaying': {
        const res = await fetch('https://api.spotify.com/v1/me/player/currently-playing', { headers });
        if (res.status === 204) return { playing: false, message: 'Nothing playing right now.' };
        if (!res.ok) return { error: `Failed to get now playing: ${res.status}` };
        const data = await res.json() as any;

        if (!data.item) return { playing: false, message: 'Nothing playing right now.' };

        return {
          playing: data.is_playing,
          track: parseTrack(data.item),
          progress: Math.round(data.progress_ms / 1000),
          device: data.device?.name,
          shuffleState: data.shuffle_state,
          repeatState: data.repeat_state,
        };
      }

      case 'queue': {
        const res = await fetch('https://api.spotify.com/v1/me/player/queue', { headers });
        if (!res.ok) return { error: `Failed to get queue: ${res.status}` };
        const data = await res.json() as any;

        return {
          currentlyPlaying: data.currently_playing ? parseTrack(data.currently_playing) : null,
          queue: (data.queue || []).slice(0, limit).map(parseTrack),
          queueLength: data.queue?.length || 0,
        };
      }

      case 'addToQueue': {
        if (!uri) return { error: 'uri (track URI) is required for addToQueue action' };
        const res = await fetch(`https://api.spotify.com/v1/me/player/queue?uri=${encodeURIComponent(uri as string)}`, { method: 'POST', headers });
        if (res.status === 204) return { success: true, added: uri, message: '✅ Added to queue' };
        return { error: `Add to queue failed: ${res.status}` };
      }

      case 'search': {
        if (!query) return { error: 'query is required for search action' };
        const type = (searchType as string) || 'track';
        const types = type === 'all' ? 'track,album,artist,playlist' : type;

        const res = await fetch(`https://api.spotify.com/v1/search?q=${encodeURIComponent(query as string)}&type=${types}&limit=${limit}`, { headers });
        if (!res.ok) return { error: `Search failed: ${res.status}` };
        const data = await res.json() as any;

        const results: any = { query };
        if (data.tracks?.items) results.tracks = data.tracks.items.map(parseTrack);
        if (data.albums?.items) results.albums = data.albums.items.map((a: any) => ({
          id: a.id, name: a.name, artist: a.artists?.map((x: any) => x.name).join(', '),
          releaseDate: a.release_date, totalTracks: a.total_tracks, uri: a.uri, url: a.external_urls?.spotify,
        }));
        if (data.artists?.items) results.artists = data.artists.items.map((a: any) => ({
          id: a.id, name: a.name, genres: a.genres?.slice(0, 3), followers: a.followers?.total, uri: a.uri, url: a.external_urls?.spotify,
        }));
        if (data.playlists?.items) results.playlists = data.playlists.items.map((p: any) => ({
          id: p.id, name: p.name, owner: p.owner?.display_name, tracks: p.tracks?.total, uri: p.uri, url: p.external_urls?.spotify,
        }));

        return results;
      }

      case 'playlists': {
        const res = await fetch(`https://api.spotify.com/v1/me/playlists?limit=${limit}`, { headers });
        if (!res.ok) return { error: `Failed to get playlists: ${res.status}` };
        const data = await res.json() as any;

        return {
          playlists: (data.items || []).map((p: any) => ({
            id: p.id,
            name: p.name,
            owner: p.owner?.display_name,
            tracks: p.tracks?.total,
            public: p.public,
            uri: p.uri,
            url: p.external_urls?.spotify,
          })),
          count: data.items?.length || 0,
        };
      }

      case 'playlist': {
        if (!playlistId) return { error: 'playlistId is required for playlist action' };
        const res = await fetch(`https://api.spotify.com/v1/playlists/${playlistId}?fields=id,name,description,owner,tracks(total,items(track(id,name,artists,album,duration_ms,uri,external_urls)))`, { headers });
        if (!res.ok) return { error: `Failed to get playlist: ${res.status}` };
        const data = await res.json() as any;

        return {
          id: data.id,
          name: data.name,
          description: data.description,
          owner: data.owner?.display_name,
          totalTracks: data.tracks?.total,
          tracks: (data.tracks?.items || []).slice(0, limit).map((i: any) => parseTrack(i.track)).filter(Boolean),
        };
      }

      case 'recommendations': {
        const params = new URLSearchParams({ limit: String(limit) });

        // Add seeds
        if (seedTracks) params.set('seed_tracks', (seedTracks as string).split(',').slice(0, 2).join(','));
        if (seedArtists) params.set('seed_artists', (seedArtists as string).split(',').slice(0, 2).join(','));
        if (seedGenres) params.set('seed_genres', (seedGenres as string).split(',').slice(0, 2).join(','));

        // Add mood features
        if (mood && moodFeatures[(mood as string).toLowerCase()]) {
          const features = moodFeatures[(mood as string).toLowerCase()];
          Object.entries(features).forEach(([k, v]) => params.set(k, String(v)));
        }

        // Need at least one seed
        if (!seedTracks && !seedArtists && !seedGenres) {
          // Use user's top track as seed
          const topRes = await fetch('https://api.spotify.com/v1/me/top/tracks?limit=1', { headers });
          if (topRes.ok) {
            const topData = await topRes.json() as any;
            if (topData.items?.[0]) {
              params.set('seed_tracks', topData.items[0].id);
            }
          }
        }

        const res = await fetch(`https://api.spotify.com/v1/recommendations?${params}`, { headers });
        if (!res.ok) return { error: `Recommendations failed: ${res.status}` };
        const data = await res.json() as any;

        return {
          recommendations: (data.tracks || []).map(parseTrack),
          mood: mood || null,
          count: data.tracks?.length || 0,
          message: mood ? `🎵 ${data.tracks?.length} ${mood} tracks` : `🎵 ${data.tracks?.length} recommended tracks`,
        };
      }

      case 'recentlyPlayed': {
        const res = await fetch(`https://api.spotify.com/v1/me/player/recently-played?limit=${limit}`, { headers });
        if (!res.ok) return { error: `Failed to get recently played: ${res.status}` };
        const data = await res.json() as any;

        return {
          tracks: (data.items || []).map((i: any) => ({
            ...parseTrack(i.track),
            playedAt: i.played_at,
          })),
          count: data.items?.length || 0,
        };
      }

      case 'topTracks': {
        const res = await fetch(`https://api.spotify.com/v1/me/top/tracks?limit=${limit}&time_range=medium_term`, { headers });
        if (!res.ok) return { error: `Failed to get top tracks: ${res.status}` };
        const data = await res.json() as any;

        return {
          topTracks: (data.items || []).map(parseTrack),
          count: data.items?.length || 0,
          timeRange: 'Last 6 months',
        };
      }

      case 'topArtists': {
        const res = await fetch(`https://api.spotify.com/v1/me/top/artists?limit=${limit}&time_range=medium_term`, { headers });
        if (!res.ok) return { error: `Failed to get top artists: ${res.status}` };
        const data = await res.json() as any;

        return {
          topArtists: (data.items || []).map((a: any) => ({
            id: a.id, name: a.name, genres: a.genres?.slice(0, 3), followers: a.followers?.total, uri: a.uri,
          })),
          count: data.items?.length || 0,
          timeRange: 'Last 6 months',
        };
      }

      case 'devices': {
        const res = await fetch('https://api.spotify.com/v1/me/player/devices', { headers });
        if (!res.ok) return { error: `Failed to get devices: ${res.status}` };
        const data = await res.json() as any;

        return {
          devices: (data.devices || []).map((d: any) => ({
            id: d.id,
            name: d.name,
            type: d.type,
            isActive: d.is_active,
            volume: d.volume_percent,
          })),
          count: data.devices?.length || 0,
        };
      }

      case 'transfer': {
        if (!deviceId) return { error: 'deviceId is required for transfer action' };
        const res = await fetch('https://api.spotify.com/v1/me/player', {
          method: 'PUT',
          headers,
          body: JSON.stringify({ device_ids: [deviceId], play: true }),
        });
        if (res.status === 204) return { success: true, deviceId, message: '📱 Playback transferred' };
        return { error: `Transfer failed: ${res.status}` };
      }

      default:
        return { error: `Unknown action: "${action}". Available: play, pause, next, previous, seek, volume, shuffle, repeat, nowPlaying, queue, addToQueue, search, playlists, playlist, recommendations, recentlyPlayed, topTracks, topArtists, devices, transfer` };
    }
  },
});
