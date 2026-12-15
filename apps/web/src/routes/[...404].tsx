import { Title } from "@solidjs/meta";
import { useLocation } from "@solidjs/router";
import { httpStatus } from "@solidjs/web";

export const route = { preload: () => httpStatus(404) };

export default function NotFound() {
  const location = useLocation();
  return (
    <main class="canvas term grid min-h-svh place-items-center p-6">
      <Title>Not found · clairvoyance</Title>
      <div class="w-full max-w-lg rounded-2xl bg-background p-5 shadow-xl">
        <p>
          <span class="tone-prompt">visitor@edge</span> <span class="tone-info">~</span> <span class="tone-dim">%</span> cd {location.pathname}
        </p>
        <p class="tone-err">cd: no such file or directory: {location.pathname}</p>
        <p class="mt-3">
          <a href="/" class="tone-info underline underline-offset-4">
            cd ~
          </a>
        </p>
      </div>
    </main>
  );
}
