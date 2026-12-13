# Abandon All Hope — The Limbo Cabinet, v0.5

A fictional slot-machine game in a low-poly, late-1990s casino. The v0.5 presentation adds a complete procedural 3D cabinet and mechanical reels to the existing Limbo game.

**Target platform:** a desktop game for an eventual Steam release. This browser build is a playable development preview. Mouse/keyboard play and desktop readability take priority; the game design document will guide the production engine, packaging, and Steam integration.

## Play

Serve this folder with any static web server, or use its GitHub Pages deployment. There is no build step and no runtime CDN dependency.

```sh
python3 -m http.server 8000
```

Open `http://localhost:8000`. Insert a bill from **Your pockets**, insert your reward card, and press **Spin**. All money is fictional.

- **Space** spins or stops. **Up / Down** changes the bet while idle.
- The 3D cabinet's buttons, lever, card reader, bill acceptor, and top artwork respond to touch or mouse input. The large controls below the model perform the same actions.
- **Cabinet** shows the whole machine. **Reels** moves in for a larger, readable playing view and is the initial view on phones. **Inspect cabinet** enables camera rotation by dragging; a mouse wheel zooms.
- Bonus headings and win announcements have a separate display rail, outside the reel aperture.
- **Help / pays** explains the symbols, free spins, coin feature, and bonus purchases. Escape closes a dialog.
- Cash out, take the printed ticket, and redeem it at the cage to verify your bankroll for the next Reward Card level.

## Model and rendering

`cabinet-3d.js` constructs the geometry: shaped wood cheeks, brass rails, a crown and marquee, recessed reel aperture, sloped deck, illuminated plastic buttons in recessed bezels, a larger SPIN/STOP lens, side lever (tap or drag to spin), reader, bill slot, ticket slot, coin door, and plinth. The model uses original embedded symbol sprites and original interactive top-box artwork from `index.html`; the wood grain and carpet textures are generated locally.

Each of the five reels is a cylindrical drum with 16 physical symbol panels and four curved facets per panel. Panels rotate around the horizontal axle. Strip positions are mapped onto those panels and recycled behind the cabinet, so the visible symbols match the math engine's longer strips at every landing. This gives a visible curved drum without changing the stop distribution. Final coin amounts, free-spin multipliers, and winning lines use the resolved game result. The hold-and-spin feature uses its existing animated bonus display inside the same recessed opening.

The camera stays still during play. Flat shading, nearest-neighbor textures, limited rendering resolution, faceted hardware, and a muted wood/brass palette establish the retro look. Reduced-motion preferences shorten the presentation and suppress reel travel. When WebGL is unavailable, a Canvas 2D software rasterizer draws the same 3D geometry, including affine texture mapping. If neither 3D renderer can initialize, the original canvas game remains playable with the same separate message rail. A lost WebGL context also returns to that classic view.

## Game compatibility

The `SlotEngine` implementation and machine definition are unchanged from v0.4 (`090b10718c69452c2d7ff38651b751772f1671e1`). The entire paid outcome is still calculated before its animation. The renderer never calls the slot engine RNG and cannot change payouts.

The existing browser save key, reward progress, courtesy interactions, card gesture, double-STOP gesture, bonus features, ticket handling, and accounting remain in the game. Saves are local to the browser and origin.

## Files

- `index.html` — game rules, original assets, interface, and scene integration.
- `cabinet-3d.js` — procedural model, reel rendering, camera, and raycast controls.
- `cabinet-ui.css` — responsive controls, messages, and dialogs.
- `software-renderer.js` — software rasterization of the same model when GPU rendering is unavailable.
- `vendor/three.min.js` — Three.js r160, bundled for predictable loading.
- `vendor/THREE-LICENSE.txt` — Three.js MIT license.

Publish the complete folder. Uploading only `index.html` will use the classic fallback because its 3D files are missing.
