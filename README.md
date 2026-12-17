# Context Grabber

A browser extension for turning a bug you can see into a report someone else can investigate.

[Local setup](#getting-started) · [Privacy](#privacy) · [Report a bug](https://github.com/ChristophBarton1/Context-Finder/issues)

<img src="docs/context-grabber.svg" width="100%" alt="Illustrated example of a checkout failure. Picking the Pay button adds its selector to a report showing a failed POST to /checkout, a 502 response and a masked token." />

## Try it on a broken checkout

1. **Reproduce the problem.** Click Pay and open the extension. It groups repeated console messages and separates failed requests from tracking noise.
2. **Pick the button.** Attach its selector, markup and computed styles. Add one sentence about what you expected to happen.
3. **Review the report.** Toggle console messages, requests and the selected element. The preview updates as you make changes. Choose **Copy only** to keep working on the same page.
4. **Share when ready.** Paste the text into an issue or coding tool. In a supported builder you can insert a draft directly into the current editor and send it yourself.

The example above is an illustration. To try the extension without a real bug, load the local build and click the demo button on the onboarding page.

## Where the report goes

| Destination | Action |
| --- | --- |
| Lovable, Bolt, Replit, v0, Base44 | Insert a draft on the matching editor page. If the editor is unavailable, copy to the clipboard. |
| ChatGPT, Claude, Gemini, Grok | Copy the text and open the chat site. The URL contains no report data. |
| Claude Code, Codex CLI, Cursor, Windsurf | Copy a Markdown report with a task tailored to a local codebase. |

When a builder embeds your app in a preview, the report separates the app's failures from the editor's background activity. Optional Pro formats include a GitHub issue, client summary and developer handoff. License sales are unconfigured in this checkout.

## Tech stack

| Area | Technology |
| --- | --- |
| Extension framework | [WXT](https://wxt.dev): Manifest V3, Chrome + Firefox/Edge from one codebase |
| Language | TypeScript |
| UI | Svelte 5 (popup + onboarding) |
| Styling | Tailwind CSS v4 |
| Icons | simple-icons |
| Licensing (optional Pro) | Lemon Squeezy public License API |
| Landing / privacy pages | Static HTML in `site/`, deployable via GitHub Actions (Pages) or Netlify |

## Architecture

```mermaid
flowchart LR
    subgraph Page["Web page (all frames)"]
        H["page-hook (MAIN world)<br/>console, fetch/XHR, errors"]
        C["capture content script<br/>(isolated world)<br/>aggregates frames, picker"]
        H -- postMessage --> C
    end
    C -- child snapshots / counts --> B["background<br/>frame relay, badge, screenshots"]
    B -- validated snapshots to top frame --> C
    P["Popup (Svelte)<br/>report + export targets"] -- request findings --> C
    P --> R["report.ts + redact.ts<br/>markdown prompt"]
    R --> T{"Send to"}
    T --> I["Builder chat composer<br/>Lovable, Bolt, Replit, v0, Base44"]
    T --> U["Copy and open chat<br/>ChatGPT, Grok, Claude, Gemini"]
    T --> K["Clipboard<br/>Cursor, Claude Code, etc."]
```

| File | Role |
| --- | --- |
| `utils/page-hook.ts` | Page-world hooks for exceptions, console output and failed requests. |
| `entrypoints/injected.content.ts` | Installs the hook in the main world at document start. |
| `entrypoints/capture.content.ts` | Isolated content script that collects local messages, handles the picker and returns findings to the popup. |
| `utils/frame-capture.ts` | Validates and limits child diagnostics before routing them through the extension to the same tab's top frame. |
| `entrypoints/background.ts` | Badge updates, stores picked elements per tab, region-screenshot capture, opens onboarding on install. |
| `entrypoints/popup/` | Main UI: status hero, AI Export / Report / Screenshot / Element / Network tabs, send-to targets, Pro settings. |
| `entrypoints/onboarding/` | First-run demo page with an intentional bug (provides capture services itself, since extension pages can't run content scripts). |
| `utils/report.ts` | Builds the markdown prompt; on builder pages splits "your app" from "builder editor background". |
| `utils/builders.ts` | Registry of AI app-builder hosts and the shared app-vs-editor predicate (`isEditorOrigin`). |
| `utils/composer-inject.ts` | Finds a builder's chat composer (site-specific selectors + generic fallback) and fills it React-safely. |
| `utils/export-targets.ts` | Builder host checks, static chat URLs, task text and optional Pro formats. |
| `utils/license.ts` | Optional Pro licensing via Lemon Squeezy (activate + periodic validate; offline keeps Pro). |
| `utils/redact.ts` | Always-on secret redaction. |
| `utils/trackers.ts` | Known ad/analytics endpoints and benign console patterns. |
| `utils/types.ts` | Shared capture/report types. |

## Getting started

Use Node.js 24 LTS and npm. The tests run TypeScript directly with Node's test runner.

```bash
npm ci
npm test              # report selection, redaction, frame isolation
npm run dev           # launches Chrome with the extension + hot reload
npm run dev:firefox   # same for Firefox
npm run check         # type-check (svelte-check)
npm run build         # production build -> .output/chrome-mv3
npm run build -- -b firefox  # .output/firefox-mv3
npm run zip           # package the Chrome build
```

To load the build manually: run `npm run build`, open `chrome://extensions`, enable **Developer mode**, click **Load unpacked** and select `.output/chrome-mv3`.

No environment variables are required. The optional landing page lives in [site/](site/).
Site checks run even when GitHub Pages is disabled. To publish from this repository, select GitHub Actions as the Pages source and run the site workflow. Set `WXT_ENABLE_FAREWELL=true` at build time only after verifying the hosted uninstall page.

## Project structure

```
.
├── entrypoints/
│   ├── background.ts          # badge, screenshots, onboarding
│   ├── capture.content.ts     # isolated-world capture + picker
│   ├── injected.content.ts    # MAIN-world fallback
│   ├── popup/                 # Svelte popup UI
│   └── onboarding/            # first-run demo page
├── utils/                     # report, redaction, builders, export targets, licensing
├── assets/tailwind.css
├── public/                    # icons, fonts
├── site/                      # landing, privacy & uninstall pages (static)
├── docs/                      # store listing, design specs & plans
└── wxt.config.ts              # manifest + build config
```

## Privacy

- Capture and report generation run in the browser. Common credentials are masked before export. Review text manually for other private details. Screenshots are separate and have no automatic masking.
- Reports can contain URLs, page content and console output. Response excerpts are excluded unless explicitly enabled with Pro. Inserting a draft makes its text available to the chosen builder.
- Recent reports stores up to 15 local entries. Choose **Clear history** to remove them. Private tabs skip this history. Screenshots, selected elements and draft descriptions are cleared on page load or tab close.
- Builds with licensing enabled use Lemon Squeezy to activate and periodically validate the Pro license. That request does not include the captured report.

Before submitting a Firefox build to the store, review the [Mozilla data collection declarations](https://extensionworkshop.com/documentation/develop/firefox-builtin-data-consent/) for the features enabled in that release.

---

<div align="center">

Built by [Christoph Barton](https://christophbarton.com) · [More projects](https://github.com/ChristophBarton1)

</div>
