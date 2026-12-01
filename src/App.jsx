import { lazy, Suspense } from "react";
import {
  Outlet,
  Route,
  Routes,
  useOutletContext,
} from "react-router-dom";

import ScrollToTop from "./components/common/ScrollToTop";
import Footer from "./components/common/Footer";
import Navbar from "./components/common/Navbar";
import WhatsAppFloat from "./components/common/WhatsAppFloat";
import Home from "./pages/Home";
import OrganizationSchema from "./components/common/OrganizationSchema";
import { useSiteSettings } from "./cms/useSiteSettings";

import AdminDashboard from "./admin/layouts/pages/AdminDashboard.jsx";
import AdminLeads from "./admin/layouts/pages/AdminLeads.jsx";
import AdminLogin from "./admin/layouts/pages/AdminLogin.jsx";
import AdminLayout from "./admin/layouts/AdminLayout.jsx";

// Public pages remain lazy-loaded, as they are in the existing application.
const About = lazy(() => import("./pages/About.jsx"));
const Programs = lazy(() => import("./pages/Programs"));
const Trainer = lazy(() => import("./pages/Trainers.jsx"));
const Contact = lazy(() => import("./pages/Contact.jsx"));
const Workshops = lazy(() => import("./pages/Workshops"));
const WorkshopDetails = lazy(
  () => import("./components/sections/WorkshopDetails")
);
const WorkshopRegistration = lazy(
  () => import("./pages/WorkshopRegistration")
);
const Courses = lazy(() => import("./pages/Courses"));

function PageFallback() {
  return (
    <main
      className="grid min-h-[60vh] place-items-center"
      aria-live="polite"
    >
      <p className="text-sm text-[var(--color-text-secondary)]">
        Loading page...
      </p>
    </main>
  );
}

// The public site owns its CMS settings, navigation and footer.
// Admin routes do not mount this layout or fetch public-site settings.
function PublicLayout() {
  const { siteSettings, loading, error } = useSiteSettings();

  if (error) {
    console.error("Could not load global site settings:", error);
  }

  return (
    <div className="min-h-screen bg-[var(--color-background)] text-[var(--color-text-primary)]">
      {siteSettings && <OrganizationSchema siteSettings={siteSettings} />}

      <Navbar data={siteSettings} />
      <ScrollToTop />

      <Suspense fallback={<PageFallback />}>
        <Outlet context={{ siteSettings }} />
      </Suspense>

      <WhatsAppFloat />
      <Footer data={siteSettings} loading={loading} />
    </div>
  );
}

// Preserve the existing Contact page prop contract.
function ContactRoute() {
  const { siteSettings } = useOutletContext();
  return <Contact siteSettings={siteSettings} />;
}

function App() {
  return (
    <Routes>
      {/* Admin routes are deliberately separate from the public-site layout. */}
      <Route path="/admin/login" element={<AdminLogin />} />

      <Route path="/admin" element={<AdminLayout />}>
        <Route index element={<AdminDashboard />} />
        <Route path="leads" element={<AdminLeads />} />
      </Route>

      {/* Existing public routes and their layout are preserved. */}
      <Route element={<PublicLayout />}>
        <Route path="/" element={<Home />} />
        <Route path="/about" element={<About />} />
        <Route path="/programs" element={<Programs />} />
        <Route path="/trainers" element={<Trainer />} />
        <Route path="/contact" element={<ContactRoute />} />
        <Route path="/workshops" element={<Workshops />} />
        <Route path="/workshops/:slug" element={<WorkshopDetails />} />
        <Route
          path="/workshops/:slug/register"
          element={<WorkshopRegistration />}
        />
        <Route path="/courses" element={<Courses />} />
      </Route>
    </Routes>
  );
}

export default App;
