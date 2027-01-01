// Only runs under the local test, over stdin. No network listener or real tokens.
const { fixture } = require("./fixture.cjs");
async function start() {
  const { db, rpc } = await fixture();
  console.log("ready");
  for await (const line of require("node:readline").createInterface({
    input: process.stdin,
  })) {
    const { n, op, payload } = JSON.parse(line);
    try {
      console.log(JSON.stringify({ data: await rpc(n, op, payload) }));
    } catch (e) {
      console.log(JSON.stringify({ error: e.code, message: e.message }));
    }
  }
  await db.close();
}
start();
