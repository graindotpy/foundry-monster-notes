import { MOD, FLAG, hasText, noteChange, noteOwner } from "./notes.mjs";

const { ApplicationV2 } = foundry.applications.api;

/** One monster's write-up: opens to read, with Foundry's own pencil to edit it in place. */
export class NoteWindow extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    classes: ["gsmn-window"],
    window: { icon: "fa-solid fa-book-open", resizable: true },
    position: { width: 440, height: 520 }
  };

  /** Where the last closed window was, so the next one opens there and not over the middle of the map. */
  static #lastPosition = {};

  static #idFor(actor) {
    return `gsmn-${actor.uuid.replaceAll(".", "-")}`;
  }

  /** The open window for an actor's write-up, if there is one. */
  static find(actor) {
    return foundry.applications.instances.get(this.#idFor(noteOwner(actor)));
  }

  /** Open an actor's write-up, or bring it to the front. An open one isn't drawn again: that would end an edit. */
  static async open(actor) {
    const existing = this.find(actor);
    if ( existing?.rendered ) {
      if ( existing.minimized ) await existing.maximize();
      existing.bringToFront();
      return existing;
    }
    const owner = noteOwner(actor);
    const app = new this({ id: this.#idFor(owner), actor: owner, position: { ...this.#lastPosition } });
    return app.render({ force: true });
  }

  #editor = null;

  get actor() {
    return this.options.actor;
  }

  /** @override */
  get title() {
    return game.i18n.format("GSMN.Title", { name: this.actor.name });
  }

  /** Show the saved write-up again, unless it is being edited here. */
  refresh() {
    if ( this.rendered && !this.#editor?.open ) this.render({ window: { title: this.title } });
  }

  /** @override */
  async _renderHTML() {
    const { actor } = this;
    // Flags aren't cleaned by the server, and players can write them on characters they own.
    const value = foundry.utils.cleanHTML(actor.getFlag(MOD, FLAG) ?? "");
    const enriched = hasText(value)
      ? await foundry.applications.ux.TextEditor.implementation.enrichHTML(value, { secrets: true, relativeTo: actor, rollData: actor.getRollData() })
      : `<p class="gsmn-empty">${game.i18n.localize("GSMN.Empty")}</p>`;
    const editor = foundry.applications.elements.HTMLProseMirrorElement.create({
      name: FLAG, toggled: true, value, enriched, documentUUID: actor.uuid,
      disabled: !!(actor.pack && game.packs.get(actor.pack)?.locked)
    });
    // Closing the window while editing also saves: the editor does that when it leaves the page.
    editor.addEventListener("change", () => actor.update(noteChange(editor.value)));
    return editor;
  }

  /** @override */
  _replaceHTML(editor, content) {
    this.#editor = editor;
    content.replaceChildren(editor);
  }

  /** @override */
  _onClose(options) {
    super._onClose(options);
    if ( this.window.windowId ) return; // in a browser window of its own, its place says nothing about this one
    const { left, top, width, height } = this.position;
    NoteWindow.#lastPosition = { left, top, width, height };
  }
}
