import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { useFetcher, useRevalidator } from "@remix-run/react";
import {
  Badge,
  Banner,
  BlockStack,
  Box,
  Button,
  Card,
  Collapsible,
  Divider,
  FormLayout,
  InlineStack,
  Layout,
  List,
  Text,
  TextField,
  Thumbnail,
  useBreakpoints,
} from "@shopify/polaris";
import { useAppBridge } from "@shopify/app-bridge-react";
import type { GeneratorActionData } from "../lib/generator-action.server";
import type { StructuredContentVariation } from "../lib/ai-copy.server";
import type { SeoGeoBundle } from "../lib/seo-geo-ai.server";
import { htmlToPlainText } from "../lib/description-preview";
import {
  draftToStructured,
  emptyStructuredEditorDraft,
  structuredToDraft,
  type StructuredEditorDraft,
} from "../lib/structured-draft";
import type { OutputLang } from "../lib/output-languages";
import { OUTPUT_LANG_OPTIONS } from "../lib/output-languages";
import type { PlanFeatures } from "../lib/subscription-plan";
import { structuredContentToDescriptionHtml } from "../lib/structured-to-html";
import { StructuredLivePreview } from "./StructuredLivePreview";

function nullDraftByLang(): Record<OutputLang, StructuredEditorDraft | null> {
  return { en: null, zh: null, es: null, de: null };
}

function nullVariationsByLang(): Record<OutputLang, StructuredContentVariation[] | null> {
  return { en: null, zh: null, es: null, de: null };
}

function nullAppliedByLang(): Record<OutputLang, number | null> {
  return { en: null, zh: null, es: null, de: null };
}

function scoreBadgeTone(score: number): "success" | "attention" | "warning" {
  if (score >= 75) return "success";
  if (score >= 50) return "attention";
  return "warning";
}

function scoreMeterFill(score: number): string {
  if (score >= 75) return "var(--p-color-bg-fill-success)";
  if (score >= 50) return "var(--p-color-bg-fill-warning)";
  return "var(--p-color-bg-fill-critical)";
}

function VariationImprovementsCollapsible({ items }: { items: string[] }) {
  const [open, setOpen] = useState(true);
  const collapsibleId = useId();
  if (items.length === 0) return null;
  return (
    <BlockStack gap="150">
      <Button
        variant="plain"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls={collapsibleId}
      >
        {open ? "Hide improvement tips" : "Show improvement tips"}
      </Button>
      <Collapsible
        open={open}
        id={collapsibleId}
        transition={{ duration: "200ms", timingFunction: "ease-in-out" }}
      >
        <List type="bullet">
          {items.map((line, j) => (
            <List.Item key={j}>
              <Text as="span" variant="bodySm">
                {line}
              </Text>
            </List.Item>
          ))}
        </List>
      </Collapsible>
    </BlockStack>
  );
}

type Props = {
  productGid: string;
  numericProductId: string;
  openaiConfigured: boolean;
  productTitle: string;
  productDescriptionHtml: string;
  imageUrl: string | null;
  imageAlt: string | null;
  productSeoTitle: string;
  productSeoDescription: string;
  savedSeoGeoBundleJson: string | null;
  defaultOutputLanguage: OutputLang;
  detectedLanguageLabel: string;
  planFeatures: PlanFeatures;
};

export function ProductGeneratorWorkbench({
  productGid,
  numericProductId,
  openaiConfigured,
  productTitle,
  productDescriptionHtml,
  imageUrl,
  imageAlt,
  productSeoTitle,
  productSeoDescription,
  savedSeoGeoBundleJson,
  defaultOutputLanguage,
  detectedLanguageLabel,
  planFeatures,
}: Props) {
  const generateFetcher = useFetcher<GeneratorActionData>();
  const saveFetcher = useFetcher<GeneratorActionData>();
  const seoFetcher = useFetcher<GeneratorActionData>();
  const revalidator = useRevalidator();
  const shopify = useAppBridge();
  const { mdDown } = useBreakpoints({ defaults: { mdDown: true } });
  const pendingGenerateLang = useRef<OutputLang>(defaultOutputLanguage);

  const plainDescription = useMemo(
    () => htmlToPlainText(productDescriptionHtml),
    [productDescriptionHtml],
  );

  const [contentTitle, setContentTitle] = useState(productTitle);
  const [contentDescription, setContentDescription] = useState(plainDescription);
  const [contentKeywords, setContentKeywords] = useState("");
  const [activeLang, setActiveLang] = useState<OutputLang>(defaultOutputLanguage);
  const [draftByLang, setDraftByLang] =
    useState<Record<OutputLang, StructuredEditorDraft | null>>(nullDraftByLang);
  const [variationsByLang, setVariationsByLang] =
    useState<Record<OutputLang, StructuredContentVariation[] | null>>(nullVariationsByLang);
  const [appliedVariationByLang, setAppliedVariationByLang] =
    useState<Record<OutputLang, number | null>>(nullAppliedByLang);
  const [titleAttempted, setTitleAttempted] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const [regionsInput, setRegionsInput] = useState("US, GB, CA, AU, DE, FR");
  const [structuredUiMode, setStructuredUiMode] = useState<"basic" | "cro" | null>(null);
  const [seoBundle, setSeoBundle] = useState<SeoGeoBundle | null>(null);
  const [metaTitleDraft, setMetaTitleDraft] = useState(productSeoTitle);
  const [metaDescriptionDraft, setMetaDescriptionDraft] = useState(productSeoDescription);
  const [previewLang, setPreviewLang] = useState<OutputLang>(defaultOutputLanguage);

  const productMissingTitle = !productTitle.trim();

  useEffect(() => {
    setContentTitle(productTitle);
    setContentDescription(plainDescription);
    setDraftByLang(nullDraftByLang());
    setVariationsByLang(nullVariationsByLang());
    setAppliedVariationByLang(nullAppliedByLang());
    setActiveLang(defaultOutputLanguage);
    setPreviewLang(defaultOutputLanguage);
    setContentKeywords("");
    setTitleAttempted(false);
    setActionError(null);
    setRegionsInput("US, GB, CA, AU, DE, FR");
    setSeoBundle(null);
    setMetaTitleDraft(productSeoTitle.trim());
    setMetaDescriptionDraft(productSeoDescription.trim());
    if (savedSeoGeoBundleJson) {
      try {
        const b = JSON.parse(savedSeoGeoBundleJson) as SeoGeoBundle;
        if (b && typeof b.metaTitle === "string") {
          setMetaTitleDraft(b.metaTitle.slice(0, 70));
        }
        if (b && typeof b.metaDescription === "string") {
          setMetaDescriptionDraft(b.metaDescription.slice(0, 160));
        }
        if (b && Array.isArray(b.regions)) {
          setSeoBundle(b);
        }
      } catch {
        /* ignore invalid stored JSON */
      }
    }
  }, [
    productGid,
    productTitle,
    plainDescription,
    productSeoTitle,
    productSeoDescription,
    savedSeoGeoBundleJson,
    defaultOutputLanguage,
  ]);

  const structuredDraft = draftByLang[activeLang];
  const effectiveDraft = structuredDraft ?? emptyStructuredEditorDraft();

  const previewStructured = useMemo(
    () => draftToStructured(effectiveDraft),
    [effectiveDraft],
  );

  const previewStructuredForSwitcher = useMemo(() => {
    const d = draftByLang[previewLang] ?? emptyStructuredEditorDraft();
    return draftToStructured(d);
  }, [draftByLang, previewLang]);

  const previewLanguageLabel =
    OUTPUT_LANG_OPTIONS.find((o) => o.value === previewLang)?.label ?? previewLang;
  const editorLanguageLabel =
    OUTPUT_LANG_OPTIONS.find((o) => o.value === activeLang)?.label ?? activeLang;

  const structuredDescriptionHtml = useMemo(
    () => structuredContentToDescriptionHtml(previewStructured),
    [previewStructured],
  );

  const variations = variationsByLang[activeLang];
  const appliedVariationIndex = appliedVariationByLang[activeLang];

  const bestVariationIndex = useMemo(() => {
    if (!variations || variations.length === 0) return 0;
    return variations.reduce(
      (bestI, v, idx, arr) =>
        v.conversion_score > arr[bestI].conversion_score ? idx : bestI,
      0,
    );
  }, [variations]);

  const hasStructuredWork = useMemo(
    () =>
      (["en", "zh", "es", "de"] as const).some(
        (l) =>
          draftByLang[l] != null ||
          (variationsByLang[l] != null && (variationsByLang[l]?.length ?? 0) > 0),
      ),
    [draftByLang, variationsByLang],
  );

  const updateStructuredDraft = useCallback(
    (patch: Partial<StructuredEditorDraft>) => {
      setDraftByLang((prev) => {
        const base = prev[activeLang] ?? emptyStructuredEditorDraft();
        return { ...prev, [activeLang]: { ...base, ...patch } };
      });
      setAppliedVariationByLang((p) => ({ ...p, [activeLang]: null }));
    },
    [activeLang],
  );

  useEffect(() => {
    if (!planFeatures.multiLanguage && activeLang !== "en") {
      setActiveLang("en");
    }
  }, [planFeatures.multiLanguage, activeLang]);

  const generateLoading =
    generateFetcher.state === "submitting" || generateFetcher.state === "loading";
  const saveLoading = saveFetcher.state === "submitting" || saveFetcher.state === "loading";
  const seoLoading = seoFetcher.state === "submitting" || seoFetcher.state === "loading";
  const anyLoading = generateLoading || saveLoading || seoLoading;

  useEffect(() => {
    const d = generateFetcher.data;
    if (!d || !d.ok) return;
    if (d.intent === "generateStructured") {
      const lang = pendingGenerateLang.current;
      setVariationsByLang((prev) => ({ ...prev, [lang]: d.variations }));
      setDraftByLang((prev) => ({ ...prev, [lang]: structuredToDraft(d.variations[0]) }));
      setAppliedVariationByLang((prev) => ({ ...prev, [lang]: 0 }));
      setActionError(null);
      const mode =
        d.structuredGenerationMode ??
        (d.variations.length >= 3 ? "cro" : "basic");
      setStructuredUiMode(mode);
      if (mode === "basic") {
        shopify.toast.show(
          "Structured copy generated (English). Upgrade to Pro for 3 CRO-scored variations, languages, and SEO / GEO.",
        );
      } else {
        shopify.toast.show(
          `${d.variations.length} variations generated (${OUTPUT_LANG_OPTIONS.find((o) => o.value === lang)?.label ?? lang}) — pick one or edit below`,
        );
      }
    }
  }, [generateFetcher.data, shopify]);

  useEffect(() => {
    const d = seoFetcher.data;
    if (!d || !d.ok) return;
    if (d.intent === "generateSeoGeo") {
      setSeoBundle(d.bundle);
      setMetaTitleDraft(d.bundle.metaTitle);
      setMetaDescriptionDraft(d.bundle.metaDescription);
      setActionError(null);
      shopify.toast.show("SEO / GEO / AI shopping sheets generated");
    }
  }, [seoFetcher.data, shopify]);

  useEffect(() => {
    const d = saveFetcher.data;
    if (!d || !d.ok) return;
    if (d.intent === "applyStructured") {
      setActionError(null);
      shopify.toast.show("Saved to Shopify — description updated");
      revalidator.revalidate();
    }
  }, [saveFetcher.data, shopify, revalidator]);

  useEffect(() => {
    const d = seoFetcher.data;
    if (!d || !d.ok) return;
    if (d.intent === "applySeoGeo") {
      setActionError(null);
      shopify.toast.show("Saved SEO to Shopify");
      revalidator.revalidate();
    }
  }, [seoFetcher.data, shopify, revalidator]);

  useEffect(() => {
    const d = generateFetcher.data;
    if (d && !d.ok && generateFetcher.state === "idle") {
      setActionError(d.message);
      shopify.toast.show(d.message, { isError: true });
    }
  }, [generateFetcher.data, generateFetcher.state, shopify]);

  useEffect(() => {
    const d = saveFetcher.data;
    if (d && !d.ok && saveFetcher.state === "idle") {
      setActionError(d.message);
      shopify.toast.show(d.message, { isError: true });
    }
  }, [saveFetcher.data, saveFetcher.state, shopify]);

  useEffect(() => {
    const d = seoFetcher.data;
    if (d && !d.ok && seoFetcher.state === "idle") {
      setActionError(d.message);
      shopify.toast.show(d.message, { isError: true });
    }
  }, [seoFetcher.data, seoFetcher.state, shopify]);

  const titleFieldError =
    titleAttempted && !contentTitle.trim()
      ? "Product title is required for AI generation."
      : undefined;

  const onGenerateWithAi = () => {
    setActionError(null);
    if (!contentTitle.trim()) {
      setTitleAttempted(true);
      shopify.toast.show("Enter a product title before generating", { isError: true });
      return;
    }
    const fd = new FormData();
    fd.set("intent", "generateStructured");
    fd.set("contextProductId", productGid);
    fd.set("productTitle", contentTitle);
    fd.set("productDescription", contentDescription);
    fd.set("keywords", contentKeywords);
    fd.set("outputLanguage", activeLang);
    pendingGenerateLang.current = activeLang;
    generateFetcher.submit(fd, { method: "post" });
  };

  const onSaveToShopify = () => {
    setActionError(null);
    const draft = draftByLang[activeLang] ?? emptyStructuredEditorDraft();
    const html = structuredContentToDescriptionHtml(draftToStructured(draft));
    if (!html.trim()) {
      shopify.toast.show("Generate or add structured content first", { isError: true });
      return;
    }
    const fd = new FormData();
    fd.set("intent", "applyStructured");
    fd.set("contextProductId", productGid);
    fd.set("outputLanguage", activeLang);
    fd.set("productId", productGid);
    fd.set("structuredHeadline", draft.headline);
    fd.set("structuredPainPoint", draft.pain_point);
    fd.set("structuredBenefitsText", draft.benefitsText);
    fd.set("structuredFeaturesText", draft.featuresText);
    fd.set("structuredUseCasesText", draft.useCasesText);
    fd.set("structuredCta", draft.cta);
    // Track which variation (0, 1, 2) the user selected for feedback
    const appliedIdx = appliedVariationByLang[activeLang];
    if (appliedIdx !== null && appliedIdx !== undefined) {
      fd.set("appliedVariationIndex", String(appliedIdx));
    }
    saveFetcher.submit(fd, { method: "post" });
  };

  const onGenerateSeoGeo = () => {
    setActionError(null);
    if (!contentTitle.trim()) {
      setTitleAttempted(true);
      shopify.toast.show("Enter a product title first", { isError: true });
      return;
    }
    const fd = new FormData();
    fd.set("intent", "generateSeoGeo");
    fd.set("contextProductId", productGid);
    fd.set("productTitle", contentTitle);
    fd.set("productDescription", contentDescription);
    fd.set("keywords", contentKeywords);
    fd.set("outputLanguage", activeLang);
    fd.set("targetRegions", regionsInput);
    seoFetcher.submit(fd, { method: "post" });
  };

  const onSaveSeoGeo = () => {
    setActionError(null);
    if (!metaTitleDraft.trim()) {
      shopify.toast.show("Meta title is required", { isError: true });
      return;
    }
    const fd = new FormData();
    fd.set("intent", "applySeoGeo");
    fd.set("contextProductId", productGid);
    fd.set("productId", productGid);
    fd.set("outputLanguage", activeLang);
    fd.set("seoMetaTitle", metaTitleDraft);
    fd.set("seoMetaDescription", metaDescriptionDraft);
    if (seoBundle) {
      const merged: SeoGeoBundle = {
        ...seoBundle,
        metaTitle: metaTitleDraft.trim().slice(0, 70),
        metaDescription: metaDescriptionDraft.trim().slice(0, 160),
      };
      fd.set("seoBundleJson", JSON.stringify(merged));
    }
    seoFetcher.submit(fd, { method: "post" });
  };

  const adminUrl = `shopify:admin/products/${numericProductId}`;

  return (
    <BlockStack gap="600">
      {actionError ? (
        <Banner tone="critical" title="Something went wrong" onDismiss={() => setActionError(null)}>
          <p>{actionError}</p>
        </Banner>
      ) : null}

      {productMissingTitle ? (
        <Banner tone="warning" title="Product title is empty">
          <p>Add a title in Shopify Admin so AI input and exports are meaningful.</p>
        </Banner>
      ) : null}

      {!openaiConfigured && (
        <Banner tone="warning" title="OpenAI is not configured">
          <p>
            Set <code>OPENAI_API_KEY</code> in your environment and restart <code>shopify app dev</code>
            .
          </p>
        </Banner>
      )}

      <Card padding="500">
        <BlockStack gap="400">
          <Text as="h2" variant="headingMd">
            From Shopify
          </Text>
          <InlineStack gap="400" align="start" blockAlign="start" wrap>
            {imageUrl ? (
              <Thumbnail source={imageUrl} alt={imageAlt || productTitle} size="large" />
            ) : (
              <Box
                background="bg-fill-tertiary"
                borderRadius="200"
                minWidth="80px"
                minHeight="80px"
              />
            )}
            <BlockStack gap="200">
              <Text as="p" variant="bodyLg" fontWeight="semibold" breakWord>
                {productTitle.trim() || "(Untitled product)"}
              </Text>
              <Text as="p" variant="bodySm" tone="subdued">
                {plainDescription || "No description yet."}
              </Text>
              <Button url={adminUrl} target="_blank">
                Open in Shopify Admin
              </Button>
            </BlockStack>
          </InlineStack>
        </BlockStack>
      </Card>

      <Card padding="500">
        <BlockStack gap="400">
          <Text as="h2" variant="headingMd">
            AI input
          </Text>
          <Text as="p" variant="bodySm" tone="subdued">
            These fields are sent to the model. They start from the product above; adjust before
            generating.
          </Text>
          <FormLayout>
            <TextField
              label="Product title"
              value={contentTitle}
              onChange={(v) => {
                setContentTitle(v);
                if (v.trim()) setTitleAttempted(false);
              }}
              autoComplete="off"
              disabled={anyLoading}
              error={titleFieldError}
              requiredIndicator
            />
            <TextField
              label="Product description"
              value={contentDescription}
              onChange={setContentDescription}
              multiline={5}
              autoComplete="off"
              disabled={anyLoading}
              helpText="Plain text"
            />
            <TextField
              label="Keywords (optional)"
              value={contentKeywords}
              onChange={setContentKeywords}
              autoComplete="off"
              disabled={anyLoading}
              placeholder="e.g. waterproof, gift-ready"
            />
          </FormLayout>
          {planFeatures.multiLanguage ? (
            <Banner tone="info" title="Output language for conversion copy">
              <p>
                Detected from your shop locales (or browser):{" "}
                <strong>{detectedLanguageLabel}</strong>. Each language keeps its own drafts, scores,
                and preview. <strong>Save to Shopify</strong> writes only the{" "}
                <strong>currently selected</strong> language.
              </p>
            </Banner>
          ) : (
            <Banner tone="warning" title="Multi-language is a Pro feature">
              <BlockStack gap="200">
                <Text as="p" variant="bodySm">
                  Free plan generates structured copy in <strong>English</strong> only. Upgrade for
                  中文, Español, Deutsch, 3 CRO-scored variations, and SEO / GEO.
                </Text>
                <Button url="/app/billing">View plans</Button>
              </BlockStack>
            </Banner>
          )}
          <BlockStack gap="200">
            <Text as="p" variant="bodySm" fontWeight="semibold">
              Language for structured PDP (EN / 中文 / ES / DE)
            </Text>
            <InlineStack gap="200" wrap>
              {OUTPUT_LANG_OPTIONS.map(({ value, label }) => (
                <Button
                  key={value}
                  variant={activeLang === value ? "primary" : "secondary"}
                  onClick={() => setActiveLang(value)}
                  disabled={anyLoading || (!planFeatures.multiLanguage && value !== "en")}
                >
                  {label}
                </Button>
              ))}
            </InlineStack>
          </BlockStack>
          <InlineStack gap="300">
            <Button
              variant="primary"
              onClick={onGenerateWithAi}
              loading={generateLoading}
              disabled={!openaiConfigured || !contentTitle.trim() || saveLoading}
            >
              {planFeatures.conversionScoring3Variations
                ? "Generate 3 variations"
                : "Generate structured copy"}
            </Button>
            <Button
              onClick={() => {
                setContentTitle(productTitle);
                setContentDescription(plainDescription);
                setTitleAttempted(false);
              }}
              disabled={anyLoading}
            >
              Reset from product
            </Button>
          </InlineStack>
        </BlockStack>
      </Card>

      <Card padding="500">
        <BlockStack gap="400">
          <Text as="h2" variant="headingMd">
            SEO, GEO &amp; AI shopping engines
          </Text>
          <Text as="p" variant="bodySm" tone="subdued">
            Generates search snippet fields for Shopify, localized keyword sets per region, and two
            plain-text &quot;product cards&quot; aimed at AI shopping / answer surfaces (ChatGPT-
            style narrative vs Gemini-style labeled facts). A JSON-LD snippet string is included for
            optional theme embedding. Shopify stores one SEO title/description per product; regional
            rows are recommendations (e.g. for Markets or manual hreflang work). The full bundle is
            also saved as a JSON metafield <code>ai_page_optimizer.seo_geo_bundle</code> when you
            generate first — themes do not render it unless you expose it.
          </Text>
          {!planFeatures.seoGeo ? (
            <Banner tone="warning" title="Pro &amp; Advanced feature">
              <BlockStack gap="200">
                <Text as="p" variant="bodySm">
                  SEO / GEO / AI shopping sheets require an active Pro or Advanced subscription.
                </Text>
                <Button url="/app/billing">View plans</Button>
              </BlockStack>
            </Banner>
          ) : null}
          {planFeatures.seoGeo ? (
            <>
              <FormLayout>
                <TextField
                  label="Target regions / markets"
                  value={regionsInput}
                  onChange={setRegionsInput}
                  autoComplete="off"
                  disabled={anyLoading}
                  helpText="Comma-separated codes or labels, e.g. US, GB, DE, JP, BR"
                />
                <TextField
                  label="Search listing title (meta title)"
                  value={metaTitleDraft}
                  onChange={setMetaTitleDraft}
                  autoComplete="off"
                  disabled={seoLoading}
                  helpText="≤70 characters — used for product SEO in Admin"
                  maxLength={70}
                  showCharacterCount
                />
                <TextField
                  label="Meta description"
                  value={metaDescriptionDraft}
                  onChange={setMetaDescriptionDraft}
                  autoComplete="off"
                  disabled={seoLoading}
                  multiline={3}
                  helpText="≤160 characters recommended"
                  maxLength={160}
                  showCharacterCount
                />
              </FormLayout>
              <InlineStack gap="300" wrap>
                <Button
                  variant="primary"
                  onClick={onGenerateSeoGeo}
                  loading={seoLoading}
                  disabled={!openaiConfigured || !contentTitle.trim() || saveLoading}
                >
                  Generate SEO / GEO / AI sheets
                </Button>
                <Button
                  onClick={onSaveSeoGeo}
                  loading={seoLoading}
                  disabled={!metaTitleDraft.trim() || generateLoading || saveLoading}
                >
                  {seoBundle ? "Save SEO + metafield bundle" : "Save SEO fields only"}
                </Button>
              </InlineStack>
            </>
          ) : null}

          {planFeatures.seoGeo && seoBundle ? (
            <BlockStack gap="500">
              <Divider />
              <Text as="h3" variant="headingSm">
                Multi-region keyword &amp; snippet suggestions
              </Text>
              <Box maxWidth="100%" overflowX="auto" paddingBlockEnd="200">
                <InlineStack gap="300" align="start" blockAlign="stretch" wrap>
                {(seoBundle.regions ?? []).map((r) => (
                  <Box
                    key={r.regionCode + r.label}
                    padding="400"
                    background="bg-surface-secondary"
                    borderRadius="200"
                    borderWidth="025"
                    borderColor="border"
                    minWidth="220px"
                    maxWidth="320px"
                  >
                    <BlockStack gap="200">
                      <InlineStack gap="200" blockAlign="center" wrap>
                        <Badge tone="info">{r.regionCode}</Badge>
                        <Text as="span" variant="headingSm">
                          {r.label}
                        </Text>
                      </InlineStack>
                      {r.hreflangHint ? (
                        <Text as="p" variant="bodySm" tone="subdued">
                          {r.hreflangHint}
                        </Text>
                      ) : null}
                      <Text as="p" variant="bodySm" fontWeight="semibold">
                        Keywords
                      </Text>
                      <List type="bullet">
                        {(r.localizedKeywords ?? []).slice(0, 10).map((k, i) => (
                          <List.Item key={i}>
                            <Text as="span" variant="bodySm">
                              {k}
                            </Text>
                          </List.Item>
                        ))}
                      </List>
                      <Text as="p" variant="bodySm" fontWeight="semibold">
                        Suggested meta title
                      </Text>
                      <Text as="p" variant="bodySm">
                        {r.suggestedMetaTitle}
                      </Text>
                      <Text as="p" variant="bodySm" fontWeight="semibold">
                        Suggested meta description
                      </Text>
                      <Text as="p" variant="bodySm">
                        {r.suggestedMetaDescription}
                      </Text>
                    </BlockStack>
                  </Box>
                ))}
                </InlineStack>
              </Box>

              <Divider />
              <Text as="h3" variant="headingSm">
                ChatGPT-style shopping sheet
              </Text>
              <TextField
                label="Plain text for AI assistants (ChatGPT-style)"
                value={seoBundle.chatgptShoppingSheet}
                onChange={(v) => setSeoBundle((prev) => (prev ? { ...prev, chatgptShoppingSheet: v } : null))}
                multiline={8}
                autoComplete="off"
                disabled={seoLoading}
              />

              <Text as="h3" variant="headingSm">
                Gemini-style shopping sheet
              </Text>
              <TextField
                label="Labeled facts (Gemini-style)"
                value={seoBundle.geminiShoppingSheet}
                onChange={(v) => setSeoBundle((prev) => (prev ? { ...prev, geminiShoppingSheet: v } : null))}
                multiline={8}
                autoComplete="off"
                disabled={seoLoading}
              />

              <Text as="h3" variant="headingSm">
                Suggested JSON-LD (paste into theme if needed)
              </Text>
              <TextField
                label="JSON-LD object string"
                value={seoBundle.jsonLdProductSnippet}
                onChange={(v) =>
                  setSeoBundle((prev) => (prev ? { ...prev, jsonLdProductSnippet: v } : null))
                }
                multiline={8}
                autoComplete="off"
                disabled={seoLoading}
                helpText="Must parse as JSON if you paste into a script tag"
              />
            </BlockStack>
          ) : null}
        </BlockStack>
      </Card>

      {variations && variations.length > 0 ? (
        <Card padding="500">
          <BlockStack gap="400">
            <Text as="h2" variant="headingMd">
              {structuredUiMode === "basic"
                ? "Generated structured copy"
                : "Conversion scores & versions"}
            </Text>
            <Text as="p" variant="bodySm" tone="subdued">
              {structuredUiMode === "basic" ? (
                <>
                  One English structured version (Free plan). Open Billing to unlock three CRO-scored
                  variations and multi-language output.
                </>
              ) : (
                <>
                  Language:{" "}
                  <strong>
                    {OUTPUT_LANG_OPTIONS.find((o) => o.value === activeLang)?.label ?? activeLang}
                  </strong>
                  . Each card shows an AI conversion score, a short rationale, and optional tips to
                  improve headline, benefits, or CTA. Use this version loads the copy into the editor
                  below.
                </>
              )}
            </Text>
            {structuredUiMode !== "basic" && variations.length >= 2 ? (
              <Banner tone="info" title="Highest-scoring variation">
                <p>
                  Version {bestVariationIndex + 1} leads with score{" "}
                  <strong>{variations[bestVariationIndex]?.conversion_score ?? "—"}</strong>/100.
                  Review rationale and tips on each card, then use{" "}
                  <strong>Use this version</strong> to load one into the editor.
                </p>
              </Banner>
            ) : null}
            <InlineStack gap="400" align="start" blockAlign="stretch" wrap>
              {variations.map((v, i) => {
                const improvementItems: string[] = [];
                if (v.improvements.headline) {
                  improvementItems.push(`Headline: ${v.improvements.headline}`);
                }
                if (v.improvements.benefits) {
                  improvementItems.push(`Benefits: ${v.improvements.benefits}`);
                }
                if (v.improvements.cta) {
                  improvementItems.push(`CTA: ${v.improvements.cta}`);
                }
                const isApplied = appliedVariationIndex === i;
                return (
                  <Box
                    key={i}
                    padding="400"
                    background="bg-surface-secondary"
                    borderRadius="200"
                    borderWidth="025"
                    borderColor={isApplied ? "border-focus" : "border"}
                    minWidth="240px"
                    maxWidth="320px"
                  >
                    <BlockStack gap="300">
                      <InlineStack gap="200" blockAlign="center" wrap>
                        <Text as="span" variant="headingSm">
                          Version {i + 1}
                        </Text>
                        {structuredUiMode !== "basic" && i === bestVariationIndex ? (
                          <Badge tone="info">Top score</Badge>
                        ) : null}
                        {structuredUiMode !== "basic" ? (
                          <Badge tone={scoreBadgeTone(v.conversion_score)}>
                            Score {v.conversion_score}
                          </Badge>
                        ) : null}
                      </InlineStack>
                      {structuredUiMode !== "basic" ? (
                        <BlockStack gap="100">
                          <Text as="p" variant="bodySm" tone="subdued">
                            Conversion strength (AI estimate, 0–100)
                          </Text>
                          <Box
                            background="bg-fill-tertiary"
                            borderRadius="100"
                            minHeight="10px"
                            overflow="hidden"
                          >
                            <div
                              style={{
                                width: `${v.conversion_score}%`,
                                minWidth: v.conversion_score > 0 ? 4 : 0,
                                height: 10,
                                borderRadius: 5,
                                background: scoreMeterFill(v.conversion_score),
                              }}
                            />
                          </Box>
                        </BlockStack>
                      ) : null}
                      <Text as="p" variant="bodySm" fontWeight="semibold">
                        {v.headline}
                      </Text>
                      {structuredUiMode !== "basic" && v.score_rationale ? (
                        <Text as="p" variant="bodySm" tone="subdued">
                          {v.score_rationale}
                        </Text>
                      ) : null}
                      {structuredUiMode !== "basic" ? (
                        <VariationImprovementsCollapsible items={improvementItems} />
                      ) : null}
                      <Button
                        variant={isApplied ? "primary" : "secondary"}
                        onClick={() => {
                          const lang = activeLang;
                          setDraftByLang((prev) => ({ ...prev, [lang]: structuredToDraft(v) }));
                          setAppliedVariationByLang((prev) => ({ ...prev, [lang]: i }));
                          shopify.toast.show(`Editor loaded — Version ${i + 1}`);
                        }}
                        disabled={saveLoading}
                      >
                        Use this version
                      </Button>
                    </BlockStack>
                  </Box>
                );
              })}
            </InlineStack>
          </BlockStack>
        </Card>
      ) : null}

      {hasStructuredWork ? (
        <Card padding="500">
          <BlockStack gap="500">
            <Text as="h2" variant="headingMd">
              Editor &amp; preview
            </Text>
            <Text as="p" variant="bodySm" tone="subdued">
              Editing: <strong>{editorLanguageLabel}</strong>. One line per bullet for benefits,
              features, and use cases. Structure is the same across languages; only the wording
              changes. On narrow screens the editor stacks above the preview.
            </Text>
            {planFeatures.multiLanguage ? (
              <Banner tone="info" title="Preview language switcher">
                <p>
                  Choose which language&apos;s draft appears in the live preview. This does not change
                  the editor language — use the language buttons in <strong>AI input</strong> to edit a
                  different locale.
                </p>
              </Banner>
            ) : null}
            <BlockStack gap="200">
              <Text as="p" variant="bodySm" fontWeight="semibold">
                Preview (read-only)
              </Text>
              <InlineStack gap="200" wrap>
                {OUTPUT_LANG_OPTIONS.map(({ value, label }) => (
                  <Button
                    key={`pv-${value}`}
                    size="slim"
                    variant={previewLang === value ? "primary" : "secondary"}
                    onClick={() => setPreviewLang(value)}
                    disabled={saveLoading || (!planFeatures.multiLanguage && value !== "en")}
                  >
                    {label}
                  </Button>
                ))}
                <Button
                  size="slim"
                  variant="tertiary"
                  onClick={() => setPreviewLang(activeLang)}
                  disabled={saveLoading || previewLang === activeLang}
                >
                  Match editor language
                </Button>
              </InlineStack>
            </BlockStack>
            {previewLang !== activeLang ? (
              <Banner tone="warning" title="Preview ≠ editor">
                <p>
                  Preview shows <strong>{previewLanguageLabel}</strong>; fields below still edit{" "}
                  <strong>{editorLanguageLabel}</strong>.
                </p>
              </Banner>
            ) : null}
            {mdDown ? (
              <BlockStack gap="500">
                <BlockStack gap="400">
                  <FormLayout>
                    <TextField
                      label="Headline"
                      value={effectiveDraft.headline}
                      onChange={(v) => updateStructuredDraft({ headline: v })}
                      autoComplete="off"
                      multiline={2}
                      disabled={saveLoading}
                    />
                    <TextField
                      label="Pain point"
                      value={effectiveDraft.pain_point}
                      onChange={(v) => updateStructuredDraft({ pain_point: v })}
                      autoComplete="off"
                      multiline={3}
                      disabled={saveLoading}
                    />
                    <TextField
                      label="Benefits"
                      value={effectiveDraft.benefitsText}
                      onChange={(v) => updateStructuredDraft({ benefitsText: v })}
                      autoComplete="off"
                      multiline={5}
                      helpText="One bullet per line"
                      disabled={saveLoading}
                    />
                    <TextField
                      label="Features"
                      value={effectiveDraft.featuresText}
                      onChange={(v) => updateStructuredDraft({ featuresText: v })}
                      autoComplete="off"
                      multiline={5}
                      helpText="One bullet per line"
                      disabled={saveLoading}
                    />
                    <TextField
                      label="Use cases"
                      value={effectiveDraft.useCasesText}
                      onChange={(v) => updateStructuredDraft({ useCasesText: v })}
                      autoComplete="off"
                      multiline={5}
                      helpText="One bullet per line"
                      disabled={saveLoading}
                    />
                    <TextField
                      label="CTA"
                      value={effectiveDraft.cta}
                      onChange={(v) => updateStructuredDraft({ cta: v })}
                      autoComplete="off"
                      multiline={2}
                      disabled={saveLoading}
                    />
                  </FormLayout>
                  <Button
                    onClick={() => {
                      setDraftByLang(nullDraftByLang());
                      setVariationsByLang(nullVariationsByLang());
                      setAppliedVariationByLang(nullAppliedByLang());
                    }}
                    disabled={saveLoading}
                  >
                    Clear generated content
                  </Button>
                </BlockStack>
                <StructuredLivePreview
                  content={previewStructuredForSwitcher}
                  languageHint={`Showing: ${previewLanguageLabel}`}
                />
              </BlockStack>
            ) : (
              <Layout>
                <Layout.Section variant="oneHalf">
                  <BlockStack gap="400">
                    <FormLayout>
                      <TextField
                        label="Headline"
                        value={effectiveDraft.headline}
                        onChange={(v) => updateStructuredDraft({ headline: v })}
                        autoComplete="off"
                        multiline={2}
                        disabled={saveLoading}
                      />
                      <TextField
                        label="Pain point"
                        value={effectiveDraft.pain_point}
                        onChange={(v) => updateStructuredDraft({ pain_point: v })}
                        autoComplete="off"
                        multiline={3}
                        disabled={saveLoading}
                      />
                      <TextField
                        label="Benefits"
                        value={effectiveDraft.benefitsText}
                        onChange={(v) => updateStructuredDraft({ benefitsText: v })}
                        autoComplete="off"
                        multiline={5}
                        helpText="One bullet per line"
                        disabled={saveLoading}
                      />
                      <TextField
                        label="Features"
                        value={effectiveDraft.featuresText}
                        onChange={(v) => updateStructuredDraft({ featuresText: v })}
                        autoComplete="off"
                        multiline={5}
                        helpText="One bullet per line"
                        disabled={saveLoading}
                      />
                      <TextField
                        label="Use cases"
                        value={effectiveDraft.useCasesText}
                        onChange={(v) => updateStructuredDraft({ useCasesText: v })}
                        autoComplete="off"
                        multiline={5}
                        helpText="One bullet per line"
                        disabled={saveLoading}
                      />
                      <TextField
                        label="CTA"
                        value={effectiveDraft.cta}
                        onChange={(v) => updateStructuredDraft({ cta: v })}
                        autoComplete="off"
                        multiline={2}
                        disabled={saveLoading}
                      />
                    </FormLayout>
                    <Button
                      onClick={() => {
                        setDraftByLang(nullDraftByLang());
                        setVariationsByLang(nullVariationsByLang());
                        setAppliedVariationByLang(nullAppliedByLang());
                      }}
                      disabled={saveLoading}
                    >
                      Clear generated content
                    </Button>
                  </BlockStack>
                </Layout.Section>
                <Layout.Section variant="oneHalf">
                  <StructuredLivePreview
                    content={previewStructuredForSwitcher}
                    languageHint={`Showing: ${previewLanguageLabel}`}
                  />
                </Layout.Section>
              </Layout>
            )}

            <Divider />

            <Text as="h3" variant="headingSm">
              JSON
            </Text>
            <Box
              padding="400"
              background="bg-surface-secondary"
              borderRadius="200"
              borderWidth="025"
              borderColor="border"
              overflowX="scroll"
            >
              <pre style={{ margin: 0, fontSize: "0.85rem" }}>
                <code>{JSON.stringify(previewStructured, null, 2)}</code>
              </pre>
            </Box>

            <Divider />

            <BlockStack gap="300">
              <Text as="h3" variant="headingSm">
                Save to Shopify
              </Text>
              <Text as="p" variant="bodySm" tone="subdued">
                Writes structured content as HTML to this product’s description via{" "}
                <code>productUpdate</code>.
              </Text>
              <Button
                variant="primary"
                tone="success"
                onClick={onSaveToShopify}
                loading={saveLoading}
                disabled={!structuredDescriptionHtml.trim() || generateLoading}
              >
                Save to Shopify
              </Button>
              <Text as="p" variant="bodySm" tone="subdued">
                HTML preview
              </Text>
              <Box
                padding="400"
                background="bg-surface-secondary"
                borderRadius="200"
                borderWidth="025"
                borderColor="border"
                maxHeight="200px"
                overflowY="auto"
              >
                <pre style={{ margin: 0, fontSize: "0.8rem", whiteSpace: "pre-wrap" }}>
                  <code>{structuredDescriptionHtml}</code>
                </pre>
              </Box>
            </BlockStack>
          </BlockStack>
        </Card>
      ) : null}
    </BlockStack>
  );
}
