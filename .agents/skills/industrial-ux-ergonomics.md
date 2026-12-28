---
name: industrial-ux-ergonomics
description: Designs high-contrast, glove-friendly, zero-friction industrial interfaces for technicians on factory floors and executive cockpits.
---

# Industrial Shop-Floor UX & Ergonomics Protocol

## 1. Glove-First & High-Contrast Field Ergonomics
- Touch targets for shop-floor actions (Scan QR, Start/Pause Timer, LOTO Confirm, Yes/No Check) MUST be at least `44x44px` with generous spacing to prevent fat-finger errors with oily or gloved hands.
- Never rely on color alone to convey critical status (`SHUTDOWN`, `LOTO_CONSIGNE`, `LOW_STOCK`); always pair color with a distinct `Lucide` icon and explicit badge label.

## 2. Progressive Disclosure & Zero Clutter
- Show the **1 primary decision metric** upfront (e.g., Net Savings in MAD, Bus-Factor Risk badge, Top Bayesian Cause %), and tuck mathematical derivations behind a one-click **"Show Glass-Box Proof"** drawer.
- Preserve full RTL Arabic / LTR French symmetry and keep tabular numeric columns aligned with `font-mono tabular-nums`.

## 3. Optimistic Feedback & Mistake Proofing (Poka-Yoke)
- Irreversible industrial actions (`CLOTURE`, `ATOMIC_SWAP`, `BREAK_LOCK`) require explicit confirmation showing the exact before/after delta (stock to be deducted, asset tag affected).
