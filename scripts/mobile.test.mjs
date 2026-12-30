import test from "node:test";
import assert from "node:assert/strict";
import { identity, inUse } from "./mobile.mjs";
import { network } from "./mobile-lan.mjs";

test("LAN mode accepts only IPv4 peers in the selected private subnet", () => {
  const local = network({ ip: "192.168.3.46", prefix: 24 });
  assert.ok(local("192.168.3.2"));
  for (const peer of ["192.168.2.1", "127.0.0.1", "fe80::1", "8.8.8.8"])
    assert.equal(local(peer), false);
  for (const ip of ["0.0.0.0", "127.0.0.1", "8.8.8.8"])
    assert.throws(() => network({ ip, prefix: 24 }));
});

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
