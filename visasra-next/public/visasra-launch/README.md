# Visasra welcome card – how to add it

1. Copy the whole `visasra-launch` folder next to `index.html` (same level as `styles.css`).
2. In `index.html`, inside `<head>`, add these two lines (script must NOT have `defer`/`async`):

```html
<link rel="stylesheet" href="visasra-launch/launch.css">
<script src="visasra-launch/launch.js"></script>
```

That's it. The card builds itself, stays ~6.5 s, fades out, and the site is underneath.

Options (optional, put BEFORE the script tag):
```html
<script>window.VISASRA_LAUNCH = { duration: 6500, oncePerSession: true, allowTapToSkip: true };</script>
```
- `oncePerSession:true` shows it once per visit; set `false` to show on every page load.
- Fires `document` event `visasra:launch-done` when finished, if the site needs to start something after it.
- Tap/click skips it.

## Left petal bloom (v6)
The left fan is one intact image (`assets/petals-left.png`) on a cleaned `assets/background.jpg`. It swings down around its base like a flower and settles with a soft bounce.
Tweak in `launch.css` (`.vl-lp` / `@keyframes vl-bloom`: duration `1.7s`, delay `.5s`, start angle `-30deg`, drop).

## Extra polish (v10)
All in `launch.css`; the petal timing is unchanged.
- **Shine on VISASRA**: one warm gold glint across the letters at 3.6 s (`.vl-shine`, delay `3.6s`).
- **Plane trail**: `plane.png` is split into `plane-body.png` + `plane-trail.png`. The body tilts up as it climbs and the trail draws itself behind it (`@keyframes vl-plane`, `vl-trail`).
- **Charminar + shoreline lights**: fade up from 1.2 s, then breathe gently (`.vl-glow`, `vl-glow-on` opacity `.6`, `vl-glow-breathe`). Lower the `.6` for a subtler glow.
- **Zoom exit**: the card zooms 14% toward the logo while fading (`#vl-launch.vl-out`, `scale(1.14)`).
- **Sparkles**: 8 soft specks drift up from the left fan after it lands (list in `launch.js`, `sparkHTML`).
Skipped as requested: word-by-word tagline and water shimmer.

## Responsive layout (v12)
One fluid layout for every screen. No per-device settings are needed.
- **Phones / foldables / tablets upright / near-square** (aspect up to 5:4): logo block sits in the sky, plane above it, Charminar fully visible below, petal fan bottom-left.
- **Landscape tablets, laptops, desktops, ultra-wide, landscape phones**: the original wide composition. On 4:3 and 16:10 screens the picture is shifted so the Charminar is never cut off, and the logo shrinks just enough not to touch it.
- The petal fan is now pinned to the screen's bottom-left, so it is fully visible (and still animates) on every device, including phones.
- Uses `dvh` where available, so mobile address bars do not shift the layout. Tagline gets larger on narrow screens for legibility.
Tweak in `launch.css`, top block: `--sl` (which part of the picture stays in view), `--bu` (logo size), `--bt` (logo height), `--fh` (fan size). Portrait overrides are in the `@media (max-aspect-ratio:5/4)` block.
Also fixed: the plane's upward tilt now plays (a duplicated block in v10's CSS was overriding it).

## v13 – straight Charminar + phone layout like the reference
- **Charminar straightened (every screen size).** The two outer minarets were leaning inwards (keystone / converging verticals). `assets/background.jpg` is corrected, so the fix shows on phones, tablets, laptops and desktops alike.
- **New phone layout** (screens up to 4:5 aspect: all phones, foldables, upright tablets) uses `assets/background-portrait.jpg` (picked automatically through `<picture>` in `launch.js`). Matches the reference: plane top-right, logo block upper-middle, Charminar fully visible lower-right with water below, petal fan bottom-left.
- The tall picture is pinned to the right edge, so narrow phones trim the left side of the skyline and the Charminar stays whole.
- Tweak in `launch.css`, block "v13": `--bu` (logo size), `--bt` (logo height), `--fh` (fan size), `.vl-plane` (plane size/position).
- Screens between 4:5 and 5:4 (near-square) and all landscape screens keep the v12 layout, now with the straightened picture.
