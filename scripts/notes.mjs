/** The module's id, which is also the flag scope its notes are saved under. */
export const MOD = "grainserver-monster-notes";

/** The flag that holds a write-up, as HTML. */
export const FLAG = "note";

/** Whether a write-up says anything. The editor saves an emptied one as "<p></p>". */
export function hasText(html) {
  if ( typeof html !== "string" ) return false;
  if ( /<(img|video|audio|iframe)\b/i.test(html) ) return true;
  return html.replace(/<!--[\s\S]*?-->|<[^>]*>|&nbsp;|&#160;/gi, "").trim() !== "";
}

/**
 * The actor a write-up is kept on. An unlinked token has its own copy of its actor, and a note saved there would stay
 * on that one token, so notes always go to the world actor that every token of the monster is made from.
 */
export function noteOwner(actor) {
  return (actor?.isToken ? actor.token?.baseActor : null) ?? actor ?? null;
}

/** The change that saves a write-up on an actor. */
export function noteChange(html) {
  return { flags: { [MOD]: { [FLAG]: hasText(html) ? html : "" } } };
}

/**
 * Turn a list of write-ups into one bulk update.
 * @param {Record<string, string>} notes  Write-ups (HTML) by world actor id.
 * @param {(id: string) => boolean} exists  Whether the world has an actor with that id.
 * @returns {{updates: object[], missing: string[]}}
 */
export function bulkUpdates(notes, exists) {
  const updates = [];
  const missing = [];
  for ( const [_id, html] of Object.entries(notes) ) {
    if ( typeof html !== "string" ) throw new TypeError(`The write-up for ${_id} isn't text`);
    if ( exists(_id) ) updates.push({ _id, ...noteChange(html) });
    else missing.push(_id);
  }
  return { updates, missing };
}
