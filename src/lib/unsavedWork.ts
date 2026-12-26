/** Asks whether to drop what has not been saved, and says whether the operator agreed. */
type Ask = () => Promise<boolean>;

let ask: Ask | null = null;

/** Sets the question that leaving the screen has to answer first, or takes it off with null. */
export function guardUnsaved(question: Ask | null): void {
  ask = question;
}

/** True when the screen can be left: nothing is unsaved, or the operator let it go. */
export async function mayLeave(): Promise<boolean> {
  return ask ? ask() : true;
}
