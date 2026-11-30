import { Helmet } from "react-helmet-async";

const SITE_NAME = "Empowering Minds";
const SITE_URL = "https://www.theempoweringminds.com";

export default function SEO({
  title,
  description,
  path = "",
  image = "/images/og-image.jpg",
  noIndex = false,
}) {
  const normalizedPath = path
  ? `/${path.replace(/^\/+|\/+$/g, "")}/`
  : "/";

  const canonicalUrl = `${SITE_URL}${normalizedPath}`;

  const pageTitle = title
    ? `${title} | ${SITE_NAME}`
    : `${SITE_NAME} | Personality & Performance Development Academy`;

  // Sanity image URLs are already absolute.
  // Local fallback images need the site URL prepended.
  const imageUrl = image?.startsWith("http")
    ? image
    : `${SITE_URL}${image}`;

  return (
    <Helmet>
      <title>{pageTitle}</title>

      {description && (
        <meta name="description" content={description} />
      )}

      <link rel="canonical" href={canonicalUrl} />

      <meta
        name="robots"
        content={noIndex ? "noindex, follow" : "index, follow"}
      />

      <meta property="og:type" content="website" />
      <meta property="og:title" content={pageTitle} />
      {description && (
        <meta property="og:description" content={description} />
      )}
      <meta property="og:url" content={canonicalUrl} />
      <meta property="og:image" content={imageUrl} />

      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:title" content={pageTitle} />
      {description && (
        <meta name="twitter:description" content={description} />
      )}
      <meta name="twitter:image" content={imageUrl} />
    </Helmet>
  );
}
