export interface Layout {
  order: readonly string[];
  hidden: readonly string[];
}

/**
 * Widgets to show: permitted ones only, in the user's order, else the role default.
 * Widgets added after a layout was saved go to the end, so they are never lost.
 */
export function composeWidgets<W extends { id: string; permission: string }>(
  widgets: readonly W[],
  granted: ReadonlySet<string>,
  roleDefault: Layout,
  userLayout?: Layout | null,
): W[] {
  const layout = userLayout ?? roleDefault;
  const hidden = new Set(layout.hidden);
  const position = new Map(layout.order.map((id, index) => [id, index]));
  const rank = (widget: W) => position.get(widget.id) ?? layout.order.length;
  return widgets
    .filter((widget) => granted.has(widget.permission) && !hidden.has(widget.id))
    .sort((a, b) => rank(a) - rank(b));
}
