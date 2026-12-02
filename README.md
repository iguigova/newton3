# newton3

Who gets a shared space, decided by a behaviour score anyone can check: every
point explained, and the real Python engine running in the page.

Live at [iguigova.github.io/newton3](https://iguigova.github.io/newton3/). The
page runs `engine.py` itself in the browser, on Pyodide: add events, slide
them back in time, and watch the score and its trace recompute. It also runs
the CLI demo, the data audit, the no-show model and the tests on the repo's
own files. [`demo/files.txt`](demo/files.txt) names the files it loads, and
`tests/test_page.py` keeps that list whole.

## The problem

Newton decides who gets a shared space, such as a parking spot, a desk or an
EV charger, when more people want one than there are. A rule-based allocator
ranks people with logic they can't see, and the complaints follow:
*"allocation feels random"*, *"I never get Tuesdays and nobody tells me why"*,
*"I was penalised for a no-show I didn't commit."*

Newton 3 keeps the admin-set priority layers and adds a per-user behaviour
score as a third. Showing up, releasing a space you won't use, carpooling and
avoiding offences all move the score, and every move is explained.

## How it works

Allocation priority is applied in layers; the behaviour score is the third:

```python
def allocation_sort(user):
    return (
        user.group_priority,    # Layer 1 — admin-controlled group
        user.user_priority,     # Layer 2 — admin override
        -user.behavior_score,   # Layer 3 — behaviour
        random(),               # Layer 4 — tie-breaker
    )
```

Each user starts at `base_score = 100`. Events nudge the score up or down, and it
recovers over time:

| Event | Points | Window |
|---|---|---|
| Unused booking (no-show) | **-3** | Allocation cycle |
| Free / non-paid space usage | **-1** | 2 weeks |
| Offence (rule violation) | **-5** | 4 weeks |
| Carpool participation | **+5** | — |
| Decay (recovery) | **+2 / week** since last penalty | up to base 100 |
| Reward cap | **+20 max** | rolling 4 weeks (anti-gaming) |
| Floor | `max(score, 0)` | hard minimum |

Scores map to user-facing tiers (Platinum 150+ / Gold 120–149 / Silver 80–119 /
Bronze 50–79 / Restricted <50). The score is a pure fold over an event log;
[`src/newton/README.md`](src/newton/README.md) says how and why.

[`docs/README.md`](docs/README.md) holds the design decisions, their critique
and the open questions. [`docs/REEVALUATION.md`](docs/REEVALUATION.md) answers
each open question after the build.

## The design for AWS

The design, not built, runs the engine serverless and event-driven, with a
legacy service as the source of truth only during a shadow-mode migration:

```
Legacy service (source-only) ─► Migration Script ─► AWS Isolated Stack (Newton vNext)

  EventBridge Bus ─┬─► Scoring Lambda      (read/write score, append event)
                   ├─► Decay Lambda         (weekly, EventBridge schedule)
  Newton run      ─┼─► Allocation Lambda    (fetch score + tenant config, sort, emit)
  Identity API    ─┴─► API Lambda           (GET /users/{id}/behavior-score)

  DynamoDB: behavior-score · behavior-events · tenant-config
  Global Tables → EU eu-west-1 + US us-west-1
                   │
                   ▼  Shadow-mode Comparator (parity vs legacy output)
```

## Repository layout

```
src/newton/                — the prototype: scoring engine, allocation ranking, event store,
                             read API, HTTP server and CLI simulator
analysis/                  — audits and benchmarks over the prototype
  README.md                — what each audit shows and how to run it
  REPORT.md                — generated data audit (python -m analysis.impact)
tests/                     — unit and scenario tests
docs/
  README.md                — the design decisions, critique and open questions
  REEVALUATION.md          — the decision on every open question, after the build
  SPEC.v2.md               — the redesigned spec (supersedes artifacts/SPEC.md)
  artifacts/               — the first spec and the synthetic example dataset
index.html, demo/          — the page: the engine and the commands, running in the browser
deliverables/              — presentation materials
```

## Use it

```bash
pip install -e . pytest      # the package, and pytest for the tests
pytest                       # run the tests
python -m newton.cli demo    # event stream → ranking + a behaviour-score response
python -m newton.app         # serve the read API on :8000, then:
curl -s localhost:8000/users/bob/behavior-score
```

## Edges

- The data is synthetic, made by
  [`generate_synthetic_data.py`](docs/artifacts/generate_synthetic_data.py).
  No real people are in it.
- The store is in memory. The AWS design above is in the docs and not built.
- Under the default policy no one reaches Platinum: the base plus the reward
  cap stays below its floor.
- With the default windows the score barely moves over three months of
  history. `analysis.impact` shows it, and shows a longer memory telling abuse
  from need.
- The default policy charges a point for taking a free space.
  `REEVALUATION.md` argues for dropping it.
- The offence override is only as fair as the offence detection behind it.
- The no-show model in `analysis.predict` sets how many requests to admit,
  never who.
- The page downloads Python, some megabytes, the first time it opens.

## Licence

MIT. See [LICENSE](LICENSE).
