# Submission checklist (Hack2Skill PromptWars) — max 3 attempts, use one only when every box is ticked

- [ ] GitHub repo is **public**: https://github.com/Ishaan377/jalsetu
- [ ] Repo has **exactly one branch** (`main`) — `gh api repos/Ishaan377/jalsetu/branches --jq length` → 1
- [ ] Repo **< 10 MB** — `git count-objects -vH` (size-pack)
- [ ] No secrets committed — `.env.local` ignored; `git log -p | grep -c AIza` → 0
- [ ] CI is green on `main`
- [ ] Deployed link (https://jalsetu-delta-five.vercel.app) works **signed out**, in a private window, on a phone-sized screen
- [ ] Live English report and live Hindi report both return results
- [ ] Demo 1 (children stuck near school) shows Critical with 112 first
- [ ] Checklist mode works with network off
- [ ] Security headers present (`curl -sI <deployed-url>` shows Content-Security-Policy)
- [ ] README: problem, users, features table, architecture, Gemini use, rules, sources, setup, limits
- [ ] Screenshots in README render on GitHub
- [ ] Demo video uploaded (YouTube unlisted or Drive "anyone with link") and linked in README
- [ ] LinkedIn post published; link copied
- [ ] Submission form: GitHub link, deployed link, LinkedIn post link
