import { Route, Routes } from "react-router-dom";
import ArtistPage from "./pages/ArtistPage";
import LandingPage from "./pages/LandingPage";
import PaintingPage from "./pages/PaintingPage";
import PaintingsPage from "./pages/PaintingsPage";
import MuseumPage from "./pages/MuseumPage";
import MuseumsPage from "./pages/MuseumsPage";
import ProfilePage, { OwnProfileRedirect } from "./pages/ProfilePage";
import NotFoundPage from "./pages/NotFoundPage";

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/paintings" element={<PaintingsPage />} />
      <Route path="/paintings/:id" element={<PaintingPage />} />
      <Route path="/artists/:id" element={<ArtistPage />} />
      <Route path="/museums" element={<MuseumsPage />} />
      <Route path="/museums/:id" element={<MuseumPage />} />
      <Route path="/profile" element={<OwnProfileRedirect />} />
      <Route path="/members/:handle" element={<ProfilePage />} />
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
