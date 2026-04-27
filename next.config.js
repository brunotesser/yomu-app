/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  serverExternalPackages: ['kuromoji', 'tesseract.js'],
  turbopack: {
    root: __dirname,
  },
};

module.exports = nextConfig;
