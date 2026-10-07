import { Navigate } from "react-router-dom";

/** Legacy default route — now redirects to the Home page. */
const Index = () => <Navigate to="/" replace />;

export default Index;
