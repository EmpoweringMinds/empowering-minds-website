import { useAboutPage } from "../cms/useAboutPage";
import WhoWeAre from "../components/about/WhoWeAre";
import FoundationsSection from "../components/about/Foundations";
import FounderSection from "../components/about/FounderSection";
import WhyEmpoweringMinds from "../components/about/WhyEmpoweringMinds";
import TrainerPreview from "../components/sections/TrainerPreview";
import DevelopmentPathways from "../components/about/DevelopmentPathways";
import TestimonialSection from "../components/sections/TestimonialSection";
import AboutHero from "../components/about/AboutHero";
import AboutPageCTA from "../components/about/AboutPageCTA";
import PageLoading from "../components/ui/PageLoading";
import SEO from "../components/common/SEO";



export default function About() {
const { aboutPage, loading, error } = useAboutPage();

    if (loading) {
        return <PageLoading variant="about" />;
    }

    if (error) {
    return (
        <main className="academy-theme min-h-screen flex items-center justify-center px-6">
        <p className="text-[var(--color-error)]">
            Unable to load Page. Please try again later.
        </p>
        </main>
    );
    }

    if (!aboutPage) {
    return (
        <main className="academy-theme min-h-screen flex items-center justify-center">
        <p className="text-[var(--color-text-secondary)]">
            About page content is currently unavailable.
        </p>
        </main>
    );
    }
  return (
    <main className="academy-theme">
        {aboutPage?.seo && (<SEO 
            title={aboutPage.seo.metaTitle}
            description={aboutPage.seo.metaDescription}
            image={aboutPage.seo.ogImage}
            noIndex={aboutPage.seo.noIndex}
            path="/about"
        />)}
      <AboutHero data={aboutPage.hero}/>
      <WhoWeAre data={aboutPage.introduction}/>
      <FoundationsSection data={aboutPage.foundations}/>
      <FounderSection data={aboutPage.founderSection}/>
      <TrainerPreview />
      <WhyEmpoweringMinds data={aboutPage.whyEmpoweringMinds}/>
      <DevelopmentPathways data={aboutPage.developmentPathways}/>
      <TestimonialSection />
      <AboutPageCTA data={aboutPage.finalCTA}/>
    </main>
  );
}