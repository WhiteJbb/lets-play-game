# Table No. 5 · Original material atlas

Five original generated textures, cropped and compressed for this project. No external URLs, fonts, or vendor materials. The assets are decoration only: game state, card fronts, board coordinates and dice pips remain authored SVG/HTML/WebGL.

| Asset | Pixels | Usage |
| --- | --- | --- |
| felt-green.webp | 384 × 384 | Lobby surface; play-field baize and individual card courts |
| walnut.webp | 384 × 384 | Rail binding, wooden board rims and tabletop props |
| book-cloth.webp | 384 × 384 | Open dialogs, card-table surround and dark play surface |
| board-maple.webp | 384 × 384 | Gomoku and the light squares of Chess, shared by Yut |
| card-back.webp | 192 × 288 | Uniform face-down card print; never a card point/suit cue |

Shared tokens: `web/material-atlas.css`. Physical game and prop finishes: `web/table-materials.css`. Vite emits WebPs as content-hashed resources; non-visible declarations do not fetch materials. Raster art does not determine board size, states, glyphs, movement, or click/hit targets.
