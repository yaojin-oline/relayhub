# RelayHub telemetry Worker

Requires Node.js 20+, Cloudflare account with Workers/D1 and Rate Limiting bindings.

```sh
npm ci
npx wrangler d1 create relayhub-telemetry
# Paste the returned database_id into wrangler.toml.
npx wrangler d1 execute relayhub-telemetry --remote --file=schema.sql
npx wrangler d1 execute relayhub-telemetry --remote --file=seed.sql
npx wrangler secret put ADMIN_KEY
npx tsc --noEmit
npm test
npx wrangler deploy
```

Configure the deployed HTTPS endpoint in RelayHub settings. ADMIN_KEY is used only by
GET /v1/stats (Authorization: Bearer ...); never distribute it with clients.
POST /v1/beat returns 204; GET /v1/config is public and cached for 300 seconds.
Config values in D1 are JSON literals, e.g. `"1.1.0"`, `6`, `{}`, `null`.
Set update_url to the official HTTPS release page before announcing updates.

BEAT_LIMITER uses Cloudflare's native per-location, 30 requests / 60 seconds IP
rate limiting binding (Cloudflare approximate counter semantics, not a global strict quota).
The binding is required: missing/unavailable limiter fails closed with 503.
Country is derived only from request.cf.country. IP is used transiently by the
limiter and is never written to D1. Application logging is disabled. Do not enable
request/body logging or Logpush fields containing IPs. Stats expose aggregates only;
features_rate is a fraction from 0 to 1. DAU/WAU/MAU use UTC calendar days (1/7/30).

The root README documents every permitted telemetry field and opt-out behavior.
