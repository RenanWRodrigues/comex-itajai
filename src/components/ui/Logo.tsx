import Image from 'next/image';

/** Ylumora AI logo (transparent PNG, 545×110). Height drives the size; width follows the aspect ratio. */
export function Logo({ height = 40 }: { height?: number }) {
  return (
    <Image
      src="/brand/logo-ylumora-ai.png"
      alt="Ylumora AI"
      width={545}
      height={110}
      priority
      style={{ height, width: 'auto' }}
    />
  );
}
