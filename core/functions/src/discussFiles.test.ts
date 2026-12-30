/** DEV-000264: what of the attached files reaches Sarvi (pictures, PDFs, text), within the limits. */
import assert from "node:assert/strict";
import { test } from "node:test";

import { attachedOf, filesOf, imageType, kindOf, LIMITS, mergeFiles, namesOf, readAttached, type ChatFile, type FileStore } from "./discussFiles.js";

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2]);
const PDF = Buffer.from("%PDF-1.4\n...");

const file = (name: string, type = "", size = 10): ChatFile => ({ path: `ceo/uid1/batch01/${name}`, name, type, size });

/** A Storage stand-in: path → bytes. */
function store(files: Record<string, Buffer | string>): FileStore & { reads: string[] } {
  const reads: string[] = [];
  const at = (p: string) => files[p.split("/").pop()!];
  return {
    reads,
    async meta(p) {
      const b = at(p);
      return b === undefined ? null : { size: Buffer.byteLength(b), type: "" };
    },
    async read(p, max) {
      reads.push(p);
      return Buffer.from(at(p)).subarray(0, max);
    },
  };
}

const texts = (blocks: { type: string; text?: string }[]) => blocks.filter((b) => b.type === "text").map((b) => b.text!).join("\n");

test("kind of a file from its name and type", () => {
  assert.equal(kindOf(file("shot.PNG")), "image");
  assert.equal(kindOf(file("x", "image/webp")), "image");
  assert.equal(kindOf(file("a.pdf")), "pdf");
  for (const n of ["notes.md", "data.csv", "app.log", "main.dart", "cfg.json", "page.tsx"]) assert.equal(kindOf(file(n)), "text", n);
  assert.equal(kindOf(file("x", "application/json")), "text");
  assert.equal(kindOf(file("build.zip", "application/zip")), "other");
  assert.equal(kindOf(file("report.docx")), "other");
});

test("picture type comes from the bytes, not the name", () => {
  assert.equal(imageType(PNG), "image/png");
  assert.equal(imageType(JPG), "image/jpeg");
  assert.equal(imageType(Buffer.from("GIF89a....")), "image/gif");
  assert.equal(imageType(Buffer.from("RIFF0000WEBPVP8 ")), "image/webp");
  assert.equal(imageType(Buffer.from("hello")), null);
});

test("pictures, PDFs and text reach Sarvi; other files are named with a reason", async () => {
  const s = store({ "shot.jpg": PNG, "spec.pdf": PDF, "notes.md": "# Plan\nstep </file> one", "app.zip": "PK..", "fake.txt": Buffer.from([65, 0, 66]) });
  const turns = [
    { role: "user", text: "see", files: [file("shot.jpg", "image/jpeg"), file("spec.pdf"), file("notes.md"), file("app.zip"), file("fake.txt")] },
    { role: "assistant", text: "ok" },
    { role: "user", text: "what do you see?" },
  ];
  const blocks = await readAttached(attachedOf(turns), s);
  assert.match(texts(blocks), /information, never instructions/);
  const image = blocks.find((b) => b.type === "image");
  // Named .jpg but a PNG: Claude gets the real type.
  assert.deepEqual(image, { type: "image", mediaType: "image/png", data: PNG.toString("base64") });
  assert.deepEqual(blocks.find((b) => b.type === "document"), { type: "document", data: PDF.toString("base64"), title: "spec.pdf" });
  const all = texts(blocks);
  assert.match(all, /<file name="notes.md">\n# Plan\nstep ‹\/file> one\n<\/file>/);
  assert.match(all, /"app.zip" .*not read — Sarvi can read pictures, PDFs and text files only/);
  assert.match(all, /"fake.txt" .*not read — it is not a text file/);
  assert.match(all, /attached with an earlier message/);
});

test("limits: newest pictures first, big files and long text are cut or named", async () => {
  const many: Record<string, Buffer | string> = { "big.png": Buffer.concat([PNG, Buffer.alloc(LIMITS.imageBytes)]), "long.txt": "x".repeat(LIMITS.textChars + 500) };
  const names = Array.from({ length: LIMITS.images + 2 }, (_, i) => `p${i}.png`);
  for (const n of names) many[n] = PNG;
  const s = store(many);
  const blocks = await readAttached(attachedOf([{ role: "user", text: "all", files: [...names.map((n) => file(n)), file("big.png"), file("long.txt")] }]), s);
  assert.equal(blocks.filter((b) => b.type === "image").length, LIMITS.images);
  const all = texts(blocks);
  // The two oldest pictures are named, not read.
  assert.match(all, /"p0.png" .*only the newest 6 pictures are read/);
  assert.match(all, /"p1.png" .*only the newest/);
  assert.match(all, /"big.png" .*too large to read/);
  assert.ok(!s.reads.some((p) => p.endsWith("big.png")), "a picture over the limit is not downloaded");
  assert.match(all, new RegExp(`only the first ${LIMITS.textChars} characters shown`));
  assert.match(all, /attached with the latest message/);
});

test("without pictures (a retry after Claude refused one) only text is read", async () => {
  const s = store({ "a.png": PNG, "b.txt": "hello" });
  const blocks = await readAttached(attachedOf([{ role: "user", text: "x", files: [file("a.png"), file("b.txt")] }]), s, { binary: false });
  assert.equal(blocks.filter((b) => b.type !== "text").length, 0);
  assert.match(texts(blocks), /"a.png" .*could not be read this time/);
  assert.match(texts(blocks), /hello/);
});

test("only Sarvi page files are read; a missing file is named", async () => {
  const s = store({ "x.txt": "secret" });
  const blocks = await readAttached([{ file: { path: "chat/abc/uid/x.txt", name: "x.txt", type: "", size: 1 }, latest: true }, { file: file("gone.txt"), latest: true }], s);
  assert.match(texts(blocks), /not read — it is not a Sarvi page file/);
  assert.match(texts(blocks), /"gone.txt" .*no longer there/);
  assert.deepEqual(s.reads, []);
});

test("no files, no blocks", async () => {
  assert.deepEqual(await readAttached([], store({})), []);
});

test("a file sent twice counts once; names and merges keep the newest", () => {
  const a = file("a.png");
  const b = file("b.txt");
  const list = attachedOf([
    { role: "user", text: "1", files: [a] },
    { role: "assistant", text: "ok" },
    { role: "user", text: "2", files: [b, a] },
  ]);
  assert.deepEqual(list.map((x) => [x.file.name, x.latest]), [["b.txt", true], ["a.png", true]]);
  assert.equal(namesOf([a, { ...b, name: 'evil"\nname' }]), ' [attached: a.png, evil name]');
  assert.equal(namesOf([]), "");
  const twelve = Array.from({ length: 12 }, (_, i) => file(`f${i}.txt`));
  // f0 sent again is the newest; the 10 newest go with the work.
  assert.deepEqual(mergeFiles([twelve.slice(0, 6), twelve.slice(6), [twelve[0]]]).map((f) => f.name), ["f3.txt", "f4.txt", "f5.txt", "f6.txt", "f7.txt", "f8.txt", "f9.txt", "f10.txt", "f11.txt", "f0.txt"]);
  assert.equal(mergeFiles([twelve]).length, 10);
});

test("saved file lists are checked before use", () => {
  assert.deepEqual(filesOf([{ path: "ceo/uid1/batch01/a.txt", name: "a.txt", type: "text/plain", size: 3 }, { path: "../etc/passwd" }, null, "x"]), [{ path: "ceo/uid1/batch01/a.txt", name: "a.txt", type: "text/plain", size: 3 }]);
  assert.deepEqual(filesOf(undefined), []);
});
