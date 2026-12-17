// Starts the function named in the address. As on remeed.fr, each function checks its caller itself.
const DIR = '/home/deno/functions';
let seen = '';

Deno.serve(async (req: Request) => {
  const slug = new URL(req.url).pathname.split('/')[1] ?? '';
  const servicePath = `${DIR}/${slug}`;
  if (!/^[a-z][a-z0-9-]*$/.test(slug) || !(await Deno.stat(`${servicePath}/index.ts`).catch(() => null))) return Response.json({ error: 'not found' }, { status: 404 });
  // Written at each upload: the running copies are then replaced at once.
  const version = `${slug}:${await Deno.readTextFile(`${DIR}/version`).catch(() => '')}`;
  const forceCreate = !seen.includes(`|${version}|`);
  if (forceCreate) seen = `${seen.split('|').filter((v) => v && !v.startsWith(`${slug}:`)).map((v) => `|${v}|`).join('')}|${version}|`;
  try {
    // @ts-ignore supplied by the Edge Runtime
    const worker = await EdgeRuntime.userWorkers.create({
      servicePath,
      memoryLimitMb: 150,
      // Short: an idle copy costs 40 MB. The alert check, every minute, keeps its own busy.
      workerTimeoutMs: 100_000,
      noModuleCache: false,
      forceCreate,
      envVars: Object.entries(Deno.env.toObject()),
    });
    return await worker.fetch(req);
  } catch (e) {
    console.error(slug, e);
    return Response.json({ error: 'server' }, { status: 500 });
  }
});
