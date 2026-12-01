# Liminal design system

Use warm paper tones, a midnight alternative, clear text, and restrained decoration. Keep toolbars and navigation visually understated so the current reading, note, or goal has priority.

## Colour tokens

| Token | Ivory | Midnight | Use |
| --- | --- | --- | --- |
| Canvas | `#F8F5EE` | `#151922` | Main background |
| Surface | `#FFFCF6` | `#1D2330` | Cards, sidebar, fields |
| Raised surface | `#FFFFFF` | `#252D3B` | Menus and dialogs |
| Ink | `#252421` | `#F2EFE7` | Primary text |
| Secondary ink | `#55534D` | `#C7C4BA` | Explanatory text |
| Muted ink | `#68645C` | `#ACA99F` | Metadata and placeholders |
| Divider | `#DAD2C4` | `#384455` | Decorative separators |
| Control border | `#837766` | `#8491A4` | Field and control boundaries |
| Accent | `#315A50` | `#A9CDBC` | Muted green for main action, selected states, and links |
| Accent hover | `#264B42` | `#BFE1D0` | Hover on accent affordances |
| On accent | `#FFFFFF` | `#162820` | Text on the accent fill |
| Accent wash | `#E3ECE6` | `#253D36` | Selected row, text selection, and quiet emphasis |
| Focus | `#315A50` | `#A9CDBC` | Focus outline |
| Modal scrim | Ink at 38% opacity | Black at 58% opacity | Background behind a modal |

Semantic colours are for status only. Pair each ink with its wash and an icon or short label. Show plain text labels for habit completion and goal status where space permits.

| Status | Ivory ink / wash | Midnight ink / wash |
| --- | --- | --- |
| Success | `#28603E` / `#E8F3E8` | `#A4D6AE` / `#20372D` |
| Caution | `#784611` / `#FFF2DA` | `#F2C681` / `#3A2D20` |
| Error | `#892F35` / `#FCEBEC` | `#F0ACAD` / `#452C34` |
| Information | `#2D5677` / `#EAF2FA` | `#ADCDF1` / `#22364C` |

Use the chosen system theme until local preferences load. Apply token changes at the app root so dialogs, skeletons, and offline states inherit them. Preserve the source PDF colours in both themes. Soft surround applies `#E9E2D4` in light and `#10141B` in dark to the area outside the page. Use a translucent highlight on the document surface and a selectable, labeled highlight entry beside it. The page palette uses Sage `#80AB97`, Mist `#B6C8C0`, Stone `#A49A8D`, and Sand `#DBC4A1` with translucent fills in both themes. Keep the tone names visible in the selection toolbar and highlight controls.

## Typography and geometry

Use self-hosted Source Serif 4 for display, and Source Sans 3 for body, controls, and tables. Use Georgia and system sans as fallbacks. Bundle the font licenses and use tabular numerals for dates and counts. Use the default root font size with rem equivalents for the values below. [Source Serif](https://github.com/adobe-fonts/source-serif), [Source Sans](https://github.com/adobe-fonts/source-sans)

| Role | Size / line height | Treatment |
| --- | --- | --- |
| Display title | 40 / 48 px, 32 / 40 px on mobile | Serif, 500 |
| Page or dialog heading | 30 / 38 px | Serif, 500 |
| Section heading | 22 / 30 px | Serif, 500 |
| Body and note editor | 16 / 24 px | Sans, 400 |
| Control and table text | 15 / 22 px | Sans, 400 or 600 |
| Metadata | 14 / 20 px | Sans, 400 |

- Use a spacing scale of 4, 8, 12, 16, 24, 32, 48, and 64 px. Use 24–32 px between groups and up to 72 characters per line for prose.
- Use 4 px radii on inline controls, 6 px on buttons and inputs, 10 px on cards, and 14 px on dialogs. Reserve full rounding for compact status chips.
- Let surfaces and borders provide most separation. Use a small shadow such as `0 2px 8px rgb(37 36 33 / 8%)` on popovers and a broader shadow such as `0 12px 32px rgb(0 0 0 / 16%)` on dialogs. In midnight, pair overlays with a control boundary where separation is required.
- Use 120 ms for hover and 180 ms for overlays with an ease-out curve. Keep movement to a short fade or at most 4 px of travel. Respect `prefers-reduced-motion` by removing nonessential transitions, progress movement, and shimmer.
- Show a 2 px focus outline with a 2 px offset and a contrasting gap where an accent fill touches it. Keep it unclipped and visible in scroll regions, forced colours, and both themes.

## Components and states

| Component | Variants and required states |
| --- | --- |
| Buttons | Primary, secondary, quiet, destructive, and icon-only. Define default, hover, pressed, focus, disabled with reason when helpful, and busy with a stable label and size. Icon-only buttons need accessible names. |
| Inputs | Text, search, textarea, date, file, checkbox, select, and password-style key input. Define empty, filled, focus, invalid, disabled, and read-only. Pair visible labels with inline errors and associate help text programmatically. |
| Cards | Plain and actionable. Define default, selected, loading, and unavailable. For an actionable card, name the link or action explicitly and keep nested controls independently reachable. |
| Sidebar and mobile drawer | Expanded, collapsed, current route, hover, and focus. Mark the current route with text weight and an indicator. The mobile drawer traps focus as a modal and returns focus to its launcher. |
| Tabs | Default, selected, hover, focus, disabled, and loading panel. Use arrow keys for same-page tabs. Use ordinary links for navigation between routes. |
| Dialogs | Standard, confirmation, progress, validation error, and completed. Label the title, set a safe initial focus, trap focus, handle Escape where cancellation is safe, and restore focus. Use a safe default for destructive choices. |
| Toasts | Success, notice, and recoverable error. Use polite announcements for routine feedback. Mirror critical errors near the affected operation and keep actions accessible long enough to use. |
| Menus | Default, hover, focus, checked, disabled, and separator. Use arrow keys, Enter, and Escape with focus restoration. Close when the action completes. |
| Command palette | Closed, open, filtering, grouped results, active result, no results, and unavailable action. Support the visible launcher and Ctrl/Cmd+K. Keep focus in the input, expose the active result, and restore focus or move to the chosen destination. |
| Empty states | First use, no search results, and empty filtered list. Explain the situation in a sentence and offer one relevant action. |
| Skeleton loaders | Match the final layout and keep list and reader dimensions stable. Hide decorative shapes from assistive technology, announce loading once, and use static shapes in reduced motion. |
| Error states | Inline field error, section failure, unavailable file, failed save, and storage failure. Name the issue and next action. Preserve typed edits where possible and use plain language. |
| Reader, editor, and habits | Label toolbar groups and leave the document or editor reachable from the keyboard. Provide a text-layer alternative for highlighting, a visible pending and saved indicator, and a habit list alternative to a wide table. |

## Responsive layout

| Viewport | Layout |
| --- | --- |
| Desktop, 1024 px and wider | Persistent sidebar about 232 px wide, content gutters 32–48 px, and centered working column. Use a second pane for PDF highlights or linked records when the document remains readable. |
| Tablet, 768–1023 px | Collapsible sidebar and 24 px gutters. Use one main column and move PDF highlights or goal details to a panel. |
| Mobile, below 768 px | Single column, 16 px gutters, header drawer, and full-width dialogs where needed. Use a selected day in Calendar and a date-based list for habit check-ins. Keep editor and reader controls reachable as the screen narrows. |

Support reflow at 320 CSS px and zoom to 200%. Treat document canvases as their own scrollable regions with labeled controls. Keep navigation and actions within the viewport. Avoid sticky UI that covers focused items or mobile inputs.

## Wordmark and logo concept

Set Liminal in Source Serif 4 Medium with modest negative tracking. The threshold mark combines an open arch and a short horizon line. Keep the left gap and the stroke weight visible at 16 px. The inline mark inherits the wordmark’s ink in both themes. The favicon uses the existing ivory and midnight palette, and the install icons use an ivory tile. The maskable version keeps the mark within the circular safe area. The home link is named Liminal and the adjacent mark is decorative.

## Accessibility requirements

- Meet WCAG 2.2 AA. Keep normal text at 4.5:1 contrast, large text at 3:1, and essential control boundaries and state indicators at 3:1 against adjacent colours. Use labels, icons, or shapes alongside colour cues. [WCAG 2.2](https://www.w3.org/TR/WCAG22/)
- Make every action keyboard-operable, maintain a logical tab order, provide a skip link, and keep focus visible. Move focus deliberately on route changes and dialogs. A keyboard trap is appropriate only inside an open modal with an exit.
- Use native elements, landmarks, heading hierarchy, accessible names, and labels. Announce save, import, restore, and stream status without moving focus. Confirm the PDF text path and command palette with a screen reader.
- Aim for 44 × 44 px controls on touch layouts. Meet the WCAG minimum target-size rule and spacing at all supported sizes. Verify 320 px reflow, zoom, forced colours, and reduced motion.
- Run axe in both themes, check Lighthouse accessibility of at least 95 on each shipped view, and manually test keyboard and screen-reader flows.

## Writing tone

Use calm, warm, concise language. Lead with the outcome or next action. Prefer verbs that name the action, use sentence case, and let states speak for themselves. Use Liminal in prose and titles and liminal in URLs and technical names. Reserve the tagline for onboarding, About, and the README.

| Situation | Example |
| --- | --- |
| First use | “Save an idea from today's reading.” |
| Pending and saved | “Saving note…” then “Saved.” |
| Local storage | “Your workspace is saved in this browser.” |
| Recoverable error | “We couldn't open this PDF. Try an unencrypted PDF with selectable text.” |
| Empty week | “No check-ins this week. You can still save a reflection.” |
| Coach unavailable | “Live chat is unavailable. You can still use a reflection prompt.” |

Habits and Sheets have separate navigation entries. Desktop keeps both in the workspace sidebar. On mobile, the existing labeled navigation drawer retains the full list and the header remains compact.
