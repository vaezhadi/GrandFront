#!/usr/bin/env python3
"""Write the manifest's fixed country colours into the scenario source data.

manifest.json is the provenance record (every country's HOI4 colour, the
HOI4 tag it came from, and any exception). This script copies each colour
into mods/base/source/scenario_1936.json; run `npm run gen-regions`
afterwards to rebuild the generated scenario. To recolour a country, edit
the manifest and rerun this script — never edit a colour by hand in the
scenario files.
"""

import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
MANIFEST = ROOT / "tools/grandfront-colors/manifest.json"
SCENARIO = ROOT / "mods/base/source/scenario_1936.json"

CODE = re.compile(r'"code": "([A-Z]{3})"')
COLOR = re.compile(r'"color": "#[0-9a-fA-F]{6}"')


def main() -> None:
    manifest = json.loads(MANIFEST.read_text())
    colours = manifest["countries"]
    # Targeted replacement of each country's colour value, so the rest of
    # the hand-formatted source file is untouched.
    text = SCENARIO.read_text()
    out: list[str] = []
    last = 0
    seen: set[str] = set()
    for match in CODE.finditer(text):
        code = match.group(1)
        entry = colours.get(code)
        if entry is None:
            print(f"no manifest colour for {code}", file=sys.stderr)
            sys.exit(1)
        colour = COLOR.search(text, match.end())
        if colour is None:
            print(f"{code} has no colour field", file=sys.stderr)
            sys.exit(1)
        out.append(text[last : colour.start()])
        out.append(f'"color": "{entry["color"]}"')
        last = colour.end()
        seen.add(code)
    out.append(text[last:])
    missing = set(colours) - seen
    if missing:
        print(f"manifest colours with no country: {sorted(missing)}", file=sys.stderr)
        sys.exit(1)
    SCENARIO.write_text("".join(out))
    print(f"wrote {len(seen)} colours to {SCENARIO.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
