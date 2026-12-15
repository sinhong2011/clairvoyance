import { pageRoutes } from "virtual:file-routes";
import { createRouter, intentPreload } from "@solidjs/router";
import { fileRoutes } from "@solidjs/router/fs";

// Every file in src/routes is a route: .tsx and .mdx pages, .ts endpoints.
export const Router = createRouter({
  routes: fileRoutes(pageRoutes),
  preloadLinks: intentPreload(),
});

// Typed links: paths() is "/", paths.about() is "/about".
export const { paths } = Router;
