import { useState } from 'react';
import { Button, ErrorText } from './UI.jsx';
import {
  isSupabaseConfigured,
  sendMagicLink,
  signInWithEmail,
  signInWithGoogle,
  signUpWithEmail,
} from '../online/supabase.js';

const inputClass =
  'w-full rounded-xl bg-black/30 px-4 py-3 text-base text-white placeholder-white/40 outline-none ring-1 ring-white/15 focus:ring-2 focus:ring-amber-400';

/** Sign-in / sign-up form: Google, email + password, or email link. */
export default function SignIn({ onDone }) {
  const [mode, setMode] = useState('signin'); // 'signin' | 'signup' | 'magic'
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  if (!isSupabaseConfigured) {
    return (
      <p className="text-white/70">
        Online features aren&apos;t set up yet. The app owner needs to add the Supabase keys (see README).
      </p>
    );
  }

  async function run(fn) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await fn();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  function submit(e) {
    e.preventDefault();
    if (!email.includes('@')) return setError('Enter a valid email.');
    if (mode !== 'magic' && password.length < 6) return setError('Password must be at least 6 characters.');

    run(async () => {
      if (mode === 'signin') {
        await signInWithEmail(email, password);
        onDone?.();
      } else if (mode === 'signup') {
        const result = await signUpWithEmail(email, password, username);
        if (result?.session) onDone?.();
        else setMessage('Account created! Check your email and tap the link to confirm, then sign in.');
      } else {
        await sendMagicLink(email);
        setMessage('Check your email for a sign-in link.');
      }
    });
  }

  return (
    <div className="space-y-4">
      <Button variant="secondary" className="w-full bg-white !text-slate-900 hover:bg-white/90" disabled={busy} onClick={() => run(signInWithGoogle)}>
        <svg viewBox="0 0 48 48" className="h-5 w-5" aria-hidden="true">
          <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
          <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
          <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
          <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
        </svg>
        Continue with Google
      </Button>

      <div className="flex items-center gap-3 text-xs uppercase tracking-widest text-white/40">
        <span className="h-px flex-1 bg-white/15" />
        or
        <span className="h-px flex-1 bg-white/15" />
      </div>

      <form onSubmit={submit} className="space-y-3">
        {mode === 'signup' && (
          <input
            className={inputClass}
            placeholder="Player name"
            maxLength={24}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            autoComplete="nickname"
          />
        )}
        <input
          className={inputClass}
          type="email"
          placeholder="Email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          autoComplete="email"
          inputMode="email"
        />
        {mode !== 'magic' && (
          <input
            className={inputClass}
            type="password"
            placeholder="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
          />
        )}
        <ErrorText>{error}</ErrorText>
        {message && (
          <p className="rounded-xl bg-emerald-500/15 px-3 py-2 text-sm font-semibold text-emerald-200">{message}</p>
        )}
        <Button type="submit" variant="primary" className="w-full" disabled={busy}>
          {busy ? 'Please wait…' : mode === 'signin' ? 'Sign In' : mode === 'signup' ? 'Create Account' : 'Email Me a Link'}
        </Button>
      </form>

      <div className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-sm font-semibold text-sky-300">
        {mode !== 'signin' && (
          <button type="button" onClick={() => setMode('signin')}>
            Sign in with password
          </button>
        )}
        {mode !== 'signup' && (
          <button type="button" onClick={() => setMode('signup')}>
            Create an account
          </button>
        )}
        {mode !== 'magic' && (
          <button type="button" onClick={() => setMode('magic')}>
            Email me a sign-in link
          </button>
        )}
      </div>
    </div>
  );
}