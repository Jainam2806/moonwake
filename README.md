# Moonwake

An original offline island game for one player against one to three computer rivals. Turn the moon to bring in goods, sail between islets, trade, deliver orders and keep the lamps lit.

Play: https://jainam2806.github.io/moonwake/

On an iPhone, open that address in Safari, wait for "Saved for offline play", then use Share and Add to Home Screen. Open it from the Home Screen once while online, and after that it needs no internet.

There is no build step. The rules are in `engine.js`, the 3D sea in `scene.js`, and the screens in `ui.js`. After changing any file, change `VERSION` in `sw.js` so phones pick up the update. The 3D library is three.js (MIT, see `three-LICENSE.txt`).
