/** @type {import('next').NextConfig} */
const nextConfig = {
  images: {
    unoptimized: true,
  },
  outputFileTracingExcludes: {
    '*': ['./.pgdata/**'],
  },
  experimental: {
    proxyClientMaxBodySize: '50mb',
  },
  serverExternalPackages: ['pdfkit', 'tesseract.js', '@napi-rs/canvas', 'pdfjs-dist'],
  async headers() {
    return [
      {
        source: '/:file(favicon.*|icon-.*|apple-touch-icon\\.png|manifest\\.webmanifest|placeholder.*)',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=86400, stale-while-revalidate=604800' },
        ],
      },
      {
        source: '/assets/brand/:path*',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=86400, stale-while-revalidate=604800' },
        ],
      },
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ],
      },
    ]
  },
}

export default nextConfig
