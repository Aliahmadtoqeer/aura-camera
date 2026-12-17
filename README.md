# AURA Camera

Put any clip inside a real window or frame in your room, keep it glued to the wall while the phone moves, and record a 9:16 reel. It runs in the phone's browser: open the link, allow the camera, done. No app store, Mac or Unity needed.

*Roman Urdu:* Apni deewar par khirki kholo. Koi bhi clip kamre ki asli khirki mein lagao, phone hilao to bhi khirki wahin tiki rahe, aur wahin se reel record karo.

## How a reel is made

1. **Clip** – pick a built-in scene (Hunza valley, beach, rainy city) or a video from the gallery.
2. **Aim** – point at a window or frame and tap where it should go.
3. **Fit** – drag the four corners onto the frame. A magnifier and straight-edge guides help. Drag inside to move the picture, pinch or use the slider to zoom, switch Fit / Fill, undo any step.
4. **Lock** – step left and right; if the window stays on the frame, lock it. Touches no longer move it.
5. **Record** – 10 or 15 seconds at 1080 × 1920. Then save or share, retake with the same placement, or swap the clip in the same frame.

Also on the record screen: clip sound on/off, room microphone, and **Natural blend** (brightness, warmth, edge softness, frame shadow, depth effect). Built-in scenes are layered, so the depth effect shows real parallax: far mountains shift more than near trees as you step sideways.

English and Roman Urdu are built in. Clips never leave the phone.

## How it works

| Part | File |
| --- | --- |
| Planar tracking: pyramidal Lucas-Kanade optical flow on points around the frame, RANSAC homography (affine when points sit on one side only), jump guard, one-euro smoothing | `js/tracker.js`, `js/geometry.js` |
| Compositing: one WebGL pass maps every pixel through the inverse homography, so the clip keeps true perspective | `js/renderer.js` |
| Recording: canvas stream plus a Web Audio mix of clip sound and room mic, MP4 where the browser supports it | `js/recorder.js` |
| Built-in layered scenes and their ambient sound | `js/scenes.js` |
| Sample room for computers without a camera (`?demo=1`) | `js/demoroom.js` |
| Screens, steps, gestures | `index.html`, `css/app.css`, `js/app.js` |

Computer vision primitives come from [jsfeat](https://github.com/inspirit/jsfeat) (MIT), vendored in `js/vendor/`. There is no build step.

## Run it

The camera only works over HTTPS (or on `localhost`).

```sh
python3 -m http.server 8000
# open http://localhost:8000          real camera
# open http://localhost:8000/?demo=1  sample room, no camera needed
```

Every push to `main` deploys to GitHub Pages through `.github/workflows/pages.yml`. On the phone, open the Pages link and use *Add to Home Screen* to install it like an app.

## Supported

iPhone with iOS 16 or later in Safari, Android with Chrome. Recording needs `MediaRecorder` and `canvas.captureStream`; Safari saves MP4 (H.264).

## Measured so far

In the sample room with simulated hand-held motion at 30 fps: median corner error 4 px, 95th percentile 16 px on a 1080 px wide frame (target in the brief: under 2 % of width, i.e. 21 px). Tracking costs about 11 ms a frame on a desktop CPU. Real-phone numbers still need to be measured against the brief's test plan.

## Next levels from the brief

- Creator Pro: saved templates, side-by-side takes, exposure match, 16:9 export.
- Spatial Studio: GLB models, occlusion.
- AI Assistant: suggest window corners automatically, horizon and color match.
