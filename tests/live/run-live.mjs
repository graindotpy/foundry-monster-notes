/**
 * Live test of [Grainserver] Monster Notes on a private Foundry v14 instance managed by FoundryKeeper's fk-live tool
 * (Adam-PC: ~/Documents/FoundryKeeper/live-test-v14). Needs no LegendKeeper access.
 *
 *   node tests/live/run-live.mjs [instance=nt1]
 *
 * Creates the instance on first use (a copy of the test world, with the FoundryKeeper module removed so nothing
 * talks to LegendKeeper), links this checkout and Argon's two modules in, holds the instance's test lock, runs the
 * checks in a headless Chrome as GM user claude2 and as a player it makes, then stops the server again.
 *
 * Env: FK_LIVE_HOME (default live-test-v14), FOUNDRY_USER (default claude2), HEADED=1,
 *      KEEP_UP=1 (leave the server running), SHOTS (screenshot folder, default <FK_LIVE_HOME>/monster-notes-shots),
 *      ARGON (folder with Argon's modules, default <FK_LIVE_HOME>/argon-test-modules).
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync, lstatSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const MODULE_DIR = resolve(HERE, "../..");
const HOME = resolve(process.env.FK_LIVE_HOME ?? join(homedir(), "Documents/FoundryKeeper/live-test-v14"));
const FK = join(HOME, "repo/tools/live/fk-live.mjs");
const NAME = process.argv[2] ?? "nt1";
const INST = join(HOME, "instances", NAME);
const SHOTS = resolve(process.env.SHOTS ?? join(HOME, "monster-notes-shots"));
const USER = process.env.FOUNDRY_USER ?? "claude2";
const ARGON = resolve(process.env.ARGON ?? join(HOME, "argon-test-modules"));
const MOD = "grainserver-monster-notes";
const win = process.platform === "win32";

const fk = (...args) => {
  const r = spawnSync(process.execPath, [FK, ...args], { stdio: "inherit", env: { ...process.env, FK_LIVE_HOME: HOME } });
  if (r.status !== 0) throw new Error(`fk-live ${args.join(" ")} failed (${r.status})`);
};
function link(target, at) {
  try { if (lstatSync(at)) rmSync(at, { recursive: false, force: true }); } catch {}
  symlinkSync(resolve(target), at, win ? "junction" : "dir");
}

// 1. Instance: create once.
if ( !existsSync(join(INST, "instance.json")) ) fk("init", NAME);
const meta = JSON.parse(readFileSync(join(INST, "instance.json"), "utf8"));
const URL_ = `http://127.0.0.1:${meta.port}`;

// 2. Lock (same format as fk-live, so `fk-live down` and the idle timer respect it).
const lockFile = join(INST, "test.lock");
const lockText = () => `monster notes live test pid ${process.pid} ${new Date().toISOString()}\n`;
try { writeFileSync(lockFile, lockText(), { flag: "wx" }); }
catch (e) {
  if (e.code !== "EEXIST") throw e;
  const pid = Number(/pid (\d+)/.exec(readFileSync(lockFile, "utf8"))?.[1]);
  let alive = false; try { process.kill(pid, 0); alive = true; } catch {}
  if (alive) { console.error(`instance ${NAME} is in use: ${readFileSync(lockFile, "utf8")}`); process.exit(1); }
  writeFileSync(lockFile, lockText());
}
let cleaned = false;
const cleanUp = () => {
  if ( cleaned ) return; cleaned = true;
  rmSync(lockFile, { force: true });
  if ( process.env.KEEP_UP ) { console.log(`KEEP_UP set: server left running (stop with fk-live stop ${NAME})`); return; }
  try { fk("stop", NAME); } catch (e) { console.error(e.message); }
};
process.on("exit", cleanUp);
process.on("SIGINT", () => process.exit(130));

// 3. Swap FoundryKeeper out for this module and Argon.
const fkLink = join(INST, "Data/modules/foundrykeeper");
try { if (lstatSync(fkLink)) rmSync(fkLink, { recursive: false, force: true }); } catch {}
link(MODULE_DIR, join(INST, "Data/modules", MOD));
for ( const id of ["enhancedcombathud", "enhancedcombathud-dnd5e"] ) link(join(ARGON, id), join(INST, "Data/modules", id));

// 4. Run.
const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  ${detail}` : ""}`);
};

let browser;
try {
  fk("start", NAME);
  mkdirSync(SHOTS, { recursive: true });
  const { chromium } = await import(pathToFileURL(join(HOME, "node_modules/playwright-core/index.mjs")).href);
  browser = await chromium.launch({ channel: "chrome", headless: !process.env.HEADED,
    args: ["--enable-gpu", "--ignore-gpu-blocklist"] });
  const newPage = async () => (await browser.newContext({ viewport: { width: 1920, height: 1080 } })).newPage();
  const page = await newPage();
  const errors = [];
  const others = new Set();
  let phase = "login";
  page.on("pageerror", e => /monster-notes/.test(e.stack ?? "") ? errors.push(`[${phase}] ${e.stack}`) : others.add(String(e)));
  page.on("console", m => { if ( ["error", "warning"].includes(m.type()) && /monster-notes/i.test(`${m.text()} ${m.location().url}`) ) errors.push(`[${phase}] ${m.text()}`); });

  const shot = name => page.screenshot({ path: join(SHOTS, `${name}.png`) });
  const login = async (on = page, label = USER) => {
    await on.goto(`${URL_}/join`);
    await on.selectOption('select[name="userid"], select[name="userId"]', { label });
    await on.click('button[name="join"]');
    await on.waitForFunction(() => window.game?.ready === true, null, { timeout: 120000 });
    await on.waitForFunction(() => !canvas.loading, null, { timeout: 60000 });
    await on.waitForTimeout(1000);
  };
  const settle = (ms = 700) => page.waitForTimeout(ms);
  const removeFixtures = () => page.evaluate(async () => {
    ui.ARGON?.bind?.(null);
    for ( const a of [...foundry.applications.instances.values()] ) if ( /^gsmn-|Actor/.test(a.id) ) await a.close();
    for ( const docs of [game.scenes, game.actors, game.users] ) for ( const d of docs.filter(d => d.name.startsWith("NT ")) ) await d.delete();
  });
  const NOTE = `<h2>In short</h2><p>A <strong>slow wall of meat</strong>. It walks at the nearest enemy and hits it.</p>
    <h2>Each turn</h2><ul><li>Multiattack: Cleaver, Cleaver, Crush.</li><li>Nobody in reach? Swap attacks for Throw Flesh.</li></ul>
    <h2>Don't forget</h2><p>Reeking Corpse triggers when a creature starts its turn nearby. Test roll: [[/r 2d6]]</p>`;
  const win = ".gsmn-window";
  const sheetButton = name => `.application.sheet.actor:has(.window-title:text-is("${name}")) > .window-header .gsmn-button`;
  const barButton = ".extended-combat-hud .player-buttons .gsmn-button";
  /** What the open write-up window shows. */
  const reading = (on = page) => on.evaluate(() => {
    const w = [...document.querySelectorAll(".gsmn-window")];
    const c = w[0]?.querySelector(".editor-content");
    return { windows: w.length, title: w[0]?.querySelector(".window-title")?.textContent, text: c?.innerText.trim() ?? "", links: c?.querySelectorAll("a.inline-roll, .roll-link, [data-formula]").length ?? 0,
      editing: !!w[0]?.querySelector("prose-mirror.active"), fits: c ? c.scrollWidth <= c.clientWidth + 1 : null };
  });
  const closeAll = async () => { await page.evaluate(async () => { for ( const a of [...foundry.applications.instances.values()] ) if ( a.element?.matches(".gsmn-window, .sheet.actor") ) await a.close(); }); await settle(); };
  /** Show Argon for a token on the test scene. */
  const showBar = async name => {
    await page.evaluate(async name => { const t = canvas.tokens.placeables.find(t => t.document.name === name); t.control({ releaseOthers: true }); await ui.ARGON.bind(t); }, name);
    await page.waitForFunction(() => ui.ARGON.element?.isConnected && !ui.ARGON.element.classList.contains("ech-fitting") && ui.ARGON.element.querySelector(".player-buttons .player-button"), null, { timeout: 30000 });
    await settle();
  };
  const mouseAway = async () => { await page.mouse.move(400, 300); await settle(1500); };
  /** Clickable parts of Argon's bar that the book covers. */
  const covered = () => page.evaluate(selector => {
    const book = document.querySelector(selector).getBoundingClientRect();
    const parts = [...ui.ARGON.element.querySelectorAll(".weapon-sets .set, .weapon-set, .player-button:not(.gsmn-button), .action-element, .ability, .portrait-stat-block, .movement-hud, .button-hud")];
    // A closed drawer is squeezed to no height, but the rows in it still have a size.
    const shut = e => { const drawer = e.closest(".collapsible-panel"); return drawer && drawer.getBoundingClientRect().height < 1; };
    const over = parts.filter(e => { if ( shut(e) ) return false; const r = e.getBoundingClientRect(); return r.width && r.height && r.left < book.right - 1 && r.right > book.left + 1 && r.top < book.bottom - 1 && r.bottom > book.top + 1; });
    return { parts: parts.length, sets: ui.ARGON.element.querySelectorAll(".weapon-sets .set").length, over: over.map(e => e.className), book: [book.left, book.top, book.width, book.height].map(Math.round) };
  }, barButton);
  const stored = name => page.evaluate(({ MOD, name }) => game.actors.getName(name)?.getFlag(MOD, "note") ?? null, { MOD, name });

  await login();
  phase = "modules";
  await page.evaluate(async MOD => {
    const conf = foundry.utils.deepClone(game.settings.get("core", "moduleConfiguration"));
    await game.settings.set("core", "moduleConfiguration", { ...conf, foundrykeeper: false, enhancedcombathud: true, "enhancedcombathud-dnd5e": true, [MOD]: true });
  }, MOD);
  await settle(1000);
  await login();
  const info = await page.evaluate(MOD => {
    const gl = document.createElement("canvas").getContext("webgl2");
    const ext = gl?.getExtension("WEBGL_debug_renderer_info");
    const m = game.modules.get(MOD);
    return { foundry: game.version, dnd5e: game.system.version, active: m?.active, title: m?.title, api: Object.keys(m?.api ?? {}).sort().join(),
      renderer: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : "unknown", modules: game.modules.filter(m => m.active).map(m => `${m.id} ${m.version}`) };
  }, MOD);
  console.log("versions", JSON.stringify(info));
  check("module active with API", info.active === true && info.api === "get,has,open,set,setMany", info.api);
  check("title has the [Grainserver] prefix", info.title === "[Grainserver] Monster Notes", info.title);

  phase = "fixtures";
  await removeFixtures();
  await page.evaluate(async () => {
    for ( const [k, v] of Object.entries({ styleOnboarding: true, hudStyle: "fantasy", barScale: 1, barAlign: "center" }) ) await game.settings.set("enhancedcombathud", k, v);
    for ( const d of document.querySelectorAll("dialog.ech-onboarding") ) foundry.applications.instances.get(d.id)?.close();
    const player = await User.implementation.create({ name: "NT Player", role: CONST.USER_ROLES.PLAYER });
    const attack = { type: "weapon", img: "icons/svg/sword.svg", system: { equipped: true, activities: { ntattack00000000: { _id: "ntattack00000000", type: "attack", activation: { type: "action" } } } } };
    const prototypeToken = { actorLink: false };
    await Actor.implementation.createDocuments([
      { name: "NT Abomination", type: "npc", img: "icons/svg/mystery-man.svg", items: [{ name: "Cleaver", ...attack }], prototypeToken, ownership: { [player.id]: 3 } },
      { name: "NT Ghoul", type: "npc", img: "icons/svg/mystery-man.svg", items: [{ name: "Claw", ...attack }], prototypeToken },
      { name: "NT Hero", type: "character", img: "icons/svg/mystery-man.svg", ownership: { [player.id]: 3 } }
    ]);
    // Foundry doesn't return the new actors in the order they were given.
    const abom = game.actors.getName("NT Abomination"), ghoul = game.actors.getName("NT Ghoul");
    const scene = await Scene.implementation.create({ name: "NT Scene", width: 2000, height: 1400, grid: { size: 100 }, tokenVision: false });
    const tokens = [];
    for ( const [actor, x, name] of [[abom, 600, "NT Abomination 1"], [abom, 800, "NT Abomination 2"], [ghoul, 1000, "NT Ghoul 1"]] ) tokens.push((await actor.getTokenDocument({ x, y: 600, name })).toObject());
    await scene.createEmbeddedDocuments("Token", tokens);
    await scene.activate(); await scene.view();
  });
  await page.waitForFunction(() => canvas.scene?.name === "NT Scene" && canvas.ready && canvas.tokens.placeables.length === 3, null, { timeout: 60000 });
  await settle(1500);

  phase = "character sheet";
  const openSheet = name => page.evaluate(async name => { await game.actors.getName(name).sheet.render({ force: true }); }, name);
  await openSheet("NT Abomination"); await settle();
  const abom = sheetButton("NT Abomination");
  const dim = await page.locator(abom).evaluate(e => ({ written: e.classList.contains("gsmn-written"), tip: e.dataset.tooltip, w: e.offsetWidth }));
  check("a monster's sheet has the button, dim while nothing is written", !dim.written && /nothing written/.test(dim.tip) && dim.w > 10, JSON.stringify(dim));
  await shot("1-sheet-button");
  await page.click(abom); await settle();
  const empty = await reading();
  check("it opens an empty write-up that says what to do", empty.windows === 1 && empty.title === "How to play: NT Abomination" && /Click the pencil/.test(empty.text) && !empty.editing, JSON.stringify(empty));
  await page.click(`${win} button.toggle`); await settle();
  await page.locator(`${win} .editor-content[contenteditable]`).click();
  await page.keyboard.type("Charge the healer first.");
  await shot("2-writing");
  await page.click(`${win} menu button[data-action="save"]`); await settle(1200);
  const typed = await reading();
  check("typing and saving shows the text and stores it on the monster", typed.text === "Charge the healer first." && !typed.editing && /Charge the healer/.test(await stored("NT Abomination")), JSON.stringify(typed));
  check("the sheet's button lights up", await page.locator(abom).evaluate(e => e.classList.contains("gsmn-written") && e.dataset.tooltip === "How to play"));
  await page.click(`${win} button.toggle`); await settle();
  await page.locator(`${win} .editor-content[contenteditable]`).click();
  await page.keyboard.press("Control+End");
  await page.keyboard.type(" Then the wizard.");
  await page.click(abom); await settle();
  check("the button doesn't end an edit that's under way", (await reading()).editing);
  await page.click(`${win} .window-header [data-action="close"]`); await settle(1200);
  check("closing the window while writing saves", /healer first\. Then the wizard\./.test(await stored("NT Abomination")), await stored("NT Abomination"));
  await page.evaluate(async () => { const s = game.actors.getName("NT Abomination").sheet; await s.render({ force: true }); await s.render({ force: true }); }); await settle();
  check("redrawing the sheet doesn't add a second button", await page.locator(abom).count() === 1);
  await openSheet("NT Hero"); await settle();
  check("a player character's sheet has it too", await page.locator(sheetButton("NT Hero")).count() === 1);
  await closeAll();

  phase = "bulk";
  const bulk = await page.evaluate(({ MOD, NOTE }) => game.modules.get(MOD).api.setMany({ [game.actors.getName("NT Abomination").id]: NOTE, aaaaaaaaaaaaaaaa: "x" }), { MOD, NOTE });
  check("many can be written at once, and unknown ones are reported", bulk.written === 1 && bulk.missing.join() === "aaaaaaaaaaaaaaaa", JSON.stringify(bulk));

  phase = "Argon";
  await showBar("NT Ghoul 1");
  check("Argon's bar has the button, dim for a monster without a write-up", await page.locator(barButton).count() === 1 && await page.locator(barButton).evaluate(e => !e.classList.contains("gsmn-written")));
  await shot("3-argon-nothing-written");
  await showBar("NT Abomination 1");
  const onBar = await page.locator(barButton).evaluate(e => {
    const r = e.getBoundingClientRect(), o = e.parentElement.querySelector(".player-button:not(.gsmn-button)").getBoundingClientRect();
    return { written: e.classList.contains("gsmn-written"), top: Math.round(r.top - o.top), w: Math.round(r.width), other: Math.round(o.width), hit: e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) };
  });
  check("it's bright for one with a write-up, and sits beside Argon's own button", onBar.written && Math.abs(onBar.top) <= 1 && onBar.w === onBar.other && onBar.hit, JSON.stringify(onBar));
  const compact = await covered();
  check("it covers nothing else on the bar", compact.parts > 3 && compact.sets === 6 && !compact.over.length, JSON.stringify(compact));
  await page.click(barButton); await settle();
  const popped = await reading();
  check("clicking it pops out the write-up, formatted, with working roll links", popped.windows === 1 && popped.title === "How to play: NT Abomination" && /Each turn/i.test(popped.text) && popped.links === 1 && popped.fits, JSON.stringify(popped));
  await mouseAway();
  await shot("4-popped-out-from-argon");
  await showBar("NT Abomination 2");
  await page.click(barButton); await settle();
  check("a second token of the same monster shares the window", (await reading()).windows === 1);

  phase = "tokens";
  await page.click(`${win} button.toggle`); await settle();
  await page.locator(`${win} .editor-content[contenteditable]`).click();
  await page.keyboard.press("Control+End");
  await page.keyboard.type(" Written from a token.");
  await page.click(`${win} menu button[data-action="save"]`); await settle(1200);
  const shared = await page.evaluate(MOD => ({ base: game.actors.getName("NT Abomination").getFlag(MOD, "note"), tokens: canvas.tokens.placeables.filter(t => t.document.name.startsWith("NT Abom")).map(t => ({ seen: t.actor.getFlag(MOD, "note"), own: MOD in (t.document.delta._source.flags ?? {}) })) }), MOD);
  check("a write-up changed from a token reaches every copy", /Written from a token/.test(shared.base) && shared.tokens.length === 2 && shared.tokens.every(t => t.seen === shared.base && !t.own), JSON.stringify(shared.tokens.map(t => t.own)));
  await page.evaluate(MOD => game.modules.get(MOD).api.set(canvas.tokens.placeables.find(t => t.document.name === "NT Ghoul 1").actor, "<p>Bite.</p>"), MOD);
  await showBar("NT Ghoul 1");
  check("a write-up set from code on a token goes to the monster and lights the bar", await stored("NT Ghoul") === "<p>Bite.</p>" && await page.locator(barButton).evaluate(e => e.classList.contains("gsmn-written")));
  await page.evaluate(MOD => game.modules.get(MOD).api.set(game.actors.getName("NT Ghoul"), "<p></p>"), MOD); await settle();
  check("clearing it dims the bar's button without a reselect", await page.locator(barButton).count() === 1 && await page.locator(barButton).evaluate(e => !e.classList.contains("gsmn-written")));

  phase = "window";
  await page.evaluate(MOD => game.modules.get(MOD).api.open(game.actors.getName("NT Abomination")), MOD); await settle();
  await page.evaluate(() => [...foundry.applications.instances.values()].find(a => a.element?.matches(".gsmn-window")).setPosition({ left: 140, top: 160, width: 500, height: 420 })); await settle();
  await closeAll();
  await page.evaluate(MOD => game.modules.get(MOD).api.open(game.actors.getName("NT Ghoul")), MOD); await settle();
  const place = await page.evaluate(() => { const { left, top, width, height } = [...foundry.applications.instances.values()].find(a => a.element?.matches(".gsmn-window")).position; return [left, top, width, height].join(); });
  check("the next window opens where the last one was", place === "140,160,500,420", place);
  await page.evaluate(() => game.actors.getName("NT Ghoul").update({ name: "NT Ghast" })); await settle();
  check("renaming the monster renames the window", (await reading()).title === "How to play: NT Ghast");
  await page.evaluate(() => game.actors.getName("NT Ghast").delete()); await settle();
  check("deleting the monster closes it", (await reading()).windows === 0);

  phase = "unsafe text";
  const unsafe = await page.evaluate(async MOD => {
    const api = game.modules.get(MOD).api, hero = game.actors.getName("NT Hero");
    await api.set(hero, '<p>Hi <img src="x" onerror="window.ntHacked = 1"></p>');
    await api.open(hero);
    await new Promise(r => setTimeout(r, 800));
    return { hacked: window.ntHacked ?? 0, text: document.querySelector(".gsmn-window .editor-content")?.innerText.trim() };
  }, MOD);
  check("scripts in a write-up don't run", unsafe.hacked === 0 && unsafe.text === "Hi", JSON.stringify(unsafe));
  await closeAll();

  phase = "classic";
  await page.evaluate(() => game.settings.set("enhancedcombathud", "hudStyle", "classic"));
  await showBar("NT Abomination 1");
  await page.click(barButton); await settle();
  check("Argon's Classic style has the button too", (await reading()).windows === 1);
  const classic = await covered();
  check("there it covers nothing else either", classic.parts > 3 && classic.sets === 6 && !classic.over.length, JSON.stringify(classic));
  await mouseAway();
  await shot("5-argon-classic");
  await closeAll();
  await page.evaluate(() => game.settings.set("enhancedcombathud", "hudStyle", "fantasy"));

  phase = "player";
  const other = await newPage();
  other.on("pageerror", e => /monster-notes/.test(e.stack ?? "") && errors.push(`[player] ${e.stack}`));
  await login(other, "NT Player");
  const asPlayer = await other.evaluate(async MOD => {
    const actor = game.actors.getName("NT Abomination"), api = game.modules.get(MOD).api;
    await actor.sheet.render({ force: true });
    await ui.ARGON?.bind?.(actor);
    await new Promise(r => setTimeout(r, 2500));
    const opened = await api.open(actor);
    const refused = await api.set(actor, "x").then(() => false, () => true);
    return { sheet: actor.sheet.rendered, bar: !!document.querySelector(".extended-combat-hud .player-buttons"), buttons: document.querySelectorAll(".gsmn-button").length,
      windows: document.querySelectorAll(".gsmn-window").length, opened: !!opened, has: api.has(actor), get: api.get(actor), refused };
  }, MOD);
  check("a player who owns the monster gets no button, window or text", asPlayer.sheet && asPlayer.bar && !asPlayer.buttons && !asPlayer.windows && !asPlayer.opened && !asPlayer.has && asPlayer.get === "" && asPlayer.refused, JSON.stringify(asPlayer));
  await other.screenshot({ path: join(SHOTS, "6-player.png") });
  await other.evaluate(() => game.logOut?.()).catch(() => {});

  phase = "clean up";
  await removeFixtures();
  check("no errors or warnings from the module", !errors.length, errors.join("\n"));
  if ( others.size ) console.log("other page errors (not from this module):", [...others].join(" | "));
  await page.evaluate(() => game.logOut?.());
} catch (e) {
  check("run finished", false, e.stack);
} finally {
  await browser?.close().catch(() => {});
}
const passed = results.filter(r => r.ok).length;
console.log(`\n${passed}/${results.length} checks passed`);
process.exitCode = passed === results.length ? 0 : 1;
