/** @type {(phase: string) => import('next').NextConfig} */
const nextConfig = (phase) => ({
  output: "standalone",
  distDir: phase === "phase-development-server" ? ".next-dev" : ".next",
  reactStrictMode: true,
  poweredByHeader: false,
  // Small build box: fewer parallel workers keeps memory inside the limit.
  experimental: { workerThreads: false, cpus: 1 },
  // Wallet adapter packages ship browser-oriented builds; let Next compile them
  // for the client instead of treating them as pre-bundled externals.
  transpilePackages: ["@solana/wallet-adapter-base", "@solana/wallet-adapter-react", "@solana/wallet-adapter-react-ui"],
});

export default nextConfig;
