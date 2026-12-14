// Stroke icons, drawn in currentColor. Always decorative: label the button
// that holds the icon, not the icon.
const paths = {
  // Same eye as the logo: almond lid, solid iris, highlight cut out of the iris.
  eye: (
    <>
      <mask id="icon-eye-glint">
        <rect width="24" height="24" fill="#fff" />
        <circle cx="13.3" cy="10.7" r="1.1" fill="#000" />
      </mask>
      <path d="M1.2 12C4.4 7.6 8 5.6 12 5.6s7.6 2 10.8 6.4C19.6 16.4 16 18.4 12 18.4S4.4 16.4 1.2 12Z" />
      <circle cx="12" cy="12" r="3.7" fill="currentColor" stroke="none" mask="url(#icon-eye-glint)" />
    </>
  ),
  bookmark: <path d="M6 3h12v18l-6-4-6 4z" />,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  plus: <path d="M12 5v14M5 12h14" />,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  heart: (
    <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8z" />
  ),
  list: <path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" />,
  share: <path d="M4 12v8h16v-8M12 3v13M7 8l5-5 5 5" />,
  expand: <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />,
  chevronLeft: <path d="M15 18l-6-6 6-6" />,
  star: <path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" />,
  pin: (
    <>
      <path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z" />
      <circle cx="12" cy="9.5" r="2.5" />
    </>
  ),
} as const;

export type IconName = keyof typeof paths;

interface IconProps {
  name: IconName;
  size?: number;
  strokeWidth?: number;
}

export default function Icon({ name, size = 20, strokeWidth = 2 }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {paths[name]}
    </svg>
  );
}
