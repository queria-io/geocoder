import app from "../src/index";
export default {
  fetch(
    req: Request,
    env: { FILES: { fetch: (url: string) => Promise<Response> } },
  ) {
    return app.fetch(req, {
      INDEX: {
        get: async (key, options) => {
          const query = options
            ? "?o=" + options.range.offset + "&n=" + options.range.length
            : "";
          return env.FILES.fetch("https://local/" + key + query);
        },
      },
    });
  },
};
