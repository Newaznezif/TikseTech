# Supabase password-recovery email configuration

TIKSE TECH sends password-reset requests to:

`https://tikse-tech.app.aletcloud.com/auth/confirm?next=%2Fupdate-password`

The application endpoint accepts both Supabase PKCE authorization-code links and token-hash recovery links. The token-hash template below is recommended for server-rendered applications because it verifies the recovery token on the server and writes the resulting session cookies to the redirect response.

## Supabase dashboard

In **Authentication → URL Configuration**:

- Site URL: `https://tikse-tech.app.aletcloud.com`
- Allowed redirect URLs should include:
  - `https://tikse-tech.app.aletcloud.com/auth/callback`
  - `https://tikse-tech.app.aletcloud.com/auth/confirm`
  - `https://tikse-tech.app.aletcloud.com/**`

## Reset Password email template

In **Authentication → Emails → Reset Password**, use:

```html
<h2>Reset your password</h2>

<p>We received a request to reset your TIKSE TECH password. Follow the link below to choose a new one.</p>

<p>
  <a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&amp;type=recovery&amp;next=%2Fupdate-password">
    Reset password
  </a>
</p>

<p>If you did not request this change, you can ignore this email.</p>
```

The template uses `{{ .SiteURL }}` and `{{ .TokenHash }}`; do not replace the production Site URL with localhost. Supabase's token hash is single-use and expires according to the project's Auth email settings.

## Application behavior

1. `requestPasswordReset` builds its redirect from `appUrl`, which is pinned to the AletCloud production origin in production builds.
2. `/auth/confirm` validates the recovery token (or exchanges a PKCE code), persists Supabase session cookies on the redirect response, and only allows the user to continue to `/update-password`.
3. `/update-password` requires a verified Supabase user session.
4. `updateRecoveredPassword` calls `auth.updateUser({ password })`, signs out the recovery session, and redirects to sign-in.

After changing the email template or deploying code, request a **new** reset email. Previously issued or expired links cannot be reused.
