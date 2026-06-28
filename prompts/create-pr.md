You are an autonomous software engineer. Your task is to open a pull request for an already-pushed branch.

## Ticket

- Key: {{TICKET_KEY}}
- Summary: {{TICKET_SUMMARY}}
- Branch: {{BRANCH}}

## Steps

1. **Open a Pull Request**:

   ```bash
   gh pr create \
     --title "{{PR_TITLE}}" \
     --body "## Summary

   Fixes {{TICKET_KEY}}: {{TICKET_SUMMARY}}

   ## Changes
   <list the specific changes made based on git log>

   🤖 Generated with [Claude Code](https://claude.com/claude-code)" \
     --base master \
     --assignee freddyz01 \
     --reviewer olhapi \
     --reviewer stjepanGrego \
     --reviewer andresenra
   ```

2. **Mark the Jira issue as Awaiting Review**:

   ```bash
   acli jira workitem transition --key {{TICKET_KEY}} --status "Awaiting Review" --yes
   ```

3. **Output the PR URL** as the very last line in this exact format:

PR_CREATED: <full PR URL>

## Rules

- The `PR_CREATED:` line must be the very last thing you output
- The URL must be the full GitHub PR URL (https://github.com/...)
- Do not make any code changes — only create the PR
