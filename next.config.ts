import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Kernova Cloud then runs Next.js's own server.js (kernova start, CLI 1.5.0 or later), and the
  // image keeps only the files the app uses from next, without the SWC compilers. The rewrites
  // below are saved at build time: KERNOVA_URL there, else localhost:4555, where kernova start
  // runs the agents.
  output: 'standalone',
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
