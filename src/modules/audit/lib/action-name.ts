/** `inventory.movement.post` -> `inventory_movement_post`: message keys cannot hold the dots of an action name. */
export const actionMessageKey = (action: string): string => action.replace(/[^A-Za-z0-9]+/g, '_');

/** Translated name of an audit action; an action without a translation shows its code. */
export function actionLabel(t: { has(key: never): boolean; (key: never): string }, action: string): string {
  const key = `actionNames.${actionMessageKey(action)}`;
  return t.has(key as never) ? t(key as never) : action;
}
