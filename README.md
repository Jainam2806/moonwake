# Moonwake

An original offline strategy game for one player against one to three computer rivals, at four levels. Every game deals a new coast of numbered hexagons. Houses and cities stand on the corners, roads run along the edges. Roll two dice and choose whether both numbers pay or their total pays double, for everyone. The swap rate jumps between 8:1 and 1:1, snow and storms close hexagons, and you choose how many points win.

Play: https://jainam2806.github.io/moonwake/

On an iPhone, open that address in Safari, wait for "Saved for offline play", then use Share and Add to Home Screen. Open it from the Home Screen once while online, and after that it needs no internet.

There is no build step. The rules are in `engine.js`, the 3D world in `scene.js`, and the screens in `ui.js`. After changing any file, change `VERSION` in `sw.js` so phones pick up the update. The 3D library is three.js (MIT, see `three-LICENSE.txt`).
