"use client";
import { useEffect, useRef, useState } from "react";
import { Icon } from "./brand.js";

export async function api(path, options = {}) {
  const res = await fetch(path, {
    method: options.method || "GET",
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    body: options.body ? JSON.stringify(options.body) : undefined,
    credentials: "same-origin",
  });
  let data = {};
  try { data = await res.json(); } catch { /* non-JSON */ }
  return { status: res.status, ...data };
}

export function useCountUp(target, duration = 1500) {
  const [value, setValue] = useState(0);
  const raf = useRef(null);
  useEffect(() => {
    const start = performance.now();
    const from = 0;
    const tick = (now) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setValue(Math.round(from + (target - from) * eased));
      if (t < 1) raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [target, duration]);
  return value;
}

/** Animated Health Score ring (1.5s sweep + count-up). */
export function ScoreRing({ score = 0, size = 168, label }) {
  const shown = useCountUp(score);
  const r = (size - 22) / 2;
  const c = 2 * Math.PI * r;
  const [offset, setOffset] = useState(c);
  useEffect(() => {
    const id = requestAnimationFrame(() => setOffset(c * (1 - Math.min(100, Math.max(0, score)) / 100)));
    return () => cancelAnimationFrame(id);
  }, [score, c]);
  return (
    <div style={{ position: "relative", width: size, height: size, flex: "none" }} role="img" aria-label={`Health Score ${score} of 100`}>
      <svg width={size} height={size} style={{ transform: "rotate(-90deg)" }}>
        <defs>
          <linearGradient id="ring-grad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#a3e635" />
            <stop offset="55%" stopColor="#10b981" />
            <stop offset="100%" stopColor="#0b6b5c" />
          </linearGradient>
        </defs>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(11,107,92,.14)" strokeWidth="13" />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="url(#ring-grad)" strokeWidth="13"
          strokeLinecap="round" strokeDasharray={c} strokeDashoffset={offset}
          style={{ transition: "stroke-dashoffset 1.5s cubic-bezier(.22,1,.36,1)", filter: "drop-shadow(0 6px 14px rgba(16,185,129,.45))" }} />
      </svg>
      <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
        <span className="num" style={{ fontSize: size * 0.34, fontWeight: 800, lineHeight: 1 }}>{shown}</span>
        <span className="small muted" style={{ fontWeight: 700 }}>{label || "Health Score"}</span>
      </div>
    </div>
  );
}

export function PhotoBanner({ src, alt, title, subtitle, height = 190, children }) {
  return (
    <div className="photo-card" style={{ minHeight: height, height }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={alt} loading="lazy" />
      <div className="shade" />
      <div className="caption" style={{ left: 18, right: 18, bottom: 16 }}>
        {title && <div className="num" style={{ fontSize: 20, fontWeight: 800 }}>{title}</div>}
        {subtitle && <div style={{ fontSize: 13.5, opacity: 0.92, marginTop: 3, lineHeight: 1.45 }}>{subtitle}</div>}
        {children}
      </div>
    </div>
  );
}

export function SectionTitle({ children, action }) {
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", margin: "22px 4px 12px" }}>
      <h2 style={{ fontSize: 18.5 }}>{children}</h2>
      {action}
    </div>
  );
}

export function ProgressBar({ value, color }) {
  return (
    <div className="progress-track">
      <div className="progress-fill" style={{ width: `${Math.min(100, Math.max(0, value))}%`, background: color }} />
    </div>
  );
}

export function StatTile({ icon, grad, label, value, sub, onClick }) {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag className="glass tile" onClick={onClick} style={{ textAlign: "left", width: "100%" }}>
      <div className="icon-tile" style={{ background: grad, width: 40, height: 40, borderRadius: 13 }}>
        <Icon name={icon} size={20} />
      </div>
      <div className="num" style={{ fontSize: 22, fontWeight: 800, marginTop: 11 }}>{value}</div>
      <div className="small muted" style={{ fontWeight: 700 }}>{label}{sub ? ` · ${sub}` : ""}</div>
    </Tag>
  );
}
