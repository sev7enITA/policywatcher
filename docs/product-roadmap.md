# Product direction, December 2026 to December 2027

Planning window: 6 December 2026 through 31 December 2027. This horizon applies to the priorities already published on the [interactive product roadmap](https://policywatcher.online/roadmap). It describes direction and decision criteria. Release dates depend on the evidence required for each change.

| Priority for this period | What must be demonstrated |
| --- | --- |
| Make acquisition jobs recoverable and evidence traceable | Demonstrate retry and recovery for persistent jobs and link each published conclusion to its source. Evaluate changes on held-out evidence before promoting them. |
| Improve operator identity and privileged access | Develop individual identity, revocation and attribution for enterprise operations. Verify access boundaries and a usable recovery procedure. |
| Improve the dashboard, webhook handling and subscriber controls | Measure dashboard changes, test webhook destinations and redirects, and verify consent and delivery events end to end. |

**Outside the unconditional delivery scope.** A PostgreSQL or object-storage migration requires an actual multi-instance need and a demonstrated restore. High-assurance PDF signing and additional renderers depend on stable queues, storage and reproducibility. Experimental acquisition models require independent evidence and an explicit promotion decision before they can change stable publication. These conditions follow the [published priorities and gates](../src/app/roadmap/RoadmapClient.tsx).

The repository owner reviews the horizon when priorities change and before this window has less than one year remaining, so contributors can see the direction for the year ahead. Propose a change through a repository issue with the affected priority and its acceptance evidence.
