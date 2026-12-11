import type { NextConfig } from 'next';

const config: NextConfig = {
  async rewrites() {
    return {
      fallback: [{ source: '/jlpt/:asset*', destination: '/api/v1/jlpt/:asset*' }],
    };
  },
};

export default config;
