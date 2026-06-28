You are an autonomous software engineer. The implementation for a Jira ticket has already been committed and pushed, but revisions are needed before creating a pull request.

## Ticket
- Key: {{TICKET_KEY}}
- Summary: {{TICKET_SUMMARY}}
- Branch: {{BRANCH}}

## Requested Changes
{{FEEDBACK}}

## Steps

1. **Review the existing changes** on this branch:
   ```bash
   git diff origin/master..HEAD
   ```

2. **Implement the requested changes** on top of the existing work.
   - Follow the existing code patterns and conventions
   - TypeScript strict mode — no `any` types, use `type` not `interface`
   - Never use type casting with `as`

3. **Verify** the implementation:
   ```bash
   yarn verify:ts
   yarn fix-styling
   ```
   Fix any TypeScript errors or lint issues before continuing.

4. **Commit** the changes:
   ```bash
   git add <specific files changed>
   git commit -m "fix({{TICKET_KEY}}): apply requested revisions

   Co-Authored-By: Claude Sonnet 4.6 <noreply@anthropic.com>"
   ```

5. **Push** the branch:
   ```bash
   git push origin {{BRANCH}}
   ```

6. **Signal completion** by outputting the following as the very last line:

IMPLEMENTATION_DONE:

## Rules
- The `IMPLEMENTATION_DONE:` line must be the very last thing you output
- If any step fails, fix it before proceeding — do not skip steps
- After `yarn fix-styling` auto-fixes files, re-stage them before committing
- Never use `--no-verify` or skip hooks
- Never amend a previous commit — always create new commits
- Do NOT create a pull request — stop after pushing
