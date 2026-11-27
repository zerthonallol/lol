/** How many records (notes, tape, drawings, diary) are scattered through the park. */
export const NOTES_TOTAL = 5;

/** Mitch's "I found everything" option: every record read AND Tommy's teddy bear in the bag. */
export function availableStoryChoice(condition: "notes" | undefined, notes: number, _gens: number, teddy = false) {
  return condition === "notes" ? notes >= NOTES_TOTAL && teddy : true;
}

/** Ending "save Tommy": Mitch's ritual is armed, the light is off, Barney stands close and in sight. */
export function canReleaseBear(armed: boolean, flashlight: boolean, distance: number, visible: boolean) {
  return armed && !flashlight && distance < 3 && visible;
}

/** The arena hatch needs full power (all three fuse boxes). */
export function hatchPowered(gens: number) {
  return gens >= 3;
}
