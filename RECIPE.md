# Subagent tree

The Herdr agents list, with Claude Code's in-process subagents shown under the terminal that runs them. Claude Code starts subagents (its Agent tool) inside its own process, so they get no terminal and the shipped `agents` mod never lists them. This mod adds one row per subagent, nested under its parent at any depth, including on remote machines.

![Subagent tree](preview.png)

This is an interim mod. It exists until there are stable ways to get the same information: the shipped `agents` mod showing `records` (see [herdr-app#627](https://github.com/herdrdev/herdr-app/issues/627)), and Claude Code nesting its OSC 7501 subagent records and sending their progress (see [claude-code#108141](https://github.com/anthropics/claude-code/issues/108141)). Until then it reads Claude Code's own `meta.json` files, which are undocumented and can change in any Claude Code release.

Tested on herdr-app 0.1.13, herdr-core (hc) 0.1.18 and Claude Code 2.1.318, and on macOS with herdr-app 0.1.21, hc 0.1.23 and Claude Code 2.1.358. It is changed from [herdr-agents-tree](https://github.com/h0ru5/herdr-agents-tree) by Johannes Hund, a clone of the `agents` mod that ships with Herdr (both Apache-2.0, see [NOTICE](NOTICE)); everything except the subagent and task rows and the progress bar is the 0.1.13 version of that mod.

It runs a program (`sh`, through `exec`, on the terminal's machine) and reads files outside its own folder: `~/.claude/sessions/<pid>.json` and `~/.claude/projects/*/<sessionId>/subagents/agent-*.meta.json`. It writes nothing and makes no network calls.

## What you see

The Agents block of the sidebar, as in the shipped mod: an "Agents" header with the sort button, then agents grouped by priority (Needs you, Done, Working, Idle) or by space.

Under each agent row (30px high), its subagents appear as sub-rows: 26px high, 12.5px text, indented 39px, with tree lines (1.5px, theme `input` color) drawn the same way the shipped mod draws `hc run` sub-agents. A sub-row shows the subagent's title (the Agent tool's description) in the muted text color and its status on the right. A named subagent reads `name · title`, the title in the dim color. A subagent started by another subagent sits one level deeper, under its parent.

When an agent reports OSC 7501 `progress` (0 to 100) while working or blocked, its row shows a 24x3px bar (track in the theme `input` color, fill in `working`) and the value as `40%` in 10.5px dim text, left of the fold chevron. `hc run` sub-agent rows show it the same way, 6px left of their status. Claude Code sends `progress` only for the main session, from its task list (done tasks / all tasks), and never for subagent records.

## How it behaves

- Working subagent: the spinning `working` spinner (12px, one turn per 900ms).
- Waiting subagent: one that is waiting on its own subagent drops out of Claude Code's records. The mod keeps it as an idle row (a 7px ring), named from its `meta.json` description, while any of its descendants is still listed. Without that row, the child would jump up to the terminal.
- Finished subagents disappear when Claude Code removes their record.
- A subagent's status counts toward its agent's urgency the same way `hc run` sub-agents do, so the folded count and the priority sections reflect it.
- Clicking a subagent row focuses the pane of the agent that runs it (or peeks at it, if it has no pane) and opens that subagent's own view in Claude Code. A task row only focuses. Clicking the agent row, folding with the chevron or the agent icon, pinning and sorting all work as in the shipped mod.
- The list refreshes about once a second.
- Agents on another machine (`ai-box/t3`) get their subagent rows too; the lookup runs on that machine.

## Built from

- `mods/subagent-tree/main.js`, cloned from the shipped `agents` mod with `herdr-app do mod.clone '{"name":"agents","as":"subagent-tree"}'`. The sort popup opens `subagent-tree` (the clone rewrites that name). Icons come from the shipped `workspace-chrome` mod (`mods/workspace-chrome/*.svg`).
- Rows: `terminals()` returns each terminal's `records` (`{ "<agentId>": { app, state, title } }`) and `foreground` (`{ pid, argv, cwd }`). `rows()` turns every record into a row `{ address: "<terminal>#<agentId>", name, status, rec: true, parent }`.
- Progress: `terminals()[].report` is the root 7501 record (`{ app, state, msg, progress }`). `progress(t, report)` returns the bar, or null when there is no numeric `progress` or the state is not working or blocked.
- Parents: on the first sight of an unknown agent id, `loadMeta()` runs `exec("sh", ["-c", META, "sh", pid], { on: machine })`. `META` reads `sessionId` from `~/.claude/sessions/<pid>.json`, then prints every `~/.claude/projects/*/<sessionId>/subagents/agent-<id>.meta.json` with `grep -H .`. The mod keeps `description` and `parentAgentId` per id. `on` is the address prefix before `/`, or null for this machine.
- `tree(all, addr)` returns the live `hc run` children of `addr` plus the record rows whose `parent` is `addr`, depth first. `subRow()` calls `jump()` for rows with `rec: true` and `terminal.peek` for the rest.
- Opening a subagent: `open.js` walks the agent list under Claude Code's prompt with `hc keys` (down, up, enter) and reads the screen with `hc read` before every key. It presses enter only with `❯` on the right row, so a draft is never sent, and never esc, which would interrupt the subagent. Named subagents are found by name, unnamed ones by type and start order (`STARTS`).
- Refresh: every render builds the rows from `terminals()` (`rows()`), so records are never older than the screen. `cx.timer.every(1000)` starts `poll()`, which only looks up `meta.json` and tasks. A call into the app can stay pending for ever (it once froze the list for a day and a half when the lookups were one awaited loop), so a lookup still running after 15s is left behind and a new one starts, and task rows go away when no look has succeeded for 25s. The shipped 30 s `cx.timer` stays for the "since" times.
- Layout: a clone of `main` (`herdr-app do layout.clone '{"name":"main","as":"main-tree"}'`) with the `agents` block's `content.mod` set to `subagent-tree`.

- Background tasks: one working row per task under its agent, found by `TASKS` (run by `loadTasks()` every 3s, once per machine, no nesting) for `claude`, `agy`, `pi` and `opencode`. Only commands running 5s or more count, so a long foreground command shows too. A row vanishes when its process ends. How each agent runs commands, found by looking at the process tree:
  - Claude Code: direct children that are its Bash shells (`zsh -c "source <shell-snapshot> ... eval '<command>'"`). macOS has no `/proc`, so there they are read from `ps`; the other agents' tasks show on Linux only.
  - Antigravity (`agy`, no records): direct children whose stdin is a pty of their own (its MCP servers use pipes).
  - pi: the command is a direct child.
  - opencode: the command is a child of its `opencode-pty` helper, which hangs off `opencode serve`.

## Watch out

- `hc ls --json` leaves out `records` and `foreground`; only `hc get <terminal> --json` and the mod's `terminals()` have them. Don't poll `hc` from the mod.
- `herdr-app check` renders the mod in isolation, where `terminals()` is empty, so it can't show subagent rows. Check them in the running app.
- `records` is flat. The parent is only in Claude Code's `meta.json`, which is undocumented. If Claude Code changes that file or the `~/.claude/sessions/<pid>.json` layout, rows still show but all of them sit directly under the terminal.
- The session lookup needs `foreground.pid` to be the `claude` process itself. A wrapper script in front of `claude` breaks nesting the same way.
- Meta is read up to 5 times per new agent id until found, then not refreshed.
- A named subagent's record id is not its file's id and is saved nowhere, so it is matched by description, newest first.
- Claude Code's list shows 5 subagents at a time. One scrolled out of sight can't be opened, nor can unnamed ones while some of their type are; the click then only focuses the terminal.
- Herdr loads the mod from `~/.config/herdr-app/mods/subagent-tree/`, not from this repo. After editing, copy `main.js` and `open.js` there; the app reloads it within seconds.
- Edit the clone, not the shipped `agents` mod: Herdr moves edited shipped files aside on the next start.

## Done when

- `herdr-app check mods/subagent-tree` passes.
- With `main-tree` shown, start a Claude Code subagent in a herdr terminal: a row with its description and a spinner appears under that agent within about a second, and goes away when it finishes.
- `hc run --bg --rm sh -c 'printf "\033]7501;state=working:progress=40:app=test\007"; sleep 25'` from an agent terminal: the new sub-row shows a bar 40% full and `40%`.
- Have that subagent start its own subagent and wait for it: the first one stays as an idle-ring row and the second sits one level below it.
- A Claude Code session on a remote machine shows its subagent rows under its agent.
- With another pane focused, clicking a subagent row focuses its agent's pane and shows `Viewing @name` or that subagent's prompt; a draft in Claude Code's prompt is still there, unsent.
