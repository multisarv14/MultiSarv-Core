import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createBrowserRouter, RouterProvider } from "react-router-dom";

import { Layout } from "@/components/Layout";
import { Home } from "@/pages/Home";
import { Notes } from "@/pages/Notes";

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1 } } });

// Navin page = `pages/` madhe component + ithe ek route + `Layout` madhe link.
const router = createBrowserRouter([
  {
    element: <Layout />,
    children: [
      { path: "/", element: <Home /> },
      { path: "/notes", element: <Notes /> },
    ],
  },
]);

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
}
