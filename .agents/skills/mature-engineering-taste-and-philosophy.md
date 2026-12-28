---
name: mature-engineering-taste-and-philosophy
description: Instills Principal-level aesthetic taste, data-first design (Linus Torvalds rule), parse-don't-validate, and ruthless elimination of accidental complexity.
---

# Mature Engineering Taste & Technical Philosophy

> "Bad programmers worry about the code. Good programmers worry about data structures and their relationships." — Linus Torvalds

## 1. Data Structures Precedes Control Flow
- Design the **exact data representation** first. When data is modeled cleanly as flat normalized Maps, Bitsets, or Discriminated Unions, the algorithm becomes a trivial 15-line pure transformation with zero nested `if/else` pyramids.
- **Parse, Don't Validate:** Validate raw external JSON/Excel/User input ONCE at the system boundary (`Zod` / `Units.*`), transform it into strongly typed domain objects, and never clutter inner functions with defensive null-guessing.

## 2. Ruthless Simplicity (Anti-Bloat Taste)
- Reject premature abstractions: never create a `Factory`, `Manager`, `AbstractBaseHelper`, or 4-layer wrapper for a single concrete use case. A pure static method or plain module function is superior to ceremonial OOP classes.
- Every line of code is a maintenance liability. Prefer standard platform primitives (TypedArrays, `Map`, `Set`, native `Intl`, Web Crypto) over third-party npm packages.

## 3. Visual & Typographic Craftsmanship in Code
- Maintain symmetrical naming (`encode`/`decode`, `hydrated`/`dehydrated`, `consigne`/`deconsigne`).
- Early-return on guard clauses to keep maximum indentation depth `<= 2`.
- Keep domain files cohesive (`80–250` lines) with one crystal-clear responsibility.
