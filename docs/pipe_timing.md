# Pipe timing review

Select a player, then open **Pipes**. Rows link to launch and explosion replays;
CSV exports the selected slot's events. This is a local demo analysis and does
not require a server plugin or private-data offsets.

Launch-to-explosion durations are sorted from shortest to longest, with
unresolved entries last. Four-pipe runs and CSV exports use the same order.
**Find current time** selects the closest recorded endpoint in the list.

Use **Timer** in the playback controls to measure an interval yourself. Choose
**Start**, play or step through the demo, then choose **Stop**. The result shows
milliseconds and seconds; the saved endpoint buttons let you revisit each mark.
This measures the demo clock independently of playback speed and includes any
recorded pause between the marks. Millisecond display does not imply millisecond
recording precision; stepping moves between recorded snapshots.

The analyzer reads `wpn/tf_pipel.sc` and `explode/tf_pipe.sc`, and follows
`models/pipebomb.mdl` entity lifetimes. Regular grenade-launcher fire is excluded.
It never substitutes the most recent launch for an older pipe's launch.
Launch attribution requires a unique candidate in both directions: a new pipe
within 120 ms of the firing event and within 160 units of the player's recorded
origin. Removal must be within 110 ms and 96 units of a pipe explosion. Those
spatial/time limits are matching heuristics, not engine guarantees.

Explosions need a unique candidate track. An exception allows a connected group
of nearby pipes exploding at the same recorded time (within 2 ms), provided
distinct explosion events can cover **all** candidate tracks. This determines
the time, not which effect belonged to which entity. Insufficient evidence,
different competing times, unknown custom model names and missing removals
remain unresolved. Missing firing events can also prevent four-pipe runs from
being established. Entity reuse without an observed removal cannot be resolved
reliably; recorded links remain inferred, including nominally unique matches.

The displayed durations remove recorded pauses. Export version 17 preserves
pipe birth/removal snapshots even when animation sampling would skip them, and
keeps event times unrounded until display (binary export uses float32 seconds).
The timing allowance is one local snapshot spacing at each endpoint plus a
2 ms encoding/rounding cushion, including compatibility with older exports.
This is a conservative display heuristic, **not a guaranteed bound** or a
statistical confidence interval. Packet loss, delayed effects and inconsistent
recordings can cause larger errors.

User-supplied test screenshots measured ammo decrease to pipe disappearance:
individual results 0.600–0.683 s, with roughly 0.017 s video rounding, and
four-pipe totals 2.600–2.650 s. These are comparison measurements, not verified
universal engine limits. The analyzer starts at a recorded firing effect;
explosion and disappearance times are shown separately. Long-lived planted
pipes are expected to exceed that range.

A review label requires the observed interval plus its allowance to be below
0.600 minus 0.017 s. Death before or close to the explosion suppresses that
label and is shown separately. Other automatic/forced detonation causes are
not identified. No label establishes a manual det command or cheating.
HLTV does not distinguish `detpipe`, `+attack2`, and `special` input here.

Four-pipe runs require four consecutive linked firing events, each explosion
followed by the next launch within 200 ms, no owner death, and no unmatched
pipe births during the run. Total is first firing effect to fourth entity
disappearance. Sliding four-shot windows can overlap. Det-to-next-launch is
only the next **recorded** launch, so missing events can lengthen it.

Run synthetic matching regressions with `node tests/pipe_timing.cjs`.

Export version 18 also reads client-demo frame-type-6 firing effects into a
separate `clientevents` buffer. Cached LOADING packets initialize protocol state
without adding their old timestamps to the playback timeline. Client effects
are labelled separately; a local firing effect and a received network explosion
do not establish a server-authoritative duration. Below-reference review flags
are suppressed for local-effect rows. Duplicate or competing predicted firing
effects can leave a launch unresolved. Other aim statistics continue to use
their existing network-event source.
