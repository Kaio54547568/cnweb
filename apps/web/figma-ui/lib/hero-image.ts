// Static WebP derivatives of public/kotoba-hero-puku.jpg; no runtime image transform.
export const heroSrcSet = [640, 960, 1344]
  .map((width) => `/kotoba-hero-puku-${width}.webp ${width}w`)
  .join(", ");
