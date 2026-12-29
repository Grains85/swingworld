# Swingworld

**Swingworld** is an open-source golf simulator game for projector and home simulator setups. Menus and games are controlled by hitting real golf balls, so it works on a big impact screen without a mouse or keyboard.

- **Adult and Kids modes.** Adult mode is a bright, crisp premium simulator experience; Kids mode adds playful colour, cartoon flair and forgiving assists so children keep hitting and scoring.
- **Full golf courses** (Autumn Ridge, Clifftop Coast, Sakura Valley, Dino Safari, Pirate Island, Magic Golf and more) plus a driving range.
- **Mini-games**, including Horse Forest Walk, Garden Adventure, Garden Defense, mini-golf, bubble shooter, darts, bowling, penalty kicks and arcade target games.
- **Two renderers.** Unreal Engine 5 HQ rendering in its own app window is the primary experience; a lightweight Three.js web version runs in the browser as a fallback.
- **Built-in launch monitor connectivity.** Swingworld speaks the GSPro Open Connect and E6 Connect protocols, connects to the ProTee VX through ProTee Link, and can read GSPro shot data as a fallback. No GSPro licence is required for Open Connect, E6 or ProTee Link.

## Quick start

### Prerequisites

- [Node.js](https://nodejs.org/) 22 or newer and npm
- Optional, for Unreal HQ: **Unreal Engine 5.9** (via the Epic Games Launcher). On macOS you also need Xcode and the Metal toolchain (`xcodebuild -downloadComponent MetalToolchain`); on Windows, Visual Studio with the C++ game development workload.

### Install

```bash
git clone git@github.com:Grains85/swingworld.git
cd swingworld
npm install
```

### Run Swingworld HQ (primary)

```bash
npm run hq:setup   # once: builds the Unreal HQ app (requires Unreal Engine 5.9)
npm start          # starts the servers and opens Swingworld in the Unreal HQ window
```

`npm start` runs the Vite dev server and the launch monitor observer in the background and opens the HQ app window, with no browser tab. If HQ is not installed, it opens the web version in your browser instead. On Windows you can also double-click `start-swingworld.bat`.

`npm run hq` builds HQ and then rebuilds it whenever files under `unreal/` change. `npm run hq:package` creates a standalone app in `hq/` that runs without Unreal installed. The first HQ start can take a minute while shaders compile. See [unreal/README.md](unreal/README.md) for details.

### Run the web version (fallback)

```bash
npm run web        # starts the servers and opens the browser version
```

You can also add `?graphics=web` to the URL, for example `http://127.0.0.1:5173/?graphics=web`. For development, `npm run dev` starts Vite on its own, and `?dev=1` enables keyboard controls and a test panel.

### Local ports

| Service | Port |
| --- | --- |
| Web app (Vite) | `5173` — http://127.0.0.1:5173/ |
| Launch monitor observer / bridge | `8787` |
| GSPro Open Connect API | `921` (TCP) |
| E6 Connect protocol | `2483` (TCP) |

Point your launch monitor software at `127.0.0.1` and the matching protocol port. For a ProTee VX, select **ProTee Link** under *Settings → Game Options* in ProTee Labs and connect.

### Other scripts

| Command | Purpose |
| --- | --- |
| `npm run build` | Type-check and build the web app to `dist/` |
| `npm run preview` | Preview the production build (port `4173`) |
| `npm run observe` | Run only the launch monitor observer |
| `npm run hq:setup` / `npm run hq` / `npm run hq:package` | Build, watch-build, or package Unreal HQ |

## Developer asset setup (Unreal HQ)

Swingworld is meant to be freely redistributable, so **third-party Fab, Quixel Megascans and Megaplants assets are never committed to git**. Their licences do not allow redistribution in an open-source repository, and they are very large. They are excluded by `.gitignore` and `unreal/.gitignore`:

- `unreal/Content/` (the whole folder, including `Megaplant_Library/`, `Megascans/`, `Fab/`, `MSPresets/` and `Quixel/`)
- `unreal/Megaplants_*/`, `unreal/Megascans*/`, `unreal/Fab*/`, `unreal/Quixel*/`
- Fab / Quixel download folders named `unreal/<Title>-<8 hex chars>/` and `*.fabresume` files
- all `*.uasset` and `*.umap` files

**What works out of the box:** the web version, and Unreal HQ built from the committed CC0 assets in `unreal/SourceAssets/` (Poly Haven and other public-domain sources, see [unreal/SourceAssets/LICENSE.md](unreal/SourceAssets/LICENSE.md)). `npm run hq:setup` generates `unreal/Content/SW/` from these files, so HQ runs without any Fab downloads.

**Optional photoreal assets:** if you have a Fab account, you can download free Unreal Engine packs (for example Quixel Megaplants, Megascans cliffs and sand) for your own local use:

1. Download the pack from Fab in **Unreal Engine** format and add it to this project, or download the **GLB** format, which lands in a folder `unreal/<Title>-<id>/`.
2. Place Unreal-format content under `unreal/Content/` using the folder names HQ looks for, such as `unreal/Content/Megaplant_Library/`, `unreal/Content/Megascans/` and `unreal/Content/Fab/`.
3. Rebuild HQ content with `npm run hq:setup`. `unreal/Scripts/build_content.py` automatically imports supported local Megascans cliff and sand downloads from the `unreal/<Title>-<id>/` folders, and HQ automatically prefers matching local Megaplants, Megascans or Fab foliage when it finds it. Otherwise it falls back to the CC0 assets.

Before every commit, check `git status` and make sure no Fab, Megascans, Megaplants, `.uasset` or `.umap` files are staged.

The realistic web courses use CC0 assets under `public/assets/realistic/`; [scripts/realistic-assets/README.md](scripts/realistic-assets/README.md) explains how to rebuild them. Asset sources and credits are listed in [public/ATTRIBUTION.md](public/ATTRIBUTION.md) and [docs/asset-catalog.md](docs/asset-catalog.md).

## Contributing

Contributions are welcome!

1. Fork the repository and create a branch for your change.
2. Install and run the project as described above.
3. Check your change before opening a pull request:

   ```bash
   npm run build
   npm run test:physics
   npm run test:flow
   npm run test:replay
   npm run test:hq
   ```

   More targeted suites exist, such as `test:players`, `test:garden`, `test:blocks`, `test:minigolf`, `test:bubbles` and `test:horsewalk` (see `package.json`).
4. Keep third-party and proprietary assets (Fab, Quixel Megascans, Megaplants, or anything you do not have the right to redistribute) out of git. Only add assets that are CC0 or otherwise compatible with open-source distribution, and credit them in `public/ATTRIBUTION.md`.
5. Open a pull request describing what changed and how you tested it.

## License

Swingworld is licensed under the [Apache License 2.0](LICENSE). Third-party assets and data keep their own licences; see [public/ATTRIBUTION.md](public/ATTRIBUTION.md). Course layouts are derived from OpenStreetMap data (© OpenStreetMap contributors, ODbL). Launch monitor and simulator product names belong to their owners; Swingworld is not affiliated with or endorsed by them.

## For contributors and coding agents

Start with [AGENTS.md](AGENTS.md), then [STATUS.md](STATUS.md) and [ROADMAP.md](ROADMAP.md).
