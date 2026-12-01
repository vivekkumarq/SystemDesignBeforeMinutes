```flow
{"title": "The checks one API call passes through",
 "nodes": {"u": "📱 Client@0,50", "idp": "🔐 Identity provider@33,0", "gw": "🚪 API gateway@33,62", "svc": "🖥️ Orders service@70,62", "db": "🗄️ Database@100,62"},
 "steps": [
  {"t": "Log in", "s": "**Authentication**: the user proves who they are (password plus OTP) and receives a signed, short-lived token.", "go": ["u>idp: password + OTP", "idp>u: JWT (15 min)"]},
  {"t": "Call with a token", "s": "Every request carries the token. The gateway checks its signature and expiry without a database call.", "go": "u>gw: GET /orders + token", "note": {"gw": "+token valid"}},
  {"t": "Rate limit", "s": "The gateway also counts requests per user and blocks floods.", "note": {"gw": "42 / 100 per min"}},
  {"t": "Authorisation", "s": "**Authorisation**: the service only returns orders that belong to user 7.", "go": ["gw>svc: user 7", "svc>db: WHERE user_id = 7", "db>svc: rows", "svc>u: your orders"]},
  {"t": "Someone else's order", "tag": "result", "s": "Asking for order 999, which belongs to another user, is refused, even with a valid token.", "go": ["u>gw: GET /orders/999", "gw>svc", "svc>u!: 403 not yours"], "k": "Authentication is who you are. Authorisation is what you're allowed to touch. Check both on every request, on the server."}
 ]}
```

An API is a door into your system. Securing it means answering three questions on every request: who's calling (authentication), what are they allowed to do (authorisation), and how much (rate limiting). On top of that, protect data in transit and check everything that comes in.

## Authentication: who are you?

### API keys
A long random secret identifying a client application.
- Simple; good for server-to-server and identifying a calling application.
- Weak alone: no user identity, often long-lived, leak easily. Send only in headers over TLS, store only hashed, allow rotation, scope per environment.

> [!REAL] A society gate pass
> A gate pass shows which flat you belong to, but anyone who picks it up can use it. API keys identify the calling app; keep them secret and rotate them.

### Sessions (cookie-based)
After login, the server stores a session and gives the browser a session ID cookie.
- Easy to revoke (delete the session).
- Needs a shared session store when servers scale out.
- Protect cookies with `HttpOnly`, `Secure`, `SameSite`; defend against CSRF.

> [!REAL] The wristband at a concert
> After checking your ticket once at the entrance, you get a wristband and walk freely between areas. The cookie is the wristband; the server remembers which wristband belongs to whom.

### Tokens (JWT)
A signed token carrying claims (`sub`, `exp`, `scope`). Services verify the signature locally without a database lookup.

```text
header.payload.signature
{"sub":"user_42","scope":"orders:read","exp":1767225600}
```

- **Pros:** stateless verification, scales well, works across services.
- **Cons:** hard to revoke before expiry. Use short-lived access tokens (5–15 minutes) plus refresh tokens that *can* be revoked. Never put secrets in the payload (it's only encoded, not encrypted). Pin the algorithm; never accept `alg: none`.

> [!REAL] A signed boarding pass
> A boarding pass carries your name, flight and seat, signed by the airline. Any gate can check it without calling the check-in desk. A JWT carries the user's ID and roles, signed so it can't be altered.

### OAuth 2.0 and OpenID Connect
- **OAuth 2.0** is for **delegated authorisation**: let an app act on a user's behalf with limited scopes, without seeing the user's password ("allow this app to read your calendar").
- **OpenID Connect** adds **authentication** on top: an ID token telling the app who the user is ("Sign in with Google").
- Common flows: **Authorization Code + PKCE** for web and mobile apps; **Client Credentials** for service-to-service.

> [!REAL] "Sign in with Google"
> When a new app asks to "Sign in with Google", Google tells the app who you are without ever showing it your Google password. It's like a valet key that drives the car but can't open the boot.

### Mutual TLS (mTLS)
Both client and server present certificates. Strong identity for service-to-service traffic, often automated by a service mesh.

> [!REAL] Both sides show ID
> At a high-security office, the guard shows his badge and you show yours. In mTLS both client and server present certificates, which is common between internal services.

## Authorisation: what may you do?

- **RBAC (role-based):** permissions attached to roles (admin, editor, viewer). Simple and common.
- **ABAC (attribute-based):** rules over attributes ("managers may approve expenses under ₹50,000 in their own department").
- **ReBAC (relationship-based):** permissions from relationships ("can edit if owner of the folder that contains the doc"), as in Google Zanzibar-style systems.
- **Scopes** in OAuth tokens limit what a token can do.

> [!WARNING] The most common API vulnerability
> **Broken object-level authorisation (BOLA/IDOR):** the API checks that you're logged in but not that order `981` belongs to you, so changing the ID in the URL exposes other users' data. Check ownership on every object access, server-side.

Where to enforce:
- **Gateway:** coarse checks (valid token, required scope).
- **Service:** fine-grained checks (does this user own this resource?). Never rely on the gateway alone.

> [!REAL] Your office access card
> Your card opens the main door (authenticated) but not the server room (not authorised). Checking "who you are" and "what you may do" are separate steps.

## Rate limiting and quotas

Protect the system from abuse, accidental overload and noisy neighbours.

- **Dimensions:** per user, per API key, per IP, per endpoint (stricter for login and expensive search), per tenant.
- **Response:** `429 Too Many Requests` with `Retry-After` and headers like `X-RateLimit-Remaining`.
- **Algorithms:** token bucket, leaky bucket, fixed window, sliding window. See [Rate Limiting Algorithms](#/l/08-distributed/rate-limiting).
- **Where:** at the edge or gateway for broad limits; inside services for business quotas; a shared store such as Redis for distributed counters.

## Protecting data and inputs

- **TLS everywhere**, including internal traffic where possible (mTLS).
- **Validate all input** against a schema: types, lengths, ranges, allowed values. Reject unknown fields to prevent mass assignment.
- **Parameterised queries** to prevent SQL injection; encode output to prevent XSS.
- **Limit payload sizes**, page sizes and query complexity (especially GraphQL depth and cost).
- **Don't leak internals** in error messages or stack traces.
- **Secrets** in a secrets manager, never in code or logs; rotate them.
- **CORS** configured narrowly for browser clients.
- **Webhook security:** sign payloads with HMAC and a timestamp; verify and reject old timestamps to stop replays.

## Auditing and monitoring

- Log authentication events, permission denials and sensitive actions with request IDs (but never log tokens, passwords or full card numbers).
- Alert on anomalies: spikes in 401/403, unusual geographies, a key suddenly calling new endpoints.

## Typical layered setup

```mermaid
flowchart LR
  C[Client] --> CDN["CDN / WAF<br/>DDoS, bot rules, IP rate limits"]
  CDN --> GW["API gateway<br/>TLS, token validation, scopes, per-key quotas"]
  GW --> S["Service<br/>object-level authz, input validation"]
  S --> DB[(Database<br/>least-privilege credentials)]
```

> [!INTERVIEW] Security in one breath
> "Users sign in through OIDC; the app gets a 10-minute access JWT and a revocable refresh token. The gateway validates signature, expiry and scopes and applies per-user rate limits in Redis. Each service checks ownership of the specific resource. Service-to-service calls use mTLS through the mesh."

## Key takeaways

- Authentication: API keys, sessions, JWTs, OAuth/OIDC, mTLS, each with its trade-offs.
- Authorisation must check object ownership in the service, not only at the gateway.
- Rate-limit by user, key, IP and endpoint; respond with 429 and Retry-After.
- Validate inputs, encrypt in transit, guard secrets and audit sensitive actions.
