/** @type {import('next').NextConfig} */
const dynamicOrigins = [process.env.NEXTAUTH_URL, process.env.WEB_URL]
  .flatMap((raw) => (raw ? raw.split(',') : []))
  .map((item) => item.trim())
  .filter(Boolean)
  .map((value) => {
    try {
      return new URL(value).host;
    } catch {
      return value.replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
    }
  })
  .filter(Boolean);

const nextConfig = {
  compress: true,
  poweredByHeader: false,
  experimental: {
    serverActions: {
      allowedOrigins: Array.from(
        new Set(['localhost:3000', '127.0.0.1:3000', ...dynamicOrigins]),
      ),
    },
  },
};
export default nextConfig;
