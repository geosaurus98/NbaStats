/** The body part or reason from a report such as "Holmgren (knee) is out…". Undefined when the note doesn't say, or the brackets hold a stat line. */
export function injuryReason(comment?: string): string | undefined {
  const inside = comment?.match(/\(([^)]*)\)/)?.[1].trim();
  return inside && inside.length <= 40 && !/\d/.test(inside) ? inside : undefined;
}
