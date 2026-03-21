export type OutputLang = "en" | "zh" | "es" | "de";

export const OUTPUT_LANG_CODES: OutputLang[] = ["en", "zh", "es", "de"];

export const OUTPUT_LANG_OPTIONS: { value: OutputLang; label: string }[] = [
  { value: "en", label: "English" },
  { value: "zh", label: "中文 (简体)" },
  { value: "es", label: "Español" },
  { value: "de", label: "Deutsch" },
];

export function parseOutputLang(raw: string | null | undefined): OutputLang {
  const v = String(raw || "")
    .trim()
    .toLowerCase();
  if (v === "zh" || v === "cn" || v.startsWith("zh-")) return "zh";
  if (OUTPUT_LANG_CODES.includes(v as OutputLang)) return v as OutputLang;
  return "en";
}
