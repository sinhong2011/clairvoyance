import { defineFileRoute } from "@solidjs/router/fs";
import { ssr } from "ashlarjs";
import { createMemo } from "solid-js";
import { HomeSeo } from "../components/Seo";
import { Workbench } from "../components/Workbench";
import { getConnection } from "../lib/connection";
import { privateResponse } from "../lib/site";

// ssr(): rendered per request, because the page is about the request itself.
export const route = defineFileRoute("/", {
  info: ssr(),
  preload: () => {
    privateResponse();
    void getConnection();
  },
});

export default function Home() {
  const connection = createMemo(() => getConnection());
  return (
    <>
      <HomeSeo ip={connection()?.ip ?? null} />
      <Workbench connection={connection() ?? null} />
    </>
  );
}
