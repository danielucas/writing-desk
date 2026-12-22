/** Tag colours: muted inks that sit on paper in both themes. Stored by name. */
export const TAG_COLORS: Record<string, string> = {
  moss: "#6f8f62", lake: "#5b8aa3", plum: "#97647f", clay: "#c0714f", honey: "#cf9a37", slate: "#7c7f8c",
};
export const tagColor = (name: string) => TAG_COLORS[name] ?? TAG_COLORS.slate;
