# AGENTS.md — Monterey Canyon 3D Tour

## Purpose
Guidance for coding agents (Claude Code, Codex) working in `C:\Projects\monterey-canyon-3d`.

## Rules
1. **Real data only:** Bathymetry comes from NOAA NCEI CUDEM (public domain) and GMRT GridServer (CC BY 4.0), both cited in the About panel. Do not fabricate canyon terrain. Procedural detail below the survey cell size is allowed near the stops and must stay labeled in the About panel.
2. **Primary-source science only:** Every creature fact, depth range, and size must match its cited MBARI / peer-reviewed source link on the card. Label placements as representative habitat/depth.
3. **No unlicensed photos:** Use stylized procedural 3D / bioluminescent forms in Three.js and label them as stylized illustrations.
4. **Performance:** Bay mesh and stop tiles are 512x512 on desktop and 256x256 on mobile. Mobile keeps smaller shadow maps, less marine snow and a pixel ratio of 1.5 or less. Target 60 fps on desktop and 30+ fps in mobile emulation.
5. **Do not deploy:** Keep work local and committed on `main`. Do not push to GitHub or Vercel.
