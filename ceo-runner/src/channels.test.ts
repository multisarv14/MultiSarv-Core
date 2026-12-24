import assert from "node:assert/strict";
import test from "node:test";

import { channelOf, channelsToDelete, hostingSite, type TaskState } from "./channels.ts";

/** `n` tasks with their channels, oldest first. */
const make = (n: number, state: (i: number) => Partial<TaskState> | null) => {
  const ids = Array.from({ length: n }, (_, i) => `task${String(i).padStart(3, "0")}`);
  return {
    all: ids.map((id, i) => ({ name: channelOf(id), updated: i })),
    tasks: ids.flatMap((id, i) => {
      const s = state(i);
      return s ? [{ id, ...s }] : [];
    }),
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
  const { all, tasks } = make(39, () => ({ status: "rejected" }));
  assert.deepEqual(channelsToDelete(all, tasks, ""), []);
});

test("oldest finished channels go, down to 35", () => {
  const { all, tasks } = make(42, () => ({ status: "deployed" }));
  const out = channelsToDelete(all, tasks, "");
  assert.deepEqual(out.map((c) => c.name), all.slice(0, 7).map((c) => c.name));
});

test("channels of deleted tasks count as finished", () => {
  const { all, tasks } = make(40, () => null);
  assert.equal(channelsToDelete(all, tasks, "").length, 5);
});

test("waiting and web-pending previews stay while there is room", () => {
  const { all, tasks } = make(47, (i) => (i % 2 ? { status: "preview" } : { status: "deployed", webPending: true }));
  assert.deepEqual(channelsToDelete(all, tasks, ""), []);
});

test("full quota: oldest waiting previews go, never a running one or the one being deployed", () => {
  const { all, tasks } = make(50, (i) => (i === 0 ? { status: "working" } : i === 1 ? { status: "preview", needsRunner: true } : { status: "preview" }));
  const out = channelsToDelete(all, tasks, all[2].name);
  assert.deepEqual(out, all.slice(3, 8).map((c) => ({ name: c.name, finished: false })));
});

test("other people's channels count but are not deleted", () => {
  const { all, tasks } = make(10, () => ({ status: "rejected" }));
  const others = Array.from({ length: 35 }, (_, i) => ({ name: `pr-${i}`, updated: 0 }));
  const out = channelsToDelete([...others, ...all], tasks, "");
  assert.equal(out.length, 10);
  assert.ok(out.every((c) => c.name.startsWith("ceo-")));
});
