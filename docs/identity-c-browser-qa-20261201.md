# MZcode — Identity C browser QA | 2026-12-01
## Scope
Isolated candidate, source commit 37ce5cbcc46bc364b35aae7b0bc58999f6f766dc. No main merge, production deployment or production contact data.
## Method
Node 22.16; local Chromium through Playwright. GitHub DNS and browser localhost navigation blocked; retrieved exact source via connector, checked Git blob hashes and rendered with Node. Browser used set_content with embedded original SVG bytes and actual catalog.js, mocked fetch and UUID fallback if unavailable, no real API request. Not full build.mjs output.
## Findings
Baseline 72/76: mobile navigation links 25.19px high on 4 viewports. Fixed with native details/summary menu and 44px links. Switched homepage header, hero and favicon to existing original gold SVG (not redrawn), leaving rest of site unchanged.
## Retest
84/84: 1440x900, 1024x768, 768x1024, 701x900 each 9/9; 412x915, 390x844, 360x800, 320x640 each 12/12. Checks: no horizontal overflow, logo rendering, main target sizes, contact CTA, invalid reply rejection, simulated successful receipt and payload, duplicate suppression, simulated failure retaining input, no page JS errors or external requests; mobile additionally menu opens/closes and nav targets >=44px. Local source SHA 3846b37ebd3fb43940dcaad497acc4ae099670ef; gold logo SHA debf8356f9218c05e656dace0ed8c30f9d91a95b.
## Color
Defined gold/background 13.63:1; muted/surface 9.47:1; white/surface 16.42:1; button text/gold 13.18:1. These are selected color pairs, not full accessibility audit.
## Remaining gates
NOT VERIFIED: full npm test/build, actual HTTP preview, production-like CSP and injected floating assistant, real backend/D1/email, page speed over real network, actual phones and other browser engines, sitewide brand consistency. Existing maintenance routing and production deployment must be checked independently. No release before these gates.
## Decision
PASS scoped browser UI with mock; HOLD production. No added cost.
