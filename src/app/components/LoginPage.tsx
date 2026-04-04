import { useState, FormEvent } from 'react';
import { useAuth } from '../context/AuthContext';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';

export function LoginPage() {
  const { login } = useAuth();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error,    setError]    = useState('');
  const [loading,  setLoading]  = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      await login(username.trim(), password);
      // On success AuthContext sets token → App renders dashboard automatically
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      <div className="w-full max-w-sm space-y-6">

        {/* Brand header */}
        <div className="text-center space-y-1">
          {/* Simple 3-line "hamburger" logo mark */}
          <div className="flex flex-col gap-[5px] items-center mb-4">
            <span className="w-8 h-[3px] bg-foreground rounded block" />
            <span className="w-8 h-[3px] bg-foreground rounded block" />
            <span className="w-8 h-[3px] bg-foreground rounded block" />
          </div>
          <h1 className="text-2xl">Disk Allocation Dashboard</h1>
          <p className="text-muted-foreground text-sm">Sign in with your client credentials</p>
        </div>

        {/* Login card */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base font-medium">Sign in</CardTitle>
          </CardHeader>

          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4">

              {/* Username */}
              <div className="space-y-1.5">
                <label htmlFor="username" className="text-sm font-medium">
                  Username
                </label>
                <input
                  id="username"
                  type="text"
                  autoComplete="username"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="your-username"
                  className="
                    w-full h-10 px-3 rounded-md border border-border
                    bg-input-background text-foreground text-sm
                    placeholder:text-muted-foreground
                    focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-1
                    disabled:opacity-50 transition-colors
                  "
                  disabled={loading}
                />
              </div>

              {/* Password */}
              <div className="space-y-1.5">
                <label htmlFor="password" className="text-sm font-medium">
                  Password
                </label>
                <input
                  id="password"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="
                    w-full h-10 px-3 rounded-md border border-border
                    bg-input-background text-foreground text-sm
                    placeholder:text-muted-foreground
                    focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-1
                    disabled:opacity-50 transition-colors
                  "
                  disabled={loading}
                />
              </div>

              {/* Error message */}
              {error && (
                <div className="
                  text-sm text-destructive-foreground bg-destructive/10
                  border border-destructive/30 rounded-md px-3 py-2
                ">
                  {error}
                </div>
              )}

              {/* Submit */}
              <button
                type="submit"
                disabled={loading || !username || !password}
                className="
                  w-full h-10 rounded-md bg-primary text-primary-foreground
                  text-sm font-medium transition-opacity
                  hover:opacity-90 active:opacity-80
                  disabled:opacity-40 disabled:cursor-not-allowed
                "
              >
                {loading ? 'Signing in…' : 'Sign in'}
              </button>

            </form>
          </CardContent>
        </Card>

        <p className="text-center text-xs text-muted-foreground">
          Contact your administrator if you have trouble signing in.
        </p>
      </div>
    </div>
  );
}
