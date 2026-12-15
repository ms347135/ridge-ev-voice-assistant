# Ridge road film

The original three-scene edits play by default at 1920 × 1080 in landscape and 1080 × 1920 in portrait. Both run for 18 seconds at 24 fps. The player switches to the matching lighter 1440 × 810 or 720 × 1280 version on request or if Full HD fails. It keeps the playhead and paused state when the quality changes. Reduced motion and data saving initially display the still artwork.

## Footage and resolution

- [Mountain pass](https://www.pexels.com/video/car-travels-on-scenic-mountain-road-at-dusk-40412888/) opens the landscape edit and appears second in portrait. Source resolution is 3840 × 2160.
- [Red car on the circuit](https://www.pexels.com/video/a-car-driving-down-a-road-near-mountains-17026821/) appears second in landscape. The downloaded video decodes at 1280 × 720.
- [Tesla in fields](https://www.pexels.com/video/tesla-19147672/) closes the landscape edit and opens the portrait version. The original 1080 × 1920 video is cropped to 1080 × 608 for landscape.
- [Aerial forest crossing](https://mixkit.co/free-stock-video/aerial-view-of-a-road-through-lush-green-landscape-100219/) closes the portrait loop. A moving 608 × 1080 crop of the 1920 × 1080 source follows the vehicle.

The enlarged shots use Lanczos resampling and mild luma sharpening. Full HD describes the output frame dimensions. The footage illustrates driving environments and is independent of the simulated vehicle profile. See [Pexels terms](https://www.pexels.com/license/) and [Mixkit Free License](https://mixkit.co/license/#videoFree).

## Build and test

Place the original MP4s in .temp by numeric ID. From the repository root run python scripts/make_reels.py with FFmpeg, then npm run build. The project retains scripts/make_4k.py for a separate, unused cut with different scenes. The active player loads only the original edits.

Run node scripts/quality-test.cjs and node scripts/film-test.cjs from the repository root with Playwright and Chrome on localhost port 8002 to check decoded resolution, switching, automatic recovery, chapter navigation, playback, looping, motion preferences and workspace navigation.
