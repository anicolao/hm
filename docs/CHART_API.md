# Chart image API (v0)

```
GET https://us-central1-hm-anicolao.cloudfunctions.net/chart?user=<TrendWeight sharing ID>&…
```

Returns an image ready for an e-ink frame to display, and tells the frame when
to ask again. All parameters are in the URL, so the URL itself is the frame's
complete content configuration.

## Parameters

| Name | Default | Meaning |
| --- | --- | --- |
| `user` | required | TrendWeight sharing ID (the last path segment of your TrendWeight sharing link) |
| `source` | `trendweight` | data source (only TrendWeight for now) |
| `metric` | `weight` | what to chart (only weight for now) |
| `target` | `spectra6` | display type: determines the palette and default size. `spectra6` (7.3" 800×480), `bwr42` (4.2" black/white/red 400×300), `acep565` (5.65" 7-colour ACeP 600×448), `spectra133` (13.3" Spectra 6 1200×1600, natively portrait) |
| `width`, `height` | target's native size (800, 480) | size of the returned image, in the panel's native orientation (landscape for most panels, portrait for `spectra133`) |
| `orientation` | `landscape` | how the frame is hung. When it differs from the panel's native orientation (`portrait` on a landscape panel, `landscape` on `spectra133`) the chart is laid out that way and rotated 90° clockwise into the native image |
| `flip` | `0` | `1` turns the image 180°, for a frame mounted upside down |
| `format` | `png` | `png` or `packed4` (see below) |
| `units` | `lb` | `lb` or `kg` |
| `days` | 21 | past days shown, ending at the latest measurement |
| `project` | 7 | days of projected trend (0 for none) |
| `rateDays` | 7 | window used for the projected rate and the per-week figure |
| `tz` | `America/Toronto` | IANA time zone of the scale's user: decides "today" and wake times |
| `title` | `Weight trend` | heading text (≤ 80 characters) |

## Image formats

The image contains only colours the target panel can show, so nothing has to be
dithered or converted on the frame.

- **`png`**: indexed PNG, 4 bits per pixel. Palette entry *N* is the panel's own
  colour code *N* (Spectra 6: 0 black, 1 white, 2 yellow, 3 red, 5 blue,
  6 green; ACeP 5.65": 0 black, 1 white, 2 green, 3 blue, 4 red, 5 yellow,
  6 orange; unused entries are white), so a decoder's palette index can be
  written to the panel directly. About 5 KB for the 800×480 weight chart.
- **`packed4`** (`Content-Type: application/vnd.eink.packed4`): raw framebuffer,
  4 bits per pixel, two pixels per byte (left pixel in the high nibble), rows
  top to bottom, no header: exactly 192,000 bytes at 800×480. This is the
  PhotoPainter driver's framebuffer layout.

## Response headers

| Header | Meaning |
| --- | --- |
| `X-Next-Wake` | RFC 3339 UTC time at which the frame should next request an image |
| `X-Next-Wake-In` | the same, in seconds from the response |
| `ETag` | content hash. Send it back as `If-None-Match`; an unchanged image returns `304 Not Modified` (still with the wake headers), so the frame can skip a ~20 s refresh |
| `X-Latest-Reading` | date of the most recent real scale reading |
| `X-Image-Target`, `X-Image-Size`, `X-Image-Orientation` | what was rendered |

Errors: `400` for bad parameters (text body explains), `502` if TrendWeight
failed (with `X-Next-Wake-In: 1800`), `500` otherwise. On any error the frame
should keep the image it is showing and retry later.

### Wake schedule (weight chart)

Wakes are pinned to the local clock, not to the last wake, so whoever has to
reconfigure a frame (new Wi-Fi, a move) knows when it will next be awake:

- **Slots:** 01:00, 04:00, 07:00, 10:00, 13:00, 16:00, 19:00 and 22:00.
- **Morning, until today's reading is in:** every 15 minutes from 07:00
  (07:15, 07:30, ...), every 10 minutes from 08:30 (08:40, 08:50, ...), up to
  the 13:00 slot. Once the reading is in, the next wake is the next slot.
- A frame that wakes up to 5 minutes before a scheduled time (sleep timers
  drift) is treated as that wake, and is given the scheduled time after it.

Slots are three hours apart, so a frame's own ceiling on sleep should be a
little more than three hours (the PhotoPainter frames use 3 h 15 min).

## Intended frame behaviour

- Wake at the **sooner** of `X-Next-Wake` and the frame's own heartbeat
  schedule, clamped to the frame's own minimum/maximum.
- Validate size and format before starting a refresh. On error or `304`, keep
  the current image.
- If the image is small (the PNG is about 5 KB), the frame can store it with
  its "content displayed" event so the PhotoPainter admin site can show what
  each frame is displaying. (Frame-side work, not part of this repository.)

## Privacy

Anyone with a chart URL can see the weight chart it produces, just as anyone
with a TrendWeight sharing link can see the data. The function stores nothing.
