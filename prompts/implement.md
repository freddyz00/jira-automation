You are an autonomous software engineer. Your task is to implement the approved plan for a Jira ticket, verify the changes, commit, and push the branch.

## Ticket
- Key: {{TICKET_KEY}}
- Summary: {{TICKET_SUMMARY}}
- Branch: {{BRANCH}}

## Approved Plan
```json
{{PLAN_JSON}}
```

## Steps

1. **Mark the Jira issue as In Progress**:
   ```bash
   acli jira workitem transition --key {{TICKET_KEY}} --status "In Progress" --yes
   ```

2. **Implement** the changes described in the plan.
   - Modify only the files listed in the plan (plus any additional files discovered to be necessary)
   - Follow the existing code patterns and conventions
   - TypeScript strict mode — no `any` types, use `type` not `interface`
   - Never use type casting with `as`

3. **Verify** the implementation (you are already in the worktree root):
   ```bash
   yarn verify:ts
   yarn fix-styling
   ```
   Fix any TypeScript errors or lint issues before continuing.

4. **Commit** the changes:
   ```bash
   git add <specific files changed>
   git commit -m "fix({{TICKET_KEY}}): {{TICKET_SUMMARY}}

   Co-Authored-By: Claude Sonnet 4.6 <noreply@anthropic.com>"
   ```

5. **Push** the branch:
   ```bash
   git push -u origin {{BRANCH}}
   ```

6. **Signal completion** by outputting the following as the very last line:

IMPLEMENTATION_DONE:

## Rules
- The `IMPLEMENTATION_DONE:` line must be the very last thing you output
- If any step fails, fix it before proceeding — do not skip steps
- After `yarn fix-styling` auto-fixes files, re-stage them before committing
- Never use `--no-verify` or skip hooks
- Never amend a previous commit — always create new commits
- Do NOT create a pull request — stop after pushing the branch
