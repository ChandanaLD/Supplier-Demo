import { BrowserRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";
import ListPage from "./pages/ListPage.jsx";
import EditAsn from "./pages/EditAsn.jsx";

function RedirectHome() {
  const location = useLocation();
  return <Navigate to={{ pathname: "/", search: location.search }} replace />;
}

// On BTP the app is served under /asnui; locally (npm run dev) it's at /
export default function App() {
  return (
    <BrowserRouter basename={import.meta.env.PROD ? '/asnui' : '/'}>
      <Routes>
        <Route path="/" element={<ListPage />} />
        <Route path="/index.html" element={<ListPage />} />
        <Route path="/edit/:asnNum" element={<EditAsn />} />
        <Route path="*" element={<RedirectHome />} />
      </Routes>
    </BrowserRouter>
  );
}