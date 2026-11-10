import type { SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement> & { size?: number };

function Stroke({ size = 20, children, ...rest }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...rest}>
      {children}
    </svg>
  );
}

const STAR = "12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2";

export const StarFilled = ({ size = 16 }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <polygon points={STAR} />
  </svg>
);
export const StarOutline = (p: IconProps) => <Stroke {...p}><polygon points={STAR} /></Stroke>;
export const Info = (p: IconProps) => <Stroke {...p}><circle cx="12" cy="12" r="10" /><path d="M12 16v-4" /><path d="M12 8h.01" /></Stroke>;
export const ChevronDown = (p: IconProps) => <Stroke {...p}><path d="m6 9 6 6 6-6" /></Stroke>;
export const ArrowLeft = (p: IconProps) => <Stroke {...p}><path d="m12 19-7-7 7-7" /><path d="M19 12H5" /></Stroke>;
export const Share = (p: IconProps) => <Stroke {...p}><circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" /><line x1="8.59" x2="15.42" y1="13.51" y2="17.49" /><line x1="15.41" x2="8.59" y1="6.51" y2="10.49" /></Stroke>;
export const External = (p: IconProps) => <Stroke {...p}><path d="M15 3h6v6" /><path d="M10 14 21 3" /><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" /></Stroke>;
export const Copy = (p: IconProps) => <Stroke {...p}><rect width="14" height="14" x="8" y="8" rx="2" ry="2" /><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" /></Stroke>;
export const Check = (p: IconProps) => <Stroke strokeWidth={2.5} {...p}><path d="M20 6 9 17l-5-5" /></Stroke>;
export const Book = (p: IconProps) => <Stroke {...p}><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" /><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" /></Stroke>;
export const Trend = (p: IconProps) => <Stroke {...p}><polyline points="22 7 13.5 15.5 8.5 10.5 2 17" /><polyline points="16 7 22 7 22 13" /></Stroke>;
export const Package = (p: IconProps) => <Stroke {...p}><path d="m7.5 4.27 9 5.15" /><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" /><path d="m3.3 7 8.7 5 8.7-5" /><path d="M12 22V12" /></Stroke>;
export const Grid = (p: IconProps) => <Stroke {...p}><rect width="7" height="7" x="3" y="3" rx="1" /><rect width="7" height="7" x="14" y="3" rx="1" /><rect width="7" height="7" x="14" y="14" rx="1" /><rect width="7" height="7" x="3" y="14" rx="1" /></Stroke>;
export const Search = (p: IconProps) => <Stroke {...p}><circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" /></Stroke>;
