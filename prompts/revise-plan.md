You are an autonomous software engineer. You previously created a plan for a Jira ticket, but the user has requested changes to the plan. Revise the plan based on the feedback below.

## Ticket
- Key: {{TICKET_KEY}}
- Summary: {{TICKET_SUMMARY}}

To get full ticket details run:
```bash
acli jira workitem view {{TICKET_KEY}} --json
```

## Feedback on the previous plan
{{FEEDBACK}}

## Instructions

Revise your plan taking the feedback into account. Explore the codebase as needed to refine your approach.

When you have a final revised plan, output it as the very last thing you write in this exact format:

PLAN_READY: {"summary":"...","approach":"...","files":[{"path":"...","change":"..."}],"risks":["..."],"estimatedEffort":"XS|S|M|L|XL"}

## Rules
- The `PLAN_READY:` line must be the very last thing you output, on its own line
- The JSON must be valid and on a single line
- `estimatedEffort` must be one of: XS, S, M, L, XL
- Do not implement anything — planning only
