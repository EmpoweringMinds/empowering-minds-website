export default function OrganizationSchema({ siteSettings }) {
  if (!siteSettings) return null;

  const { identity, contact } = siteSettings;

  const address = contact?.address;

    const hasAddress = Object.values(address || {}).some(Boolean);

    const organization = {
    "@context": "https://schema.org",
    "@type": "EducationalOrganization",
    name: identity?.siteName || "Empowering Minds",
    url: "https://www.theempoweringminds.com",

    ...(identity?.logo && { logo: identity.logo }),
    ...(contact?.email?.length && { email: contact.email }),
    ...(contact?.phoneNumber?.length && {
        telephone: contact.phoneNumber,
    }),

    ...(hasAddress && {
        address: {
        "@type": "PostalAddress",
        ...Object.fromEntries(
            Object.entries(address).filter(([, value]) => value)
        ),
        },
    }),
    };

  return (
    <script type="application/ld+json">
      {JSON.stringify(organization)}
    </script>
  );
}
