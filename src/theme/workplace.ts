import { usePalette } from "@/theme/palette";
export const ruleType = {
  heading: 28,
  headingLine: 32,
  title: 23,
  button: 15.5,
  body: 15,
  unit: 16,
  number: 46,
  option: 14.5,
  secondary: 14,
  link: 13.5,
  caption: 13,
  small: 12,
  noticeLine: 18,
  optionLine: 20,
  bodyLine: 21,
} as const;
export const ruleSurface = {
  dimmer: "#03091952",
  bubbleShadow: "#3b4073",
  moonShadow: "#3c4085",
  noticeRadius: 17,
  controlInset: 18,
} as const;
export function useRuleColors() {
  const { dark } = usePalette();
  return dark
    ? {
        dark,
        ink: "#fbfbff",
        copy: "#edeefa",
        muted: "#cbccdb",
        bubble: "#1a2035",
        panel: "#17181e",
        wash: "#14151cd6",
        glass: "#ffffff14",
        line: "#898fa7",
        edge: "#ffffff26",
        track: "#ffffff33",
        accent: "#f7f7ff",
        on: "#101119",
        warn: "#ffdc94",
        warning: "#302318",
        icons: ["#323765", "#1a463e", "#58392c"],
        tones: ["#e0e1ff", "#b6ffea", "#ffddbe"],
      }
    : {
        dark,
        ink: "#111116",
        copy: "#292943",
        muted: "#494962",
        bubble: "#fbfbff",
        panel: "#ffffff",
        wash: "#ffffff99",
        glass: "#ffffff80",
        line: "#555567",
        edge: "#13172b23",
        track: "#15163322",
        accent: "#111116",
        on: "#ffffff",
        warn: "#7b4210",
        warning: "#fff1d9",
        icons: ["#dddffe", "#bbf0de", "#ffead6"],
        tones: ["#333885", "#065944", "#894820"],
      };
}
export function ruleSkyColors(dark: boolean, warm: boolean, night: boolean) {
  const [left, right, base] = dark
    ? warm
      ? ["#674235", "#592836", "#22151b"]
      : night
        ? ["#452e66", "#253f75", "#1a1832"]
        : ["#3d386b", "#11545b", "#161329"]
    : warm
      ? ["#ffdfaa", "#ffbda7", "#fff1de"]
      : night
        ? ["#d1c5ff", "#bbdffb", "#f4eeff"]
        : ["#c0ccfa", "#aaf8f3", "#eeedff"];

  return { left, right, base, end: dark ? "#040407" : "#fff" };
}
