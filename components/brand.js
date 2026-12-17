// VitalHive brand: rounded hexagon hive cell + lime ECG pulse on teal tile.
export function Logo({ size = 44, light = false }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 11 }}>
      <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" style={{ flex: "none", filter: "drop-shadow(0 10px 20px rgba(11,107,92,.35))" }}>
        <defs>
          <linearGradient id="vh-tile" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#14c38e" />
            <stop offset="60%" stopColor="#0b6b5c" />
            <stop offset="100%" stopColor="#064e43" />
          </linearGradient>
        </defs>
        <rect x="2" y="2" width="60" height="60" rx="18" fill="url(#vh-tile)" />
        <path d="M32 13 L47 21.5 V38.5 L32 47 L17 38.5 V21.5 Z" fill="none" stroke="rgba(255,255,255,.92)" strokeWidth="3.4" strokeLinejoin="round" />
        <polyline points="21,31 27,31 30,24 34.5,37 37,31 43,31" fill="none" stroke="#a3e635" strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span style={{ fontFamily: "'Sora',sans-serif", fontWeight: 800, fontSize: size * 0.52, letterSpacing: "-0.03em", color: light ? "#fff" : "#0a2e28" }}>
        Vital<span style={{ color: light ? "#a3e635" : "#0b6b5c" }}>Hive</span>
      </span>
    </span>
  );
}

const PATHS = {
  home: "M4 11.5 12 4l8 7.5V20a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 20Z M9.5 21v-6h5v6",
  activity: "M3 12h4l2.5-6 4 12L16 12h5",
  sparkle: "M12 3l1.9 5.6L19.5 10l-5.6 1.9L12 17.5l-1.9-5.6L4.5 10l5.6-1.4Z M19 16.5l.8 2.2 2.2.8-2.2.8L19 22.5l-.8-2.2-2.2-.8 2.2-.8Z",
  food: "M5 3v7a2 2 0 0 0 2 2h0a2 2 0 0 0 2-2V3 M7 3v18 M17 3c-1.8 1.6-2.6 4-2.6 6.4 0 2 .9 3.1 2.6 3.1V21",
  user: "M12 12a4.2 4.2 0 1 0 0-8.4A4.2 4.2 0 0 0 12 12Z M4.5 20.5c1.4-3.4 4.2-5 7.5-5s6.1 1.6 7.5 5",
  bell: "M6 16v-5a6 6 0 1 1 12 0v5l1.5 3h-15Z M10 21a2.2 2.2 0 0 0 4 0",
  steps: "M7 4.5c1.7 0 2.8 1.9 2.8 4.2S8.6 13 7 13 4.2 11.2 4.2 8.7 5.3 4.5 7 4.5Z M16.5 10c1.7 0 2.8 1.9 2.8 4.2s-1.2 4.3-2.8 4.3-2.8-1.8-2.8-4.3 1.1-4.2 2.8-4.2Z M6 16.5c1.2 0 2 1 2 2.3S7.2 21 6 21s-2-.9-2-2.2 1-2.3 2-2.3Z M15.5 21.5c1.1 0 1.9-.9 1.9-2s-.8-2-1.9-2-1.9.9-1.9 2 .8 2 1.9 2Z",
  water: "M12 3.5c3.2 4.2 6 7.6 6 11a6 6 0 1 1-12 0c0-3.4 2.8-6.8 6-11Z",
  moon: "M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5Z",
  flame: "M12 3c.6 3.4-1 5-2.4 6.6C8.3 11.1 7.5 12.4 7.5 14a4.6 4.6 0 0 0 9.2 0c0-1.5-.7-2.7-1.5-3.9-.5 1-1.2 1.7-2.1 2.1C13.6 9.4 13.2 5.8 12 3Z",
  heart: "M12 20.5C6 16.6 3.5 13.4 3.5 10A4.6 4.6 0 0 1 12 7a4.6 4.6 0 0 1 8.5 3c0 3.4-2.5 6.6-8.5 10.5Z",
  dumbbell: "M6.5 6.5v11M3.5 9v6M17.5 6.5v11M20.5 9v6M6.5 12h11",
  chart: "M4 20V10M10 20V4M16 20v-8M21 20H3",
  users: "M9 11.5a3.8 3.8 0 1 0 0-7.6 3.8 3.8 0 0 0 0 7.6Z M2.8 20c1.2-3 3.5-4.5 6.2-4.5s5 1.5 6.2 4.5 M16 4.6a3.8 3.8 0 0 1 0 6.8M18.6 15.9c1.4.7 2.4 2 3 4.1",
  shield: "M12 3l7 2.6v5.6c0 4.8-3 8-7 9.8-4-1.8-7-5-7-9.8V5.6Z M9 12l2.2 2.2L15.5 10",
  pill: "M10.5 3.5a5 5 0 0 1 7 7L10.5 17.5a5 5 0 0 1-7-7Z M7 7l7 7",
  search: "M11 5a6 6 0 1 0 0 12 6 6 0 0 0 0-12Z M15.5 15.5 20.5 20.5",
  play: "M8 5.5v13l11-6.5Z",
  pause: "M8 5v14M16 5v14",
  check: "M4.5 12.5 9.5 17.5 19.5 6.5",
  chevron: "M9 5l7 7-7 7",
  back: "M15 5l-7 7 7 7",
  send: "M4 12 20 4l-4.5 16-3.2-6.8Z M12.3 13.2 20 4",
  camera: "M4 8h3l2-2.5h6L17 8h3a1.5 1.5 0 0 1 1.5 1.5V19A1.5 1.5 0 0 1 20 20.5H4A1.5 1.5 0 0 1 2.5 19V9.5A1.5 1.5 0 0 1 4 8Z M12 16.5a3.8 3.8 0 1 0 0-7.6 3.8 3.8 0 0 0 0 7.6Z",
  mic: "M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3Z M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21",
  trophy: "M7 4h10v5a5 5 0 0 1-10 0Z M7 5.5H4a3 3 0 0 0 3.2 4.5M17 5.5h3a3 3 0 0 1-3.2 4.5M12 14v3.5M8.5 20.5h7M12 17.5c-1.8 0-3 1.2-3 3h6c0-1.8-1.2-3-3-3Z",
  target: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z M12 16.5a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9Z M12 12h.01",
  leaf: "M5 19C5 11 10.5 5 20 4c.5 9.5-5 15-13 15M5 19c2-5 5.5-8.5 10-11",
  sun: "M12 16.5a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9Z M12 2.5v2.4M12 19.1v2.4M2.5 12h2.4M19.1 12h2.4M5 5l1.7 1.7M17.3 17.3 19 19M19 5l-1.7 1.7M6.7 17.3 5 19",
  scale: "M5 4h14a1.5 1.5 0 0 1 1.5 1.5v13A1.5 1.5 0 0 1 19 20H5A1.5 1.5 0 0 1 3.5 18.5v-13A1.5 1.5 0 0 1 5 4Z M9 8.5a3 3 0 0 1 6 0M12 8.5l1.8-1.8",
  phone: "M8 2.5h8A1.5 1.5 0 0 1 17.5 4v16A1.5 1.5 0 0 1 16 21.5H8A1.5 1.5 0 0 1 6.5 20V4A1.5 1.5 0 0 1 8 2.5Z M11 18.8h2",
  logout: "M9 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h3M16 16l4-4-4-4M20 12H9.5",
  plus: "M12 5v14M5 12h14",
  trash: "M4 7h16M9.5 7V4h5v3M6.5 7l1 13h9l1-13M10 11v6M14 11v6",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z M12 7v5l3.5 2",
  route: "M6 19a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z M18 10a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z M6 14v-1.5A2.5 2.5 0 0 1 8.5 10h7A2.5 2.5 0 0 0 18 7.5",
};

export function Icon({ name, size = 22, strokeWidth = 1.9 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flex: "none" }}>
      <path d={PATHS[name] || PATHS.sparkle} />
    </svg>
  );
}

export const PHOTOS = {
  run: "https://images.unsplash.com/photo-1476480862126-209bfaa8edc8?w=900&q=80&auto=format&fit=crop",
  walk: "https://images.unsplash.com/photo-1470071459604-3b5ec3a7fe05?w=900&q=80&auto=format&fit=crop",
  meditate: "https://images.unsplash.com/photo-1506126613408-eca07ce68773?w=900&q=80&auto=format&fit=crop",
  biryani: "https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?w=900&q=80&auto=format&fit=crop",
  foodBowl: "https://images.unsplash.com/photo-1512621776951-a57141f2eefd?w=900&q=80&auto=format&fit=crop",
  sleep: "https://images.unsplash.com/photo-1541781774459-bb2af2f05b55?w=900&q=80&auto=format&fit=crop",
  yoga: "https://images.unsplash.com/photo-1544367567-0f2fcb009e0b?w=900&q=80&auto=format&fit=crop",
  workout: "https://images.unsplash.com/photo-1518611012118-696072aa579a?w=900&q=80&auto=format&fit=crop",
  stretch: "https://images.unsplash.com/photo-1571019613454-1cb2f99b2d8b?w=900&q=80&auto=format&fit=crop",
  gym: "https://images.unsplash.com/photo-1534438327276-14e5300c3a48?w=900&q=80&auto=format&fit=crop",
  salad: "https://images.unsplash.com/photo-1546069901-ba9599a7e63c?w=900&q=80&auto=format&fit=crop",
  chai: "https://images.unsplash.com/photo-1544787219-7f47ccb76574?w=900&q=80&auto=format&fit=crop",
  water: "https://images.unsplash.com/photo-1523362628745-0c100150b504?w=900&q=80&auto=format&fit=crop",
  cycling: "https://images.unsplash.com/photo-1541625602330-2277a4c46182?w=900&q=80&auto=format&fit=crop",
  swim: "https://images.unsplash.com/photo-1530549387789-4c1017266635?w=900&q=80&auto=format&fit=crop",
  forest: "https://images.unsplash.com/photo-1441974231531-c6227db76b6e?w=900&q=80&auto=format&fit=crop",
};
