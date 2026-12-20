import { createGateway } from "./gateway.ts";
export { createGateway };
type Env = (name: string) => string | undefined;
const deno = (globalThis as typeof globalThis & {
  Deno?: { env: { get: Env }; serve: (handler: (request: Request) => Promise<Response>) => void };
}).Deno;
if (deno) deno.serve(createGateway((name) => deno.env.get(name)));
