import { captionOf, setSizeOf, sheetNumberOf, tabOf, type Sheet } from "@/constants/sheets";

/**
 * Link previews: the picture a shared link shows, one per page, drawn at 1200 × 630 into
 * `public/previews/<name>.jpg` by `scripts/previews.ts`. A page is named by its Tab with `/` as `-`
 * (`penrose`, `genuary-2026-03`); the site itself, which `/` shows, is `home`.
 */
export const PREVIEW_SIZE = { width: 1200, height: 630 } as const;

export function previewName(tab: string): string {
  return tab === "" ? "home" : tab.replaceAll("/", "-");
}

export interface PreviewImage {
  url: string;
  width: number;
  height: number;
  alt: string;
}

/** The preview of the page at `tab` (`""` for the site itself), described by `alt`. */
export function previewImage(tab: string, alt: string): PreviewImage {
  return { url: `/previews/${previewName(tab)}.jpg`, ...PREVIEW_SIZE, alt };
}

/** A sheet's preview: its drawing in a sheet frame, with its title block in the corner. */
export function sheetPreview(sheet: Sheet): PreviewImage {
  const sheetLine = `sheet ${sheetNumberOf(sheet)} of ${setSizeOf(sheet)}`;
  return previewImage(tabOf(sheet), `${captionOf(sheet).title}, ${sheetLine}, drawn in its sheet frame`);
}
