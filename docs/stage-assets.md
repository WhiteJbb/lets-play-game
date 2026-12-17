# Table No. 5 · Playable material assets

Playfield art and legal game state are separate. A game's stylesheet registers
`--stage-photo` (and can set desktop/mobile focus or the contrast veil).
The shared painter composites the active game's raster backdrop behind its
existing table body, or in the existing cloth frame for card games. No art
plane accepts input. The lobby never paints an active game surface.

The artwork in the original fourteen playable tables is project-authored
art and original generated raster art, exported locally to WebP. Real cards,
board states, labels and accessibility are still derived from the engine;
no cover photo stands in for a playable board, hidden hand or die face.
Where the game needs a vector for pieces to travel or select, that geometry
remains independent of decorative material. Existing Three scenes still use
server-authoritative results, lazy loading and informative flat fallbacks.

골목 상권 and 인생 여정 retain the existing edition artwork and load no new
raster stage asset. Their improvements only affect the arrangement and reading
of turns and information, and a short movement cue for the same public
positions. No rules, cards, scoring, concepts or player counts change.
