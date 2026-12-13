const paths = {
  engine: "M3 10h3l3-4h6l2 3h3v9h-3l-2 2H8l-2-3H3zM1 10v7m2-3H1M11 6V3m-3 0h6m6 8h3v5h-3",
  mileage: "M4.2 19a9 9 0 1 1 15.6 0zM12 14l4-4M7.5 11l.7.7M12 8v1",
  fuel: "M4 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M2 21h14M4 10h10m0 3h2a2 2 0 0 1 2 2v2a2 2 0 0 0 4 0v-6l-4-4m4 4h-2a2 2 0 0 1-2-2V7",
  bolt: "m13 2-9 12h7l-1 8 10-12h-7l1-8z",
  battery: "M3 7h16v10H3zM21 10v4M7 10v4m4-4v4m4-4v4",
  plug: "M8 3v5m8-5v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4",
  gear: "M5 5v14M12 5v14m7-14v7H5M3 5a2 2 0 1 0 4 0 2 2 0 0 0-4 0zm7 0a2 2 0 1 0 4 0 2 2 0 0 0-4 0zm7 0a2 2 0 1 0 4 0 2 2 0 0 0-4 0zM3 19a2 2 0 1 0 4 0 2 2 0 0 0-4 0zm7 0a2 2 0 1 0 4 0 2 2 0 0 0-4 0z",
  drive: "M12 4v16M5 7h14M5 17h14M3 4h3v6H3zm15 0h3v6h-3zM3 14h3v6H3zm15 0h3v6h-3z",
  year: "M4 6h16v15H4zM8 3v5m8-5v5M4 10h16M8 15h3m2 0h3",
  location: "M19 10c0 5-7 10-7 10S5 15 5 10a7 7 0 0 1 14 0zM12 7a3 3 0 1 0 0 6 3 3 0 0 0 0-6z",
  check: "m5 12 4 4L19 6",
  left: "m15 5-7 7 7 7",
  right: "m9 5 7 7-7 7",
  expand: "M9 3H3v6m12-6h6v6M3 15v6h6m12-6v6h-6",
  plus: "M12 5v14M5 12h14",
  minus: "M5 12h14",
  close: "m6 6 12 12M18 6 6 18",
} as const;

export type VehicleIconName = keyof typeof paths;

export function VehicleIcon({ name }: { name: VehicleIconName }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    <path d={paths[name]} />
  </svg>;
}
