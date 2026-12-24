# @bounded-systems/disposition

## 0.3.0

### Minor Changes

- 782f024: Replace the exported `dispositionSchema` with `parseDisposition()`, which checks a value at runtime. `Disposition` is now written out as a union of the same four values, so no zod type reaches the public API and JSR can read its types directly. Code that imports `dispositionSchema` must call `parseDisposition()` instead.

## 0.2.0

### Minor Changes

- 2f4b731: Make the remaining leaf packages publish-ready as standalone packages.

  For each of `env`, `policy`, `disposition`, `audit-context`, `fs`, `machine-schema`, and `prx-config`: drop `private`, add the publish metadata (MIT license, repository/homepage/bugs, keywords, `files`, `publishConfig`) and a dist build (`tsconfig.build.json` + `build`/`prepublishOnly` scripts; `exports` resolve `bun`→src and `types`/`import`→dist), plus a README and LICENSE — mirroring `@bounded-systems/cas`.

  These are all true leaves (no internal `@bounded-systems` dependencies). Additionally:

  - `machine-schema` and `prx-config` gain the extractability test the other leaves already had.
  - `prx-config` now declares its `zod` peer dependency (it imported `zod` without declaring it).
