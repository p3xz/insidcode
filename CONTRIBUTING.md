# Contributing to InsidCode

InsidCode is an open-source coding practice platform. Contributions are welcome, especially from students making their first pull request.

## Setup
1. Fork and clone the repository.
2. Run npm install.
3. Copy .env.example to .env.local and fill in your own values. Never commit real secrets.
4. Run npm run dev and open http://localhost:3000.

You do not need production keys to work on UI, documentation, tests or curriculum problems.

## Picking work
- Start with issues labelled good first issue.
- Comment on the issue before you start, so two people do not do the same work.
- One issue per pull request.

## Pull requests
- Branch name: your-name/short-description.
- Run npm run lint and npm run build before opening the PR.
- Write what changed and why. Link the issue number, for example Closes #12.
- Screenshots help for UI changes.

## Rules
- Understand every line you submit. AI help is fine, unexplained AI code is not.
- Do not change authentication, admin guards, rate limiting or hidden test handling without discussing it in an issue first.
- Be kind in reviews and comments.
