interface BrandMarkProps {
  size?: number;
}

/**
 * A four-point star crossing a quiet orbit. The star is the single piece of
 * ornament that appears on every surface, so the brand never needs a heavy logo block.
 */
export function BrandMark({ size = 26 }: BrandMarkProps) {
  return (
    <svg
      className="brand-mark"
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M16 3.2c.7 6.4 3.9 10.2 11.4 12.8C19.9 18.6 16.7 22.4 16 28.8c-.7-6.4-3.9-10.2-11.4-12.8C12.1 13.4 15.3 9.6 16 3.2Z"
        fill="var(--gold)"
      />
      <ellipse
        cx="16"
        cy="16"
        rx="13.2"
        ry="6.7"
        transform="rotate(-28 16 16)"
        stroke="var(--porcelain-deep)"
        strokeWidth="1.1"
        strokeLinecap="round"
        pathLength="1"
        className="brand-mark__orbit"
      />
      <circle cx="25.3" cy="8.1" r="1.25" fill="var(--porcelain)" />
    </svg>
  );
}
