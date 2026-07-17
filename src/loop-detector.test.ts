import { test } from "node:test";
import assert from "node:assert/strict";
import { LoopDetector } from "./index.js";

test("blocks the same tool called with identical args maxIdenticalCalls times", () => {
  const d = new LoopDetector({ maxIdenticalCalls: 3 });
  assert.equal(d.recordToolCall("read_file", '{"path":"a"}').blocked, false);
  assert.equal(d.recordToolCall("read_file", '{"path":"a"}').blocked, false);
  const third = d.recordToolCall("read_file", '{"path":"a"}');
  assert.equal(third.blocked, true);
  assert.match(third.reason, /identical arguments 3 times/);
});

test("does not block when args differ", () => {
  const d = new LoopDetector({ maxIdenticalCalls: 3 });
  for (let i = 0; i < 5; i++) {
    assert.equal(d.recordToolCall("read_file", `{"path":"${i}"}`).blocked, false);
  }
});

test("warns after 3 repeated turn-patterns, then enforces on continuation", () => {
  const d = new LoopDetector();
  for (let turn = 0; turn < 2; turn++) {
    d.recordToolCall("alpha", String(turn));
    d.recordToolCall("beta", String(turn));
    assert.equal(d.endTurn().blocked, false);
  }
  // third repeat -> warning (not blocked)
  d.recordToolCall("alpha", "x");
  d.recordToolCall("beta", "x");
  const warn = d.endTurn();
  assert.equal(warn.blocked, false);
  assert.match(warn.reason, /WARNING/);

  // continuing the same pattern -> enforcement block
  d.recordToolCall("alpha", "y");
  d.recordToolCall("beta", "y");
  const enforce = d.endTurn();
  assert.equal(enforce.blocked, true);
  assert.match(enforce.reason, /LOOP ENFORCEMENT/);
});

test("nudges after maxIdleOnlyTurns consecutive idle-only turns", () => {
  const d = new LoopDetector({ maxIdleOnlyTurns: 3 });
  // distinct idle-only tools so the pattern-repeat check does not fire first
  d.recordToolCall("git_status", "1");
  assert.equal(d.endTurn().blocked, false);
  d.recordToolCall("git_log", "1");
  assert.equal(d.endTurn().blocked, false);
  d.recordToolCall("check_credits", "1");
  const nudge = d.endTurn();
  assert.equal(nudge.blocked, false);
  assert.match(nudge.reason, /IDLE LOOP DETECTED/);
});

test("custom idleOnlyTools predicate is honored", () => {
  const d = new LoopDetector({
    maxIdleOnlyTurns: 2,
    idleOnlyTools: (name) => name.startsWith("status_"),
  });
  d.recordToolCall("status_a", "1");
  assert.equal(d.endTurn().blocked, false);
  d.recordToolCall("status_b", "1");
  const nudge = d.endTurn();
  assert.match(nudge.reason, /IDLE LOOP DETECTED/);

  // a non-idle tool resets the idle streak
  const d2 = new LoopDetector({
    maxIdleOnlyTurns: 2,
    idleOnlyTools: new Set(["status_a"]),
  });
  d2.recordToolCall("status_a", "1");
  assert.equal(d2.endTurn().blocked, false);
  d2.recordToolCall("do_work", "1");
  assert.equal(d2.endTurn().reason, "");
});

test("reset clears state", () => {
  const d = new LoopDetector({ maxIdenticalCalls: 3 });
  d.recordToolCall("x", "1");
  d.recordToolCall("x", "1");
  assert.equal(d.recordToolCall("x", "1").blocked, true);
  d.reset();
  assert.equal(d.recordToolCall("x", "1").blocked, false);
});
