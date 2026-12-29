import { FormEvent, ReactNode, useState } from 'react';
import { AlertIcon, EyeIcon, EyeOffIcon, LockIcon } from './Icons';

const EXPECTED_HASH = '56ceb8a0003988b825092051620cff1220be3ea620f62b66fa26bbcda79bc8a3';
const STORAGE_KEY = 'designhub_unlocked_v1';

// Pure-JS SHA-256 fallback for insecure HTTP contexts where crypto.subtle is unavailable
function sha256Fallback(bytes: Uint8Array): string {
  const K: number[] = [];
  const H: number[] = [];
  const isPrime = (n: number) => {
    for (let i = 2; i * i <= n; i++) if (n % i === 0) return false;
    return true;
  };
  for (let n = 2; K.length < 64; n++) {
    if (!isPrime(n)) continue;
    if (H.length < 8) H.push(((Math.sqrt(n) % 1) * 0x100000000) >>> 0);
    K.push(((Math.cbrt(n) % 1) * 0x100000000) >>> 0);
  }
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const buf = new Uint8Array(paddedLen);
  buf.set(bytes);
  buf[bytes.length] = 0x80;
  const view = new DataView(buf.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  const rotr = (n: number, x: number) => (x >>> n) | (x << (32 - n));
  const W = new Uint32Array(64);
  for (let off = 0; off < paddedLen; off += 64) {
    for (let i = 0; i < 16; i++) W[i] = view.getUint32(off + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(7, W[i - 15]) ^ rotr(18, W[i - 15]) ^ (W[i - 15] >>> 3);
      const s1 = rotr(17, W[i - 2]) ^ rotr(19, W[i - 2]) ^ (W[i - 2] >>> 10);
      W[i] = (W[i - 16] + s0 + W[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(6, e) ^ rotr(11, e) ^ rotr(25, e);
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + K[i] + W[i]) >>> 0;
      const S0 = rotr(2, a) ^ rotr(13, a) ^ rotr(22, a);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0;
      d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    const vals = [a, b, c, d, e, f, g, h];
    for (let i = 0; i < 8; i++) H[i] = (H[i] + vals[i]) >>> 0;
  }
  return H.map((v) => v.toString(16).padStart(8, '0')).join('');
}

async function sha256Hex(input: string): Promise<string> {
  const encoded = new TextEncoder().encode(input);
  if (typeof window !== 'undefined' && window.crypto?.subtle?.digest) {
    const digest = await window.crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return sha256Fallback(encoded);
}

function readUnlockedState(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === EXPECTED_HASH;
  } catch {
    return false;
  }
}

export interface PasswordGateProps {
  children: (onLock: () => void) => ReactNode;
}

export function PasswordGate({ children }: PasswordGateProps) {
  const [unlocked, setUnlocked] = useState<boolean>(readUnlockedState);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shakeCount, setShakeCount] = useState(0);
  const [checking, setChecking] = useState(false);

  const handleLock = () => {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* ignore storage errors in private mode */
    }
    setPassword('');
    setShowPassword(false);
    setError(null);
    setUnlocked(false);
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (checking) return;
    setChecking(true);
    try {
      const hash = await sha256Hex(password);
      if (hash === EXPECTED_HASH) {
        try {
          localStorage.setItem(STORAGE_KEY, EXPECTED_HASH);
        } catch {
          /* keep unlocked in memory if storage is blocked */
        }
        setError(null);
        setPassword('');
        setUnlocked(true);
      } else {
        setError('Incorrect password. Please try again.');
        setShakeCount((n) => n + 1);
      }
    } finally {
      setChecking(false);
    }
  };

  if (unlocked) {
    return <>{children(handleLock)}</>;
  }

  return (
    <div className="min-h-[100svh] bg-canvas text-ink flex items-center justify-center p-4">
      <main
        key={shakeCount}
        className={`max-w-md w-full bg-surface border border-neutral-200 rounded-lg shadow-elevation-3 p-6 sm:p-8 space-y-6 ${
          shakeCount > 0 ? 't-shake' : 't-modal'
        }`}
        aria-label="Password protected workspace"
      >
        <div className="space-y-3">
          <div
            className="w-11 h-11 rounded-squircle-sm bg-neutral-900 text-neutral-50 flex items-center justify-center shadow-elevation-1"
            aria-hidden="true"
          >
            <LockIcon className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-neutral-900 tracking-tight leading-tight">Design Hub</h1>
            <p className="text-sm text-neutral-600 mt-1">
              Enter password to access the Knowledge Map &amp; FontGen Studio.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="workspace-password" className="block text-xs font-medium text-neutral-700">
              Password
            </label>
            <div className="relative">
              <input
                id="workspace-password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (error) setError(null);
                }}
                autoFocus
                autoComplete="current-password"
                required
                placeholder="Enter password"
                aria-invalid={error ? 'true' : undefined}
                className="w-full min-h-[48px] pl-3.5 pr-12 rounded-md border border-neutral-300 bg-surface-subtle text-sm text-neutral-900 placeholder:text-neutral-500 focus:bg-surface focus:border-neutral-900 transition-colors"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                title={showPassword ? 'Hide password' : 'Show password'}
                className="t-press absolute right-0 top-1/2 -translate-y-1/2 min-w-[48px] min-h-[48px] rounded-md flex items-center justify-center text-neutral-500 hover:text-neutral-900"
              >
                <span key={showPassword ? 'hide' : 'show'} className="t-icon-swap inline-flex">
                  {showPassword ? <EyeOffIcon className="w-4 h-4" /> : <EyeIcon className="w-4 h-4" />}
                </span>
              </button>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-center gap-2 text-xs font-medium text-red-800 bg-red-50 border border-red-200 rounded-md px-3 py-2.5"
            >
              <AlertIcon className="w-4 h-4 shrink-0 text-red-700" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={checking || !password}
            className="t-press w-full min-h-[48px] rounded-md bg-primary-600 hover:bg-primary-700 disabled:opacity-60 text-white text-sm font-medium shadow-elevation-1 transition-colors"
          >
            {checking ? 'Checking…' : 'Unlock'}
          </button>
        </form>
      </main>
    </div>
  );
}
