import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Proxy agent API requests to Kernova backend in development.
  // In production on Kernova Cloud, the gateway handles this routing.
  async rewrites() {
    const kernova_url = process.env.KERNOVA_URL || 'http://localhost:4555';
    return [
      {
        source: '/api/agents/:path*',
        destination: `${kernova_url}/agents/:path*`,
      },
      {
        source: '/api/memory/:path*',
        destination: `${kernova_url}/memory/:path*`,
      },
      {
        source: '/api/threads/:path*',
        destination: `${kernova_url}/threads/:path*`,
      },
      {
        // The mobile app's connection check
        source: '/api/health',
        destination: `${kernova_url}/health`,
      },
      {
        source: '/v1/:path*',
        destination: `${kernova_url}/v1/:path*`,
      },
    ];
  },
};

export default nextConfig;
