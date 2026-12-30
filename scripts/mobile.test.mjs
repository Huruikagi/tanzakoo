import test from "node:test";
import assert from "node:assert/strict";
import { identity, inUse } from "./mobile.mjs";

test("Serve is limited to the current untagged account and local DNS name", () => {
  const status = {
    BackendState: "Running",
    Self: { DNSName: "PC.home.ts.net.", UserID: 12 },
    User: { 12: { LoginName: "me@example.org" } },
  };
  assert.deepEqual(identity(status), { host: "pc.home.ts.net", login: "me@example.org" });
  assert.throws(() => identity({ ...status, User: {} }));
  assert.throws(() => identity({ ...status, BackendState: "Stopped" }));
  assert.throws(() => identity({ ...status, Self: { ...status.Self, Tags: ["tag:server"] } }));
});

test("do not replace an existing Serve or Funnel mapping", () => {
  assert.equal(inUse({ TCP: { 443: { HTTPS: true } } }), false);
  assert.equal(inUse({ TCP: { 8443: { HTTPS: true } } }), true);
  assert.equal(inUse({ Foreground: { session: { Web: { "pc.home.ts.net:8443": {} } } } }), true);
  assert.equal(inUse({ AllowFunnel: { "pc.home.ts.net:8443": true } }), true);
});
