# Improvement 024: URL routing in the web UI

- **Status:** Open
- **Severity:** Medium
- **Area:** `apps/web/src/app/app.tsx`, `apps/web/src/app/components/projects-view.tsx`
- **Target stage:** Any

## Problem

The web UI has no routes. Which view is open (`chat` or `projects`), the open project, and the active project tab are React state in `App`, so:

- The browser Back and Forward buttons leave the app instead of stepping through views.
- A reload returns to the Chat view, even when a project page was open.
- A project page or a conversation cannot be bookmarked or opened in a second tab.
- Tests and screenshots have to click through the UI to reach a state.

## Proposed fix

- Use routes that carry only opaque ids, never names, paths, or question text:
  - `/chat` and `/chat/:conversationId`
  - `/projects` and `/projects/:projectId`, with the tab as `/projects/:projectId/sources|activity|settings`
- Pick a router library with an exact version pin and record the choice in a decision (the UI library is in [decision 0015](../../decisions/0015-web-ui-component-library.md)). A small hand-written hash router is the alternative if the dependency is not wanted.
- History-mode URLs need no server change: `docker/web/nginx.conf.template` already falls back to `index.html`, and the Vite dev and preview servers do too. A hash router avoids even that.
- Replace the `view`, `openProjectId`, and tab state with the URL. An unknown project id or conversation id shows the overview or a short "not found" message instead of an empty page.
- Keep the chat scope (the "Ask about" project) in sync with `/projects/:projectId` through "Ask in chat", which navigates to `/chat`.
- Check the interaction with the security headers and CSP work ([security 004](../security/004-security-headers-csp.md)); the router must not need inline scripts.

## Tests

- Opening `/projects/:id/activity` renders that tab; Back returns to the previous view.
- An unknown id falls back without an error screen.
- Deleting the open project navigates to `/projects`.
- No route, link, or `document.title` contains a name, a path, or question text.

## Related

- [008-pagination.md](008-pagination.md)
