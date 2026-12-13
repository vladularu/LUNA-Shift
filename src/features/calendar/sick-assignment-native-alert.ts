/** Resolve only for a conflict. The quick-stamp queue also runs without a native UI. */
export function getSickAssignmentAlert(): Pick<
  typeof import("react-native"),
  "Alert" | "Platform"
> {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- keep the synchronous native dialog out of headless imports
  return require("react-native");
}
