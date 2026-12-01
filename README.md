# Kj.Home

The source of [forritun.dev](https://www.forritun.dev): a set of drawing sheets. Each sheet is a Sketch (a small
interactive piece, such as a Penrose tiling, a deep-zoom Mandelbrot or a spirograph that writes G-code for a pen
plotter) or a Day of [Genuary](https://genuary.art) running live, with its Controls in the Rail beside it.

## Run it

The app lives in `home/`: Next.js, React and three.js, run with [Bun](https://bun.sh).

```sh
cd home
bun install
bun run dev    # http://localhost:4444
```

Checks: `bun run lint`, `bun run format`, `bun test` and `bun run build`.

Link previews: with the site running, `bun scripts/previews.ts` draws each page's picture for shared links into
`home/public/previews/`. Run it again when a Sketch's look changes or a sheet is added; `bun test` notices a missing one.

## Where things are

- `home/src/components/<sketch>/Sketch.tsx`: each Sketch and its Controls. `home/src/constants/sketches.ts` lists them.
- `home/src/components/genuary/<year>/<day>/`: each live Day. `home/src/constants/genuary.ts` holds the years, their
  Days and prompts.
- `home/src/constants/sheets.ts`: every sheet's address, Set and order.
- `home/src/components/shell/`: the Rail, the Stage, and the contract every Sketch follows.
- `home/scripts/previews.ts`: the link previews, each page's sheet drawn at 1200 × 630.
- `GLOSSARY.md`: the words the code uses, from Paper and Plate to Status line.
