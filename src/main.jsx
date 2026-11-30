import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import "./index.css";
import "./theme/theme.css";
import ScrollToHash from "./utils/ScrollToHash";
import { HelmetProvider } from "react-helmet-async";


ReactDOM.createRoot(document.getElementById("root")).render(
  <BrowserRouter>
    <ScrollToHash />
    <HelmetProvider>
      <App />
    </HelmetProvider>
  </BrowserRouter>
);