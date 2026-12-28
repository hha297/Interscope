/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  transpilePackages: ['@interscope/shared-types', '@interscope/transit-3d'],
};

export default nextConfig;
