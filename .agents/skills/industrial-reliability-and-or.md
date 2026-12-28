---
name: industrial-reliability-and-or
description: Applies rigorous industrial engineering standards (ISO 14224, EN 13306, IEC 81346, ISO 55000, ISO 10012, TPM) and Operations Research math.
---

# Industrial Reliability & Operations Research Protocol

## 1. Standards Alignment
- **Failure Coding (ISO 14224):** Always separate *Component/Subsystem*, *Failure Mode* (observable symptom), *Failure Cause* (underlying mechanism), and *Maintenance Action*.
- **Reliability Metrics (EN 13306):** Never confuse `MTTF` (non-repairable components) with `MTBF` (repairable systems), and exclude planned `SHUTDOWN` breaks from unplanned availability penalties.
- **Asset Identity (IEC 81346):** Functional Location Tags (`MAC01-PWR-M01`) belong to the *slot* in the plant; serial numbers and cumulative operating hours belong to the *physical rotating equipment* occupying that slot.

## 2. Economic & Statistical Honesty
- Guard statistical fits against small sample sizes (e.g., require $N \ge 3$ failures for Weibull, report $R^2$ goodness-of-fit, and work in log-space for Bayesian products to prevent floating-point underflow).
- Always model both sides of an industrial trade-off: holding cost vs. stockout penalty (Poisson), early replacement part waste vs. avoided line downtime (Opportunistic PM).
