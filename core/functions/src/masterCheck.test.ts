import assert from "node:assert/strict";
import { test } from "node:test";
import { MASTER_EMAIL, masterProblem } from "./masterCheck.js";

const ok = { name: "Ramshree", email: MASTER_EMAIL, role: "master", active: true };

test("deploy passes only when Ramshree's account can approve", () => {
  assert.equal(masterProblem([ok]), null);
  assert.match(masterProblem([]) ?? "", /no user/);
  assert.match(masterProblem([{ ...ok, email: "x@multisarv.com" }]) ?? "", /no user/);
  assert.match(masterProblem([{ ...ok, role: "superAdmin" }]) ?? "", /Master role/);
  assert.match(masterProblem([{ ...ok, active: false }]) ?? "", /disabled/);
  assert.match(masterProblem([{ ...ok, name: "Someone else" }]) ?? "", /not named/);
});
