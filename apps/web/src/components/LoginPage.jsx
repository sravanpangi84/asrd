import { useState } from 'react';
import { apiRequest } from '../api.js';
import { GovtEmblem } from './Icons.jsx';

/**
 * Glassmorphic entry authentication page supporting standard username/password
 * sign-in, new user registration, and 6-digit OTP sign-in.
 */
export function LoginPage({ onLoginSuccess, lang, setLang, t }) {
  const [mode, setMode] = useState('password'); // password | otp | register
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');

  // New user registration fields
  const [regFullName, setRegFullName] = useState('');
  const [regUsername, setRegUsername] = useState('');
  const [regContact, setRegContact] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirm, setRegConfirm] = useState('');

  // OTP login fields
  const [otpIdentifier, setOtpIdentifier] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [otpSent, setOtpSent] = useState(false);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  function switchMode(nextMode) {
    setMode(nextMode);
    setError('');
    setInfo('');
  }

  async function handlePasswordLogin(e) {
    e.preventDefault();
    setError('');
    setInfo('');
    setBusy(true);
    try {
      const res = await apiRequest('/auth/app-login', {
        method: 'POST',
        body: { identifier, password }
      });
      onLoginSuccess(res.token, res.account);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleRegister(e) {
    e.preventDefault();
    setError('');
    setInfo('');
    if (regPassword !== regConfirm) {
      setError(t.passwordsMustMatch);
      return;
    }
    setBusy(true);
    try {
      const res = await apiRequest('/auth/register', {
        method: 'POST',
        body: {
          fullName: regFullName,
          username: regUsername,
          contact: regContact,
          password: regPassword
        }
      });
      onLoginSuccess(res.token, res.account);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleRequestOtp(e) {
    e.preventDefault();
    setError('');
    setInfo('');
    setBusy(true);
    try {
      const res = await apiRequest('/auth/otp/request', {
        method: 'POST',
        body: { identifier: otpIdentifier }
      });
      setOtpSent(true);
      setInfo(res.message);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleVerifyOtp(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await apiRequest('/auth/otp/verify', {
        method: 'POST',
        body: { identifier: otpIdentifier, otp: otpCode }
      });
      onLoginSuccess(res.token, res.account);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login-page-wrap">
      <div className="card login-card">
        <div className="govt-tricolor-strip login-tricolor" aria-hidden="true" />
        <div className="login-region-bar">
          <span>{t.portalTopRegion}</span>
          <span className="portal-badge-pill">{t.portalBadge}</span>
        </div>
        <div className="login-top-row">
          <div className="login-brand-lockup">
            <GovtEmblem size={54} className="login-emblem" />
            <div>
              <h1 className="login-title">{t.appName}</h1>
              <p className="muted" style={{ margin: '0.15rem 0 0' }}>{t.appSubtitle}</p>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setLang(lang === 'en' ? 'te' : 'en')}
          >
            {lang === 'en' ? 'తెలుగు' : 'English'}
          </button>
        </div>

        <div className="login-tabs" role="tablist" aria-label="Sign in options">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'password'}
            className={`login-tab ${mode === 'password' ? 'active' : ''}`}
            onClick={() => switchMode('password')}
          >
            {t.loginTab}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'otp'}
            className={`login-tab ${mode === 'otp' ? 'active' : ''}`}
            onClick={() => switchMode('otp')}
          >
            {t.otpLoginTab}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'register'}
            className={`login-tab ${mode === 'register' ? 'active' : ''}`}
            onClick={() => switchMode('register')}
          >
            {t.newRegisterTab}
          </button>
        </div>

        {error && (
          <div className="login-alert login-alert-error">
            <div>{error}</div>
            {mode === 'otp' && error.toLowerCase().includes('register') && (
              <button
                type="button"
                className="btn btn-sm"
                style={{ marginTop: '0.45rem' }}
                onClick={() => {
                  setRegUsername(otpIdentifier.includes('@') ? '' : otpIdentifier);
                  setRegContact(otpIdentifier.includes('@') ? otpIdentifier : '');
                  switchMode('register');
                }}
              >
                {t.newRegisterTab} →
              </button>
            )}
          </div>
        )}

        {info && <div className="login-alert login-alert-info">{info}</div>}

        {mode === 'password' && (
          <form onSubmit={handlePasswordLogin} className="grid" style={{ gap: '0.75rem' }}>
            <div>
              <label>{t.usernameOrEmail}</label>
              <input
                type="text"
                required
                autoComplete="username"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="sravanpangi"
              />
            </div>
            <div>
              <label>{t.passwordLabel}</label>
              <input
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
              />
            </div>
            <button type="submit" className="btn btn-primary" disabled={busy} style={{ width: '100%' }}>
              {busy ? t.pleaseWait : t.signInBtn}
            </button>
            <div className="login-links-row">
              <button type="button" className="link-btn" onClick={() => switchMode('otp')}>
                {t.useOtpInstead}
              </button>
              <button type="button" className="link-btn" onClick={() => switchMode('register')}>
                {t.createNewAccount}
              </button>
            </div>
          </form>
        )}

        {mode === 'otp' && (
          <div className="grid" style={{ gap: '0.75rem' }}>
            <form onSubmit={handleRequestOtp} className="grid" style={{ gap: '0.65rem' }}>
              <div>
                <label>{t.otpIdentifierLabel}</label>
                <input
                  type="text"
                  required
                  value={otpIdentifier}
                  onChange={(e) => {
                    setOtpIdentifier(e.target.value);
                    if (otpSent) {
                      setOtpSent(false);
                      setOtpCode('');
                    }
                  }}
                  placeholder={t.otpIdentifierPlaceholder}
                />
              </div>
              <button type="submit" className="btn btn-accent" disabled={busy} style={{ width: '100%' }}>
                {otpSent ? t.resendOtpBtn : t.sendOtpBtn}
              </button>
            </form>

            {otpSent && (
              <form onSubmit={handleVerifyOtp} className="grid" style={{ gap: '0.65rem', borderTop: '1px solid var(--border)', paddingTop: '0.75rem' }}>
                <div>
                  <label>{t.enterOtpLabel}</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]{6}"
                    maxLength={6}
                    required
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value)}
                    placeholder="123456"
                  />
                </div>
                <button type="submit" className="btn btn-primary" disabled={busy} style={{ width: '100%' }}>
                  {busy ? t.pleaseWait : t.verifyOtpBtn}
                </button>
              </form>
            )}
          </div>
        )}

        {mode === 'register' && (
          <form onSubmit={handleRegister} className="grid" style={{ gap: '0.7rem' }}>
            <div>
              <label>{t.fullNameLabel}</label>
              <input
                type="text"
                required
                value={regFullName}
                onChange={(e) => setRegFullName(e.target.value)}
                placeholder="Full Name"
              />
            </div>
            <div>
              <label>{t.usernameLabel}</label>
              <input
                type="text"
                required
                autoComplete="username"
                value={regUsername}
                onChange={(e) => setRegUsername(e.target.value)}
                placeholder="e.g. ravi_kumar"
              />
            </div>
            <div>
              <label>{t.contactOptionalLabel}</label>
              <input
                type="text"
                required
                value={regContact}
                onChange={(e) => setRegContact(e.target.value)}
                placeholder="email@example.com or phone"
              />
            </div>
            <div>
              <label>{t.passwordLabel}</label>
              <input
                type="password"
                required
                minLength={6}
                autoComplete="new-password"
                value={regPassword}
                onChange={(e) => setRegPassword(e.target.value)}
                placeholder="Min 6 characters"
              />
            </div>
            <div>
              <label>{t.confirmPasswordLabel}</label>
              <input
                type="password"
                required
                minLength={6}
                autoComplete="new-password"
                value={regConfirm}
                onChange={(e) => setRegConfirm(e.target.value)}
                placeholder="Re-enter password"
              />
            </div>
            <button type="submit" className="btn btn-primary" disabled={busy} style={{ width: '100%' }}>
              {busy ? t.pleaseWait : t.registerSubmitBtn}
            </button>
          </form>
        )}

        <div className="login-govt-footer">
          {t.footerPortalNote}
        </div>
      </div>
    </div>
  );
}
