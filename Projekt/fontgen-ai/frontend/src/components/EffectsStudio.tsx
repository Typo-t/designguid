import { useEffect, useMemo, useRef, useState } from 'react';
import type { BrandColors } from '../lib/brandStore';
import {
  DEFAULT_FX,
  FX_ANIMS,
  FX_BGS,
  FX_BLENDS,
  FX_PRESETS,
  FX_SIZES,
  FX_TEXTURES,
  FxSpec,
  FxStop,
  buildCss,
  buildHtml,
  buildReact,
  buildSvg,
  isHex,
  normalizeSpec,
  randomSpec,
  renderPng,
  svgDataUri,
} from '../lib/effects';
import { CheckIcon, CopyIcon, TrashIcon } from './Icons';

const FX_KEY = 'brandhub_fx_v1';

function loadSpec(): FxSpec {
  try {
    const raw = window.localStorage.getItem(FX_KEY);
    if (raw) return normalizeSpec(JSON.parse(raw));
  } catch {
    /* ignore */
  }
  return normalizeSpec(DEFAULT_FX);
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'gradient';

function Slider({
  id,
  label,
  value,
  min,
  max,
  step = 1,
  unit = '',
  onChange,
}: {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  onChange: (v: number) => void;
}) {
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="flex items-center justify-between gap-2 text-xs font-medium text-neutral-700">
        <span>{label}</span>
        <span className="tabular-nums text-neutral-500">
          {Math.round(value * 100) / 100}
          {unit}
        </span>
      </label>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full min-w-0 min-h-[44px]"
      />
    </div>
  );
}

function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  cols,
}: {
  label: string;
  value: T;
  options: { id: T; label: string }[];
  onChange: (v: T) => void;
  cols?: string;
}) {
  return (
    <div className={`grid ${cols ?? 'grid-cols-4'} p-1 rounded-md bg-neutral-100 border border-neutral-200 gap-0.5 min-w-0`} role="group" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          onClick={() => onChange(o.id)}
          aria-pressed={value === o.id}
          className={`t-press min-w-0 min-h-[44px] px-1 rounded-sm text-xs font-medium truncate transition-colors ${
            value === o.id ? 'bg-neutral-900 text-neutral-50' : 'text-neutral-600 hover:text-neutral-900 hover:bg-neutral-200/70'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-3 pt-4 border-t border-neutral-200 first:border-t-0 first:pt-0 min-w-0">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-700">{title}</h3>
        {hint && <span className="text-[11px] text-neutral-500 truncate">{hint}</span>}
      </div>
      {children}
    </div>
  );
}

type CodeTab = 'css' | 'html' | 'react' | 'svg';

export function EffectsStudio({ colors, brandName }: { colors: BrandColors; brandName: string }) {
  const [spec, setSpec] = useState<FxSpec>(loadSpec);
  const [playing, setPlaying] = useState(true);
  const [codeTab, setCodeTab] = useState<CodeTab>('css');
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const copyTimer = useRef<number | null>(null);

  const patch = (p: Partial<FxSpec>) => setSpec((s) => normalizeSpec({ ...s, ...p }));

  useEffect(() => {
    const t = window.setTimeout(() => {
      try {
        window.localStorage.setItem(FX_KEY, JSON.stringify(spec));
      } catch {
        /* storage unavailable */
      }
    }, 300);
    return () => window.clearTimeout(t);
  }, [spec]);

  const previewSrc = useMemo(() => svgDataUri(buildSvg(spec, { animated: playing, outWidth: 960 })), [spec, playing]);

  const code = useMemo(() => {
    if (codeTab === 'css') return buildCss(spec);
    if (codeTab === 'html') return buildHtml(spec);
    if (codeTab === 'react') return buildReact(spec);
    return buildSvg(spec, { animated: true });
  }, [spec, codeTab]);

  const fileBase = slug(`${brandName}-${spec.name}`);
  const codeFile = codeTab === 'css' ? `${fileBase}.css` : codeTab === 'html' ? `${fileBase}.html` : codeTab === 'react' ? 'FxBackground.tsx' : `${fileBase}.svg`;
  const codeMime = codeTab === 'css' ? 'text/css' : codeTab === 'html' ? 'text/html' : codeTab === 'react' ? 'text/plain' : 'image/svg+xml';

  const setStop = (i: number, p: Partial<FxStop>) =>
    patch({ stops: spec.stops.map((s, idx) => (idx === i ? { ...s, ...p } : s)) });
  const brandStops = (): FxStop[] => [
    { color: colors.ink, pos: 0 },
    { color: colors.primary, pos: 40 },
    { color: colors.accent, pos: 75 },
    { color: colors.surface, pos: 100 },
  ];

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      if (copyTimer.current) window.clearTimeout(copyTimer.current);
      copyTimer.current = window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setError('Copy is not available here. Use Download instead.');
    }
  };

  const exportPng = async (scale: number) => {
    setBusy(`png${scale}`);
    setError(null);
    try {
      const blob = await renderPng(spec, scale);
      downloadBlob(blob, `${fileBase}@${scale}x.png`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'PNG export failed');
    } finally {
      setBusy(null);
    }
  };

  const btn = 't-press inline-flex items-center justify-center gap-1.5 px-3 min-h-[48px] rounded-md border border-neutral-200 bg-surface text-xs font-medium text-neutral-800 hover:bg-neutral-50 disabled:opacity-50 disabled:pointer-events-none';
  const hasAnim = spec.anim !== 'none';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[390px_1fr] xl:grid-cols-[430px_1fr] gap-6 lg:gap-8 items-start min-w-0">
      {/* Controls */}
      <section className="bg-surface border border-neutral-200 rounded-lg shadow-elevation-1 p-4 space-y-4 min-w-0" aria-label="Gradient and texture controls">
        <Section title="Look" hint={spec.name}>
          <div className="grid grid-cols-3 gap-2">
            {FX_PRESETS.map((p) => (
              <button
                key={p.name}
                type="button"
                onClick={() => setSpec(normalizeSpec({ ...p, width: spec.width, height: spec.height, radius: spec.radius }))}
                title={p.name}
                aria-label={`Preset ${p.name}`}
                className="t-press group min-w-0 rounded-md overflow-hidden border border-neutral-200 hover:border-neutral-400 text-left"
              >
                <img src={svgDataUri(buildSvg({ ...p, width: 320, height: 200 }, { animated: false, outWidth: 120 }))} alt="" className="block w-full aspect-[8/5] object-cover" loading="lazy" />
                <span className="block px-1.5 py-1 text-[11px] font-medium text-neutral-700 truncate">{p.name}</span>
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setSpec((s) => randomSpec(s, [colors.primary, colors.accent, colors.ink, colors.surface]))} className={btn}>
              Surprise me
            </button>
            <button type="button" onClick={() => patch({ stops: brandStops() })} className={btn} title="Use the colours of this brand kit">
              Use brand colours
            </button>
          </div>
        </Section>

        <Section title="Gradient">
          <Segmented label="Gradient type" value={spec.bg} options={FX_BGS} onChange={(bg) => patch({ bg })} />
          <div className="space-y-2">
            {spec.stops.map((st, i) => (
              <div key={i} className="grid grid-cols-[48px_1fr_auto] items-center gap-2 min-w-0">
                <input
                  type="color"
                  value={st.color}
                  onChange={(e) => setStop(i, { color: e.target.value })}
                  aria-label={`Colour ${i + 1}`}
                  className="w-12 h-12 p-0.5 rounded-md border border-neutral-300 bg-surface cursor-pointer"
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={st.color}
                      onChange={(e) => {
                        const v = e.target.value.startsWith('#') ? e.target.value : `#${e.target.value}`;
                        if (isHex(v)) setStop(i, { color: v });
                      }}
                      aria-label={`Hex colour ${i + 1}`}
                      spellCheck={false}
                      className="w-24 min-h-[36px] px-2 rounded-md border border-neutral-200 text-xs font-mono"
                    />
                    <span className="text-[11px] tabular-nums text-neutral-500">{Math.round(st.pos)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={st.pos}
                    onChange={(e) => setStop(i, { pos: Number(e.target.value) })}
                    aria-label={`Position of colour ${i + 1}`}
                    className="w-full min-w-0 min-h-[32px]"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => spec.stops.length > 2 && patch({ stops: spec.stops.filter((_, idx) => idx !== i) })}
                  disabled={spec.stops.length <= 2}
                  aria-label={`Remove colour ${i + 1}`}
                  className="t-press inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-md text-neutral-600 hover:bg-neutral-100 disabled:opacity-30 disabled:pointer-events-none"
                >
                  <TrashIcon className="w-4 h-4" />
                </button>
              </div>
            ))}
            <button
              type="button"
              onClick={() => spec.stops.length < 6 && patch({ stops: [...spec.stops, { color: colors.accent, pos: 100 }] })}
              disabled={spec.stops.length >= 6}
              className={`${btn} w-full`}
            >
              Add colour
            </button>
          </div>
          {(spec.bg === 'linear' || spec.bg === 'conic') && <Slider id="fx-angle" label="Angle" value={spec.angle} min={0} max={360} unit="°" onChange={(angle) => patch({ angle })} />}
          {(spec.bg === 'radial' || spec.bg === 'conic') && (
            <>
              <Slider id="fx-cx" label="Centre X" value={spec.cx} min={0} max={100} unit="%" onChange={(cx) => patch({ cx })} />
              <Slider id="fx-cy" label="Centre Y" value={spec.cy} min={0} max={100} unit="%" onChange={(cy) => patch({ cy })} />
            </>
          )}
          {spec.bg === 'radial' && <Slider id="fx-size" label="Radius" value={spec.size} min={10} max={200} unit="%" onChange={(size) => patch({ size })} />}
          {spec.bg === 'mesh' && (
            <>
              <Slider id="fx-blobs" label="Colour blobs" value={spec.blobs} min={2} max={8} onChange={(blobs) => patch({ blobs })} />
              <Slider id="fx-blur" label="Softness" value={spec.blur} min={0} max={100} onChange={(blur) => patch({ blur })} />
              <Slider id="fx-seed" label="Layout seed" value={spec.seed} min={0} max={200} onChange={(seed) => patch({ seed })} />
            </>
          )}
        </Section>

        <Section title="Texture">
          <Segmented label="Texture" value={spec.texture} options={FX_TEXTURES} onChange={(texture) => patch({ texture })} cols="grid-cols-4" />
          {spec.texture !== 'none' && (
            <>
              <Slider id="fx-ti" label="Intensity" value={spec.texIntensity} min={0} max={100} unit="%" onChange={(texIntensity) => patch({ texIntensity })} />
              <Slider id="fx-ts" label="Scale" value={spec.texScale} min={1} max={100} onChange={(texScale) => patch({ texScale })} />
              <Slider id="fx-tc" label="Contrast" value={spec.texContrast} min={0} max={100} onChange={(texContrast) => patch({ texContrast })} />
              {(spec.texture === 'halftone' || spec.texture === 'lines' || spec.texture === 'grid' || spec.texture === 'waves') && (
                <>
                  <Slider id="fx-ta" label="Pattern angle" value={spec.texAngle} min={0} max={180} unit="°" onChange={(texAngle) => patch({ texAngle })} />
                  <label className="inline-flex items-center gap-2.5 min-h-[44px] text-xs font-medium text-neutral-700 cursor-pointer">
                    <input type="checkbox" checked={spec.texFade} onChange={(e) => patch({ texFade: e.target.checked })} className="w-4 h-4 accent-neutral-900" />
                    <span>Fade the pattern out along its angle</span>
                  </label>
                </>
              )}
              {(spec.texture === 'grain' || spec.texture === 'clouds' || spec.texture === 'paper') && (
                <Slider id="fx-tseed" label="Noise seed" value={spec.seed} min={0} max={200} onChange={(seed) => patch({ seed })} />
              )}
              <div className="grid grid-cols-[48px_1fr] items-center gap-2">
                <input type="color" value={spec.texColor} onChange={(e) => patch({ texColor: e.target.value })} aria-label="Texture colour" className="w-12 h-12 p-0.5 rounded-md border border-neutral-300 bg-surface cursor-pointer" />
                <div className="min-w-0">
                  <label htmlFor="fx-blend" className="block text-xs font-medium text-neutral-700">
                    Texture colour &amp; blend mode
                  </label>
                  <select id="fx-blend" value={spec.texBlend} onChange={(e) => patch({ texBlend: e.target.value as FxSpec['texBlend'] })} className="w-full min-h-[44px] px-2 rounded-md border border-neutral-200 bg-surface text-xs">
                    {FX_BLENDS.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </>
          )}
        </Section>

        <Section title="Animation">
          <Segmented label="Animation" value={spec.anim} options={FX_ANIMS} onChange={(anim) => patch({ anim })} cols="grid-cols-3" />
          {hasAnim && (
            <>
              <Slider id="fx-speed" label="Loop duration" value={spec.speed} min={2} max={60} unit="s" onChange={(speed) => patch({ speed })} />
              <label className="inline-flex items-center gap-2.5 min-h-[44px] text-xs font-medium text-neutral-700 cursor-pointer">
                <input type="checkbox" checked={spec.reverse} onChange={(e) => patch({ reverse: e.target.checked })} className="w-4 h-4 accent-neutral-900" />
                <span>Reverse direction</span>
              </label>
              {spec.anim === 'shimmer' && spec.texture === 'none' && <p className="text-[11px] text-neutral-500">Shimmer moves the texture, pick a texture first.</p>}
            </>
          )}
        </Section>

        <Section title="Canvas" hint={`${spec.width} × ${spec.height}`}>
          <div className="grid grid-cols-5 gap-1" role="group" aria-label="Aspect ratio">
            {FX_SIZES.map((sz) => (
              <button
                key={sz.id}
                type="button"
                onClick={() => patch({ width: sz.w, height: sz.h })}
                aria-pressed={spec.width === sz.w && spec.height === sz.h}
                className={`t-press min-h-[44px] rounded-md border text-xs font-medium ${spec.width === sz.w && spec.height === sz.h ? 'border-neutral-900 bg-neutral-900 text-neutral-50' : 'border-neutral-200 bg-surface text-neutral-700 hover:bg-neutral-50'}`}
              >
                {sz.label}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="min-w-0 text-xs font-medium text-neutral-700">
              Width
              <input type="number" min={64} max={4096} value={spec.width} onChange={(e) => patch({ width: Number(e.target.value) })} className="mt-1 w-full min-h-[44px] px-2 rounded-md border border-neutral-200 text-sm" />
            </label>
            <label className="min-w-0 text-xs font-medium text-neutral-700">
              Height
              <input type="number" min={64} max={4096} value={spec.height} onChange={(e) => patch({ height: Number(e.target.value) })} className="mt-1 w-full min-h-[44px] px-2 rounded-md border border-neutral-200 text-sm" />
            </label>
          </div>
          <Slider id="fx-radius" label="Corner radius" value={spec.radius} min={0} max={400} unit="px" onChange={(radius) => patch({ radius })} />
        </Section>
      </section>

      {/* Preview & export */}
      <section className="bg-surface border border-neutral-200 rounded-lg shadow-elevation-1 min-w-0 lg:sticky lg:top-20 lg:max-h-[calc(100svh-6rem)] lg:overflow-y-auto" aria-label="Preview and export">
        <div className="p-4 space-y-4 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <input
              type="text"
              value={spec.name}
              onChange={(e) => patch({ name: e.target.value })}
              aria-label="Name of this look"
              className="flex-1 min-w-[140px] max-w-[260px] min-h-[44px] px-2.5 rounded-md border border-transparent hover:border-neutral-200 focus:border-neutral-300 text-sm font-semibold text-neutral-900 bg-transparent"
            />
            <div className="inline-flex items-center gap-1.5">
              <button type="button" onClick={() => setPlaying((v) => !v)} disabled={!hasAnim} aria-pressed={playing} className={btn}>
                {playing ? 'Pause' : 'Play'}
              </button>
            </div>
          </div>

          <div className="rounded-md overflow-hidden border border-neutral-200 bg-neutral-100 flex items-center justify-center" style={{ maxHeight: '46svh' }}>
            <img src={previewSrc} alt={`${spec.name} preview`} className="block max-w-full object-contain" style={{ aspectRatio: `${spec.width} / ${spec.height}`, maxHeight: '46svh' }} />
          </div>

          <div className="space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-700">Download</h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <button type="button" onClick={() => downloadBlob(new Blob([buildSvg(spec, { animated: true })], { type: 'image/svg+xml' }), `${fileBase}${hasAnim ? '-animated' : ''}.svg`)} className={btn}>
                SVG{hasAnim ? ' (animated)' : ''}
              </button>
              <button type="button" onClick={() => downloadBlob(new Blob([buildSvg(spec, { animated: false })], { type: 'image/svg+xml' }), `${fileBase}-static.svg`)} className={btn}>
                SVG (static)
              </button>
              <button type="button" onClick={() => exportPng(1)} disabled={busy !== null} className={btn}>
                {busy === 'png1' ? 'Rendering…' : `PNG ${spec.width}px`}
              </button>
              <button type="button" onClick={() => exportPng(2)} disabled={busy !== null} className={btn}>
                {busy === 'png2' ? 'Rendering…' : `PNG 2×`}
              </button>
            </div>
            {hasAnim && <p className="text-[11px] text-neutral-500">PNG is the static first frame. The animated SVG and the CSS code move.</p>}
            {error && (
              <p role="alert" className="text-xs text-red-700">
                {error}
              </p>
            )}
          </div>

          <div className="space-y-2 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-700">Code</h3>
              <div className="inline-flex items-center gap-1.5">
                <button type="button" onClick={copy} className={btn} aria-label="Copy code">
                  {copied ? <CheckIcon className="w-4 h-4 text-emerald-700" /> : <CopyIcon className="w-4 h-4" />}
                  <span>{copied ? 'Copied' : 'Copy'}</span>
                </button>
                <button type="button" onClick={() => downloadBlob(new Blob([code], { type: codeMime }), codeFile)} className={btn}>
                  {codeFile}
                </button>
              </div>
            </div>
            <Segmented
              label="Code format"
              value={codeTab}
              options={[
                { id: 'css' as CodeTab, label: 'CSS' },
                { id: 'html' as CodeTab, label: 'HTML' },
                { id: 'react' as CodeTab, label: 'React' },
                { id: 'svg' as CodeTab, label: 'SVG' },
              ]}
              onChange={setCodeTab}
            />
            <pre className="max-h-64 overflow-auto rounded-md border border-neutral-200 bg-neutral-50 p-3 text-[11px] leading-relaxed font-mono text-neutral-800 whitespace-pre-wrap break-all" tabIndex={0} aria-label={`${codeTab.toUpperCase()} code`}>
              {code}
            </pre>
            <p className="text-[11px] text-neutral-500">
              CSS and HTML use native gradients plus a tiny inline texture tile. No external files, fonts or scripts. Motion respects <code>prefers-reduced-motion</code>.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
