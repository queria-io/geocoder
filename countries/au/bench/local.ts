// Test-only binding. No production traffic or credentials.
import app from "../src/index";
export default {
  fetch(request:Request, env:any, ctx:any) {
    const INDEX = {
      async get(path:string, options:any) {
        const url = new URL("https://index.local/"+path);
        if(options) url.search=new URLSearchParams(options.range).toString();
        const response=await env.FILES.fetch(url);
        if(!response.ok) throw Error("Missing local object");
        return response;
      }
    };
    return app.fetch(request,{INDEX},ctx);
  }
};
