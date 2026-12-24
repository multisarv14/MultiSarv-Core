import assert from "node:assert/strict";
import test from "node:test";

import { channelOf, channelsToDelete, hostingSite } from "./channels.ts";

/** `n` tasks (ticket `t<i>`) with their channels, oldest first. */
const make = (n: number) => {
  const ids = Array.from({ length: n }, (_, i) => `task${String(i).padStart(3, "0")}`);
  return {
    all: ids.map((id, i) => ({ name: channelOf(id), updated: i })),
    tasks: ids.map((id, i) => ({ id, ticketId: `t${i}` })),
    tickets: ids.map((_, i) => `t${i}`),
  };
};

test("site: firebase.json wins over the project config", () => {
  assert.equal(hostingSite({}, '{"hosting":{"site":"multisarv-admin"}}'), "multisarv-admin");
  assert.equal(hostingSite({ site: "x" }, null), "x");
  assert.equal(hostingSite({ site: "x" }, "not json"), "x");
  assert.equal(hostingSite({ only: "b" }, '{"hosting":[{"target":"a","site":"sa"},{"target":"b","site":"sb"}]}'), "sb");
  assert.equal(hostingSite({}, null), undefined);
});

test("below 40 channels nothing is deleted", () => {
  const { all, tasks, tickets } = make(39);
  assert.deepEqual(channelsToDelete(all, tasks, new Set(tickets), ""), []);
});

test("oldest Closed / Discarded previews go, down to 35, never the one being deployed", () => {
  const { all, tasks, tickets } = make(42);
  assert.deepEqual(channelsToDelete(all, tasks, new Set(tickets), all[0].name), all.slice(1, 8).map((c) => c.name));
});

test("a full quota still keeps every ticket that is not Closed", () => {
  const { all, tasks } = make(50);
  assert.deepEqual(channelsToDelete(all, tasks, new Set(["t7", "t9"]), ""), [all[7].name, all[9].name]);
});

test("no ticket, no task or not Sarvi's channel: kept", () => {
  const { all, tickets } = make(40);
  const others = [{ name: "pr-1", updated: 0 }];
  const noTicket = all.map((_, i) => ({ id: `task${String(i).padStart(3, "0")}` }));
  assert.deepEqual(channelsToDelete([...all, ...others], noTicket, new Set(tickets), ""), []);
  assert.deepEqual(channelsToDelete([...all, ...others], [], new Set(tickets), ""), []);
});
