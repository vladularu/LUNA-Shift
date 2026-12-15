export function comparisonDuration(minutes: number) {
  const h = Math.floor(minutes / 60),
    m = minutes % 60;
  return [h && h + " Std.", (m || !h) && m + " Min."].filter(Boolean).join(" ");
}
