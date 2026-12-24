// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Chi Nguyen. See LICENSE and NOTICE.

// Opens a subagent's own view in Claude Code. Subagents live inside Claude's process, so the only way in is the
// agent list under its prompt: down enters the list, the arrows move ❯, enter opens that row, ⏺ marks the open one.
// The screen is read before every key, and enter is pressed only with ❯ seen on the right row: anywhere else it
// could send a half-typed prompt. Esc is never pressed, it interrupts the subagent being viewed.

// The list's rows, from the last rule on the screen down; none while a dialog covers it.
export function rows(screen) {
  const lines = screen.split("\n");
  const list = [];
  for (const line of lines.slice(lines.findLastIndex((l) => /^─{10}/.test(l)) + 1)) {
    const m = /^(❯| ) (\S) (\S+)(?:\s{2,}(.*?))?\s*$/u.exec(line);
    if (m && (list.length || m[3] === "main")) list.push({ cursor: m[1] === "❯", viewed: m[2] === "⏺", label: m[3], text: m[4] ?? "" });
    else if (list.length) break;
  }
  return list;
}

// Reads until the list looks right, for up to a second.
async function until(io, ok) {
  for (let i = 0; i < 20; i++) {
    const list = rows(await io.read());
    if (ok(list)) return list;
    await io.sleep(50);
  }
  return null;
}

// `pick(rows)` gives the wanted row's index or -1. True once that row is the one being viewed.
export async function open(io, pick) {
  const viewed = (list) => Boolean(list[pick(list)]?.viewed);
  let list = rows(await io.read());
  if (pick(list) < 0) return false;
  if (viewed(list)) return true;
  if (!list.some((r) => r.cursor)) {
    await io.press(["down"]);
    list = await until(io, (l) => l.some((r) => r.cursor));
  }
  // More than one round only if the list changed while moving.
  for (let round = 0; list && round < 3; round++) {
    const to = pick(list);
    const from = list.findIndex((r) => r.cursor);
    if (to < 0 || from < 0) return false;
    if (to === from) {
      await io.press(["enter"]);
      return Boolean(await until(io, viewed));
    }
    await io.press(Array(Math.abs(to - from)).fill(to > from ? "down" : "up"));
    await until(io, (l) => Boolean(l[pick(l)]?.cursor));
    list = rows(await io.read());
  }
  return false;
}
