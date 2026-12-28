import test from "node:test";
import assert from "node:assert/strict";
import { MOD, bulkUpdates, hasText, noteChange, noteOwner } from "../scripts/notes.mjs";

test("an emptied editor counts as nothing written", () => {
  for ( const html of [undefined, null, "", "<p></p>", "<p> &nbsp;<br></p>\n", "<!-- note --><h2></h2>"] ) assert.equal(hasText(html), false, String(html));
});

test("text and pictures count as written", () => {
  for ( const html of ["Run.", "<p>Run <strong>away</strong></p>", '<p><img src="a.webp"></p>', "<p>HP < 10: flee</p>"] ) assert.equal(hasText(html), true, html);
});

test("a token's note belongs to the monster it was made from", () => {
  const base = { id: "a" };
  assert.equal(noteOwner({ isToken: true, token: { baseActor: base } }), base);
  assert.equal(noteOwner(base), base);
});

test("a token whose monster was deleted keeps its own note", () => {
  const copy = { isToken: true, token: { baseActor: null } };
  assert.equal(noteOwner(copy), copy);
  assert.equal(noteOwner(null), null);
});

test("saving empty text clears the note", () => {
  assert.deepEqual(noteChange("<p></p>"), { flags: { [MOD]: { note: "" } } });
  assert.deepEqual(noteChange("<p>Hi</p>"), { flags: { [MOD]: { note: "<p>Hi</p>" } } });
});

test("a bulk update skips and reports unknown actors", () => {
  const { updates, missing } = bulkUpdates({ a: "<p>A</p>", b: "<p>B</p>", c: "" }, id => id !== "b");
  assert.deepEqual(updates, [{ _id: "a", flags: { [MOD]: { note: "<p>A</p>" } } }, { _id: "c", flags: { [MOD]: { note: "" } } }]);
  assert.deepEqual(missing, ["b"]);
});

test("a bulk update refuses anything that isn't text", () => {
  assert.throws(() => bulkUpdates({ a: { html: "x" } }, () => true), /a isn't text/);
});
