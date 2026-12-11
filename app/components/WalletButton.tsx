"use client";

import dynamic from "next/dynamic";

const WalletMultiButton = dynamic(
  async () => (await import("@solana/wallet-adapter-react-ui")).WalletMultiButton,
  {
    ssr: false,
    loading: () => <div className="h-10 w-[148px] animate-pulse rounded-xl bg-ink-800" />,
  },
);

export function WalletButton() {
  return <WalletMultiButton />;
}
