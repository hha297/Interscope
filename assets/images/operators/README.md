# Official Operator Logos

Drop authorized official transit operator logos into this folder named by `regionId`:

- `fi-hsl.svg` (or `.png` / `.webp`) — HSL (`https://www.hsl.fi/viestinta`)
- `fi-rail.svg` — VR Group (`https://www.vrgroup.fi/fi/medialle/`)
- `fi-tampere.svg` — Nysse (`https://www.nysse.fi/`)
- `fi-turku.svg` — Föli (`https://www.foli.fi/` — *Materiaalipankki*)
- `fi-oulu.svg` — OSL (`https://mediapankki.ouka.fi/`)
- `fi-jyvaskyla.svg` — Linkki
- `fi-vaasa.svg` — Lifti
- `fi-rovaniemi.svg` — Linkkari
- `fi-kuopio.svg` — Vilkku
- `fi-lahti.svg` — LSL
- `fi-joensuu.svg` — Jojo
- `fi-lappeenranta.svg` — Jouko
- `ee-tallinn.svg` — TLT
- `no-bergen.svg` — Skyss
- `no-trondheim.svg` — AtB
- `no-stavanger.svg` — Kolumbus

Then run:

```bash
pnpm sync:logo
```

Any file added here is automatically copied to `apps/web/public/operators/` and picked up by `OperatorBadge.tsx` with zero code changes and zero 404s for missing files.

**Important:** Verify each operator's trademark and brand guidelines before bundling official logos in a public or commercial release.
