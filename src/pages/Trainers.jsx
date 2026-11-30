
import FounderSection from "../components/trainers/FounderSection";
import TrainersGrid from "../components/trainers/TrainersGrid";
import TrainersHero from "../components/trainers/TrainersHero";

import { useTrainers } from "../cms/useTrainers";
import { useTrainersPage } from "../cms/useTrainersPage";

import TestimonialSection from "../components/sections/TestimonialSection";
import CTASection from "../components/ui/CTASection";
import SEO from "../components/common/SEO";

import PageLoading, {
  TrainerGridSkeleton,
} from "../components/ui/PageLoading";

export default function Trainer() {
  // Individual trainer profiles
  const {
    trainers,
    loading: trainersLoading,
    error: trainersError,
  } = useTrainers();

  // Trainers page content
  const {
    trainersPage,
    loading: pageLoading,
    error: pageError,
  } = useTrainersPage();

  // Wait for page-level content
  if (pageLoading) {
    return <PageLoading variant="directory" />;
  }

  if (pageError || !trainersPage) {
    return (
      <main className="academy-theme min-h-screen flex items-center justify-center px-6">
        <p className="text-[var(--color-error)]">
            Unable to load Trainers. Please try again later.
        </p>
      </main>
    );
  }

  const {
    hero,
    fromFounder,
    directorySection,
    finalCTA,
  } = trainersPage;

  return (
    <main className="academy-theme">
      {trainersPage?.seo && (<SEO 
        title={trainersPage.seo.metaTitle}
        description={trainersPage.seo.metaDescription}
        image={trainersPage.seo.ogImage}
        noIndex={trainersPage.seo.noIndex}
        path="/trainers"
      />)}

      {/* Page hero */}
      <TrainersHero data={hero} />

      {/* Founder introduction */}
      <FounderSection data={fromFounder} />

      {/* Trainer directory */}
      
      {trainersLoading ? (
        <TrainerGridSkeleton />
      ) : trainersError ? (
        <div className="py-16 text-center">
          <p className="text-[var(--color-error)]">
            Unable to load trainers right now.
          </p>
        </div>
      ) : (
        <TrainersGrid
          trainers={trainers}
          section={directorySection}
        />
      )}

      {/* Testimonials */}
      <TestimonialSection />

      {/* Final CTA */}
      <CTASection
        eyebrow="Let's grow together"
        title={finalCTA.heading}
        description={finalCTA.description}
        primaryLabel={finalCTA.primaryCTA}
        primaryTo="/courses"
        secondaryLabel={finalCTA.secondaryCTA}
        secondaryTo="/programs"
        variant="warm"
      />

    </main>
  );
}
