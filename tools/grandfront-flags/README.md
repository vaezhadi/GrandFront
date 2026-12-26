# 1936 scenario flags

`mods/base/scenario_1936.json` starts on 1936-01-01, so every playable
country flies the flag that was in use in 1936. The scenario previously
pointed several countries at whatever file happened to share a stem in
`resources/flags/` — modern flags (Canada 1965, South Africa post-1994,
India post-1947, Mongolia post-1992), other eras (German Empire
tricolour, Japanese naval ensign, five-races Republic of China,
partisan Yugoslavia, 1963 Iraq), and one flat wrong entity mapping
(Mengkukuo → Mongolia).

This directory records the replacement artwork:

- `manifest.json` — per replacement: the scenario countries it serves,
  the validity interval of the flag, and the exact source file page the
  image was downloaded from (Wikimedia Commons renders, one FAME/FOTW
  state flag for Yugoslavia).
- `make_flag_svgs.py` — embeds each download into
  `resources/flags/<stem>.svg`. The game resolves flags exclusively as
  `flags/<stem>.svg` (scenario start in `GameView`, replay
  `FrameNormalizer`, scenario `flagUrl`, and the region generator's
  existence check), so the downloaded PNG is carried inside a minimal
  SVG document instead of changing that contract. The embedded image
  is the downloaded artwork resized to ≤640px and re-encoded losslessly;
  nothing is redrawn.

Countries whose existing file already shows the 1936 design (including
Saudi Arabia — shahada-and-sword since 1902, present form by 1938 — and
Afghanistan, whose stylised file is the 1931–1973 design) keep their
existing stems. `resources/flags/` also serves maps, cosmetics and
languages, so the wrong-era files were left in place for those users;
only the 1936 scenario's `flag` keys were repointed.

Known judgement calls, documented in the manifest: Mengkukuo did not
exist before December 1937, so it flies the Mengjiang flag adopted
1939-09-01; the Mongolian 1924–1940 flag's swallow-tailed fly is
transparent in the source render; Yugoslavia ships the state flag with
the greater coat of arms (the plain civil tricolour of the same years
also existed).
