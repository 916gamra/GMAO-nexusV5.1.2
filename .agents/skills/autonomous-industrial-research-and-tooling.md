---
name: autonomous-industrial-research-and-tooling
description: Equips the agent to systematically research ISO/IEC/AFNOR standards, synthesize mathematical models, and build custom verification micro-tools.
---

# Autonomous Industrial Research & Tooling Protocol

When tackling unfamiliar industrial maintenance domains (e.g., Bakelite thermoset molding, hydraulic back-pressure valves, PLC Modbus registers, VGP statutory inspections):

1. **First-Principles Physics & Standards Grounding:** Anchor every software model in physical laws (thermodynamics, tribology, Ohm's/Kirchhoff's laws, queueing theory) and international standards (`ISO 14224`, `EN 13306`, `IEC 81346`, `ISO 55000`, `ISO 10012`).
2. **Build Micro-Verifiers:** When adding a complex rule or data migration, write a fast standalone diagnostic script or `Vitest` property check to verify real repository fixtures before touching UI components.
3. **Closed-Loop Feedback Design:** Never create dead-end data entry fields. Every field a technician enters MUST feed an actionable loop (alert threshold, reliability parameter update, cost waterfall, or audit proof).
