import type { PrismaClient } from "@prisma/client";

export type LocaleTouch =
  | "structured_generated"
  | "structured_saved"
  | "seo_generated"
  | "seo_saved";

export async function touchProductContentLocale(
  prisma: PrismaClient,
  input: {
    shop: string;
    productGid: string | null | undefined;
    outputLanguage: string;
    touch: LocaleTouch;
  },
): Promise<void> {
  const gid = input.productGid?.trim();
  if (!gid || !/^gid:\/\/shopify\/Product\/\d+$/.test(gid)) return;
  const lang = input.outputLanguage.trim().slice(0, 16) || "en";
  const data: Record<string, Date> = {};
  const now = new Date();
  switch (input.touch) {
    case "structured_generated":
      data.structuredGeneratedAt = now;
      break;
    case "structured_saved":
      data.structuredSavedAt = now;
      break;
    case "seo_generated":
      data.seoGeneratedAt = now;
      break;
    case "seo_saved":
      data.seoSavedAt = now;
      break;
    default:
      return;
  }
  try {
    await prisma.productContentLocaleState.upsert({
      where: {
        shop_productGid_outputLanguage: {
          shop: input.shop,
          productGid: gid,
          outputLanguage: lang,
        },
      },
      create: {
        shop: input.shop,
        productGid: gid,
        outputLanguage: lang,
        ...data,
      },
      update: data,
    });
  } catch {
    /* never break main flow */
  }
}
