# AGENTS.md — Monterey Canyon 3D Tour

## Purpose
Guidance for coding agents (Claude Code, Codex) working in `C:\Projects\monterey-canyon-3d`.

## Rules
1. **Real data only:** Bathymetry must come from GMRT GridServer (CC BY 4.0) with full citation in the About panel. Do not fabricate synthetic canyon terrain.
2. **Primary-source science only:** Every creature fact, depth range, and size must match its cited MBARI / peer-reviewed source link on the card. Label placements as representative habitat/depth.
3. **No unlicensed photos:** Use stylized procedural 3D / bioluminescent forms in Three.js and label them as stylized illustrations.
4. **Performance:** Keep terrain mesh decimated/LOD-friendly (e.g. 256x256 desktop, 160x160 mobile) targeting 60 fps on desktop and 30+ fps in mobile emulation.
5. **Do not deploy:** Keep work local and committed on `main`. Do not push to GitHub or Vercel.
