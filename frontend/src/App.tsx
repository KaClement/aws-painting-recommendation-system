import { Route, Routes } from "react-router-dom";
import LandingPage from "./pages/LandingPage";
import PaintingPage from "./pages/PaintingPage";
import NotFoundPage from "./pages/NotFoundPage";

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/paintings/:id" element={<PaintingPage />} />
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
