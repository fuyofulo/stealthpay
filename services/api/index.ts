import "../runtime/load-env";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { Readable } from "node:stream";
import { handleApiRequest } from "../../packages/core/server/api/router";

const DEFAULT_PORT = 4000;
const PORT = Number(process.env.PORT ?? process.env.API_PORT ?? DEFAULT_PORT);
const CORS_ORIGIN = process.env.STEALTHPAY_API_CORS_ORIGIN ?? "*";

function requestOrigin(request: IncomingMessage) {
  const host = request.headers.host ?? `127.0.0.1:${PORT}`;
  const forwardedProto = request.headers["x-forwarded-proto"];
  const proto = Array.isArray(forwardedProto) ? forwardedProto[0] : forwardedProto;
  return `${proto ?? "http"}://${host}`;
}

function toHeaders(headers: IncomingMessage["headers"]) {
  const nextHeaders = new Headers();
  for (const [key, value] of Object.entries(headers)) {
    if (Array.isArray(value)) {
      for (const item of value) nextHeaders.append(key, item);
    } else if (value !== undefined) {
      nextHeaders.set(key, value);
    }
  }
  return nextHeaders;
}

function toWebRequest(request: IncomingMessage) {
  const method = request.method ?? "GET";
  const url = new URL(request.url ?? "/", requestOrigin(request)).toString();
  const init: RequestInit & { duplex?: "half" } = {
    method,
    headers: toHeaders(request.headers)
  };

  if (method !== "GET" && method !== "HEAD") {
    init.body = Readable.toWeb(request) as ReadableStream;
    init.duplex = "half";
  }

  return new Request(url, init);
}

function withCors(response: Response) {
  const headers = new Headers(response.headers);
  headers.set("access-control-allow-origin", CORS_ORIGIN);
  headers.set("access-control-allow-methods", "GET,POST,PATCH,OPTIONS");
  headers.set("access-control-allow-headers", "authorization,content-type,x-stealthpay-signature");
  headers.set("access-control-allow-credentials", "true");
  headers.set("vary", "origin");

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}

async function writeResponse(serverResponse: ServerResponse, response: Response) {
  serverResponse.statusCode = response.status;
  serverResponse.statusMessage = response.statusText;
  response.headers.forEach((value, key) => {
    serverResponse.setHeader(key, value);
  });

  if (!response.body) {
    serverResponse.end();
    return;
  }

  Readable.fromWeb(response.body as import("node:stream/web").ReadableStream).pipe(serverResponse);
}

async function handle(request: IncomingMessage, response: ServerResponse) {
  try {
    if (request.method === "OPTIONS") {
      await writeResponse(response, withCors(new Response(null, { status: 204 })));
      return;
    }

    const apiResponse = await handleApiRequest(toWebRequest(request));
    await writeResponse(response, withCors(apiResponse));
  } catch (error) {
    console.error("Standalone API error:", error);
    await writeResponse(
      response,
      withCors(Response.json({ error: "Internal error." }, { status: 500 }))
    );
  }
}

createServer((request, response) => {
  void handle(request, response);
}).listen(PORT, () => {
  console.log(`Stealthpay API listening on http://127.0.0.1:${PORT}`);
});
