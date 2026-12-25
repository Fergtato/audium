// Title matching: a wrong match downloads the wrong record. node tools/test/match.mjs
import assert from "node:assert/strict";
import { findTitle, normName } from "../../shared/music.ts";
const of = (...t) => t.map((x) => { const [title, type = "Album", extra] = x.split("|"); return { title, type, secondaryTypes: extra ? [extra] : [] }; });
const pick = (list, title, type = "album") => { const r = findTitle(list, title, type); return r && [r.title, r.type, ...r.secondaryTypes].join("|"); };
assert.equal(pick(of("Kid A"), "KID A MNESIA"), undefined);
assert.equal(pick(of("KID A MNESIA|Album|Compilation", "Kid A"), "Kid A"), "Kid A|Album");
assert.equal(pick(of("In Rainbows (Disk 2)", "In Rainbows"), "In Rainbows"), "In Rainbows|Album");
assert.equal(pick(of("Weezer (Blue Album)", "Weezer (Green Album)"), "Weezer (Green Album)"), "Weezer (Green Album)|Album");
assert.equal(pick(of("Rumours"), "Rumours (Super Deluxe)"), "Rumours|Album");
assert.equal(pick(of("Abbey Road"), "Abbey Road Deluxe Edition"), "Abbey Road|Album");
assert.equal(pick(of("Creep|Single", "Creep|EP"), "Creep", "ep"), "Creep|EP");
assert.equal(pick(of("OK Computer|Album|Live", "OK Computer"), "OK Computer"), "OK Computer|Album");
assert.equal(pick(of("無罪モラトリアム", "勝訴ストリップ"), "勝訴ストリップ"), "勝訴ストリップ|Album");
assert.equal(pick(of("無罪モラトリアム"), "勝訴ストリップ"), undefined);
assert.equal(normName("Sigur Rós"), "sigur ros"); assert.equal(normName("The Beatles"), "beatles"); assert.equal(normName("Simon & Garfunkel"), "simon and garfunkel"); assert.notEqual(normName("()"), "");
console.log("matching: all passed");
