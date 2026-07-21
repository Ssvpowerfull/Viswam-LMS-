import { Eye, EyeOff, Loader2, Mail, Lock, AlertCircle } from "lucide-react";

export type AuthLoginFormData = {
  username: string;
  password: string;
};

type AuthLoginFormProps = {
  formData: AuthLoginFormData;
  onChange: (data: AuthLoginFormData) => void;
  showPassword: boolean;
  onTogglePassword: () => void;
  isLoading: boolean;
  error: string;
  onSubmit: (e: React.FormEvent) => void;
  onForgotPassword: () => void;
};

/** Premium-styled login form — shared by desktop (.exe) and web auth shells. */
export function AuthLoginForm({
  formData,
  onChange,
  showPassword,
  onTogglePassword,
  isLoading,
  error,
  onSubmit,
  onForgotPassword,
}: AuthLoginFormProps) {
  return (
    <>
      {error ? (
        <div className="vd-auth-error" role="alert">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      <form onSubmit={onSubmit} className="vd-auth-form">
        <div className="vd-auth-field">
          <label htmlFor="username" className="vd-auth-label">
            Username
          </label>
          <div className="vd-auth-input-wrap">
            <Mail className="vd-auth-input-icon" />
            <input
              id="username"
              name="username"
              type="text"
              autoComplete="username"
              value={formData.username}
              onChange={(e) => onChange({ ...formData, username: e.target.value })}
              placeholder="Enter your username"
              className="vd-auth-input"
              required
            />
          </div>
        </div>

        <div className="vd-auth-field">
          <label htmlFor="password" className="vd-auth-label">
            Password
          </label>
          <div className="vd-auth-input-wrap">
            <Lock className="vd-auth-input-icon" />
            <input
              id="password"
              name="password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              value={formData.password}
              onChange={(e) => onChange({ ...formData, password: e.target.value })}
              placeholder="Enter your password"
              className="vd-auth-input vd-auth-input--password"
              required
            />
            <button
              type="button"
              onClick={onTogglePassword}
              className="vd-auth-toggle-pw"
              aria-label={showPassword ? "Hide password" : "Show password"}
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>

        <div className="vd-auth-row">
          <label className="vd-auth-remember">
            <input type="checkbox" name="remember" />
            Remember me
          </label>
          <button type="button" className="vd-auth-forgot" onClick={onForgotPassword}>
            Forgot password?
          </button>
        </div>

        <button type="submit" className="vd-auth-submit" disabled={isLoading}>
          {isLoading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Signing in…
            </>
          ) : (
            "Sign in"
          )}
        </button>
      </form>
    </>
  );
}
