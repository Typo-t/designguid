import React, { useEffect, useRef, useState } from 'react';

export interface CameraControlProps {
  active: boolean;
  onClose: () => void;
}

type SensitivityLevel = 'low' | 'medium' | 'high';
type CameraStatus = 'starting' | 'active' | 'error';
type ScrollEdge = 'top' | 'bottom' | null;

interface SensitivityConfig {
  label: string;
  diffThreshold: number;
  minActivePixels: number;
  emaAlpha: number;
}

const SENSITIVITY_CONFIG: Record<SensitivityLevel, SensitivityConfig> = {
  low: {
    label: 'Low',
    diffThreshold: 34,
    minActivePixels: 45,
    emaAlpha: 0.16,
  },
  medium: {
    label: 'Med',
    diffThreshold: 24,
    minActivePixels: 28,
    emaAlpha: 0.22,
  },
  high: {
    label: 'High',
    diffThreshold: 16,
    minActivePixels: 18,
    emaAlpha: 0.28,
  },
};

const PROC_WIDTH = 120;
const PROC_HEIGHT = 90;
const EDGE_MARGIN = 0.12;
const DWELL_DURATION_MS = 850;
const DWELL_RADIUS_PX = 42;
const CLICK_COOLDOWN_MS = 1100;
const CLICK_PULSE_MS = 520;
const SCROLL_ZONE_RATIO = 0.1;
const SCROLL_STEP_PX = 8;

const INTERACTIVE_SELECTOR =
  'button, a, input, select, textarea, summary, [role="button"], [tabindex]:not([tabindex="-1"])';

const RING_RADIUS = 20;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

function getElementLabel(el: HTMLElement): string {
  const raw =
    el.getAttribute('aria-label') ||
    el.getAttribute('title') ||
    (el instanceof HTMLInputElement && el.placeholder) ||
    el.textContent ||
    '';
  const normalized = raw.replace(/\s+/g, ' ').trim();
  if (!normalized) return 'Select';
  return normalized.length > 26 ? `${normalized.slice(0, 25)}…` : normalized;
}

function isInteractiveEnabled(el: HTMLElement): boolean {
  if (el.getAttribute('aria-disabled') === 'true') return false;
  if (
    (el instanceof HTMLButtonElement ||
      el instanceof HTMLInputElement ||
      el instanceof HTMLSelectElement ||
      el instanceof HTMLTextAreaElement) &&
    el.disabled
  ) {
    return false;
  }
  return true;
}

function describeCameraError(err: unknown): string {
  if (err instanceof DOMException) {
    if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
      return 'Camera permission was denied. Allow camera access in your browser bar to use Gesture Mode.';
    }
    if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
      return 'No camera was found on this device.';
    }
    if (err.name === 'NotReadableError' || err.name === 'TrackStartError') {
      return 'Camera is currently in use by another app.';
    }
    if (err.name === 'OverconstrainedError') {
      return 'Camera could not match the requested video format.';
    }
  }
  return 'Could not start the local camera. Check browser permissions and try again.';
}

export const CameraControl: React.FC<CameraControlProps> = ({ active, onClose }) => {
  const [sensitivity, setSensitivity] = useState<SensitivityLevel>('medium');
  const [status, setStatus] = useState<CameraStatus>('starting');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [hoveredLabel, setHoveredLabel] = useState<string | null>(null);
  const [clickPulseId, setClickPulseId] = useState<number>(0);
  const [showClickPulse, setShowClickPulse] = useState<boolean>(false);
  const [scrollEdge, setScrollEdge] = useState<ScrollEdge>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const cursorRef = useRef<HTMLDivElement | null>(null);
  const progressCircleRef = useRef<SVGCircleElement | null>(null);
  const reticleRef = useRef<HTMLDivElement | null>(null);
  const sensitivityRef = useRef<SensitivityLevel>(sensitivity);

  useEffect(() => {
    sensitivityRef.current = sensitivity;
  }, [sensitivity]);

  // Escape key closes Gesture Mode immediately
  useEffect(() => {
    if (!active) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [active, onClose]);

  // Camera stream & local RAM-only motion tracking loop
  useEffect(() => {
    if (!active) {
      setStatus('starting');
      setErrorMessage(null);
      setHoveredLabel(null);
      setShowClickPulse(false);
      setScrollEdge(null);
      return;
    }

    let cancelled = false;
    let rafId: number | null = null;
    let pulseTimerId: number | null = null;
    let activeStream: MediaStream | null = null;

    setStatus('starting');
    setErrorMessage(null);
    setHoveredLabel(null);
    setShowClickPulse(false);
    setScrollEdge(null);

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setStatus('error');
      setErrorMessage(
        'Camera access is unavailable in this browser context. Open the page over HTTPS or localhost.'
      );
      return;
    }

    const offscreen = document.createElement('canvas');
    offscreen.width = PROC_WIDTH;
    offscreen.height = PROC_HEIGHT;
    const ctx = offscreen.getContext('2d', { willReadFrequently: true });

    const prevLuma = new Uint8ClampedArray(PROC_WIDTH * PROC_HEIGHT);
    let hasPrevFrame = false;
    let hasMotionLock = false;

    let cursorX = window.innerWidth / 2;
    let cursorY = window.innerHeight / 2;
    let normX = 0.5;
    let normY = 0.5;

    let dwellTarget: HTMLElement | null = null;
    let dwellStartTime = 0;
    let dwellAnchorX = cursorX;
    let dwellAnchorY = cursorY;
    let cooldownUntil = 0;
    let lastFrameTime = performance.now();

    let lastLabel: string | null = null;
    let lastScrollEdge: ScrollEdge = null;

    const updateCursorVisuals = (x: number, y: number, progress: number, rx: number, ry: number) => {
      if (cursorRef.current) {
        cursorRef.current.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      }
      if (progressCircleRef.current) {
        const clamped = Math.max(0, Math.min(1, progress));
        progressCircleRef.current.style.strokeDashoffset = String(
          RING_CIRCUMFERENCE * (1 - clamped)
        );
      }
      if (reticleRef.current) {
        reticleRef.current.style.left = `${(rx * 100).toFixed(1)}%`;
        reticleRef.current.style.top = `${(ry * 100).toFixed(1)}%`;
      }
    };

    updateCursorVisuals(cursorX, cursorY, 0, normX, normY);

    const stopStream = () => {
      if (activeStream) {
        activeStream.getTracks().forEach((track) => {
          track.stop();
        });
        activeStream = null;
      }
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }
    };

    const tick = (now: number) => {
      if (cancelled) return;

      const dt = Math.min(50, Math.max(8, now - lastFrameTime));
      lastFrameTime = now;

      const video = videoRef.current;
      if (ctx && video && video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0) {
        // Draw mirrored frame into tiny 120x90 offscreen buffer (RAM only)
        ctx.save();
        ctx.scale(-1, 1);
        ctx.drawImage(video, -PROC_WIDTH, 0, PROC_WIDTH, PROC_HEIGHT);
        ctx.restore();

        const data = ctx.getImageData(0, 0, PROC_WIDTH, PROC_HEIGHT).data;
        const cfg = SENSITIVITY_CONFIG[sensitivityRef.current];

        let sumX = 0;
        let sumY = 0;
        let sumWeight = 0;
        let activePixels = 0;

        for (let y = 0; y < PROC_HEIGHT; y++) {
          const rowOffset = y * PROC_WIDTH;
          for (let x = 0; x < PROC_WIDTH; x++) {
            const idx = rowOffset + x;
            const p = idx * 4;
            const luma = (data[p] * 77 + data[p + 1] * 150 + data[p + 2] * 29) >> 8;

            if (hasPrevFrame) {
              const diff = Math.abs(luma - prevLuma[idx]);
              if (diff > cfg.diffThreshold) {
                const weight = diff - cfg.diffThreshold;
                sumX += x * weight;
                sumY += y * weight;
                sumWeight += weight;
                activePixels++;
              }
            }
            prevLuma[idx] = luma;
          }
        }

        if (!hasPrevFrame) {
          hasPrevFrame = true;
        } else if (activePixels >= cfg.minActivePixels && sumWeight > 0) {
          hasMotionLock = true;
          const rawNx = sumX / sumWeight / PROC_WIDTH;
          const rawNy = sumY / sumWeight / PROC_HEIGHT;

          // Smooth reticle position in normalized camera space
          normX += (rawNx - normX) * cfg.emaAlpha;
          normY += (rawNy - normY) * cfg.emaAlpha;

          // Map inner frame (with 12% margin) across full viewport so edges/headers are effortless to reach
          const mappedX = Math.max(0, Math.min(1, (rawNx - EDGE_MARGIN) / (1 - EDGE_MARGIN * 2)));
          const mappedY = Math.max(0, Math.min(1, (rawNy - EDGE_MARGIN) / (1 - EDGE_MARGIN * 2)));

          const targetX = mappedX * window.innerWidth;
          const targetY = mappedY * window.innerHeight;

          cursorX += (targetX - cursorX) * cfg.emaAlpha;
          cursorY += (targetY - cursorY) * cfg.emaAlpha;
        }

        // Hit-test interactive element under virtual cursor (ignoring CameraControl UI)
        const hit = document.elementFromPoint(cursorX, cursorY);
        const isOwnUi = Boolean(hit?.closest('[data-camera-ui="true"]'));
        const candidate = !isOwnUi && hit ? hit.closest<HTMLElement>(INTERACTIVE_SELECTOR) : null;
        const interactive = candidate && isInteractiveEnabled(candidate) ? candidate : null;

        let dwellProgress = 0;

        if (interactive && now >= cooldownUntil) {
          const distFromAnchor = Math.hypot(cursorX - dwellAnchorX, cursorY - dwellAnchorY);
          if (dwellTarget === interactive && distFromAnchor <= DWELL_RADIUS_PX) {
            const elapsed = now - dwellStartTime;
            dwellProgress = Math.min(1, elapsed / DWELL_DURATION_MS);

            if (dwellProgress >= 1) {
              if (
                interactive instanceof HTMLInputElement ||
                interactive instanceof HTMLTextAreaElement ||
                interactive instanceof HTMLSelectElement
              ) {
                interactive.focus();
              }
              interactive.click();

              cooldownUntil = now + CLICK_COOLDOWN_MS;
              dwellTarget = null;
              dwellProgress = 0;

              setClickPulseId((prev) => prev + 1);
              setShowClickPulse(true);
              if (pulseTimerId !== null) {
                window.clearTimeout(pulseTimerId);
              }
              pulseTimerId = window.setTimeout(() => {
                if (!cancelled) {
                  setShowClickPulse(false);
                }
              }, CLICK_PULSE_MS);
            }
          } else {
            dwellTarget = interactive;
            dwellStartTime = now;
            dwellAnchorX = cursorX;
            dwellAnchorY = cursorY;
            dwellProgress = 0;
          }

          const nextLabel = getElementLabel(interactive);
          if (nextLabel !== lastLabel) {
            lastLabel = nextLabel;
            setHoveredLabel(nextLabel);
          }
        } else {
          dwellTarget = null;
          dwellProgress = 0;
          if (lastLabel !== null) {
            lastLabel = null;
            setHoveredLabel(null);
          }
        }

        // Gentle edge auto-scroll when near top 10% or bottom 10% and not dwelling on a control
        let nextScrollEdge: ScrollEdge = null;
        if (hasMotionLock && !interactive) {
          const topThreshold = window.innerHeight * SCROLL_ZONE_RATIO;
          const bottomThreshold = window.innerHeight * (1 - SCROLL_ZONE_RATIO);
          const scaledStep = Math.round(SCROLL_STEP_PX * (dt / 16.67));

          if (cursorY < topThreshold) {
            nextScrollEdge = 'top';
            window.scrollBy(0, -Math.max(4, scaledStep));
          } else if (cursorY > bottomThreshold) {
            nextScrollEdge = 'bottom';
            window.scrollBy(0, Math.max(4, scaledStep));
          }
        }

        if (nextScrollEdge !== lastScrollEdge) {
          lastScrollEdge = nextScrollEdge;
          setScrollEdge(nextScrollEdge);
        }

        updateCursorVisuals(cursorX, cursorY, dwellProgress, normX, normY);
      }

      rafId = window.requestAnimationFrame(tick);
    };

    navigator.mediaDevices
      .getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 320 },
          height: { ideal: 240 },
        },
        audio: false,
      })
      .then((stream) => {
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        activeStream = stream;
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          void video.play().catch(() => {
            // Autoplay fallback handled by muted + playsInline
          });
        }
        setStatus('active');
        lastFrameTime = performance.now();
        rafId = window.requestAnimationFrame(tick);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setStatus('error');
        setErrorMessage(describeCameraError(err));
      });

    return () => {
      cancelled = true;
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      if (pulseTimerId !== null) {
        window.clearTimeout(pulseTimerId);
      }
      stopStream();
    };
  }, [active]);

  if (!active) {
    return null;
  }

  return (
    <>
      {/* Virtual Cursor Overlay (non-interactive, pointer-events-none) */}
      {status === 'active' && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-[60] overflow-hidden"
        >
          {/* Subtle top/bottom auto-scroll indicators */}
          {scrollEdge === 'top' && (
            <div className="fixed inset-x-0 top-0 h-1.5 bg-primary-600/40" />
          )}
          {scrollEdge === 'bottom' && (
            <div className="fixed inset-x-0 bottom-0 h-1.5 bg-primary-600/40" />
          )}

          {/* Virtual Cursor */}
          <div
            ref={cursorRef}
            className="fixed left-0 top-0 -ml-6 -mt-6 will-change-transform"
            style={{ transform: 'translate3d(50vw, 50vh, 0)' }}
          >
            <div className="relative flex h-12 w-12 items-center justify-center">
              {/* Outer white halo + Vermilion radial dwell-click progress ring */}
              <svg
                className="h-12 w-12 -rotate-90 drop-shadow-sm"
                viewBox="0 0 48 48"
                fill="none"
              >
                <circle
                  cx="24"
                  cy="24"
                  r={RING_RADIUS}
                  stroke="rgba(255, 255, 255, 0.9)"
                  strokeWidth="4.5"
                />
                <circle
                  cx="24"
                  cy="24"
                  r={RING_RADIUS}
                  stroke="hsl(var(--color-primary-600) / 0.25)"
                  strokeWidth="2.5"
                />
                <circle
                  ref={progressCircleRef}
                  cx="24"
                  cy="24"
                  r={RING_RADIUS}
                  stroke="hsl(var(--color-primary-600))"
                  strokeWidth="3.5"
                  strokeLinecap="round"
                  strokeDasharray={RING_CIRCUMFERENCE}
                  strokeDashoffset={RING_CIRCUMFERENCE}
                />
              </svg>

              {/* Center dot or click confirmation checkmark */}
              {showClickPulse ? (
                <span
                  key={clickPulseId}
                  className="t-success-check absolute flex h-6 w-6 items-center justify-center rounded-pill bg-primary-600 text-neutral-50 shadow-elevation-1"
                >
                  <svg className="h-3.5 w-3.5" viewBox="0 0 16 16" fill="none">
                    <path
                      d="M3.5 8.5L6.5 11.5L12.5 5"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </span>
              ) : (
                <span className="absolute h-2.5 w-2.5 rounded-pill border-2 border-surface bg-primary-600 shadow-elevation-1" />
              )}

              {/* Hovered target label pill */}
              {hoveredLabel && (
                <div className="absolute left-1/2 top-12 -translate-x-1/2 whitespace-nowrap rounded-pill bg-neutral-900 px-2.5 py-0.5 text-xs font-medium text-neutral-50 shadow-elevation-2">
                  {hoveredLabel}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Compact Floating Control PiP */}
      <aside
        data-camera-ui="true"
        role="region"
        aria-label="Camera Gesture Mode controls"
        className="t-modal fixed bottom-4 right-4 z-[61] w-64 rounded-lg border border-neutral-200 bg-surface p-3 shadow-elevation-3"
      >
        {/* Header & Privacy Badge */}
        <div className="mb-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-neutral-900">
            <svg
              aria-hidden="true"
              className="h-4 w-4 text-primary-600"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />
              <circle cx="12" cy="13" r="3" />
            </svg>
            <span>Gesture Mode</span>
          </div>
          <span className="inline-flex items-center gap-1 rounded-pill border border-neutral-200 bg-neutral-50 px-2 py-0.5 text-[10px] font-medium text-neutral-700">
            <span
              aria-hidden="true"
              className="h-1.5 w-1.5 shrink-0 rounded-pill bg-emerald-500"
            />
            100% local · nothing saved
          </span>
        </div>

        {/* Mirrored Live Camera Preview + Tracking Reticle */}
        <div className="relative mb-2.5 aspect-[4/3] w-full overflow-hidden rounded-md border border-neutral-200 bg-neutral-900">
          <video
            ref={videoRef}
            playsInline
            muted
            autoPlay
            className="h-full w-full scale-x-[-1] object-cover"
          />

          {status === 'starting' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-neutral-900/80 text-xs text-neutral-100">
              <span className="spinner" aria-hidden="true" />
              <span>Starting camera…</span>
            </div>
          )}

          {status === 'active' && (
            <div
              ref={reticleRef}
              aria-hidden="true"
              className="pointer-events-none absolute -ml-2 -mt-2 h-4 w-4 rounded-pill border-2 border-primary-500 bg-primary-600/25 shadow-elevation-1"
              style={{ left: '50%', top: '50%' }}
            />
          )}

          {status === 'error' && (
            <div className="absolute inset-0 flex items-center justify-center bg-neutral-900/90 p-3 text-center text-xs text-neutral-200">
              Camera off
            </div>
          )}
        </div>

        {/* Status line or Error Alert */}
        {status === 'error' && errorMessage ? (
          <div
            role="alert"
            className="mb-2.5 rounded-md border border-primary-200 bg-primary-50 px-2.5 py-2 text-xs leading-snug text-primary-800"
          >
            {errorMessage}
          </div>
        ) : (
          <p className="mb-2.5 text-xs leading-snug text-neutral-600">
            Move hand to aim · hold steady to click
          </p>
        )}

        {/* Sensitivity Toggle (Low / Med / High) */}
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-neutral-700">Sensitivity</span>
          <div
            role="group"
            aria-label="Motion tracking sensitivity"
            className="inline-flex rounded-md border border-neutral-200 bg-neutral-50 p-0.5"
          >
            {(['low', 'medium', 'high'] as SensitivityLevel[]).map((level) => {
              const selected = sensitivity === level;
              return (
                <button
                  key={level}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setSensitivity(level)}
                  className={`t-press rounded-sm px-2 py-1 text-xs font-medium ${
                    selected
                      ? 'bg-neutral-900 text-neutral-50 shadow-elevation-1'
                      : 'text-neutral-600 hover:text-neutral-900'
                  }`}
                >
                  {SENSITIVITY_CONFIG[level].label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Prominent Stop Camera Button (48px touch target, Esc shortcut) */}
        <button
          type="button"
          onClick={onClose}
          className="t-press flex min-h-[48px] w-full items-center justify-center gap-2 rounded-md bg-neutral-900 px-3 text-sm font-medium text-neutral-50 hover:bg-neutral-800"
        >
          <svg
            aria-hidden="true"
            className="h-4 w-4"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <rect x="5" y="5" width="14" height="14" rx="2" />
          </svg>
          <span>Stop camera</span>
          <span className="rounded-sm bg-neutral-800 px-1.5 py-0.5 font-mono text-[10px] text-neutral-300">
            Esc
          </span>
        </button>
      </aside>
    </>
  );
};

export default CameraControl;
