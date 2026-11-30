# ADR 013 · Guided Weekly Review and local handoffs

## Context

The initial plan called for one reflection and a next action per week. The Build milestone expands this into guided prompts, optional energy and focus goals, history, activity trends, reminders, and explicit handoffs. Week identity and Coach permissions already have architectural constraints.

## Decision

Keep the stored Monday key. Use a checklist-free guided review with local checkpoints and a completion snapshot. Draft look-backs use current records. Completed reviews show what was recorded at completion until they are reopened and completed again. Calendar lends its explicit task creation operation. Notes saves one structured copy per week. Search matches week ranges and focus-goal labels. The Coach composer receives a date-only starter in its existing single chat.

## Alternatives

Considered making week identity follow the Calendar display preference, using a live-only look-back, and putting review text into searchable metadata or the Coach handoff.

## Consequences

Calendar display changes preserve existing review dates and uniqueness. A completed review stays understandable after records change. Local checkpoint recovery depends on browser storage completing the transaction. User text stays in Review and in any note or download the learner explicitly creates. The public Coach keeps its existing live-provider gate.
