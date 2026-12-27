# Changelog

## [2.1.0] - 2026-12-27
- Added an **Active calendars** section to the ICS Calendar Export page showing all active calendar subscriptions with status, creation/last-used metadata, on-demand private URL copy/open, and revocation with inline confirmation (closes #3).
- Added user-scoped plugin storage routes (`GET /calendars`, `POST /calendars`, `GET /calendars/:id/url`, `DELETE /calendars/:id`) so private feed tokens are never exposed in list responses or DOM.
- Automatically reconciles stored subscriptions against Oryven Personal API Keys, hiding revoked keys and surfacing legacy active calendar feeds for easy revocation.

## [2.0.1] - 2026-12-20
- Added UTF-8-safe RFC 5545 75-octet line folding to generated `.ics` calendar feeds (Oryven #174).

## [2.0.0] - 2026-12-20
- Migrated ICS feed endpoint directly into the plugin via Oryven Plugin API v0.2.0 (`/api/v1/p/oryven-plugin-ics-calendar/feed.ics`), resolving #1.
- Cleaned up event summaries (`Show S04E10 – Episode title`), omitting TMDB placeholder names (`Episodio N`, `Episode N`, `TBA`) and adding `CATEGORIES` for movies vs episodes.
- Updated manifest with `api.routes`, `calendar.read`, and `repositoryUrl`.

## [1.1.0] - 2026-12-15
- Added subscribable ICS calendar UI with EN/IT localization.
