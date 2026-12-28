/**
 * [Grainserver] Monster Notes
 * A how-to-play write-up per monster, for GMs only. It is a flag on the world actor, opened from a button on every
 * actor sheet and one on the bar of Argon - Combat HUD.
 */
import { MOD, FLAG, bulkUpdates, hasText, noteChange, noteOwner } from "./notes.mjs";
import { NoteWindow } from "./window.mjs";

const get = actor => (game.user.isGM && noteOwner(actor)?.getFlag(MOD, FLAG)) || "";
const has = actor => hasText(get(actor));

function open(actor) {
  if ( !game.user.isGM || !actor ) return null;
  return NoteWindow.open(actor);
}

function requireGM() {
  if ( !game.user.isGM ) throw new Error("Only a GM can write monster notes");
}

/** Save one write-up (HTML). Empty text removes it. */
async function set(actor, html) {
  requireGM();
  return noteOwner(actor).update(noteChange(html));
}

/** Save many write-ups in one go, by world actor id. Says how many were written and which ids weren't found. */
async function setMany(notes) {
  requireGM();
  const { updates, missing } = bulkUpdates(notes, id => game.actors.has(id));
  await Actor.implementation.updateDocuments(updates);
  return { written: updates.length, missing };
}

/** Make a button show whether there is anything to read. */
function mark(button, actor) {
  const written = has(actor);
  const label = game.i18n.localize(written ? "GSMN.Open" : "GSMN.OpenEmpty");
  button.classList.toggle("gsmn-written", written);
  button.dataset.tooltip = label;
  button.setAttribute("aria-label", label);
}

/** The button in a sheet's title bar. The title bar outlives redraws of the sheet, so there may be one already. */
function decorateSheet(app) {
  const actor = app.document;
  if ( !game.user.isGM || !(actor instanceof Actor) ) return;
  const header = app.element.querySelector(":scope > .window-header");
  if ( !header ) return;
  let button = header.querySelector(".gsmn-button");
  if ( !button ) {
    button = document.createElement("button");
    button.type = "button";
    button.className = "header-control icon fa-solid fa-book-open gsmn-button";
    button.addEventListener("click", () => open(actor));
    header.querySelector('[data-action="toggleControls"], [data-action="close"]')?.before(button);
  }
  mark(button, actor);
}

/** The button above the portrait on Argon's bar. Argon empties the portrait each time it draws it. */
function decoratePortrait(portrait) {
  const { actor, element } = portrait;
  const row = element.querySelector(".player-buttons");
  if ( !game.user.isGM || !actor || !row ) return;
  let button = row.querySelector(".gsmn-button");
  if ( !button ) {
    button = document.createElement("div");
    button.className = "player-button gsmn-button";
    button.innerHTML = '<i class="fa-solid fa-book-open"></i>';
    button.addEventListener("click", () => open(portrait.actor));
    row.prepend(button);
  }
  mark(button, actor);
}

/** A write-up changed: update the open window and every button that is on screen. */
function onUpdateActor(actor, changes) {
  if ( !game.user.isGM ) return;
  const note = foundry.utils.hasProperty(changes, `flags.${MOD}`);
  if ( note || ("name" in changes) ) NoteWindow.find(actor)?.refresh();
  if ( !note ) return;
  for ( const app of foundry.applications.instances.values() ) {
    if ( app instanceof foundry.applications.sheets.ActorSheetV2 && app.rendered ) decorateSheet(app);
  }
  const portrait = ui.ARGON?.components?.portrait;
  if ( portrait ) decoratePortrait(portrait);
}

Hooks.once("init", () => {
  game.modules.get(MOD).api = { has, get, open, set, setMany };
});
Hooks.on("renderActorSheetV2", decorateSheet);
Hooks.on("renderPortraitPanelArgonComponent", decoratePortrait);
Hooks.on("updateActor", onUpdateActor);
Hooks.on("deleteActor", actor => NoteWindow.find(actor)?.close());
