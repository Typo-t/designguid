import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { contrastRatio } from '../lib/brandStore';

export interface ContrastColorPickerProps {
  label: string;
  value: string;
  againstColor: string;
  againstLabel: string;
  onChange: (hex: string) => void;
  id?: string;
}

// ============================================================================
// Pure TypeScript Color Conversion Utilities (zero external dependencies)
// ============================================================================

export function hexToRgb(hex: string): [number, number, number] {
  if (typeof hex !== 'string') return [24, 24, 27];
  const clean = hex.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    return [
      parseInt(clean[0] + clean[0], 16),
      parseInt(clean[1] + clean[1], 16),
      parseInt(clean[2] + clean[2], 16),
    ];
  }
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  }
  return [24, 24, 27];
}

export function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  const toHex = (n: number) => clamp(n).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export function rgbToHsv(r255: number, g255: number, b255: number): { h: number; s: number; v: number } {
  const r = r255 / 255;
  const g = g255 / 255;
  const b = b255 / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;

  let h = 0;
  if (d !== 0) {
    if (max === r) {
      h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
    } else if (max === g) {
      h = ((b - r) / d + 2) * 60;
    } else {
      h = ((r - g) / d + 4) * 60;
    }
  }
  const s = max === 0 ? 0 : d / max;
  const v = max;
  return { h: (h + 360) % 360, s, v };
}

export function hsvToRgb(h: number, s: number, v: number): [number, number, number] {
  const hue = ((h % 360) + 360) % 360;
  const sat = Math.max(0, Math.min(1, s));
  const val = Math.max(0, Math.min(1, v));

  const c = val * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = val - c;

  let r1 = 0;
  let g1 = 0;
  let b1 = 0;
  if (hue < 60) {
    [r1, g1, b1] = [c, x, 0];
  } else if (hue < 120) {
    [r1, g1, b1] = [x, c, 0];
  } else if (hue < 180) {
    [r1, g1, b1] = [0, c, x];
  } else if (hue < 240) {
    [r1, g1, b1] = [0, x, c];
  } else if (hue < 300) {
    [r1, g1, b1] = [x, 0, c];
  } else {
    [r1, g1, b1] = [c, 0, x];
  }

  return [
    Math.round((r1 + m) * 255),
    Math.round((g1 + m) * 255),
    Math.round((b1 + m) * 255),
  ];
}

export function hsvToHex(h: number, s: number, v: number): string {
  const [r, g, b] = hsvToRgb(h, s, v);
  return rgbToHex(r, g, b);
}

// ============================================================================
// Exact WCAG Contrast Boundary Curve Solver
// ============================================================================

interface CurveResult {
  /** SVG path `d` for the boundary line in 0..100 coordinates */
  pathD: string;
  /** SVG path `d` for the closed passing-zone polygon in 0..100 coordinates */
  zonePathD: string;
  /** Which vertical side passes: 'dark' (bottom), 'light' (top), or 'none' */
  passSide: 'dark' | 'light' | 'none';
  /** Suggested anchor point for the passing-zone badge (0..100) */
  badgeAnchor: { x: number; y: number } | null;
}

const CURVE_STEPS = 40;
const BINARY_SEARCH_ITERS = 14;

function computeThresholdCurve(
  h: number,
  againstColor: string,
  targetRatio: number
): CurveResult {
  const curvePoints: { x: number; y: number }[] = [];
  const zoneTopOrBottomPoints: { x: number; y: number }[] = [];

  // Determine global passing direction using neutral black (v=0) vs white (v=1)
  const cBlack = contrastRatio('#000000', againstColor);
  const cWhite = contrastRatio('#ffffff', againstColor);
  const darkPassesGlobal = cBlack >= targetRatio;
  const lightPassesGlobal = cWhite >= targetRatio;

  if (!darkPassesGlobal && !lightPassesGlobal) {
    return { pathD: '', zonePathD: '', passSide: 'none', badgeAnchor: null };
  }

  // Prefer the stronger direction if both somehow pass (e.g. near mid-gray)
  const passSide: 'dark' | 'light' =
    darkPassesGlobal && (!lightPassesGlobal || cBlack >= cWhite) ? 'dark' : 'light';

  for (let i = 0; i <= CURVE_STEPS; i++) {
    const s = i / CURVE_STEPS;
    const x = s * 100;

    const c0 = contrastRatio(hsvToHex(h, s, 0), againstColor);
    const c1 = contrastRatio(hsvToHex(h, s, 1), againstColor);
    const pass0 = c0 >= targetRatio;
    const pass1 = c1 >= targetRatio;

    if (passSide === 'dark') {
      if (pass0 && !pass1) {
        let lo = 0;
        let hi = 1;
        for (let iter = 0; iter < BINARY_SEARCH_ITERS; iter++) {
          const mid = (lo + hi) * 0.5;
          if (contrastRatio(hsvToHex(h, s, mid), againstColor) >= targetRatio) {
            lo = mid;
          } else {
            hi = mid;
          }
        }
        const y = (1 - lo) * 100;
        curvePoints.push({ x, y });
        zoneTopOrBottomPoints.push({ x, y });
      } else if (pass0 && pass1) {
        // Entire column passes on the dark side (e.g. deep saturated blue vs white)
        zoneTopOrBottomPoints.push({ x, y: 0 });
      }
    } else {
      // passSide === 'light'
      if (!pass0 && pass1) {
        let lo = 0;
        let hi = 1;
        for (let iter = 0; iter < BINARY_SEARCH_ITERS; iter++) {
          const mid = (lo + hi) * 0.5;
          if (contrastRatio(hsvToHex(h, s, mid), againstColor) >= targetRatio) {
            hi = mid;
          } else {
            lo = mid;
          }
        }
        const y = (1 - hi) * 100;
        curvePoints.push({ x, y });
        zoneTopOrBottomPoints.push({ x, y });
      } else if (pass0 && pass1) {
        zoneTopOrBottomPoints.push({ x, y: 100 });
      }
    }
  }

  const fmt = (n: number) => n.toFixed(2);

  const pathD =
    curvePoints.length >= 2
      ? curvePoints
          .map((pt, idx) => `${idx === 0 ? 'M' : 'L'}${fmt(pt.x)} ${fmt(pt.y)}`)
          .join(' ')
      : '';

  let zonePathD = '';
  if (zoneTopOrBottomPoints.length >= 2) {
    const first = zoneTopOrBottomPoints[0];
    const last = zoneTopOrBottomPoints[zoneTopOrBottomPoints.length - 1];
    const edgeY = passSide === 'dark' ? 100 : 0;
    const upperLine = zoneTopOrBottomPoints
      .map((pt, idx) => `${idx === 0 ? 'M' : 'L'}${fmt(pt.x)} ${fmt(pt.y)}`)
      .join(' ');
    zonePathD = `${upperLine} L${fmt(last.x)} ${edgeY} L${fmt(first.x)} ${edgeY} Z`;
  }

  // Place AA badge cleanly inside the passing zone
  const badgeAnchor =
    zoneTopOrBottomPoints.length >= 2
      ? passSide === 'dark'
        ? { x: 86, y: 88 }
        : { x: 14, y: 12 }
      : null;

  return { pathD, zonePathD, passSide, badgeAnchor };
}

function solveAutoFixAA(h: number, s: number, againstColor: string): string {
  const TARGET = 4.55; // tiny safety buffer so rounded 8-bit hex is >= 4.5:1
  const c0 = contrastRatio(hsvToHex(h, s, 0), againstColor);
  const c1 = contrastRatio(hsvToHex(h, s, 1), againstColor);

  if (c0 >= TARGET && c1 < TARGET) {
    // Darker side passes: find highest v that still passes TARGET
    let lo = 0;
    let hi = 1;
    for (let iter = 0; iter < 16; iter++) {
      const mid = (lo + hi) * 0.5;
      if (contrastRatio(hsvToHex(h, s, mid), againstColor) >= TARGET) {
        lo = mid;
      } else {
        hi = mid;
      }
    }
    return hsvToHex(h, s, lo);
  }

  if (c1 >= TARGET && c0 < TARGET) {
    // Lighter side passes: find lowest v that still passes TARGET
    let lo = 0;
    let hi = 1;
    for (let iter = 0; iter < 16; iter++) {
      const mid = (lo + hi) * 0.5;
      if (contrastRatio(hsvToHex(h, s, mid), againstColor) >= TARGET) {
        hi = mid;
      } else {
        lo = mid;
      }
    }
    return hsvToHex(h, s, hi);
  }

  // Fallback: if neither end passes at current saturation (e.g. saturated blue on dark ink),
  // keep hue, push v=1 and reduce saturation until contrast >= TARGET.
  if (contrastRatio('#ffffff', againstColor) >= TARGET) {
    let lo = 0;
    let hi = s;
    for (let iter = 0; iter < 16; iter++) {
      const mid = (lo + hi) * 0.5;
      if (contrastRatio(hsvToHex(h, mid, 1), againstColor) >= TARGET) {
        lo = mid;
      } else {
        hi = mid;
      }
    }
    return hsvToHex(h, lo, 1);
  }

  return contrastRatio('#000000', againstColor) >= contrastRatio('#ffffff', againstColor)
    ? '#000000'
    : '#ffffff';
}

// ============================================================================
// Component
// ============================================================================

const POPOVER_WIDTH = 276;
const POPOVER_EST_HEIGHT = 330;
const VIEWPORT_MARGIN = 16;

export function ContrastColorPicker({
  label,
  value,
  againstColor,
  againstLabel,
  onChange,
  id,
}: ContrastColorPickerProps) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const svSquareRef = useRef<HTMLDivElement | null>(null);
  const hueSliderRef = useRef<HTMLDivElement | null>(null);

  const normalizedHex = useMemo(() => {
    const [r, g, b] = hexToRgb(value);
    return rgbToHex(r, g, b);
  }, [value]);

  const [hsv, setHsv] = useState<{ h: number; s: number; v: number }>(() => {
    const [r, g, b] = hexToRgb(normalizedHex);
    return rgbToHsv(r, g, b);
  });

  // Sync internal HSV if external value changes (e.g. preset click, undo/redo, manual hex input)
  useEffect(() => {
    if (hsvToHex(hsv.h, hsv.s, hsv.v).toLowerCase() === normalizedHex.toLowerCase()) {
      return;
    }
    const [r, g, b] = hexToRgb(normalizedHex);
    const next = rgbToHsv(r, g, b);
    setHsv((prev) => ({
      h: next.s === 0 || next.v === 0 ? prev.h : next.h,
      s: next.v === 0 ? prev.s : next.s,
      v: next.v,
    }));
  }, [normalizedHex, hsv.h, hsv.s, hsv.v]);

  const [isMobile, setIsMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 640 : false
  );
  const [coords, setCoords] = useState<{ top: number; left: number; origin: string }>({
    top: 0,
    left: 0,
    origin: 'top left',
  });

  const updatePopoverPosition = useCallback(() => {
    const vw = window.innerWidth;
    const mobile = vw < 640;
    setIsMobile(mobile);
    if (mobile) return;

    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const vh = window.innerHeight;
    const width = Math.min(POPOVER_WIDTH, vw - VIEWPORT_MARGIN * 2);

    let left = rect.left;
    if (left + width > vw - VIEWPORT_MARGIN) {
      left = vw - VIEWPORT_MARGIN - width;
    }
    if (left < VIEWPORT_MARGIN) {
      left = VIEWPORT_MARGIN;
    }

    const actualHeight = popoverRef.current?.offsetHeight || POPOVER_EST_HEIGHT;
    const spaceBelow = vh - rect.bottom - VIEWPORT_MARGIN;
    const spaceAbove = rect.top - VIEWPORT_MARGIN;

    let top: number;
    let originY: 'top' | 'bottom';
    if (spaceBelow >= actualHeight || spaceBelow >= spaceAbove) {
      top = Math.min(rect.bottom + 8, vh - actualHeight - VIEWPORT_MARGIN);
      originY = 'top';
    } else {
      top = Math.max(VIEWPORT_MARGIN, rect.top - actualHeight - 8);
      originY = 'bottom';
    }

    const originX = rect.left - left < width / 2 ? 'left' : 'right';
    setCoords({ top: Math.max(VIEWPORT_MARGIN, top), left, origin: `${originY} ${originX}` });
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    updatePopoverPosition();
  }, [open, updatePopoverPosition]);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target)) return;
      if (popoverRef.current?.contains(target)) return;
      setOpen(false);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', updatePopoverPosition);
    window.addEventListener('scroll', updatePopoverPosition, true);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', updatePopoverPosition);
      window.removeEventListener('scroll', updatePopoverPosition, true);
    };
  }, [open, updatePopoverPosition]);

  const ratio = useMemo(
    () => contrastRatio(normalizedHex, againstColor),
    [normalizedHex, againstColor]
  );
  const passesAA = ratio >= 4.5;
  const passesAAA = ratio >= 7;

  const aaCurve = useMemo(
    () => (open ? computeThresholdCurve(hsv.h, againstColor, 4.5) : null),
    [open, hsv.h, againstColor]
  );
  const aaaCurve = useMemo(
    () => (open ? computeThresholdCurve(hsv.h, againstColor, 7.0) : null),
    [open, hsv.h, againstColor]
  );

  const commitHsv = useCallback(
    (nextH: number, nextS: number, nextV: number) => {
      const clamped = {
        h: ((nextH % 360) + 360) % 360,
        s: Math.max(0, Math.min(1, nextS)),
        v: Math.max(0, Math.min(1, nextV)),
      };
      setHsv(clamped);
      onChange(hsvToHex(clamped.h, clamped.s, clamped.v));
    },
    [onChange]
  );

  // Pointer-capture drag on 2D Saturation x Brightness square
  const updateFromSvPointer = useCallback(
    (clientX: number, clientY: number) => {
      const el = svSquareRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const s = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const v = Math.max(0, Math.min(1, 1 - (clientY - rect.top) / rect.height));
      commitHsv(hsv.h, s, v);
    },
    [commitHsv, hsv.h]
  );

  const handleSvPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    updateFromSvPointer(e.clientX, e.clientY);
  };

  const handleSvPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    updateFromSvPointer(e.clientX, e.clientY);
  };

  // Pointer-capture drag on Hue slider
  const updateFromHuePointer = useCallback(
    (clientX: number) => {
      const el = hueSliderRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0) return;
      const ratioX = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const nextH = ratioX * 359.9;
      commitHsv(nextH, hsv.s, hsv.v);
    },
    [commitHsv, hsv.s, hsv.v]
  );

  const handleHuePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    updateFromHuePointer(e.clientX);
  };

  const handleHuePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    updateFromHuePointer(e.clientX);
  };

  const handleAutoFix = () => {
    const fixedHex = solveAutoFixAA(hsv.h, hsv.s, againstColor);
    const [r, g, b] = hexToRgb(fixedHex);
    const next = rgbToHsv(r, g, b);
    setHsv({
      h: next.s === 0 || next.v === 0 ? hsv.h : next.h,
      s: next.s,
      v: next.v,
    });
    onChange(fixedHex);
  };

  const hatchId = useMemo(
    () => `aa-hatch-${label.toLowerCase().replace(/[^a-z0-9]/g, '-')}`,
    [label]
  );

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={`${label} color picker (${normalizedHex}, ${ratio.toFixed(1)}:1 vs ${againstLabel})`}
        aria-expanded={open}
        aria-haspopup="dialog"
        className="w-11 h-11 sm:w-9 sm:h-9 rounded-md border border-neutral-300 shadow-inner cursor-pointer shrink-0 relative transition-transform active:scale-95"
        style={{ backgroundColor: normalizedHex }}
      >
        <span
          className={`absolute -bottom-1 -right-1 w-2.5 h-2.5 rounded-full border border-white ${
            passesAA ? 'bg-emerald-600' : 'bg-amber-500'
          }`}
          aria-hidden="true"
        />
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <>
            <div
              className="fixed inset-0 z-40 bg-neutral-900/30 sm:hidden"
              onClick={() => {
                setOpen(false);
                triggerRef.current?.focus();
              }}
              aria-hidden="true"
            />
            <div
              ref={popoverRef}
              role="dialog"
              aria-label={`${label} accessible color picker`}
              className="fixed inset-x-4 bottom-20 z-50 mx-auto max-w-[320px] max-h-[80svh] overflow-y-auto overscroll-contain sm:inset-auto sm:mx-0 sm:max-w-[calc(100vw-2rem)] sm:w-[276px] sm:z-40 bg-surface border border-neutral-200 rounded-lg shadow-elevation-3 p-3.5 t-dropdown space-y-3"
              style={
                isMobile
                  ? undefined
                  : ({
                      top: `${coords.top}px`,
                      left: `${coords.left}px`,
                      '--dropdown-origin': coords.origin,
                    } as React.CSSProperties)
              }
            >
              {/* 1. Header: Label vs Reference + Live Contrast Badge + Mobile Close */}
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-neutral-900 leading-tight truncate">
                    {label}
                  </p>
                  <p className="text-[11px] text-neutral-500 leading-tight truncate flex items-center gap-1 mt-0.5">
                    <span>vs {againstLabel}</span>
                    <span
                      className="inline-block w-2.5 h-2.5 rounded-full border border-neutral-300 shrink-0"
                      style={{ backgroundColor: againstColor }}
                      aria-hidden="true"
                    />
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span
                    className={`shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-md border font-mono text-[11px] font-semibold ${
                      passesAA
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                        : 'border-amber-300 bg-amber-50 text-amber-900'
                    }`}
                    aria-live="polite"
                  >
                    {ratio.toFixed(1)}:1 {passesAAA ? 'AAA' : passesAA ? 'AA' : 'Low'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      triggerRef.current?.focus();
                    }}
                    aria-label="Close color picker"
                    className="sm:hidden shrink-0 inline-flex items-center justify-center w-9 h-9 rounded-md border border-neutral-200 bg-surface-subtle text-neutral-700 hover:bg-neutral-100 text-base font-semibold leading-none"
                  >
                    ×
                  </button>
                </div>
              </div>

            {/* 2. 2D Saturation x Brightness Square with Live WCAG Curves */}
            <div
              ref={svSquareRef}
              role="application"
              tabIndex={0}
              aria-label={`${label} saturation and brightness canvas`}
              onPointerDown={handleSvPointerDown}
              onPointerMove={handleSvPointerMove}
              onKeyDown={(e) => {
                const step = e.shiftKey ? 0.08 : 0.02;
                if (e.key === 'ArrowRight') {
                  e.preventDefault();
                  commitHsv(hsv.h, hsv.s + step, hsv.v);
                } else if (e.key === 'ArrowLeft') {
                  e.preventDefault();
                  commitHsv(hsv.h, hsv.s - step, hsv.v);
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  commitHsv(hsv.h, hsv.s, hsv.v + step);
                } else if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  commitHsv(hsv.h, hsv.s, hsv.v - step);
                }
              }}
              className="w-full aspect-[4/3] rounded-md relative overflow-hidden cursor-crosshair touch-none select-none border border-neutral-300/80"
              style={{
                backgroundColor: `hsl(${hsv.h}, 100%, 50%)`,
                backgroundImage:
                  'linear-gradient(to bottom, transparent, #000000), linear-gradient(to right, #ffffff, transparent)',
              }}
            >
              {/* WCAG Contrast Boundary Curves SVG Overlay */}
              <svg
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                className="absolute inset-0 w-full h-full pointer-events-none"
                aria-hidden="true"
              >
                <defs>
                  <pattern
                    id={hatchId}
                    width="6"
                    height="6"
                    patternUnits="userSpaceOnUse"
                    patternTransform="rotate(45)"
                  >
                    <line
                      x1="0"
                      y1="0"
                      x2="0"
                      y2="6"
                      stroke="rgba(255,255,255,0.22)"
                      strokeWidth="1"
                    />
                  </pattern>
                </defs>

                {/* Subtle passing-zone hatch */}
                {aaCurve?.zonePathD && (
                  <path d={aaCurve.zonePathD} fill={`url(#${hatchId})`} />
                )}

                {/* AAA 7.0:1 Dashed Double-Stroked Curve */}
                {aaaCurve?.pathD && (
                  <>
                    <path
                      d={aaaCurve.pathD}
                      fill="none"
                      stroke="rgba(0,0,0,0.55)"
                      strokeWidth="2.6"
                      strokeDasharray="4 3"
                      strokeLinecap="round"
                      vectorEffect="non-scaling-stroke"
                    />
                    <path
                      d={aaaCurve.pathD}
                      fill="none"
                      stroke="rgba(255,255,255,0.9)"
                      strokeWidth="1.25"
                      strokeDasharray="4 3"
                      strokeLinecap="round"
                      vectorEffect="non-scaling-stroke"
                    />
                  </>
                )}

                {/* AA 4.5:1 Solid Double-Stroked Curve */}
                {aaCurve?.pathD && (
                  <>
                    <path
                      d={aaCurve.pathD}
                      fill="none"
                      stroke="rgba(0,0,0,0.65)"
                      strokeWidth="3.2"
                      strokeLinecap="round"
                      vectorEffect="non-scaling-stroke"
                    />
                    <path
                      d={aaCurve.pathD}
                      fill="none"
                      stroke="#ffffff"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                      vectorEffect="non-scaling-stroke"
                    />
                  </>
                )}
              </svg>

              {/* Passing-Zone AA ✓ Badge */}
              {aaCurve?.badgeAnchor && (
                <span
                  className="pointer-events-none absolute px-1.5 py-0.5 rounded bg-neutral-900/75 text-white text-[10px] font-semibold tracking-tight leading-none shadow-sm -translate-x-1/2 -translate-y-1/2"
                  style={{
                    left: `${aaCurve.badgeAnchor.x}%`,
                    top: `${aaCurve.badgeAnchor.y}%`,
                  }}
                  aria-hidden="true"
                >
                  AA ✓
                </span>
              )}

              {/* Draggable Picker Handle */}
              <span
                className="pointer-events-none absolute w-4 h-4 rounded-full border-2 border-white -translate-x-1/2 -translate-y-1/2"
                style={{
                  left: `${hsv.s * 100}%`,
                  top: `${(1 - hsv.v) * 100}%`,
                  backgroundColor: normalizedHex,
                  boxShadow: '0 0 0 1.5px rgba(0, 0, 0, 0.65), 0 2px 4px rgba(0, 0, 0, 0.3)',
                }}
                aria-hidden="true"
              />
            </div>

            {/* 3. Hue Rainbow Slider */}
            <div
              ref={hueSliderRef}
              role="slider"
              tabIndex={0}
              aria-label={`${label} hue`}
              aria-valuemin={0}
              aria-valuemax={360}
              aria-valuenow={Math.round(hsv.h)}
              onPointerDown={handleHuePointerDown}
              onPointerMove={handleHuePointerMove}
              onKeyDown={(e) => {
                const step = e.shiftKey ? 15 : 3;
                if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
                  e.preventDefault();
                  commitHsv(hsv.h + step, hsv.s, hsv.v);
                } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
                  e.preventDefault();
                  commitHsv(hsv.h - step, hsv.s, hsv.v);
                }
              }}
              className="h-6 sm:h-4 rounded-full relative cursor-pointer touch-none select-none border border-neutral-300/80"
              style={{
                background:
                  'linear-gradient(to right, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00)',
              }}
            >
              <span
                className="pointer-events-none absolute top-1/2 w-4 h-4 rounded-full border-2 border-white -translate-x-1/2 -translate-y-1/2"
                style={{
                  left: `${(hsv.h / 360) * 100}%`,
                  backgroundColor: `hsl(${hsv.h}, 100%, 50%)`,
                  boxShadow: '0 0 0 1.5px rgba(0, 0, 0, 0.55), 0 1px 3px rgba(0, 0, 0, 0.25)',
                }}
                aria-hidden="true"
              />
            </div>

            {/* 4. Legend & 1-Click Auto-Fix Row */}
            <div className="flex items-center justify-between gap-2 pt-0.5 min-h-[28px]">
              <div className="flex items-center gap-2 text-[11px] text-neutral-600 font-medium">
                <span className="inline-flex items-center gap-1">
                  <span
                    className="inline-block w-3 h-0.5 bg-neutral-900 rounded-full"
                    aria-hidden="true"
                  />
                  <span>AA 4.5</span>
                </span>
                <span className="text-neutral-300" aria-hidden="true">
                  ·
                </span>
                <span className="inline-flex items-center gap-1">
                  <span
                    className="inline-block w-3 border-t-2 border-dashed border-neutral-500"
                    aria-hidden="true"
                  />
                  <span>AAA 7.0</span>
                </span>
              </div>

              {!passesAA ? (
                <button
                  type="button"
                  onClick={handleAutoFix}
                  className="bg-primary-600 hover:bg-primary-700 text-white text-xs font-semibold px-2.5 py-1.5 rounded-md t-press shrink-0"
                >
                  Fix to AA
                </button>
              ) : (
                <span className="font-mono text-[11px] text-neutral-500 uppercase shrink-0">
                  {normalizedHex}
                </span>
              )}
            </div>
            </div>
          </>,
          document.body
        )}
    </>
  );
}
