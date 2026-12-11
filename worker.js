export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (request.method !== "GET" || url.pathname !== "/") {
      return new Response("Not found", {status:404});
    }
    return Response.json({service:"JONAXI",status:"online",version:"1.0",notion:"pending"},{headers:{"Cache-Control":"no-store"}});
  }
};